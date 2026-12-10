import * as maplibregl from 'maplibre-gl';
import type * as THREE_NS from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SunCalc from 'suncalc';
import { lightNow } from './sun';

/**
 * Coin de rue en maquette : « Au Temps des Rois », 3 place Plumereau, Tours.
 * Décor et personnages modélisés dans Blender (blender/cafe.py, blender/petits_bouts.py),
 * exportés en GLB (public/scene/) et dessinés dans MapLibre par une couche three.js qui partage
 * le tampon de profondeur de la carte.
 *
 * Origine du décor = seuil de la porte. Point OSM du bar (P) + décalage relevé sur l'emprise du bâtiment.
 * L'emplacement exact de la porte n'est pas connu : ajuster DOOR_OFFSET_M si besoin (mètres est, nord).
 */
const P_OSM = { lng: 0.681882, lat: 47.394627 };
const DOOR_OFFSET_M = { e: 1.48, n: -1.42 };
const mPerDegLat = 111320;
const mPerDegLng = mPerDegLat * Math.cos((P_OSM.lat * Math.PI) / 180);
/** Origine du décor (point de l'emprise OSM au droit de la porte). */
export const SCENE_ORIGIN = { lng: P_OSM.lng + DOOR_OFFSET_M.e / mPerDegLng, lat: P_OSM.lat + DOOR_OFFSET_M.n / mPerDegLat };
/** Murs du décor avancés de 0,45 m devant l'emprise (les bâtiments génériques de 5 m restent derrière). */
const WALLOFF = 0.45;
const SHIFT = WALLOFF - 0.06;
const ROT0 = (8.6 * Math.PI) / 180;
export const CAFE = {
  name: 'Au Temps des Rois',
  /** Seuil de la porte : pointe du repère. */
  lng: SCENE_ORIGIN.lng + (Math.sin(ROT0) * (WALLOFF + 0.1)) / mPerDegLng,
  lat: SCENE_ORIGIN.lat - (Math.cos(ROT0) * (WALLOFF + 0.1)) / mPerDegLat,
  /** Cadrage d'arrivée : au-dessus du trottoir, angle bas, façade et rue lisibles. */
  view: { zoom: 21.5, pitch: 63, bearing: 15 },
};
/** Façade : axe le long (vers l'est) tourné de 8,6° vers le nord ; normale vers la place. */
const ROT = ROT0;
const U = { x: Math.cos(ROT), z: -Math.sin(ROT) }; // le long de la façade (local three : x = est, z = sud)
const N = { x: Math.sin(ROT), z: Math.cos(ROT) };  // vers la place
const SIDEWALK = 0.12; // hauteur du trottoir
/** Point en repère façade (along depuis la porte, out depuis la ligne d'emprise) → local (x, z). */
const F = (along: number, out: number) => ({ x: U.x * along + N.x * (out + SHIFT), z: U.z * along + N.z * (out + SHIFT) });

const V_NOMINAL = 0.367; // m/s, vitesse du clip « walk » (voir blender/petits_bouts.py)
const NEAR_M = 1400;      // chargement quand la carte approche du lieu
const MIN_ZOOM = 16.4;    // en dessous, le décor n'est pas dessiné (vue urbaine)

type Three = typeof import('three');

interface Walker {
  name: string;
  root: THREE_NS.Object3D;
  shadow: THREE_NS.Mesh;
  rig: THREE_NS.Object3D | null;
  mixer: THREE_NS.AnimationMixer;
  walk: THREE_NS.AnimationAction; idle: THREE_NS.AnimationAction; stop: THREE_NS.AnimationAction; hop: THREE_NS.AnimationAction;
  curve: THREE_NS.CatmullRomCurve3; len: number;
  s: number; dir: 1 | -1; v: number; cruise: number; heading: number;
  wait: number; state: 'walk' | 'idle'; faceAtEnd: [number | null, number | null];
  midStop: number | null; midDone: boolean; hopNext: boolean;
}

export interface CafeSceneLayer extends maplibregl.CustomLayerInterface {
  /** Commence le chargement (au toucher de la mission), sans attendre l'approche. */
  prefetch(): Promise<void>;
  ready(): boolean;
  /** Vrai quand le décor est à l'écran (sert à couper les petits bouts génériques autour). */
  active(): boolean;
  setStill(v: boolean): void;
  setNight(t: number): void;
  debug(): unknown;
  /** Scène three.js (tests). */
  scene3d(): THREE_NS.Scene | null;
  /** Tests : chaque image avance de dt secondes (null = temps réel). */
  setManualClock(dt: number | null): void;
}

export function createCafeSceneLayer(map: maplibregl.Map, opts: { still?: boolean; base?: string } = {}): CafeSceneLayer {
  const base = opts.base ?? '/';
  let T: Three | null = null;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  let renderer: THREE_NS.WebGLRenderer | null = null;
  let scene: THREE_NS.Scene | null = null;
  let camera: THREE_NS.Camera | null = null;
  let sun: THREE_NS.DirectionalLight | null = null;
  let hemi: THREE_NS.HemisphereLight | null = null;
  let decor: THREE_NS.Object3D | null = null;
  let walkers: Walker[] = [];
  let loading: Promise<void> | null = null;
  let loadedAt = 0;
  let last = 0;
  let still = !!opts.still;
  let night = 0;
  let isActive = false;
  let manualDt: number | null = null; // horloge pas à pas (vidéos de contrôle image par image)
  let started = false; // les personnages attendent l'arrivée au zoom de rue avant de partir
  const origin = maplibregl.MercatorCoordinate.fromLngLat([SCENE_ORIGIN.lng, SCENE_ORIGIN.lat]);
  const glowMats: { m: THREE_NS.MeshStandardMaterial; base: number }[] = [];
  const allMats: THREE_NS.Material[] = [];

  const distM = () => {
    const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
    return Math.hypot(c.x - origin.x, c.y - origin.y) / origin.meterInMercatorCoordinateUnits();
  };

  function softDisc(): THREE_NS.Texture {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    r.addColorStop(0, 'rgba(40,30,30,0.55)'); r.addColorStop(0.6, 'rgba(40,30,30,0.22)'); r.addColorStop(1, 'rgba(40,30,30,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new T!.CanvasTexture(cv); t.colorSpace = T!.SRGBColorSpace; return t;
  }

  function load(): Promise<void> {
    if (loading) return loading;
    loading = (async () => {
      const [three, { GLTFLoader }] = await Promise.all([import('three'), import('three/examples/jsm/loaders/GLTFLoader.js')]);
      T = three as unknown as Three;
      const loader = new GLTFLoader();
      const [cafe, bouts] = await Promise.all([
        loader.loadAsync(`${base}scene/cafe.glb`),
        loader.loadAsync(`${base}scene/petits-bouts.glb`),
      ]) as [GLTF, GLTF];
      build(cafe, bouts);
      loadedAt = performance.now();
      map.triggerRepaint();
    })();
    loading.catch(() => { loading = null; });
    return loading;
  }

  function build(cafe: GLTF, bouts: GLTF) {
    const t = T!;
    scene = new t.Scene();
    camera = new t.Camera();
    hemi = new t.HemisphereLight(0xf3f1ff, 0xb7a58c, 1.0);
    sun = new t.DirectionalLight(0xffe2b8, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE_NS.OrthographicCamera;
    sc.left = -17; sc.right = 17; sc.top = 17; sc.bottom = -17; sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
    scene.add(hemi, sun, sun.target);
    decor = cafe.scene;
    decor.traverse((o) => {
      const m = o as THREE_NS.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const mat = m.material as THREE_NS.MeshStandardMaterial;
      allMats.push(mat);
      if (mat.emissiveIntensity !== undefined && mat.emissive && mat.emissive.getHex() !== 0) glowMats.push({ m: mat, base: mat.emissiveIntensity });
    });
    scene.add(decor);
    // Ombres portées sur le sol de la place (le sol vient de la carte) : capteur d'ombres transparent.
    const catcher = new t.Mesh(new t.PlaneGeometry(44, 44), new t.ShadowMaterial({ opacity: 0.2, depthWrite: false }));
    catcher.rotation.x = -Math.PI / 2; catcher.position.y = 0.004; catcher.receiveShadow = true;
    scene.add(catcher);

    const disc = softDisc();
    const mk = (name: string, cruise: number, pts: [number, number][], faceAtEnd: [number | null, number | null], midStop: number | null): Walker => {
      const root = bouts.scene.getObjectByName(name)!;
      root.parent?.remove(root);
      root.traverse((o) => { const m = o as THREE_NS.Mesh; if (m.isMesh) { m.castShadow = true; allMats.push(m.material as THREE_NS.Material); } });
      const shadow = new t.Mesh(new t.CircleGeometry(0.26, 20), new t.MeshBasicMaterial({ map: disc, transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = SIDEWALK + 0.006; shadow.renderOrder = 2;
      scene!.add(root, shadow);
      const mixer = new t.AnimationMixer(root);
      const clip = (k: string) => mixer.clipAction(bouts.animations.find((a) => a.name === `${name}.${k}`)!);
      const walk = clip('walk'), idle = clip('idle'), stop = clip('stop'), hop = clip('hop');
      stop.setLoop(t.LoopOnce, 1); hop.setLoop(t.LoopOnce, 1);
      walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
      const curve = new t.CatmullRomCurve3(pts.map(([a, o]) => { const p = F(a, o); return new t.Vector3(p.x, SIDEWALK, p.z); }), false, 'centripetal', 0.5);
      return {
        name, root, shadow, rig: root.getObjectByName(`${name}_rig`) ?? null, mixer, walk, idle, stop, hop, curve, len: curve.getLength(),
        s: 0, dir: 1, v: 0, cruise, heading: 0, wait: 0, state: 'idle', faceAtEnd, midStop, midDone: false, hopNext: false,
      };
    };
    // Le jaune arrive de l'angle de la rue, longe la devanture et s'arrête devant le bac de lavande.
    const jaune = mk('jaune', 0.3, [[7.6, 1.25], [5.6, 1.3], [3.4, 1.2], [2.3, 1.0], [1.45, 0.95]], [0, null], null);
    // Le lilas vient de l'ouest, passe derrière la chaise (côté mur), ressort devant la vitrine, puis repart.
    const lilas = mk('lilas', 0.27, [[-7.2, 1.05], [-5.2, 1.0], [-4.2, 0.95], [-3.4, 0.74], [-2.75, 0.6], [-1.9, 0.62], [-1.1, 0.75], [-0.55, 1.2]], [0, 0], 0.3);
    // Départs dans le cadre d'arrivée ; ils se mettent en marche quand la caméra est posée (voir started).
    jaune.s = 3.9; lilas.s = 2.9; lilas.wait = 1.6; jaune.wait = 0.3;
    jaune.state = 'idle'; lilas.state = 'idle';
    walkers = [jaune, lilas];
    for (const w of walkers) place(w, 0, true);
    setOpacity(0);
  }

  function setOpacity(k: number) {
    for (const m of allMats) {
      const mm = m as THREE_NS.Material & { userData: { o?: number } };
      if (mm.userData.o === undefined) mm.userData.o = mm.opacity;
      mm.opacity = mm.userData.o * k;
      const tr = k < 0.999;
      if (mm.transparent !== tr && !(mm as THREE_NS.MeshBasicMaterial).map) { mm.transparent = tr; mm.needsUpdate = true; }
    }
  }

  const ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  /** Avance un personnage (dt en s) : vitesse, cadence liée à la vitesse, virages progressifs, arrêts. */
  function place(w: Walker, dt: number, init = false) {
    const t = T!;
    const other = walkers.find((o) => o !== w);
    if (!started && !init) { w.mixer.update(dt); }
    else if (!still && !init) {
      const ends = w.dir > 0 ? w.len - w.s : w.s;
      let target = w.cruise;
      if (w.state === 'idle') target = 0;
      // ralentit avant l'arrêt (fin de trajet ou pause au milieu)
      target *= Math.min(1, Math.max(0.18, ends / 0.7));
      if (w.midStop !== null && !w.midDone && w.dir > 0) {
        const d = w.midStop * w.len - w.s;
        if (d > 0 && d < 0.7) target *= Math.max(0.18, d / 0.7);
        if (d <= 0.01 && d > -0.2) { w.midDone = true; w.state = 'idle'; w.wait = 2.2; w.stop.reset().play(); }
      }
      // ne pas se rentrer dedans : celui qui a l'autre juste devant attend
      if (other) {
        const dx = other.root.position.x - w.root.position.x, dz = other.root.position.z - w.root.position.z;
        const dd = Math.hypot(dx, dz);
        if (dd < 0.75 && Math.cos(Math.atan2(dx, dz) - w.heading) > 0.3) target = 0;
      }
      // virage serré : on tourne presque sur place
      const tan = w.curve.getTangentAt(Math.min(1, Math.max(0, w.s / w.len)));
      let want = Math.atan2(tan.x * w.dir, tan.z * w.dir);
      if (w.state === 'idle') {
        const f = w.faceAtEnd[w.dir > 0 ? 0 : 1];
        if (f !== null && ends < 0.05) want = Math.atan2(-N.x, -N.z) + (f - Math.PI); // face au mur/bac
        else want = w.heading;
      }
      const dh = ang(want - w.heading);
      if (Math.abs(dh) > 0.7 && w.state === 'walk') target = Math.min(target, 0.05);
      w.heading += Math.sign(dh) * Math.min(Math.abs(dh), dt * 2.4);
      w.v += (target - w.v) * Math.min(1, dt * 2.6);
      if (w.v < 0.004 && target === 0) w.v = 0;
      w.s = Math.max(0, Math.min(w.len, w.s + w.dir * w.v * dt));
      // fin de trajet : arrêt (transition), pose, puis demi-tour
      if (w.state === 'walk' && (w.dir > 0 ? w.len - w.s : w.s) < 0.01) {
        w.state = 'idle'; w.wait = 4 + Math.random() * 3; w.stop.reset().play();
        w.hopNext = Math.random() < 0.6;
      }
      if (w.state === 'idle') {
        w.wait -= dt;
        if (w.hopNext && w.wait < 1.6) { w.hopNext = false; w.hop.reset().play(); }
        if (w.wait <= 0) {
          const atEnd = (w.dir > 0 ? w.len - w.s : w.s) < 0.02;
          if (atEnd) { w.dir = (w.dir * -1) as 1 | -1; w.midDone = false; }
          w.state = 'walk';
        }
      }
      // pas de glisse : le clip de marche est joué à v / V_NOMINAL ; pas sur place pendant un virage
      const turning = Math.abs(dh) > 0.12 && w.v < 0.06;
      const eff = Math.max(w.v, turning ? 0.14 : 0);
      const ww = Math.min(1, eff / 0.07);
      w.walk.setEffectiveWeight(ww); w.idle.setEffectiveWeight(1 - ww);
      w.walk.timeScale = eff / V_NOMINAL;
      w.mixer.update(dt);
    } else if (still) {
      w.walk.setEffectiveWeight(0); w.idle.setEffectiveWeight(1); w.mixer.update(dt);
    }
    if (init) {
      const tan = w.curve.getTangentAt(Math.min(1, Math.max(0, w.s / w.len)));
      w.heading = Math.atan2(tan.x * w.dir, tan.z * w.dir);
      w.mixer.update(0);
    }
    const p = w.curve.getPointAt(Math.min(1, Math.max(0, w.s / w.len)));
    w.root.position.set(p.x, SIDEWALK, p.z);
    w.root.rotation.set(0, w.heading, 0);
    const hopY = w.rig ? w.rig.position.y : 0;
    w.shadow.position.set(p.x, SIDEWALK + 0.006, p.z);
    w.shadow.scale.setScalar(1 - Math.min(0.4, hopY * 3));
    void t;
  }

  function updateSun() {
    if (!sun || !hemi) return;
    const pos = SunCalc.getPosition(lightNow(), CAFE.lat, CAFE.lng) as { azimuth: number; altitude: number };
    // suncalc 2.x : degrés, azimut depuis le nord dans le sens horaire.
    // Hauteur plancher de 14° pour l'éclairage : sous ce seuil le sol ne reçoit presque plus rien (rendu terne) ;
    // l'azimut et la couleur dorée restent ceux du vrai Soleil.
    const az = (pos.azimuth * Math.PI) / 180, alt = (Math.max(pos.altitude, 14) * Math.PI) / 180;
    const d = { x: Math.sin(az) * Math.cos(alt), y: Math.sin(alt), z: -Math.cos(az) * Math.cos(alt) };
    sun.position.set(d.x * 60, d.y * 60, d.z * 60); sun.target.position.set(0, 0, 0);
    const golden = Math.max(0, Math.min(1, (20 - pos.altitude) / 16)); // plus le Soleil est bas, plus la lumière est dorée
    const day = 1 - night;
    sun.color.setRGB(1, 0.93 - golden * 0.13, 0.84 - golden * 0.24);
    sun.intensity = (pos.altitude > -1 ? 2.3 : 0) * day;
    hemi.intensity = 0.5 + 0.6 * day;
    hemi.color.setHex(night > 0.5 ? 0x8f9fc9 : 0xf1efff);
    for (const g of glowMats) g.m.emissiveIntensity = g.base * (1 + night * 2.5);
  }

  const layer: CafeSceneLayer = {
    id: 'cafe-scene',
    type: 'custom',
    renderingMode: '3d',
    onAdd(_m, g) { gl = g; },
    onRemove() { renderer = null; },
    render(_g, args) {
      const z = map.getZoom();
      const near = distM() < NEAR_M;
      if (near && z >= 15) load();
      isActive = false;
      if (!scene || !camera || !T || z < MIN_ZOOM || !near) { last = 0; return; }
      if (!renderer) {
        renderer = new T.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
        renderer.autoClear = false;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1.0; // garde les teintes, adoucit les hautes lumières
      }
      isActive = z >= 17.2;
      if (z >= 20) started = true;
      // apparition en fondu (jamais d'un coup) : chargement + zoom
      const kLoad = Math.min(1, (performance.now() - loadedAt) / 700);
      const kZoom = Math.min(1, (z - MIN_ZOOM) / 0.8);
      setOpacity(kLoad * kZoom);
      const now = performance.now();
      const dt = manualDt !== null ? manualDt : last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      for (const w of walkers) place(w, dt);
      updateSun();
      const s = origin.meterInMercatorCoordinateUnits();
      const l = new T.Matrix4().makeTranslation(origin.x, origin.y, 0)
        .scale(new T.Vector3(s, -s, s))
        .multiply(new T.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new T.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(l);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.render(scene, camera);
      if (manualDt === null && (!still || kLoad < 1 || kZoom < 1)) map.triggerRepaint();
    },
    prefetch: () => load(),
    ready: () => !!scene,
    active: () => isActive,
    setStill(v) { still = v; map.triggerRepaint(); },
    setNight(t) { night = t; },
    scene3d: () => scene,
    setManualClock(dt) { manualDt = dt; map.triggerRepaint(); },
    debug() {
      const s = origin.meterInMercatorCoordinateUnits();
      return walkers.map((w) => {
        const ll = new maplibregl.MercatorCoordinate(origin.x + w.root.position.x * s, origin.y + w.root.position.z * s, 0).toLngLat();
        return { id: w.name, lng: ll.lng, lat: ll.lat, x: w.root.position.x, z: w.root.position.z, v: w.v, state: w.state, heading: w.heading, s: w.s, len: w.len };
      });
    },
  };
  return layer;
}
