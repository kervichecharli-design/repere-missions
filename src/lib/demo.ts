import type { Mission } from './types';
import { deviceTimeZone, wallTimeToIso } from './time';

/**
 * Mission d'exemple « Un verre avec Clara », vendredi 18 h à Tours.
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

/** Prochain vendredi 18 h (aujourd'hui si on est vendredi avant 18 h). */
function nextFriday(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let add = (5 - d.getDay() + 7) % 7;
  if (add === 0 && now.getHours() >= 18) add = 7;
  d.setDate(d.getDate() + add);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function demoMission(): Mission {
  const date = nextFriday();
  const tz = deviceTimeZone();
  const now = new Date().toISOString();
  return {
    id: DEMO_ID, schemaVersion: 1, title: 'Un verre avec Clara',
    place: { label: 'Place Plumereau 37000 Tours', name: 'Place Plumereau', city: 'Tours', postcode: '37000', citycode: '37261',
      lng: 0.68172, lat: 47.39443, precision: 'adresse', source: 'demo' }, // centre de la place piétonne (tuiles OSM), vérifié le 10/12
    date, time: '18:00', timeZone: tz, startsAt: wallTimeToIso(date, '18:00', tz),
    category: 'sortie', icon: 'glass', note: 'Je connais une terrasse qui va te plaire.',
    status: 'active', visibility: 'private', createdAt: now, updatedAt: now,
  };
}
