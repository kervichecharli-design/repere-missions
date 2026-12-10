import * as SunCalc from 'suncalc';

/**
 * Lumière réelle : hauteur du Soleil (bibliothèque SunCalc) et instant simulé pour le développement.
 *
 * Instant simulé : ajouter ?t=2026-12-09T21:00Z à l'adresse, ou appeler
 * window.__repereSim('2026-12-09T21:00Z') dans la console (null pour revenir à l'heure réelle).
 */
const SIM_KEY = 'repere:simTime';
const listeners = new Set<() => void>();

function readSim(): number | null {
  try {
    const q = new URLSearchParams(location.search).get('t');
    const v = q ?? localStorage.getItem(SIM_KEY);
    if (!v) return null;
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  } catch {
    return null;
  }
}

let sim = readSim();
let simSetAt = Date.now();

/** Instant utilisé pour la lumière : l'heure réelle, ou l'instant simulé (qui avance ensuite normalement). */
export function lightNow(): Date {
  return sim === null ? new Date() : new Date(sim + (Date.now() - simSetAt));
}
export const isSimulated = () => sim !== null;
export function onLightChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function setSimTime(v: string | null) {
  try {
    if (v) localStorage.setItem(SIM_KEY, v);
    else localStorage.removeItem(SIM_KEY);
  } catch { /* ignore */ }
  const t = v ? Date.parse(v) : NaN;
  sim = Number.isFinite(t) ? t : null;
  simSetAt = Date.now();
  listeners.forEach((f) => f());
}
(window as unknown as { __repereSim: typeof setSimTime }).__repereSim = setSimTime;

/** Hauteur du Soleil en degrés. Le paquet « suncalc » 2.x installé renvoie déjà des degrés (vérifié : ≈ 3° à Tours le 10/12 à 9 h). */
export function sunAltitude(lat: number, lng: number, at: Date = lightNow()) {
  return SunCalc.getPosition(at, lat, lng).altitude;
}

/** 0 = jour (Soleil ≥ 0°), 1 = nuit (Soleil ≤ −6°), mélange linéaire entre les deux (aube, crépuscule). */
export function nightness(altDeg: number) {
  if (altDeg >= 0) return 0;
  if (altDeg <= -6) return 1;
  return -altDeg / 6;
}

/** Point subsolaire (formules astronomiques simplifiées, précision ≈ 0,1°) pour l'ombre mondiale. */
export function subsolar(at: Date) {
  const rad = Math.PI / 180;
  const d = at.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / rad; // degrés
  const decl = Math.asin(Math.sin(e) * Math.sin(L)) / rad;
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15; // degrés
  let lng = ra - gmst;
  lng = ((((lng + 180) % 360) + 360) % 360) - 180;
  return { lat: decl, lng };
}

/** Limite de latitude d'une carte Mercator. */
export const MERC_MAX_LAT = 85.0511287798066;

/**
 * Ombre de nuit mondiale, dessinée directement en projection Mercator (pour une image posée sur la carte).
 * Bordure adoucie : l'ombre commence au coucher (≈ +1°) et atteint son maximum vers −10°.
 */
export function shadeImage(at: Date, size = 256, maxAlpha = 0.72): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const s = subsolar(at);
  const rad = Math.PI / 180;
  const sd = Math.sin(s.lat * rad);
  const cd = Math.cos(s.lat * rad);
  for (let y = 0; y < size; y++) {
    const my = Math.PI * (1 - (2 * (y + 0.5)) / size);
    const lat = Math.atan(Math.sinh(my));
    const sl = Math.sin(lat);
    const cl = Math.cos(lat);
    for (let x = 0; x < size; x++) {
      const lng = -180 + ((x + 0.5) / size) * 360;
      const alt = Math.asin(sl * sd + cl * cd * Math.cos((lng - s.lng) * rad)) / rad;
      const k = Math.min(1, Math.max(0, (1 - alt) / 11)); // +1° → 0 ; −10° → 1
      const a = k * k * (3 - 2 * k) * maxAlpha;
      const i = (y * size + x) * 4;
      img.data[i] = 4;
      img.data[i + 1] = 10;
      img.data[i + 2] = 28;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

/** Ambiance de la carte choisie dans le menu : automatique (Soleil réel), jour ou nuit. */
export type ThemeMode = 'auto' | 'day' | 'night';
const MODE_KEY = 'repere:themeMode';
let mode: ThemeMode = (() => {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'day' || v === 'night' ? v : 'auto';
  } catch {
    return 'auto';
  }
})();
export const themeMode = () => mode;
export function setThemeMode(m: ThemeMode) {
  mode = m;
  try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ }
  listeners.forEach((f) => f());
}
