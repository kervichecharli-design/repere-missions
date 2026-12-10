/**
 * « Petits bouts » : créatures inventées qui marchent dans les vraies rues, au zoom de rue.
 *
 * - Vrais modèles 3D légers (three.js, chargé à la demande) dessinés dans la carte via une couche personnalisée
 *   « 3d » : ils partagent le tampon de profondeur des bâtiments, donc un bâtiment les masque correctement.
 * - Trajets : rues piétonnes, chemins et petites rues lus dans les tuiles vectorielles (OpenStreetMap) autour
 *   du lieu regardé. Aucune donnée de trottoir ni de passage piéton dans cette source : on marche le long de
 *   la ligne de la rue, légèrement décalé vers un bord.
 * - Marche procédurale sans glisse : pied d'appui fixe au sol (vitesse du corps = longueur de pas × cadence),
 *   pied libre qui se lève, corps qui rebondit et se balance ; virages progressifs, ralentis, pauses, petit bond rare.
 */
import * as maplibregl from 'maplibre-gl';
import type * as THREE_NS from 'three';

type Three = typeof THREE_NS;
type V2 = { x: number; z: number }; // mètres : x vers l'est, z vers le sud

/** Zoom à partir duquel les créatures apparaissent (fondu sur 0,6 niveau). */
export const CRITTER_MIN_ZOOM = 17.2;
/** Hauteur d'une créature (m) : plus petite qu'une porte (≈ 2,1 m) ou qu'une voiture, assez grande pour être vue. */
const HEIGHT = 1.6;

interface Variant { id: string; color: number; shape: 'ball' | 'drop' | 'cloud' | 'low' | 'mochi' | 'tuft' }
/** Planche validée : framboise, goutte bleue, nuage crème, forme verte basse, double mochi pêche, rond lavande à mèche. */
const VARIANTS: Variant[] = [
  { id: 'framboise', color: 0xe98a92, shape: 'ball' },
  { id: 'goutte', color: 0x9cc7ea, shape: 'drop' },
  { id: 'nuage', color: 0xf3e7c4, shape: 'cloud' },
  { id: 'mousse', color: 0xa9d58c, shape: 'low' },
  { id: 'mochi', color: 0xf5b98a, shape: 'mochi' },
  { id: 'lavande', color: 0xc6b2e6, shape: 'tuft' },
];

interface Critter {
  v: Variant;
  root: THREE_NS.Group; // position au sol + orientation
  body: THREE_NS.Group; // rebond, balancement
  feet: THREE_NS.Mesh[];
  shadow: THREE_NS.Mesh;
  path: V2[]; cum: number[]; len: number;
  s: number; dir: 1 | -1;
  speed: number; cruise: number; stride: number; phase: number;
  heading: number;
  side: number; src?: V2[]; pause: number; nextPause: number; hop: number; nextHop: number;
  turning: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const angDiff = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/** Matière mate « feutrine » : Lambert, pas de reflet. */
function felt(T: Three, color: number) {
  return new T.MeshLambertMaterial({ color, transparent: true, opacity: 1 });
}

function build(T: Three, v: Variant): Critter {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const mat = felt(T, v.color);
  const add = (geo: THREE_NS.BufferGeometry, m: THREE_NS.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const mesh = new T.Mesh(geo, m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); body.add(mesh); return mesh;
  };
  const sphere = new T.SphereGeometry(1, 20, 14);
  // Silhouettes (unité ≈ 1 m avant mise à l'échelle). Le corps repose sur des pieds de 0,1.
  let top = 1; let faceZ = 0.42; let eyeY = 0.5;
  switch (v.shape) {
    case 'ball': add(sphere, mat, 0, 0.5, 0, 0.44, 0.42, 0.42); top = 0.92; eyeY = 0.56; faceZ = 0.4; break;
    case 'drop': {
      add(sphere, mat, 0, 0.42, 0, 0.42, 0.36, 0.4);
      const cone = new T.ConeGeometry(0.3, 0.5, 20); const c = new T.Mesh(cone, mat); c.position.set(0, 0.86, -0.04); c.rotation.x = -0.25; body.add(c);
      top = 1.08; eyeY = 0.46; faceZ = 0.38; break;
    }
    case 'cloud':
      add(sphere, mat, 0, 0.42, 0, 0.42, 0.33, 0.38);
      add(sphere, mat, -0.22, 0.62, -0.02, 0.24, 0.22, 0.24); add(sphere, mat, 0.2, 0.64, 0, 0.26, 0.24, 0.26); add(sphere, mat, 0, 0.74, -0.06, 0.24, 0.2, 0.22);
      top = 0.95; eyeY = 0.5; faceZ = 0.36; break;
    case 'low': add(sphere, mat, 0, 0.36, 0, 0.52, 0.28, 0.4); top = 0.64; eyeY = 0.44; faceZ = 0.36; break;
    case 'mochi':
      add(sphere, mat, -0.17, 0.42, 0, 0.32, 0.32, 0.34); add(sphere, mat, 0.17, 0.42, 0, 0.32, 0.32, 0.34);
      top = 0.74; eyeY = 0.5; faceZ = 0.32; break;
    case 'tuft': {
      add(sphere, mat, 0, 0.48, 0, 0.42, 0.4, 0.4);
      const t = new T.Mesh(new T.ConeGeometry(0.1, 0.24, 12), mat); t.position.set(0.04, 0.95, 0); t.rotation.z = -0.5; body.add(t);
      top = 1.05; eyeY = 0.55; faceZ = 0.39; break;
    }
  }
  // Visage : yeux encre avec reflet, joues roses, petit sourire.
  const ink = new T.MeshBasicMaterial({ color: 0x2a1f22, transparent: true });
  const shine = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true });
  const blush = new T.MeshBasicMaterial({ color: 0xf29aa0, transparent: true, opacity: 0.75 });
  for (const sx of [-1, 1]) {
    add(sphere, ink, sx * 0.12, eyeY, faceZ, 0.055, 0.065, 0.04);
    add(sphere, shine, sx * 0.12 + 0.015, eyeY + 0.025, faceZ + 0.035, 0.016, 0.016, 0.01);
    add(sphere, blush, sx * 0.23, eyeY - 0.08, faceZ - 0.06, 0.06, 0.035, 0.02);
  }
  const smile = new T.Mesh(new T.TorusGeometry(0.035, 0.009, 6, 12, Math.PI), ink);
  smile.position.set(0, eyeY - 0.08, faceZ + 0.01); smile.rotation.z = Math.PI; body.add(smile);
  // Deux mini-pattes (hors du groupe « body » : elles restent au sol).
  const feet: THREE_NS.Mesh[] = [];
  const footMat = felt(T, new T.Color(v.color).multiplyScalar(0.82).getHex());
  for (const sx of [-1, 1]) {
    const f = new T.Mesh(sphere, footMat); f.scale.set(0.12, 0.075, 0.15); f.position.set(sx * 0.2, 0.075, 0); root.add(f); feet.push(f);
  }
  // Ombre de contact légère.
  const shadow = new T.Mesh(new T.CircleGeometry(0.42, 24), new T.MeshBasicMaterial({ color: 0x1b1a24, transparent: true, opacity: 0.22, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; root.add(shadow);
  const k = HEIGHT / top; root.scale.setScalar(k);
  const cruise = rand(0.55, 0.85); // m/s : petits pas tranquilles, vitesses différentes
  return {
    v, root, body, feet, shadow, path: [], cum: [], len: 0, s: 0, dir: 1, speed: 0, cruise,
    stride: rand(0.16, 0.2) * k, phase: Math.random() * Math.PI * 2, heading: 0,
    side: 0, pause: rand(0, 1.5), nextPause: rand(5, 12), hop: -1, nextHop: rand(14, 30), turning: false,
  };
}

/** Place la créature sur son trajet, près du point le plus proche du centre de la vue (± quelques mètres). */
function setPath(c: Critter, path: V2[], jitter = 0, focus: V2 = { x: 0, z: 0 }, startAt?: number, dir?: 1 | -1) {
  c.path = path; c.cum = [0];
  for (let i = 1; i < path.length; i++) c.cum.push(c.cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  c.len = c.cum[c.cum.length - 1];
  let best = 0, bd = Infinity;
  for (let s = 0; s <= c.len; s += 1) { const p = at(c, s); const d = Math.hypot(p.x - focus.x, p.z - focus.z); if (d < bd) { bd = d; best = s; } }
  c.s = Math.max(0, Math.min(c.len, (startAt ?? best) + jitter));
  if (dir) { c.dir = dir; return; } // on garde l'orientation : le virage se fait en marchant
  c.dir = Math.random() < 0.5 ? 1 : -1;
  const p = at(c, c.s), q = at(c, c.s + c.dir * 0.5);
  c.heading = Math.atan2(q.x - p.x, q.z - p.z);
}
function at(c: Critter, s: number): V2 {
  s = Math.max(0, Math.min(c.len, s));
  let i = 1; while (i < c.cum.length - 1 && c.cum[i] < s) i++;
  const a = c.path[i - 1], b = c.path[i], seg = c.cum[i] - c.cum[i - 1] || 1, t = (s - c.cum[i - 1]) / seg;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

/** Une étape d'animation (dt en secondes). */
/** Au bout d'une rue : enchaîne sur une rue voisine qui part de ce carrefour (≤ 3,5 m), sinon demi-tour. */
function junction(c: Critter, pool: V2[][]): boolean {
  const p = at(c, c.s);
  const opts: V2[][] = [];
  for (const l of pool) {
    if (l === c.path || l === c.src) continue;
    const a = l[0], b = l[l.length - 1];
    if (Math.hypot(a.x - p.x, a.z - p.z) < 3.5) opts.push(l);
    else if (Math.hypot(b.x - p.x, b.z - p.z) < 3.5) opts.push([...l].reverse());
  }
  if (!opts.length || Math.random() < 0.2) return false;
  const next = opts[Math.floor(Math.random() * opts.length)];
  const src = pool.find((l) => l === next || (l[0] === next[next.length - 1] && l[l.length - 1] === next[0]));
  setPath(c, [{ x: p.x, z: p.z }, ...next], 0, undefined, 0, 1);
  c.src = src;
  return true;
}

function step(c: Critter, dt: number, others: Critter[], still: boolean, pool: V2[][] = []) {
  const p = at(c, c.s);
  const ahead = at(c, c.s + c.dir * 1.2);
  const far = at(c, c.s + c.dir * 3);
  const want = Math.atan2(ahead.x - p.x, ahead.z - p.z);
  const turnAhead = Math.abs(angDiff(Math.atan2(ahead.x - p.x, ahead.z - p.z), Math.atan2(far.x - ahead.x, far.z - ahead.z)));
  const d = angDiff(c.heading, want);
  // Fin de trajet : on ralentit, on s'arrête, on fait demi-tour sur place.
  const left = c.dir > 0 ? c.len - c.s : c.s;
  if (left < 0.05 && !c.turning && !still && junction(c, pool)) return step(c, dt, others, still);
  if (left < 0.05 && !c.turning) { c.turning = true; c.dir = (c.dir * -1) as 1 | -1; c.pause = rand(0.6, 1.6); }
  // Ne pas se cogner : chacun s'écarte sur sa droite quand un autre approche (on se croise comme des piétons),
  // et on attend derrière celui qui va dans le même sens, ou qui est arrêté, s'il est juste devant.
  let near = false, blocked = false;
  for (const o of others) {
    if (o === c || !o.root.visible) continue;
    const dx = o.root.position.x - c.root.position.x, dz = o.root.position.z - c.root.position.z, dd = Math.hypot(dx, dz);
    if (dd < 2.6) near = true;
    const front = Math.cos(Math.atan2(dx, dz) - c.heading);
    const sameWay = Math.cos(o.heading - c.heading) > 0 || o.speed < 0.1;
    if (dd < 1.5 && front > 0.55 && sameWay) blocked = true;
  }
  c.side += ((near ? 0.8 : 0) - c.side) * Math.min(1, dt * 1.6);
  let target = c.cruise;
  if (still || c.pause > 0 || blocked) target = 0;
  else if (near) target *= 0.75; // on ralentit en croisant
  else {
    if (Math.abs(d) > 0.6) target = 0.08; // virage serré : on tourne presque sur place
    target *= 1 - Math.min(0.6, turnAhead / 2); // ralenti avant un virage
    target *= Math.min(1, left / 1.5 + 0.25); // ralenti avant l'arrêt
  }
  c.speed += (target - c.speed) * Math.min(1, dt * 3);
  if (c.pause > 0) { c.pause -= dt; if (c.pause <= 0) c.turning = false; }
  if (!still) {
    c.nextPause -= dt;
    if (c.nextPause <= 0) { c.pause = rand(1, 2.8); c.nextPause = rand(7, 16); }
    c.nextHop -= dt;
    if (c.nextHop <= 0 && c.speed > 0.3) { c.hop = 0; c.nextHop = rand(18, 40); }
  }
  // Orientation progressive (≤ 2,6 rad/s), y compris pendant le demi-tour.
  c.heading += Math.sign(d) * Math.min(Math.abs(d), dt * 2.6);
  c.s += c.dir * c.speed * dt;
  c.s = Math.max(0, Math.min(c.len, c.s));
  const pos = at(c, c.s), nx = at(c, c.s + c.dir * 0.6);
  const tl = Math.hypot(nx.x - pos.x, nx.z - pos.z) || 1;
  // décalage latéral (droite du sens de marche) quand on croise quelqu'un
  c.root.position.set(pos.x - ((nx.z - pos.z) / tl) * c.side, 0, pos.z + ((nx.x - pos.x) / tl) * c.side);
  c.root.rotation.y = c.heading;
  // Cadence liée à la vitesse : pas de glisse (pied d'appui immobile au sol).
  const turningInPlace = c.speed < 0.12 && Math.abs(d) > 0.15 && !still;
  const effSpeed = Math.max(c.speed, turningInPlace ? 0.25 : 0);
  const k = c.root.scale.x;
  const L = c.stride / k; // longueur d'un pas, en unités du modèle
  const omega = (Math.PI * effSpeed) / (L * k); // rad/s
  c.phase += omega * dt;
  const amt = Math.min(1, effSpeed / 0.25); // amplitude des pas (0 à l'arrêt)
  c.feet.forEach((f, i) => {
    const th = ((c.phase + i * Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    let z: number; let y = 0;
    if (th < Math.PI) z = L / 2 - L * (th / Math.PI); // appui : recule linéairement = vitesse du corps
    else { const u = (th - Math.PI) / Math.PI; z = -L / 2 + L * (u * u * (3 - 2 * u)); y = 0.09 * Math.sin(u * Math.PI); }
    f.position.z = z * amt; f.position.y = 0.075 + y * amt;
  });
  // Corps : petit rebond à chaque pas, balancement latéral, léger écrasement.
  const bob = Math.abs(Math.sin(c.phase)) * 0.05 * amt;
  let hopY = 0;
  if (c.hop >= 0) { c.hop += dt / 0.45; hopY = c.hop < 1 ? Math.sin(c.hop * Math.PI) * 0.22 : 0; if (c.hop >= 1) c.hop = -1; }
  c.body.position.y = bob + hopY;
  c.body.rotation.z = Math.sin(c.phase) * 0.09 * amt;
  c.body.rotation.x = 0.05 * amt; // penché vers l'avant en marchant
  const squash = 1 - Math.abs(Math.cos(c.phase)) * 0.03 * amt;
  c.body.scale.set(1 / squash, squash, 1 / squash);
  (c.shadow.material as THREE_NS.MeshBasicMaterial).opacity = 0.22 * (1 - hopY * 1.5) * fadeOf(c);
}
const fadeOf = (c: Critter) => (c.root.userData.fade as number) ?? 1;

/** Classes de lignes où l'on peut marcher, de la plus agréable à la moins (rue piétonne d'abord). */
const WALK = ['pedestrian', 'footway', 'path', 'living_street', 'minor', 'service'];

/** Lignes praticables autour d'un point (coordonnées locales en mètres), lues dans les tuiles chargées. */
export function walkableLines(map: maplibregl.Map, origin: maplibregl.MercatorCoordinate, radius = 140): { line: V2[]; rank: number }[] {
  const m = origin.meterInMercatorCoordinateUnits();
  const out: { line: V2[]; rank: number; key: string }[] = [];
  const seen = new Set<string>();
  const toLocal = ([lng, lat]: number[]): V2 => {
    const mc = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
    return { x: (mc.x - origin.x) / m, z: (mc.y - origin.y) / m };
  };
  // Emprises des bâtiments proches : un trajet ne traverse jamais un mur (certaines rues passent sous un îlot fusionné).
  const blds: { rings: V2[][]; x0: number; x1: number; z0: number; z1: number }[] = [];
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'building' })) {
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      const rings = (poly as number[][][]).map((r) => r.map(toLocal));
      const xs = rings[0].map((p) => p.x), zs = rings[0].map((p) => p.z);
      const b = { rings, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      if (b.x1 < -radius - 60 || b.x0 > radius + 60 || b.z1 < -radius - 60 || b.z0 > radius + 60) continue;
      blds.push(b);
    }
  }
  const inside = (p: V2) => blds.some((b) => {
    if (p.x < b.x0 - 0.3 || p.x > b.x1 + 0.3 || p.z < b.z0 - 0.3 || p.z > b.z1 + 0.3) return false;
    let c = false;
    for (const r of b.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i].z > p.z) !== (r[j].z > p.z) && p.x < ((r[j].x - r[i].x) * (p.z - r[i].z)) / (r[j].z - r[i].z) + r[i].x) c = !c;
    }
    return c;
  });
  /** Coupe une ligne là où elle entre dans un bâtiment (échantillonnage tous les 0,8 m). */
  const clip = (line: V2[]): V2[][] => {
    const parts: V2[][] = []; let cur: V2[] = [];
    const flush = () => { if (cur.length > 1) parts.push(cur); cur = []; };
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.8));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
        if (inside(p)) flush(); else cur.push(p);
      }
    }
    flush();
    return parts;
  };
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'transportation' })) {
    const pr = f.properties as Record<string, string>;
    if (pr.brunnel === 'tunnel' || pr.brunnel === 'bridge') continue; // ni sous terre, ni au-dessus de la Loire
    const cls = pr.subclass === 'pedestrian' || pr.subclass === 'footway' ? pr.subclass : pr.class;
    const rank = WALK.indexOf(cls);
    if (rank < 0) continue;
    const g = f.geometry;
    const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const coords of parts) {
      const line = (coords as [number, number][]).map(([lng, lat]) => {
        const mc = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
        return { x: (mc.x - origin.x) / m, z: (mc.y - origin.y) / m };
      });
      if (line.length < 2) continue;
      const key = line.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(';');
      if (seen.has(key)) continue;
      seen.add(key);
      const near = line.some((p) => Math.hypot(p.x, p.z) < radius);
      let len = 0; for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
      if (!near || len <= 18) continue;
      for (const part of clip(offset(line, rank >= 4 ? 1.6 : rank === 3 ? 1 : 0.4))) {
        let pl = 0; for (let i = 1; i < part.length; i++) pl += Math.hypot(part[i].x - part[i - 1].x, part[i].z - part[i - 1].z);
        if (pl > 10) out.push({ line: part, rank, key });
      }
    }
  }
  // Rues piétonnes d'abord, puis les plus proches du centre.
  const dist = (l: V2[]) => Math.min(...l.map((p) => Math.hypot(p.x, p.z)));
  return out.sort((a, b) => a.rank - b.rank || dist(a.line) - dist(b.line));
}

const near = (l: V2[], f: V2) => Math.min(...l.map((p) => Math.hypot(p.x - f.x, p.z - f.z)));

/** Décale une ligne vers un de ses bords (côté « trottoir »), sans dépasser la moitié d'une rue étroite. */
function offset(line: V2[], d: number): V2[] {
  if (d === 0) return line;
  const side = Math.random() < 0.5 ? 1 : -1;
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
    return { x: p.x + (side * d * -dz) / n, z: p.z + (side * d * dx) / n };
  });
}

export interface CritterLayer extends maplibregl.CustomLayerInterface {
  /** Créatures et trajets actuels (pour les tests). */
  debug(): { id: string; lng: number; lat: number; heading: number; speed: number; visible: boolean; pathLen: number }[];
  setStill(v: boolean): void;
  setNight(t: number): void;
}

/** Couche des créatures. three.js n'est chargé qu'à la première approche du zoom de rue. */
export function createCritterLayer(map: maplibregl.Map, opts: { count?: number; still?: boolean; suppress?: () => boolean } = {}): CritterLayer {
  let T: Three | null = null;
  let loading = false;
  let renderer: THREE_NS.WebGLRenderer | null = null;
  let scene: THREE_NS.Scene | null = null;
  let camera: THREE_NS.Camera | null = null;
  let hemi: THREE_NS.HemisphereLight | null = null;
  let sun: THREE_NS.DirectionalLight | null = null;
  let critters: Critter[] = [];
  let pool: V2[][] = [];
  let retry = false, lastTry = 0;
  let origin: maplibregl.MercatorCoordinate | null = null;
  let last = 0;
  let still = !!opts.still;
  let night = 0;
  const count = opts.count ?? 5;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;

  const fadeFor = (z: number) => Math.max(0, Math.min(1, (z - CRITTER_MIN_ZOOM) / 0.6));

  function placeAround(center: maplibregl.LngLat) {
    if (!T || !scene) return false;
    const o = maplibregl.MercatorCoordinate.fromLngLat(center);
    const m = o.meterInMercatorCoordinateUnits();
    // Point d'intérêt à l'écran : un peu au-dessus du centre (la fiche occupe le bas sur téléphone).
    const cv = map.getCanvas();
    const fl = map.unproject([cv.clientWidth / 2, cv.clientHeight * 0.38]);
    const fm = maplibregl.MercatorCoordinate.fromLngLat(fl);
    const focus = { x: (fm.x - o.x) / m, z: (fm.y - o.y) / m };
    const lines = walkableLines(map, o).sort((a, b) => near(a.line, focus) - near(b.line, focus) || a.rank - b.rank);
    if (!lines.length) return false;
    origin = o;
    pool = lines.map((l) => l.line);
    critters.forEach((c) => scene!.remove(c.root));
    critters = [];
    // Points de départ visibles : dans la partie haute de l'écran (la fiche occupe le bas), hors bâtiments.
    const W = cv.clientWidth, H = cv.clientHeight;
    const toLL = (p: V2) => new maplibregl.MercatorCoordinate(o.x + p.x * m, o.y + p.z * m, 0).toLngLat();
    const spots: { line: V2[]; s: number; d: number }[] = [];
    for (const { line } of lines.slice(0, 30)) {
      let acc = 0;
      for (let i = 1; i < line.length; i++) {
        const seg = Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
        for (let t = 0; t < seg; t += 3) {
          const p = { x: line[i - 1].x + ((line[i].x - line[i - 1].x) * t) / seg, z: line[i - 1].z + ((line[i].z - line[i - 1].z) * t) / seg };
          const sp = map.project(toLL(p));
          if (sp.x < 24 || sp.x > W - 24 || sp.y < H * 0.18 || sp.y > H * 0.6) continue;
          if (map.queryRenderedFeatures([sp.x, sp.y], { layers: ['building-3d'] }).length) continue; // caché par un bâtiment
          spots.push({ line, s: acc + t, d: Math.hypot(p.x - focus.x, p.z - focus.z) });
        }
        acc += seg;
      }
    }
    spots.sort((a, b) => a.d - b.d);
    const used: { line: V2[]; s: number }[] = [];
    for (let i = 0; i < count; i++) {
      const c = build(T, VARIANTS[i % VARIANTS.length]);
      // Un départ visible par créature, espacé d'au moins 6 m des autres ; sinon le plus proche du centre.
      const spot = spots.find((sp) => !used.some((u) => u.line === sp.line && Math.abs(u.s - sp.s) < 6));
      if (spot) { used.push(spot); setPath(c, spot.line, 0, focus, spot.s); }
      else setPath(c, lines[i % lines.length].line, rand(-5, 5), focus);
      scene.add(c.root);
      critters.push(c);
    }
    // Tuiles pas encore toutes là (arrivée d'un saut ou d'un vol) : on réessaiera pour avoir des départs visibles.
    retry = used.length < count && !map.areTilesLoaded();
    lastTry = performance.now();
    return true;
  }

  function ensure() {
    if (T || loading) return;
    loading = true;
    import('three').then((mod) => {
      T = mod as unknown as Three;
      if (!gl) return;
      renderer = new T.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
      renderer.autoClear = false;
      scene = new T.Scene();
      camera = new T.Camera();
      hemi = new T.HemisphereLight(0xfffaf0, 0xb8b0a0, 1.9);
      sun = new T.DirectionalLight(0xffffff, 1.1); sun.position.set(-0.6, 1, 0.8);
      scene.add(hemi, sun);
      map.triggerRepaint();
    });
  }

  const layer: CritterLayer = {
    id: 'critters',
    type: 'custom',
    renderingMode: '3d',
    onAdd(_m, g) { gl = g; if (map.getZoom() >= CRITTER_MIN_ZOOM - 1) ensure(); },
    onRemove() { critters = []; renderer = null; },
    render(_g, args) {
      const z = map.getZoom();
      if (z < CRITTER_MIN_ZOOM - 1) { last = 0; return; }
      if (opts.suppress?.()) { last = 0; return; } // un décor animé (café de la démo) a ses propres personnages
      ensure();
      if (!T || !renderer || !scene || !camera) return;
      const fade = fadeFor(z);
      if (fade <= 0) { last = 0; return; }
      const c = map.getCenter();
      // Nouvelle scène quand on regarde ailleurs (≥ 160 m) ou s'il n'y en a pas encore.
      if (!origin || Math.hypot((maplibregl.MercatorCoordinate.fromLngLat(c).x - origin.x) / origin.meterInMercatorCoordinateUnits(),
        (maplibregl.MercatorCoordinate.fromLngLat(c).y - origin.y) / origin.meterInMercatorCoordinateUnits()) > 160) {
        if (!placeAround(c)) return;
      } else if (retry && performance.now() - lastTry > 700) placeAround(c);
      const now = performance.now();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; // retour d'arrière-plan : pas de saut
      last = now;
      for (const k of critters) {
        step(k, dt, critters, still, pool);
        k.root.userData.fade = fade;
        k.root.traverse((o) => {
          const mm = (o as THREE_NS.Mesh).material as THREE_NS.Material & { opacity: number; userData: { base?: number } } | undefined;
          if (!mm || o === k.shadow) return;
          if (mm.userData.base === undefined) mm.userData.base = mm.opacity;
          mm.opacity = mm.userData.base * fade;
        });
      }
      if (hemi && sun) { hemi.intensity = 1.9 - night * 1.1; sun.intensity = 1.1 - night * 0.8; hemi.color.setHex(night > 0.5 ? 0xb9c6e6 : 0xfffaf0); }
      const s = origin!.meterInMercatorCoordinateUnits();
      const l = new T.Matrix4().makeTranslation(origin!.x, origin!.y, 0)
        .scale(new T.Vector3(s, -s, s)) // comme l'exemple MapLibre + three.js : le sud de la carte = +z local
        .multiply(new T.Matrix4().makeRotationX(Math.PI / 2)); // y local = vers le haut, z local = vers le sud
      camera.projectionMatrix = new T.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(l);
      renderer.resetState();
      renderer.render(scene, camera);
      if (!still || fade < 1) map.triggerRepaint(); // animation continue uniquement au zoom de rue
    },
    debug() {
      if (!origin) return [];
      const s = origin.meterInMercatorCoordinateUnits();
      return critters.map((k) => {
        const ll = new maplibregl.MercatorCoordinate(origin!.x + k.root.position.x * s, origin!.y + k.root.position.z * s, 0).toLngLat();
        return { id: k.v.id, lng: ll.lng, lat: ll.lat, heading: k.heading, speed: k.speed, visible: fadeFor(map.getZoom()) > 0, pathLen: k.len };
      });
    },
    setStill(v) { still = v; map.triggerRepaint(); },
    setNight(t) { night = t; },
  };
  return layer;
}
