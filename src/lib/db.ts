import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Mission } from './types';

interface RepereDB extends DBSchema {
  missions: { key: string; value: Mission; indexes: { byStatus: string; byStart: string } };
}

let dbp: Promise<IDBPDatabase<RepereDB>> | null = null;
const db = () =>
  (dbp ??= openDB<RepereDB>('repere', 1, {
    upgrade(d) {
      const s = d.createObjectStore('missions', { keyPath: 'id' });
      s.createIndex('byStatus', 'status');
      s.createIndex('byStart', 'startsAt');
    },
  }));

export async function loadMissions(): Promise<Mission[]> {
  return (await db()).getAll('missions');
}
export async function saveMission(m: Mission): Promise<void> {
  await (await db()).put('missions', m);
}
export async function deleteMission(id: string): Promise<void> {
  await (await db()).delete('missions', id);
}
/** Demande au navigateur de ne pas effacer les données en cas de manque d'espace. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
export const newId = () =>
  crypto.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
