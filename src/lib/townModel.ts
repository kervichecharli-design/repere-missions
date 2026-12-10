import * as maplibregl from 'maplibre-gl';
import type * as THREE_NS from 'three';
import * as SunCalc from 'suncalc';
import { lightNow } from './sun';
import { SCENE_ORIGIN } from './cafeScene';

/**
 * Maquette automatique de la ville au zoom de rue (Tours pour commencer).
 * La géométrie est construite en arrière-plan (townWorker.ts) à partir des tuiles OpenFreeMap déjà
 * utilisées par la carte : vraies emprises, vraies hauteurs quand OSM les connaît, vrais commerces.
 * Façades, fenêtres et toits sont interprétés (textures dessinées ici), pas photographiés.
 *
 * Les volumes génériques de la carte restent dessinés : la maquette les enveloppe (murs avancés de 20 cm,
 * corniche au-dessus de la dalle générique), donc aucun trou si une cellule n'est pas encore prête.
 */
const ORIGIN_LL = { lng: 0.6817, lat: 47.3944 }; // place Plumereau
/** Zone couverte pour l'instant : Tours et la première couronne (dont Ballan-Miré). */
export const TOWN_BBOX = { w: 0.58, s: 47.32, e: 0.78, n: 47.45 };
const OLD_TOWN = { lng: 0.6826, lat: 47.3946, r: 280 }; // maisons à pans de bois possibles autour de Plumereau
const TZ = 14;          // niveau de tuile (le plus détaillé chez OpenFreeMap)
const CELLS = 4;        // cellules par côté de tuile (≈ 400 m)
const MIN_ZOOM = 16.8;  // en dessous : carte générique (la maquette couvre ~1,5 km autour du centre)
const FADE_MS = 450;    // apparition rapide dans le temps (un fondu au zoom laisse voir deux villes mêlées)
const R_LOAD = 750;     // m autour du centre de la carte
const R_DROP = 1300;

type Three = typeof import('three');

export interface TownLayer extends maplibregl.CustomLayerInterface {
  setNight(t: number): void;
  /** Vrai quand la maquette est dessinée. */
  active(): boolean;
  stats(): { cells: number; pending: number; buildings: number; triangles: number; ms: number };
  /** Tests : promesse résolue quand les cellules autour du centre sont prêtes. */
  settled(): boolean;
}

interface Cell { key: string; mesh: THREE_NS.Mesh | null; cx: number; cz: number; state: 'pending' | 'ready' | 'error'; count: number }

const inBox = (lng: number, lat: number) => lng > TOWN_BBOX.w && lng < TOWN_BBOX.e && lat > TOWN_BBOX.s && lat < TOWN_BBOX.n;

export function createTownLayer(map: maplibregl.Map, extraSkip: { lng: number; lat: number; r: number; maxArea?: number }[] = []): TownLayer {
  let T: Three | null = null;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  let renderer: THREE_NS.WebGLRenderer | null = null;
  let scene: THREE_NS.Scene | null = null;
  let camera: THREE_NS.Camera | null = null;
  let sun: THREE_NS.DirectionalLight | null = null;
  let hemi: THREE_NS.HemisphereLight | null = null;
  let mats: (THREE_NS.MeshLambertMaterial | THREE_NS.MeshBasicMaterial)[] = [];
  let worker: Worker | null = null;
  let loading: Promise<void> | null = null;
  let tileUrl: string | null = null;
  let night = 0;
  let isActive = false;
  let lastPlan = 0;
  let genMs = 0;
  let shownAt = 0;
  const cells = new Map<string, Cell>();
  const origin = maplibregl.MercatorCoordinate.fromLngLat([ORIGIN_LL.lng, ORIGIN_LL.lat]);
  const s = origin.meterInMercatorCoordinateUnits();
  const local = (lng: number, lat: number) => { const m = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]); return { x: (m.x - origin.x) / s, z: (m.y - origin.y) / s }; };
  const cafe = local(SCENE_ORIGIN.lng, SCENE_ORIGIN.lat);
  const extra = extraSkip.map((k) => ({ ...local(k.lng, k.lat), r: k.r, maxArea: k.maxArea }));
  const old = { ...local(OLD_TOWN.lng, OLD_TOWN.lat), r: OLD_TOWN.r };
  const sent = new Map<string, number>();

  async function resolveTiles(): Promise<string> {
    const src = map.getSource('omt') as unknown as { tiles?: string[]; url?: string } | undefined;
    if (src?.tiles?.[0]) return src.tiles[0];
    const tj = await (await fetch(src?.url ?? 'https://tiles.openfreemap.org/planet')).json();
    return tj.tiles[0];
  }

  function load() {
    if (!loading) loading = (async () => {
      const [t, url] = await Promise.all([import('three'), resolveTiles()]);
      T = t; tileUrl = url;
      scene = new t.Scene();
      camera = new t.Camera();
      hemi = new t.HemisphereLight(0xf4f1ff, 0xd8cdb8, 1.1);
      sun = new t.DirectionalLight(0xfff1dc, 2.2);
      scene.add(hemi, sun, sun.target);
      mats = makeMaterials(t);
      worker = new Worker(new URL('./townWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (ev) => onCell(ev.data);
      map.triggerRepaint();
    })().catch((e) => { loading = null; console.warn('[town]', e); });
    return loading;
  }

  function onCell(d: { type: string; key: string; count?: number; message?: string; pos?: Float32Array; nor?: Int8Array; uv?: Float32Array; col?: Uint8Array; idx?: Uint16Array | Uint32Array; groups?: { start: number; count: number; mat: number }[] }) {
    const c = cells.get(d.key);
    const t0 = sent.get(d.key); if (t0) { genMs = performance.now() - t0; sent.delete(d.key); }
    if (!c || !T || !scene) return;
    if (d.type !== 'cell') { c.state = 'error'; console.warn('[town]', d.message); return; }
    c.state = 'ready'; c.count = d.count ?? 0;
    if (!d.idx || !d.idx.length) { map.triggerRepaint(); return; }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(d.pos!, 3));
    g.setAttribute('normal', new T.BufferAttribute(d.nor!, 3, true));
    g.setAttribute('uv', new T.BufferAttribute(d.uv!, 2));
    g.setAttribute('color', new T.BufferAttribute(d.col!, 3, true));
    g.setIndex(new T.BufferAttribute(d.idx, 1));
    for (const gr of d.groups!) g.addGroup(gr.start, gr.count, gr.mat);
    g.computeBoundingSphere();
    const m = new T.Mesh(g, mats);
    m.matrixAutoUpdate = false;
    c.mesh = m;
    scene.add(m);
    map.triggerRepaint();
  }

  /** Demande les cellules proches du centre, libère les lointaines. */
  function plan() {
    if (!worker || !tileUrl) return;
    const ctr = map.getCenter();
    const cm = maplibregl.MercatorCoordinate.fromLngLat(ctr);
    const n = 2 ** TZ, cellM = 1 / (n * CELLS); // taille d'une cellule en unités Mercator
    const rM = R_LOAD * s;
    const i0 = Math.floor((cm.x - rM) / cellM), i1 = Math.floor((cm.x + rM) / cellM);
    const j0 = Math.floor((cm.y - rM) / cellM), j1 = Math.floor((cm.y + rM) / cellM);
    const want: { key: string; d: number; i: number; j: number; cx: number; cz: number }[] = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const mx = (i + 0.5) * cellM, my = (j + 0.5) * cellM;
      const d = Math.hypot(mx - cm.x, my - cm.y) / s;
      if (d > R_LOAD + 300) continue;
      const ll = new maplibregl.MercatorCoordinate(mx, my, 0).toLngLat();
      if (!inBox(ll.lng, ll.lat)) continue;
      want.push({ key: `${i},${j}`, d, i, j, cx: (mx - origin.x) / s, cz: (my - origin.y) / s });
    }
    want.sort((a, b) => a.d - b.d);
    let inflight = [...cells.values()].filter((c) => c.state === 'pending').length;
    for (const w of want) {
      if (cells.has(w.key) || inflight >= 2) continue;
      const tx = Math.floor(w.i / CELLS), ty = Math.floor(w.j / CELLS);
      cells.set(w.key, { key: w.key, mesh: null, cx: w.cx, cz: w.cz, state: 'pending', count: 0 });
      sent.set(w.key, performance.now());
      worker.postMessage({ type: 'cell', key: w.key, url: tileUrl, z: TZ, x: tx, y: ty, ci: w.i - tx * CELLS, cj: w.j - ty * CELLS, X0: origin.x, Y0: origin.y, s, skip: [{ x: cafe.x, z: cafe.z, r: 16 }, ...extra], old });
      inflight++;
    }
    const c0 = local(ctr.lng, ctr.lat);
    for (const c of cells.values()) {
      if (c.state === 'pending') continue;
      if (Math.hypot(c.cx - c0.x, c.cz - c0.z) > R_DROP) {
        if (c.mesh) { scene?.remove(c.mesh); c.mesh.geometry.dispose(); }
        cells.delete(c.key);
      }
    }
  }

  function updateSun() {
    if (!sun || !hemi) return;
    const pos = SunCalc.getPosition(lightNow(), ORIGIN_LL.lat, ORIGIN_LL.lng) as { azimuth: number; altitude: number };
    const az = (pos.azimuth * Math.PI) / 180, alt = (Math.max(pos.altitude, 14) * Math.PI) / 180;
    sun.position.set(Math.sin(az) * Math.cos(alt) * 100, Math.sin(alt) * 100, -Math.cos(az) * Math.cos(alt) * 100);
    sun.target.position.set(0, 0, 0);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const golden = Math.max(0, Math.min(1, (20 - pos.altitude) / 16));
    const day = 1 - night;
    sun.color.setRGB(1, 0.93 - golden * 0.13, 0.84 - golden * 0.24);
    sun.intensity = (pos.altitude > -1 ? 1.8 : 0) * day;
    hemi.intensity = 0.6 + 1.0 * day;
    hemi.color.setHex(night > 0.5 ? 0x8495c4 : 0xf4f1ff);
    // fenêtres éclairées : quelques-unes le jour (vitrines), beaucoup la nuit
    mats.forEach((m, i) => { if ('emissiveIntensity' in m) m.emissiveIntensity = (EMI_DAY[i] ?? 0) * day + (EMI_NIGHT[i] ?? 0) * night; });
    glowK = Math.max(0, night - 0.15) / 0.85;
  }

  let glowK = 0;
  function setOpacity(k: number) {
    mats.forEach((m, i) => {
      if (i === GLOW) { m.opacity = k * glowK * 0.85; m.visible = glowK > 0.01; return; }
      const tr = k < 0.999;
      if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
      m.opacity = k;
    });
  }

  const layer: TownLayer = {
    id: 'town-model',
    type: 'custom',
    renderingMode: '3d',
    onAdd(_m, g) { gl = g; },
    onRemove() { renderer = null; worker?.terminate(); worker = null; },
    render(_g, args) {
      const z = map.getZoom();
      const c = map.getCenter();
      isActive = false;
      if (z < MIN_ZOOM - 0.6 || !inBox(c.lng, c.lat)) return;
      load();
      if (!scene || !camera || !T) return;
      const now = performance.now();
      if (now - lastPlan > 250) { lastPlan = now; plan(); }
      if (z < MIN_ZOOM) { shownAt = 0; return; }
      if (!renderer) {
        renderer = new T.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
        renderer.autoClear = false;
        renderer.toneMapping = T.NeutralToneMapping;
      }
      isActive = true;
      if (!shownAt) shownAt = now;
      const k = Math.min(1, (now - shownAt) / FADE_MS);
      updateSun();
      setOpacity(k);
      if (k < 1) map.triggerRepaint();
      const l = new T.Matrix4().makeTranslation(origin.x, origin.y, 0)
        .scale(new T.Vector3(s, -s, s))
        .multiply(new T.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new T.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(l);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.render(scene, camera);
      if ([...cells.values()].some((x) => x.state === 'pending')) map.triggerRepaint();
    },
    setNight(t) { night = t; map.triggerRepaint(); },
    active: () => isActive,
    settled: () => !!worker && [...cells.values()].length > 0 && ![...cells.values()].some((x) => x.state === 'pending'),
    stats() {
      let tri = 0, b = 0;
      for (const c of cells.values()) { b += c.count; tri += (c.mesh?.geometry.index?.count ?? 0) / 3; }
      return { cells: [...cells.values()].filter((x) => x.mesh).length, pending: [...cells.values()].filter((x) => x.state === 'pending').length, buildings: b, triangles: tri, ms: Math.round(genMs) };
    },
  };
  return layer;
}

// ---------------- Matériaux et textures dessinées ----------------
// ordre = MAT dans townWorker.ts : upper, shutters, timber, ground, shop, slope, top, awning, plain
// … puis marked, asphalt, cobbles, paving, water, lamp, glow
const EMI_DAY = [0, 0, 0, 0.05, 0.35, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const EMI_NIGHT = [1.1, 1.1, 1.1, 1.0, 1.6, 0.9, 0, 0, 0, 0, 0, 0, 0, 0, 2.2, 0, 0, 0];
const GLOW = 15;

type Ctx = CanvasRenderingContext2D;
function canvas(w: number, h: number, draw: (g: Ctx, w: number, h: number) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  draw(g, w, h);
  return cv;
}
/** Petit générateur pseudo-aléatoire stable (mêmes textures à chaque visite). */
function prng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function stone(g: Ctx, w: number, h: number, base: string, course: number, seed: number) {
  const r = prng(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 60; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '120,100,80'},${0.04 + r() * 0.05})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
  g.strokeStyle = 'rgba(110,95,75,0.10)'; g.lineWidth = 1;
  for (let y = 0, k = 0; y < h; y += course, k++) {
    g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke();
    for (let x = (k % 2) * course * 1.4; x < w; x += course * 2.8) { g.beginPath(); g.moveTo(x + 0.5, y); g.lineTo(x + 0.5, y + course); g.stroke(); }
  }
}
/** Fenêtre haute à la française : encadrement de pierre, appui, petits bois. (x, y) = coin haut gauche du vitrage. */
function window_(g: Ctx, x: number, y: number, ww: number, wh: number, opts: { rail?: boolean; shutters?: string; lit?: boolean; emissive?: boolean }) {
  if (opts.emissive) {
    if (opts.lit) {
      const gr = g.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, '#ffcf8a'); gr.addColorStop(1, '#ff9a4a');
      g.fillStyle = gr; g.fillRect(x + 2, y + 2, ww - 4, wh - 4);
      g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(x + ww / 2 - 1, y, 2, wh); g.fillRect(x, y + wh * 0.32, ww, 2);
    }
    return;
  }
  g.fillStyle = 'rgba(255,253,248,0.9)'; g.fillRect(x - 5, y - 6, ww + 10, wh + 8); // encadrement
  g.fillStyle = 'rgba(90,80,70,0.18)'; g.fillRect(x - 5, y + wh + 2, ww + 10, 2);
  const gr = g.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, '#3d4754'); gr.addColorStop(0.55, '#5c6774'); gr.addColorStop(1, '#4a5461');
  g.fillStyle = gr; g.fillRect(x, y, ww, wh);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + 3, y + 3, ww * 0.35, wh - 6); // reflet doux
  g.fillStyle = '#ece7de'; g.fillRect(x + ww / 2 - 1.5, y, 3, wh); g.fillRect(x, y + wh * 0.32, ww, 3);
  g.fillRect(x, y, ww, 2); g.fillRect(x, y, 2, wh); g.fillRect(x + ww - 2, y, 2, wh);
  g.fillStyle = '#fbf8f2'; g.fillRect(x - 7, y + wh, ww + 14, 5); // appui
  if (opts.rail) {
    g.strokeStyle = '#2e3136'; g.lineWidth = 1.5;
    const ry = y + wh - 18;
    g.beginPath(); g.moveTo(x - 2, ry); g.lineTo(x + ww + 2, ry); g.stroke();
    for (let k = 0; k <= 8; k++) { const bx = x + (ww * k) / 8; g.beginPath(); g.moveTo(bx, ry); g.lineTo(bx, y + wh); g.stroke(); }
  }
  if (opts.shutters) {
    for (const sx of [x - ww / 2 - 6, x + ww + 6]) {
      g.fillStyle = opts.shutters; g.fillRect(sx, y - 2, ww / 2, wh + 2);
      g.fillStyle = 'rgba(0,0,0,0.16)';
      for (let k = 4; k < wh; k += 5) g.fillRect(sx + 2, y + k, ww / 2 - 4, 1);
    }
  }
}

function makeMaterials(t: Three): (THREE_NS.MeshLambertMaterial | THREE_NS.MeshBasicMaterial)[] {
  const tex = (cv: HTMLCanvasElement, repeat = true) => {
    const x = new t.CanvasTexture(cv);
    x.colorSpace = t.SRGBColorSpace;
    x.wrapS = x.wrapT = repeat ? t.RepeatWrapping : t.ClampToEdgeWrapping;
    x.anisotropy = 4;
    return x;
  };
  // Étages : 4 travées × 2 étages (512 × 256 px ; une travée = 2,6 m, un étage = 3 m).
  const lit = [[0, 1], [2, 0], [3, 1], [1, 0]];
  const upper = (kind: 'plain' | 'shutters', emissive: boolean) => canvas(512, 256, (g, w, h) => {
    if (emissive) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } else stone(g, w, h, '#f8f4ed', 15, 7);
    for (let st = 0; st < 2; st++) {
      const floorY = h - st * 128; // bas de l'étage (canvas : y vers le bas)
      if (!emissive) { g.fillStyle = 'rgba(255,253,248,0.85)'; g.fillRect(0, floorY - 6, w, 5); g.fillStyle = 'rgba(90,80,70,0.16)'; g.fillRect(0, floorY - 1, w, 1); }
      for (let b = 0; b < 4; b++) {
        const on = lit.some(([lb, ls]) => lb === b && ls === st) && (b + st) % 3 !== 2;
        window_(g, b * 128 + 37, floorY - 34 - 76, 54, 76, { rail: st === 0, shutters: kind === 'shutters' ? (b % 2 ? '#8596a3' : '#8596a3') : undefined, lit: on, emissive });
      }
    }
  });
  const timber = (emissive: boolean) => canvas(512, 256, (g, w, h) => {
    if (emissive) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
    else { stone(g, w, h, '#f6f0e4', 64, 3); }
    const beam = '#6e4b37';
    for (let st = 0; st < 2; st++) {
      const floorY = h - st * 128, top = floorY - 128;
      for (let b = 0; b < 4; b++) {
        const x0 = b * 128, wx = x0 + 40, wy = floorY - 30 - 64;
        if (!emissive) {
          g.fillStyle = beam;
          g.fillRect(x0, top, 7, 128); g.fillRect(wx - 9, top, 6, 128); g.fillRect(wx + 51, top, 6, 128);
          g.fillRect(x0, floorY - 8, 128, 8); g.fillRect(x0, top, 128, 6); g.fillRect(x0, wy + 66, 128, 5);
          g.strokeStyle = beam; g.lineWidth = 6;
          g.beginPath(); g.moveTo(x0 + 7, wy + 66); g.lineTo(wx - 9, top + 6); g.stroke();
          g.beginPath(); g.moveTo(wx + 57, top + 6); g.lineTo(x0 + 128, wy + 66); g.stroke();
          g.beginPath(); g.moveTo(x0 + 7, floorY - 8); g.lineTo(wx - 9, wy + 71); g.stroke();
          g.beginPath(); g.moveTo(wx + 57, wy + 71); g.lineTo(x0 + 128, floorY - 8); g.stroke();
          g.fillStyle = '#323a45'; g.fillRect(wx, wy, 42, 62);
          g.fillStyle = beam; for (let k = 1; k < 3; k++) g.fillRect(wx, wy + (62 * k) / 3, 42, 2); g.fillRect(wx + 20, wy, 2, 62);
        } else if ((b + st) % 3 === 0) {
          g.fillStyle = '#ffb469'; g.fillRect(wx, wy, 42, 62);
        }
      }
    }
  });
  // Rez-de-chaussée : 4 travées × 3,6 m (512 × 128 px) ; porte cochère + 3 baies grillagées.
  const ground = (emissive: boolean) => canvas(512, 128, (g, w, h) => {
    if (emissive) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffae5e'; g.fillRect(2 * 128 + 37, 26, 54, 64); return; }
    stone(g, w, h, '#efe8dc', 16, 11);
    g.fillStyle = 'rgba(80,70,60,0.13)'; for (let y = 16; y < h - 12; y += 16) g.fillRect(0, y, w, 2); // bossages
    g.fillStyle = 'rgba(80,70,60,0.12)'; g.fillRect(0, h - 14, w, 14); // soubassement
    // porte
    const dx = 32, dw = 64, dt = 22;
    g.fillStyle = '#fbf8f2'; g.fillRect(dx - 6, dt - 6, dw + 12, h - dt + 6);
    g.fillStyle = '#3e3a33'; g.fillRect(dx, dt + 12, dw, h - dt - 12);
    g.fillStyle = '#2f3742'; g.fillRect(dx, dt, dw, 12);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(dx + dw / 2 - 1, dt + 12, 2, h - dt - 12);
    g.fillStyle = '#c9b48a'; g.fillRect(dx + dw / 2 + 5, dt + 58, 3, 3);
    for (let b = 1; b < 4; b++) {
      const x = b * 128 + 37;
      window_(g, x, 26, 54, 64, {});
      g.strokeStyle = '#2e3136'; g.lineWidth = 1.5;
      for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(x + (54 * k) / 6, 26); g.lineTo(x + (54 * k) / 6, 90); g.stroke(); }
    }
  });
  // Devanture (teintée par la couleur du commerce) : pilastres, bandeau d'enseigne, vitrine, porte.
  const shop = (emissive: boolean) => canvas(256, 128, (g, w, h) => {
    const sign = 22, base = 20;
    if (emissive) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, sign + 8, 0, h - base); gr.addColorStop(0, '#ffd59a'); gr.addColorStop(1, '#ff9440');
      g.fillStyle = gr; g.fillRect(16, sign + 10, 150, h - sign - base - 10); g.fillRect(180, sign + 10, 56, h - sign - 12);
      g.fillStyle = 'rgba(255,230,190,0.55)'; for (let k = 0; k < 7; k++) g.fillRect(70 + k * 16, 8, 10, 8);
      return;
    }
    g.fillStyle = '#f7f4ee'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d2c8'; g.fillRect(0, 0, w, sign); // bandeau
    g.fillStyle = '#fffdf8'; for (let k = 0; k < 7; k++) g.fillRect(70 + k * 16, 8, 10, 8); // lettres
    g.fillStyle = '#e9e4da'; g.fillRect(0, sign, 12, h); g.fillRect(w - 12, sign, 12, h);
    const gr = g.createLinearGradient(0, sign, 0, h); gr.addColorStop(0, '#3b322c'); gr.addColorStop(1, '#5a4a3d');
    g.fillStyle = gr; g.fillRect(16, sign + 10, 150, h - sign - base - 10); g.fillRect(180, sign + 10, 56, h - sign - 12);
    g.fillStyle = 'rgba(255,240,220,0.18)'; for (let k = 0; k < 3; k++) g.fillRect(22, sign + 30 + k * 18, 138, 3); // étagères
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(20, sign + 12, 40, h - sign - base - 14);
    g.fillStyle = '#c9a86a'; g.fillRect(186, 78, 3, 10);
  });
  // Brisis d'ardoise avec lucarnes (une travée sur deux), 512 × 128 px = 4 travées.
  const slope = (emissive: boolean) => canvas(512, 128, (g, w, h) => {
    if (emissive) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb469'; g.fillRect(2 * 128 + 50, 46, 28, 36); return; }
    const r = prng(5);
    g.fillStyle = '#7c8594'; g.fillRect(0, 0, w, h);
    for (let y = 0, k = 0; y < h; y += 7, k++) for (let x = (k % 2) * 6; x < w; x += 12) {
      const v = 118 + Math.floor(r() * 22); g.fillStyle = `rgb(${v - 4},${v + 4},${v + 18})`; g.fillRect(x, y, 11, 6);
    }
    for (const b of [0, 2]) {
      const x = b * 128 + 40;
      g.fillStyle = '#f4f0e8'; g.fillRect(x, 34, 48, 58);
      g.fillStyle = '#5e6674'; g.beginPath(); g.moveTo(x - 6, 36); g.lineTo(x + 24, 14); g.lineTo(x + 54, 36); g.fill();
      g.fillStyle = '#333b46'; g.fillRect(x + 10, 46, 28, 36);
      g.fillStyle = '#ece7de'; g.fillRect(x + 23, 46, 2, 36); g.fillRect(x + 10, 60, 28, 2);
    }
    g.fillStyle = '#e9e4da'; g.fillRect(0, h - 6, w, 6); // corniche
  });
  const top = canvas(128, 128, (g, w, h) => {
    const r = prng(9);
    g.fillStyle = '#8a929e'; g.fillRect(0, 0, w, h);
    for (let y = 0, k = 0; y < h; y += 6, k++) for (let x = (k % 2) * 5; x < w; x += 10) {
      const v = 130 + Math.floor(r() * 18); g.fillStyle = `rgb(${v},${v + 6},${v + 18})`; g.fillRect(x, y, 9, 5);
    }
  });
  const stripes = canvas(64, 4, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 32, 4); g.fillStyle = '#d9d2c6'; g.fillRect(32, 0, 32, 4); });
  // Chaussée : enrobé gris doux ; version « marquée » avec axe en tirets (u en travers, v = 6 m par motif).
  const asphalt = (marked: boolean) => canvas(128, 128, (g, w, h) => {
    const r = prng(marked ? 21 : 22);
    g.fillStyle = '#8b8e93'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) { const v = 120 + Math.floor(r() * 40); g.fillStyle = `rgba(${v},${v + 2},${v + 6},0.5)`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    if (marked) { g.fillStyle = '#f1efe9'; g.fillRect(w / 2 - 1.5, 0, 3, h / 2); g.fillStyle = 'rgba(241,239,233,0.85)'; g.fillRect(3, 0, 2, h); g.fillRect(w - 5, 0, 2, h); }
  });
  // Pavés du Vieux-Tours (128 px = 2 m) et dalles de trottoir (128 px = 3 m).
  const cobbles = canvas(128, 128, (g, w, h) => {
    const r = prng(31);
    g.fillStyle = '#8f857a'; g.fillRect(0, 0, w, h);
    for (let y = 0, k = 0; y < h; y += 8, k++) for (let x = (k % 2) * 5; x < w + 10; x += 10) {
      const v = 170 + Math.floor(r() * 34); g.fillStyle = `rgb(${v},${v - 8},${v - 20})`;
      g.beginPath(); g.roundRect(x - 4, y + 1, 9, 6.5, 2.5); g.fill();
    }
  });
  const paving = canvas(128, 128, (g, w, h) => {
    const r = prng(41);
    g.fillStyle = '#e6dfd2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { const v = 205 + Math.floor(r() * 35); g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.6)`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    g.fillStyle = 'rgba(120,105,85,0.22)';
    for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 1.5);
    for (let y = 0, k = 0; y < h; y += 32, k++) for (let x = (k % 2) * 21; x < w; x += 43) g.fillRect(x, y, 1.5, 32);
  });
  // Loire : eau vert-de-gris avec reflets (128 px = 24 m).
  const water = canvas(256, 256, (g, w, h) => {
    const r = prng(51);
    g.fillStyle = '#6e98a3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '235,245,245' : '60,95,110'},${0.08 + r() * 0.12})`; g.fillRect(r() * w, r() * h, 6 + r() * 18, 1.5); }
  });
  const glow = canvas(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,200,130,0.75)'); gr.addColorStop(0.45, 'rgba(255,180,100,0.25)'); gr.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  // Sol des cours (gravier et dalles claires, 128 px = 4 m) et pelouses (128 px = 5 m).
  const lotTex = canvas(128, 128, (g, w, h) => {
    const r = prng(61);
    g.fillStyle = '#d9d1c2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 185 + Math.floor(r() * 50); g.fillStyle = `rgba(${v},${v - 6},${v - 16},0.55)`; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
    g.fillStyle = 'rgba(120,105,85,0.10)'; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 1);
  });
  const grassTex = canvas(128, 128, (g, w, h) => {
    const r = prng(71);
    g.fillStyle = '#9dbb7c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { const v = r(); g.fillStyle = v < 0.5 ? 'rgba(120,160,90,0.5)' : 'rgba(190,210,150,0.45)'; g.fillRect(r() * w, r() * h, 1.5, 2.5); }
  });
  // créés en premier (identifiants plus petits) : three dessine d'abord ces matériaux à profondeur égale d'ordre
  const lotMat = new t.MeshLambertMaterial({ map: tex(lotTex), vertexColors: true, depthWrite: false });
  const grassMat = new t.MeshLambertMaterial({ map: tex(grassTex), vertexColors: true });
  const L = (map: HTMLCanvasElement | null, emi: HTMLCanvasElement | null, extra: Partial<THREE_NS.MeshLambertMaterialParameters> = {}) =>
    new t.MeshLambertMaterial({ map: map ? tex(map) : null, emissive: emi ? 0xffffff : 0x000000, emissiveMap: emi ? tex(emi) : null, vertexColors: true, ...extra });
  return [
    L(upper('plain', false), upper('plain', true)),
    L(upper('shutters', false), upper('shutters', true)),
    L(timber(false), timber(true)),
    L(ground(false), ground(true)),
    L(shop(false), shop(true)),
    L(slope(false), slope(true)),
    L(top, null),
    L(stripes, null, { side: t.DoubleSide }),
    L(null, null),
    L(asphalt(true), null),
    L(asphalt(false), null),
    L(cobbles, null),
    L(paving, null),
    L(water, null),
    new t.MeshLambertMaterial({ color: 0x4a4e55, emissive: 0xffc27a, emissiveIntensity: 0 }),
    new t.MeshBasicMaterial({ map: tex(glow, false), transparent: true, depthWrite: false, blending: t.AdditiveBlending, opacity: 0 }),
    lotMat,
    grassMat,
  ];
}
