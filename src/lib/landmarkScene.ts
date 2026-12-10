import * as maplibregl from 'maplibre-gl';
import type * as THREE_NS from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SunCalc from 'suncalc';
import { lightNow } from './sun';
import type { Landmark, LandmarkWalker } from './landmarks';

/**
 * Couche d'un monument fait main (voir landmarks.ts) : modèle GLB + petits bouts, ombres douces,
 * lumière du vrai Soleil (ou de l'heure simulée ?t=…). Ne se charge qu'à proximité et au zoom utile ;
 * si le modèle manque, la carte reste intacte (volumes génériques et maquette automatique).
 */
const V_NOMINAL = 0.367; // m/s du clip « walk » à l'échelle 1 (blender/petits_bouts.py)
type Three = typeof import('three');

interface Walker {
  cfg: LandmarkWalker;
  root: THREE_NS.Object3D; shadow: THREE_NS.Mesh; rig: THREE_NS.Object3D | null;
  mixer: THREE_NS.AnimationMixer;
  walk: THREE_NS.AnimationAction; idle: THREE_NS.AnimationAction; stop: THREE_NS.AnimationAction; hop: THREE_NS.AnimationAction;
  curve: THREE_NS.CatmullRomCurve3; len: number;
  s: number; dir: 1 | -1; v: number; heading: number; wait: number; state: 'walk' | 'idle'; midDone: boolean; hopNext: boolean;
}

export interface LandmarkLayer extends maplibregl.CustomLayerInterface {
  landmark: Landmark;
  prefetch(): Promise<void>;
  ready(): boolean;
  /** Vrai quand le monument est dessiné au zoom de rue (coupe les petits bouts génériques autour). */
  active(): boolean;
  setStill(v: boolean): void;
  setNight(t: number): void;
  setManualClock(dt: number | null): void;
  debug(): unknown;
}

export function createLandmarkLayer(map: maplibregl.Map, lm: Landmark, opts: { still?: boolean; base?: string } = {}): LandmarkLayer {
  const base = opts.base ?? '/';
  let T: Three | null = null;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  let renderer: THREE_NS.WebGLRenderer | null = null;
  let scene: THREE_NS.Scene | null = null;
  let camera: THREE_NS.Camera | null = null;
  let sun: THREE_NS.DirectionalLight | null = null;
  let hemi: THREE_NS.HemisphereLight | null = null;
  let walkers: Walker[] = [];
  let loading: Promise<void> | null = null;
  let loadedAt = 0, last = 0, night = 0;
  let still = !!opts.still, isActive = false, started = false;
  let manualDt: number | null = null;
  const origin = maplibregl.MercatorCoordinate.fromLngLat([lm.origin.lng, lm.origin.lat]);
  const allMats: THREE_NS.Material[] = [];
  const glowMats: { m: THREE_NS.MeshStandardMaterial; base: number }[] = [];
  const S = lm.walkerScale;
  const distM = () => {
    const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
    return Math.hypot(c.x - origin.x, c.y - origin.y) / origin.meterInMercatorCoordinateUnits();
  };

  function softDisc(): THREE_NS.Texture {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    r.addColorStop(0, 'rgba(40,30,30,0.5)'); r.addColorStop(0.6, 'rgba(40,30,30,0.2)'); r.addColorStop(1, 'rgba(40,30,30,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new T!.CanvasTexture(cv); t.colorSpace = T!.SRGBColorSpace; return t;
  }

  function load(): Promise<void> {
    if (loading) return loading;
    loading = (async () => {
      const [three, { GLTFLoader }] = await Promise.all([import('three'), import('three/examples/jsm/loaders/GLTFLoader.js')]);
      T = three as unknown as Three;
      const loader = new GLTFLoader();
      const [model, bouts] = await Promise.all([loader.loadAsync(base + lm.model), lm.walkers.length ? loader.loadAsync(`${base}scene/petits-bouts.glb`) : Promise.resolve(null)]) as [GLTF, GLTF | null];
      build(model, bouts);
      loadedAt = performance.now();
      map.triggerRepaint();
    })();
    loading.catch((e) => { console.warn('[monument]', lm.id, e); loading = null; });
    return loading;
  }

  function build(model: GLTF, bouts: GLTF | null) {
    const t = T!;
    scene = new t.Scene();
    camera = new t.Camera();
    hemi = new t.HemisphereLight(0xf3f1ff, 0xd8cbb0, 1.4);
    sun = new t.DirectionalLight(0xffe2b8, 2.5);
    sun.castShadow = lm.shadowHalf > 0; // monuments secondaires : pas de carte d'ombres (coût sur téléphone)
    const SM = lm.walkers.length ? 2048 : 1024; sun.shadow.mapSize.set(SM, SM);
    const sc = sun.shadow.camera as THREE_NS.OrthographicCamera;
    const H = lm.shadowHalf;
    sc.left = -H; sc.right = H; sc.top = H; sc.bottom = -H; sc.near = 1; sc.far = 600;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; sun.shadow.radius = 4;
    scene.add(hemi, sun, sun.target);
    const decor = model.scene;
    decor.rotation.y = (-lm.rotationDeg * Math.PI) / 180;
    decor.scale.setScalar(lm.scale);
    decor.position.y = lm.ground;
    decor.traverse((o) => {
      const m = o as THREE_NS.Mesh;
      if (!m.isMesh) return;
      m.castShadow = lm.shadowHalf > 0; m.receiveShadow = lm.shadowHalf > 0;
      m.frustumCulled = false; // matrice de projection MapLibre : le test de visibilité de three.js écarte à tort les pièces hautes (dômes, toits)
      const mat = m.material as THREE_NS.MeshStandardMaterial;
      mat.side = t.DoubleSide; // modèle simplifié : faces sans épaisseur (vitraux, gâbles)
      allMats.push(mat);
      if (mat.name === 'vitrail') { mat.emissive.setHex(0xffb565); mat.emissiveIntensity = 0; glowMats.push({ m: mat, base: 0 }); }
    });
    scene.add(decor);
    // ombres du monument sur la place (sol de la carte) : capteur d'ombres transparent
    const catcher = new t.Mesh(new t.PlaneGeometry(H * 2, H * 2), new t.ShadowMaterial({ opacity: 0.22, depthWrite: false }));
    catcher.rotation.x = -Math.PI / 2; catcher.position.y = 0.2; catcher.receiveShadow = true;
    if (H > 0) scene.add(catcher);

    const disc = softDisc();
    const GY = 0.14; // trottoir / parvis de la maquette automatique
    walkers = !bouts ? [] : lm.walkers.map((cfg) => {
      const src = bouts.scene.getObjectByName(cfg.name)!;
      const root = src.clone(true);
      root.scale.setScalar(S);
      root.traverse((o) => { const m = o as THREE_NS.Mesh; if (m.isMesh) { m.castShadow = true; allMats.push(m.material as THREE_NS.Material); } });
      const shadow = new t.Mesh(new t.CircleGeometry(0.26 * S, 20), new t.MeshBasicMaterial({ map: disc, transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 2;
      scene!.add(root, shadow);
      const mixer = new t.AnimationMixer(root);
      const clip = (k: string) => mixer.clipAction(bouts.animations.find((a) => a.name === `${cfg.name}.${k}`)!);
      const walk = clip('walk'), idle = clip('idle'), stop = clip('stop'), hop = clip('hop');
      stop.setLoop(t.LoopOnce, 1); hop.setLoop(t.LoopOnce, 1);
      walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
      const curve = new t.CatmullRomCurve3(cfg.path.map(([x, z]) => new t.Vector3(x, GY, z)), false, 'centripetal', 0.5);
      const w: Walker = { cfg, root, shadow, rig: root.getObjectByName(`${cfg.name}_rig`) ?? null, mixer, walk, idle, stop, hop, curve, len: curve.getLength(),
        s: cfg.start ?? 0, dir: 1, v: 0, heading: 0, wait: cfg.wait ?? 0.5, state: 'idle', midDone: false, hopNext: false };
      return w;
    });
    for (const w of walkers) place(w, 0, true);
    setOpacity(0);
  }

  function setOpacity(k: number) {
    for (const m of allMats) {
      const mm = m as THREE_NS.Material & { userData: { o?: number } };
      if (mm.userData.o === undefined) mm.userData.o = mm.opacity;
      mm.opacity = mm.userData.o * k;
      const tr = k < 0.999;
      if (mm.transparent !== tr) { mm.transparent = tr; mm.needsUpdate = true; }
    }
  }

  const ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  function place(w: Walker, dt: number, init = false) {
    const GY = 0.14;
    const other = walkers.find((o) => o !== w);
    if (!started && !init) w.mixer.update(dt);
    else if (!still && !init) {
      const ends = w.dir > 0 ? w.len - w.s : w.s;
      let target = w.state === 'idle' ? 0 : w.cfg.cruise;
      target *= Math.min(1, Math.max(0.18, ends / (0.7 * S)));
      const ms = w.cfg.midStop ?? null;
      if (ms !== null && !w.midDone && w.dir > 0) {
        const d = ms * w.len - w.s;
        if (d > 0 && d < 0.7 * S) target *= Math.max(0.18, d / (0.7 * S));
        if (d <= 0.01 && d > -0.3) { w.midDone = true; w.state = 'idle'; w.wait = 2.6; w.stop.reset().play(); }
      }
      if (other) {
        const dx = other.root.position.x - w.root.position.x, dz = other.root.position.z - w.root.position.z;
        if (Math.hypot(dx, dz) < 0.75 * S && Math.cos(Math.atan2(dx, dz) - w.heading) > 0.3) target = 0;
      }
      const tan = w.curve.getTangentAt(Math.min(1, Math.max(0, w.s / w.len)));
      let want = Math.atan2(tan.x * w.dir, tan.z * w.dir);
      if (w.state === 'idle') {
        const f = w.cfg.faceAtEnd?.[w.dir > 0 ? 0 : 1] ?? null;
        if (f && ends < 0.05) want = Math.atan2(f[0] - w.root.position.x, f[1] - w.root.position.z);
        else want = w.heading;
      }
      const dh = ang(want - w.heading);
      if (Math.abs(dh) > 0.7 && w.state === 'walk') target = Math.min(target, 0.05 * S);
      w.heading += Math.sign(dh) * Math.min(Math.abs(dh), dt * 2.4);
      w.v += (target - w.v) * Math.min(1, dt * 2.6);
      if (w.v < 0.004 && target === 0) w.v = 0;
      w.s = Math.max(0, Math.min(w.len, w.s + w.dir * w.v * dt));
      if (w.state === 'walk' && (w.dir > 0 ? w.len - w.s : w.s) < 0.01) {
        w.state = 'idle'; w.wait = 4 + Math.random() * 3; w.stop.reset().play(); w.hopNext = Math.random() < 0.6;
      }
      if (w.state === 'idle') {
        w.wait -= dt;
        if (w.hopNext && w.wait < 1.6) { w.hopNext = false; w.hop.reset().play(); }
        if (w.wait <= 0) {
          if ((w.dir > 0 ? w.len - w.s : w.s) < 0.02) { w.dir = (w.dir * -1) as 1 | -1; w.midDone = false; }
          w.state = 'walk';
        }
      }
      // pas de glisse : cadence = vitesse / vitesse nominale du clip (à l'échelle des personnages)
      const turning = Math.abs(dh) > 0.12 && w.v < 0.06 * S;
      const eff = Math.max(w.v, turning ? 0.14 * S : 0);
      const ww = Math.min(1, eff / (0.07 * S));
      w.walk.setEffectiveWeight(ww); w.idle.setEffectiveWeight(1 - ww);
      w.walk.timeScale = eff / (V_NOMINAL * S);
      w.mixer.update(dt);
    } else if (still) {
      w.walk.setEffectiveWeight(0); w.idle.setEffectiveWeight(1); w.mixer.update(dt);
    }
    if (init) {
      const tan = w.curve.getTangentAt(Math.min(1, Math.max(0, w.s / w.len)));
      w.heading = Math.atan2(tan.x, tan.z);
      w.mixer.update(0);
    }
    const p = w.curve.getPointAt(Math.min(1, Math.max(0, w.s / w.len)));
    w.root.position.set(p.x, GY, p.z);
    w.root.rotation.set(0, w.heading, 0);
    const hopY = w.rig ? w.rig.position.y : 0;
    w.shadow.position.set(p.x, GY + 0.006, p.z);
    w.shadow.scale.setScalar(1 - Math.min(0.4, hopY * 3));
  }

  function updateSun() {
    if (!sun || !hemi) return;
    const pos = SunCalc.getPosition(lightNow(), lm.origin.lat, lm.origin.lng) as { azimuth: number; altitude: number };
    // suncalc 2.x : degrés, azimut depuis le nord (sens horaire). Plancher de 14° pour l'éclairage (sol jamais terne).
    const az = (pos.azimuth * Math.PI) / 180, alt = (Math.max(pos.altitude, 14) * Math.PI) / 180;
    const d = { x: Math.sin(az) * Math.cos(alt), y: Math.sin(alt), z: -Math.cos(az) * Math.cos(alt) };
    sun.position.set(d.x * 250, d.y * 250, d.z * 250); sun.target.position.set(0, 0, 0);
    const golden = Math.max(0, Math.min(1, (20 - pos.altitude) / 16));
    const day = 1 - night;
    sun.color.setRGB(1, 0.93 - golden * 0.13, 0.84 - golden * 0.24);
    sun.intensity = (pos.altitude > -1 ? 2.4 : 0) * day;
    hemi.intensity = 0.6 + 1.0 * day;
    hemi.color.setHex(night > 0.5 ? 0x8f9fc9 : 0xf1efff);
    // la nuit, les vitraux s'éclairent de l'intérieur
    for (const g of glowMats) if (g.m.name === 'vitrail') g.m.emissiveIntensity = night * 1.6;
  }

  const layer: LandmarkLayer = {
    id: `landmark-${lm.id}`,
    type: 'custom',
    renderingMode: '3d',
    landmark: lm,
    onAdd(_m, g) { gl = g; },
    onRemove() { renderer = null; },
    render(_g, args) {
      const z = map.getZoom();
      const near = distM() < lm.loadRadiusM;
      if (near && z >= lm.minZoom - 1.5) load();
      isActive = false;
      if (!scene || !camera || !T || z < lm.minZoom || !near) { last = 0; return; }
      if (!renderer) {
        renderer = new T.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
        renderer.autoClear = false;
        renderer.shadowMap.enabled = lm.shadowHalf > 0;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        renderer.toneMapping = T.NeutralToneMapping;
      }
      isActive = z >= 17.2 && distM() < 350;
      if (z >= 17.8 && isActive) started = true; // les petits bouts se mettent en marche au cadrage d'arrivée
      const kLoad = Math.min(1, (performance.now() - loadedAt) / 700);
      const kZoom = Math.min(1, (z - lm.minZoom) / 0.5);
      setOpacity(kLoad * kZoom);
      const now = performance.now();
      const dt = manualDt !== null ? manualDt : last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      for (const w of walkers) place(w, dt);
      updateSun();
      const s = origin.meterInMercatorCoordinateUnits();
      const l = new T.Matrix4().makeTranslation(origin.x, origin.y, 0).scale(new T.Vector3(s, -s, s)).multiply(new T.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new T.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(l);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.render(scene, camera);
      // rendu continu seulement pendant un fondu ou s'il y a des personnages (sinon : batterie)
      if (manualDt === null && (kLoad < 1 || kZoom < 1 || (walkers.length > 0 && !still && z >= 17.2))) map.triggerRepaint();
    },
    prefetch: () => load(),
    ready: () => !!scene,
    active: () => isActive,
    setStill(v) { still = v; map.triggerRepaint(); },
    setNight(t) { night = t; },
    setManualClock(dt) { manualDt = dt; map.triggerRepaint(); },
    debug() {
      const s = origin.meterInMercatorCoordinateUnits();
      return walkers.map((w) => {
        const ll = new maplibregl.MercatorCoordinate(origin.x + w.root.position.x * s, origin.y + w.root.position.z * s, 0).toLngLat();
        return { id: w.cfg.name, lng: ll.lng, lat: ll.lat, v: w.v, state: w.state, s: w.s, len: w.len };
      });
    },
  };
  return layer;
}
