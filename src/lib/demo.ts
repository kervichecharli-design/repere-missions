import type { Mission } from './types';
import { deviceTimeZone, wallTimeToIso } from './time';
import { CAFE } from './cafeScene';

/**
 * Mission d'exemple « Un verre avec Clara », demain 18 h, au café Au Temps des Rois (Tours).
 * Elle vit uniquement en mémoire : jamais écrite dans IndexedDB, jamais mêlée aux vraies missions.
 * Ses modifications restent en mémoire ; « Supprimer » la masque durablement (simple drapeau local).
 */
export const DEMO_ID = 'demo-un-verre-avec-clara';
const HIDDEN_KEY = 'repere:demoHidden';

export const isDemo = (m: Pick<Mission, 'id'>) => m.id === DEMO_ID;

export function demoHidden(): boolean {
  try { return localStorage.getItem(HIDDEN_KEY) === '1'; } catch { return false; }
}
export function hideDemo() {
  try { localStorage.setItem(HIDDEN_KEY, '1'); } catch { /* ignore */ }
}

/** Demain (la démo affiche toujours « Demain · 18 h »). */
function tomorrow(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function demoMission(): Mission {
  const date = tomorrow();
  const tz = deviceTimeZone();
  const now = new Date().toISOString();
  return {
    id: DEMO_ID, schemaVersion: 1, title: 'Un verre avec Clara',
    place: { label: '3 Place Plumereau 37000 Tours', name: 'Au Temps des Rois', city: 'Tours', postcode: '37000', citycode: '37261',
      lng: CAFE.lng, lat: CAFE.lat, precision: 'adresse', source: 'demo' }, // seuil du café (décor 3D, src/lib/cafeScene.ts)
    date, time: '18:00', timeZone: tz, startsAt: wallTimeToIso(date, '18:00', tz),
    category: 'sortie', icon: 'glass', note: 'Je connais une terrasse qui va te plaire.',
    status: 'active', visibility: 'private', createdAt: now, updatedAt: now,
  };
}
