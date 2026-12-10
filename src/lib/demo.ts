import type { Mission } from './types';
import { deviceTimeZone, wallTimeToIso } from './time';
import { CAFE } from './cafeScene';
import { SAINT_GATIEN } from './landmarks';

/**
 * Mission d'exemple « Un verre avec Clara », demain 18 h, au café Au Temps des Rois (Tours).
 * Elle vit uniquement en mémoire : jamais écrite dans IndexedDB, jamais mêlée aux vraies missions.
 * Ses modifications restent en mémoire ; « Supprimer » la masque durablement (simple drapeau local).
 */
export const DEMO_ID = 'demo-un-verre-avec-clara';
const HIDDEN_KEY = 'repere:demoHidden';

/**
 * Mode démo « cathédrale » (réversible, par l'adresse seulement) : ?demo=cathedrale l'active pour l'onglet,
 * ?demo=0 le coupe. Il remplace l'exemple du café par « Balade avec Clara » et ajoute le monument fait main.
 * Sans ce paramètre, l'appli est exactement la version publiée (rendu de comparaison « avant »).
 */
const MODE_KEY = 'repere:demoMode';
export const DEMO_CATHEDRALE_ID = 'demo-balade-avec-clara';
export const demoCathedrale: boolean = (() => {
  try {
    const q = new URLSearchParams(location.search).get('demo');
    if (q === 'cathedrale') sessionStorage.setItem(MODE_KEY, 'cathedrale');
    else if (q !== null) sessionStorage.removeItem(MODE_KEY);
    return sessionStorage.getItem(MODE_KEY) === 'cathedrale';
  } catch { return false; }
})();
const hiddenKey = () => (demoCathedrale ? `${HIDDEN_KEY}:cathedrale` : HIDDEN_KEY);

export const isDemo = (m: Pick<Mission, 'id'>) => m.id === DEMO_ID || m.id === DEMO_CATHEDRALE_ID;

export function demoHidden(): boolean {
  try { return localStorage.getItem(hiddenKey()) === '1'; } catch { return false; }
}
export function hideDemo() {
  try { localStorage.setItem(hiddenKey(), '1'); } catch { /* ignore */ }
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
  if (demoCathedrale) {
    const a = SAINT_GATIEN.anchor;
    return {
      id: DEMO_CATHEDRALE_ID, schemaVersion: 1, title: 'Balade avec Clara',
      place: { label: 'Place de la Cathédrale 37000 Tours', name: 'Parvis de la cathédrale Saint-Gatien', city: 'Tours', postcode: '37000', citycode: '37261',
        lng: a.lng, lat: a.lat, precision: 'adresse', source: 'demo' }, // parvis devant le portail central (src/lib/landmarks.ts)
      date, time: '18:00', timeZone: tz, startsAt: wallTimeToIso(date, '18:00', tz),
      category: 'sortie', icon: 'camera', note: 'On se retrouve devant le grand portail, et on remonte vers la Loire.',
      status: 'active', visibility: 'private', createdAt: now, updatedAt: now,
    };
  }
  return {
    id: DEMO_ID, schemaVersion: 1, title: 'Un verre avec Clara',
    place: { label: '3 Place Plumereau 37000 Tours', name: 'Au Temps des Rois', city: 'Tours', postcode: '37000', citycode: '37261',
      lng: CAFE.lng, lat: CAFE.lat, precision: 'adresse', source: 'demo' }, // seuil du café (décor 3D, src/lib/cafeScene.ts)
    date, time: '18:00', timeZone: tz, startsAt: wallTimeToIso(date, '18:00', tz),
    category: 'sortie', icon: 'glass', note: 'Je connais une terrasse qui va te plaire.',
    status: 'active', visibility: 'private', createdAt: now, updatedAt: now,
  };
}
