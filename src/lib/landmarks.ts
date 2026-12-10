/**
 * Monuments faits main : un modèle GLB posé à de vraies coordonnées, avec son cadrage d'arrivée.
 *
 * Ajouter un monument (ex. la tour Eiffel) :
 *  1. Modéliser dans Blender en mètres, X = est, Y = nord, Z = haut, origine = un point connu (lng, lat)
 *     (voir blender/cathedrale.py) et exporter en GLB dans public/scene/.
 *  2. Ajouter une entrée ci-dessous : modèle, origine, rotation (degrés, sens horaire vu du ciel, 0 si le modèle
 *     est déjà orienté nord), échelle, zoom d'apparition, cadrage, zone à retirer de la maquette automatique.
 *  3. (facultatif) Une mission de démo et des petits bouts sur un trajet piéton vérifié.
 */
export interface LandmarkWalker {
  name: 'jaune' | 'lilas';
  /** Vitesse de croisière (m/s, à l'échelle des personnages). */
  cruise: number;
  /** Trajet en mètres locaux (x = est, z = sud) depuis l'origine du monument. */
  path: [number, number][];
  /** Arrêt en fin de trajet : regarder vers ce point (mètres locaux), ou rester dans l'axe. */
  faceAtEnd?: [[number, number] | null, [number, number] | null];
  /** Pause au milieu du trajet (fraction 0–1). */
  midStop?: number | null;
  start?: number;
  wait?: number;
}
export interface Landmark {
  id: string;
  name: string;
  model: string;
  origin: { lng: number; lat: number };
  rotationDeg: number;
  scale: number;
  /** Hauteur du sol (m) sous l'origine. */
  ground: number;
  /** Apparition : zoom minimal et distance de chargement. */
  minZoom: number;
  loadRadiusM: number;
  /** Cadrage d'arrivée d'une mission posée au pied du monument. */
  view: { zoom: number; pitch: number; bearing: number };
  /** Repère de la mission de démo (point accessible réel). */
  anchor: { lng: number; lat: number };
  /** Bâtiments de la maquette automatique remplacés par le modèle : centre et rayon (m). */
  townSkip: { lng: number; lat: number; r: number; maxArea?: number };
  /** Rayon (m) de la zone sans noms de commerces flottants. */
  labelRadiusM: number;
  /** Taille des petits bouts (1 = 0,4 m). */
  walkerScale: number;
  walkers: LandmarkWalker[];
  /** Demi-taille (m) de la zone d'ombres portées. */
  shadowHalf: number;
}

// --- Cathédrale Saint-Gatien : repère de l'axe relevé sur l'emprise OSM (u vers le chevet, v vers le nord) ---
const SG_ORIGIN = { lng: 0.694478, lat: 47.395595 };
const SG_C = { x: -0.0196, y: -0.0129 };      // centre de l'emprise (m, est/nord) — voir blender/cathedrale.py
const SG_ANG = (15.543 * Math.PI) / 180;
/** (u, v) en mètres → (x est, z sud) locaux. */
const uv = (u: number, v: number): [number, number] => {
  const e = SG_C.x + u * Math.cos(SG_ANG) - v * Math.sin(SG_ANG);
  const n = SG_C.y + u * Math.sin(SG_ANG) + v * Math.cos(SG_ANG);
  return [e, -n];
};
const mPerDegLat = 111320;
const toLngLat = ([x, z]: [number, number], o = SG_ORIGIN) => ({ lng: o.lng + x / (mPerDegLat * Math.cos((o.lat * Math.PI) / 180)), lat: o.lat - z / mPerDegLat });

export const SAINT_GATIEN: Landmark = {
  id: 'saint-gatien',
  name: 'Cathédrale Saint-Gatien',
  model: 'scene/cathedrale.glb',
  origin: SG_ORIGIN,
  rotationDeg: 0, // modélisée directement en est/nord
  scale: 1,
  ground: 0,
  minZoom: 15.6,
  loadRadiusM: 2200,
  // caméra sur la place, au sud-ouest, regard vers l'est-nord-est (axe de la nef) : façade, tours et repère
  view: { zoom: 18.2, pitch: 63, bearing: 62 },
  // parvis, devant le portail central (≈ 5 m devant la façade, côté rue Lavoisier)
  anchor: toLngLat(uv(-58.2, -1.6)),
  townSkip: { ...toLngLat(uv(0, 0)), r: 12, maxArea: 6000 }, // emprise OSM ≈ 3 676 m²
  labelRadiusM: 75,
  walkerScale: 4,
  shadowHalf: 95,
  walkers: [
    // trottoir OSM (footway) au sud du parvis, puis le parvis jusqu'au portail sud
    { name: 'jaune', cruise: 0.62, path: [uv(-59.6, -30), uv(-59.2, -22), uv(-59.0, -17.4), uv(-58.6, -12), uv(-58.4, -6.6)], faceAtEnd: [uv(-50, -6.6), null], start: 7, wait: 0.4 },
    // depuis le nord du parvis (rue Lavoisier), ralentit, s'arrête un moment, puis repart vers le portail nord
    { name: 'lilas', cruise: 0.55, path: [uv(-61.0, 17), uv(-60.2, 12), uv(-59.4, 7.5), uv(-58.9, 4.2), uv(-58.6, 2.2)], faceAtEnd: [uv(-50, 2.2), null], midStop: 0.45, start: 4, wait: 1.4 },
  ],
};

export const LANDMARKS: Landmark[] = [SAINT_GATIEN];
