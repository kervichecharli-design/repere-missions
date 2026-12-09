/**
 * « Ma ville » : commune de base de l'appli, sans GPS. La carte s'ouvre au-dessus d'elle
 * et « Ma ville » y ramène. Valeur initiale : Ballan-Miré. Sauvegardée sur l'appareil.
 */
export interface HomeCity {
  name: string;
  lng: number;
  lat: number;
  /** Emprise [ouest, sud, est, nord] de la commune, si connue. */
  bbox?: [number, number, number, number];
}

const KEY = 'repere:homeCity';
export const DEFAULT_HOME: HomeCity = { name: 'Ballan-Miré', lng: 0.6075, lat: 47.3435, bbox: [0.567, 47.315, 0.648, 47.371] };

export function homeCity(): HomeCity {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as HomeCity | null;
    if (v && Number.isFinite(v.lng) && Number.isFinite(v.lat) && v.name) return v;
  } catch { /* stockage indisponible */ }
  return DEFAULT_HOME;
}

const listeners = new Set<(c: HomeCity) => void>();
export function setHomeCity(c: HomeCity) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
  listeners.forEach((f) => f(c));
}
export function onHomeCity(f: (c: HomeCity) => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** Cadrage « commune et alentours » : l'emprise élargie d'un tiers, ou ~6 km autour du centre. */
export function homeView(c: HomeCity = homeCity()): [[number, number], [number, number]] {
  const [w, s, e, n] = c.bbox ?? [c.lng - 0.04, c.lat - 0.027, c.lng + 0.04, c.lat + 0.027];
  const mx = (e - w) * 0.35, my = (n - s) * 0.35;
  return [[w - mx, s - my], [e + mx, n + my]];
}
