import { GEOCODER_URL } from './config';
import type { MissionPlace } from './types';

/**
 * Géocodeur : API de géocodage de la Géoplateforme (IGN), qui a repris l'API Adresse
 * de la Base Adresse Nationale. Couverture : France (adresses, voies, lieux-dits, communes).
 * Pas de clé. Saisie assistée autorisée (autocomplete), donc requêtes temporisées.
 */
export interface GeoResult extends MissionPlace {
  kind: string; // housenumber | street | locality | municipality
  context?: string;
}

export class GeocodeError extends Error {
  constructor(message: string, public offline = false) {
    super(message);
  }
}

interface BanFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    label: string; name: string; type: string; city?: string; postcode?: string;
    citycode?: string; id?: string; context?: string;
  };
}

export async function geocode(q: string, signal?: AbortSignal): Promise<GeoResult[]> {
  const url = new URL(GEOCODER_URL);
  url.searchParams.set('q', q);
  url.searchParams.set('limit', '7');
  url.searchParams.set('autocomplete', '1');
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new GeocodeError(
      navigator.onLine ? 'Le service de recherche ne répond pas. Réessayez dans un instant.' : 'Pas de connexion : la recherche d’adresse est indisponible.',
      !navigator.onLine,
    );
  }
  if (res.status === 429) throw new GeocodeError('Trop de recherches d’affilée. Patientez une seconde puis relancez.');
  if (!res.ok) throw new GeocodeError(`Le service de recherche a répondu une erreur (${res.status}). Relancez la recherche.`);
  const data = (await res.json()) as { features?: BanFeature[] };
  return (data.features ?? []).map((f) => {
    const p = f.properties;
    const isCommune = p.type === 'municipality';
    return {
      kind: p.type,
      label: p.label,
      name: p.name,
      city: p.city,
      postcode: p.postcode,
      citycode: p.citycode,
      context: p.context,
      lng: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      precision: isCommune ? 'commune' : 'adresse',
      source: 'Géoplateforme IGN (BAN)',
      sourceId: p.id,
    } satisfies GeoResult;
  });
}

export const kindLabel = (k: string) =>
  ({ housenumber: 'Adresse', street: 'Voie', locality: 'Lieu-dit', municipality: 'Commune' })[k] ?? 'Lieu';

/** Libellé de précision affiché dans le formulaire et la fiche. */
export const precisionLabel = (p: MissionPlace['precision']) => (p === 'commune' ? 'Commune' : p === 'lieu' ? 'Établissement' : 'Adresse');

/** On ne garde que les champs de lieu à sauvegarder. */
export function toPlace(r: GeoResult): MissionPlace {
  const { kind: _k, context: _c, ...place } = r;
  return place;
}
