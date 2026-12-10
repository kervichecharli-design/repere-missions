import type { MissionPlace } from './types';

/**
 * Lieux publics.
 * - Catégories (« coiffeur », « banque ») : points d'intérêt OpenStreetMap déjà contenus dans les tuiles
 *   OpenFreeMap (couche poi), lus dans la zone visible. Aucune requête en plus, couverture mondiale.
 * - Noms et adresses (« Café des Arts », « 12 rue Nationale ») : Photon (komoot), géocodeur OpenStreetMap
 *   mondial, gratuit, sans clé, usage raisonnable (requêtes temporisées, pas de saisie à chaque lettre).
 * Données © contributeurs OpenStreetMap (ODbL). Pas d'horaires, de photos ni d'avis : la source ne les fournit pas ici.
 */
export const PHOTON_URL: string = import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io';
/** Secours quand Photon est lent ou indisponible : Nominatim (OSM Foundation), une requête par recherche validée, jamais à la frappe. */
export const NOMINATIM_URL: string = import.meta.env.VITE_NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const IGN = 'https://data.geopf.fr/geocodage';

export interface PoiCategory {
  id: string;
  label: string;          // pluriel affiché sur la puce (« Coiffeurs »)
  one: string;            // singulier (« Coiffeur »)
  words: string[];        // mots reconnus dans la recherche
  match: [string, string?][]; // couples class / subclass OpenMapTiles
}

export const POI_CATEGORIES: PoiCategory[] = [
  { id: 'restaurant', label: 'Restaurants', one: 'Restaurant', words: ['restaurant', 'restaurants', 'resto', 'restos', 'manger'], match: [['restaurant'], ['fast_food']] },
  { id: 'bar', label: 'Bars', one: 'Bar', words: ['bar', 'bars', 'pub', 'pubs', 'boire un verre'], match: [['bar'], ['beer']] },
  { id: 'cafe', label: 'Cafés', one: 'Café', words: ['café', 'cafe', 'cafés', 'cafes', 'salon de thé'], match: [['cafe']] },
  { id: 'optician', label: 'Opticiens', one: 'Opticien', words: ['opticien', 'opticiens', 'opticienne', 'lunettes', 'lunetier'], match: [['optician']] },
  { id: 'hairdresser', label: 'Coiffeurs', one: 'Coiffeur', words: ['coiffeur', 'coiffeurs', 'coiffeuse', 'barbier', 'salon de coiffure'], match: [['hairdresser']] },
  { id: 'bakery', label: 'Boulangeries', one: 'Boulangerie', words: ['boulangerie', 'boulangeries', 'pain', 'patisserie', 'pâtisserie'], match: [['bakery']] },
  { id: 'pharmacy', label: 'Pharmacies', one: 'Pharmacie', words: ['pharmacie', 'pharmacies'], match: [['pharmacy']] },
  { id: 'bank', label: 'Banques', one: 'Banque', words: ['banque', 'banques', 'distributeur', 'dab'], match: [['bank'], ['atm']] },
  { id: 'school', label: 'Écoles', one: 'École', words: ['école', 'ecole', 'écoles', 'ecoles', 'collège', 'college', 'lycée', 'lycee', 'université', 'universite', 'crèche', 'creche'], match: [['school'], ['college'], ['kindergarten']] },
  { id: 'station', label: 'Gares', one: 'Gare', words: ['gare', 'gares', 'train', 'tram', 'métro', 'metro'], match: [['railway']] },
  { id: 'shop', label: 'Magasins', one: 'Magasin', words: ['magasin', 'magasins', 'boutique', 'boutiques', 'supermarché', 'supermarche', 'courses', 'épicerie', 'epicerie'], match: [['shop'], ['grocery'], ['clothing_store'], ['convenience'], ['supermarket'], ['butcher'], ['library', 'books']] },
  { id: 'park', label: 'Parcs', one: 'Parc', words: ['parc', 'parcs', 'jardin', 'jardins', 'square'], match: [['park'], ['garden', 'garden']] },
  { id: 'sport', label: 'Sport', one: 'Sport', words: ['salle de sport', 'sport', 'fitness', 'gym', 'piscine', 'stade', 'escalade'], match: [['sports_centre'], ['fitness'], ['stadium'], ['swimming_pool', 'swimming_area']] },
  { id: 'doctor', label: 'Santé', one: 'Santé', words: ['médecin', 'medecin', 'docteur', 'dentiste', 'hôpital', 'hopital', 'clinique', 'santé', 'sante'], match: [['doctors'], ['dentist'], ['hospital']] },
  { id: 'culture', label: 'Culture', one: 'Culture', words: ['musée', 'musee', 'cinéma', 'cinema', 'théâtre', 'theatre', 'bibliothèque', 'bibliotheque', 'galerie'], match: [['museum'], ['cinema'], ['theatre'], ['library'], ['art_gallery', 'gallery']] },
  { id: 'hotel', label: 'Hôtels', one: 'Hôtel', words: ['hôtel', 'hotel', 'hôtels', 'hotels', 'dormir'], match: [['lodging']] },
];

/** Libellé français d'un point d'intérêt OpenMapTiles ou d'un résultat Photon. */
const SUB_FR: Record<string, string> = {
  restaurant: 'Restaurant', fast_food: 'Restauration rapide', bar: 'Bar', pub: 'Pub', cafe: 'Café', hairdresser: 'Coiffeur',
  bakery: 'Boulangerie', pharmacy: 'Pharmacie', bank: 'Banque', atm: 'Distributeur', school: 'École', college: 'Enseignement supérieur',
  university: 'Université', kindergarten: 'École maternelle', station: 'Gare', tram_stop: 'Arrêt de tram', supermarket: 'Supermarché',
  convenience: 'Épicerie', clothes: 'Vêtements', books: 'Librairie', library: 'Bibliothèque', park: 'Parc', garden: 'Jardin',
  sports_centre: 'Centre sportif', fitness_centre: 'Salle de sport', swimming_pool: 'Piscine', stadium: 'Stade', doctors: 'Médecin',
  dentist: 'Dentiste', hospital: 'Hôpital', museum: 'Musée', cinema: 'Cinéma', theatre: 'Théâtre', hotel: 'Hôtel', butcher: 'Boucherie',
  beauty: 'Institut de beauté', optician: 'Opticien', florist: 'Fleuriste', post_office: 'Bureau de poste', townhall: 'Mairie',
  place_of_worship: 'Lieu de culte', shop: 'Commerce', grocery: 'Épicerie', clothing_store: 'Vêtements', shoes: 'Chaussures',
  hardware: 'Quincaillerie', doityourself: 'Bricolage', car: 'Garage automobile', car_repair: 'Garage', fuel: 'Station-service',
  police: 'Police', post: 'Poste', jewelry: 'Bijouterie', mobile_phone: 'Téléphonie', electronics: 'Électronique', furniture: 'Ameublement',
  laundry: 'Laverie', dry_cleaning: 'Pressing', travel_agency: 'Agence de voyages', estate_agent: 'Agence immobilière', bicycle: 'Vélos',
  pet: 'Animalerie', veterinary: 'Vétérinaire', tobacco: 'Tabac', newsagent: 'Presse', alcohol: 'Cave', wine: 'Cave à vins',
  deli: 'Traiteur', confectionery: 'Confiserie', chocolate: 'Chocolatier', pastry: 'Pâtisserie', cheese: 'Fromagerie', greengrocer: 'Primeur',
  department_store: 'Grand magasin', mall: 'Centre commercial', gift: 'Cadeaux', toys: 'Jouets', sports: 'Sport', music: 'Musique',
  copyshop: 'Reprographie', photo: 'Photographe', tattoo: 'Tatoueur', massage: 'Massage', nails: 'Onglerie', cosmetics: 'Cosmétiques',
  perfumery: 'Parfumerie', bag: 'Maroquinerie', interior_decoration: 'Décoration', kitchen: 'Cuisines', variety_store: 'Bazar',
  bookmaker: 'Paris sportifs', lottery: 'Loterie', money_lender: 'Prêt', bureau_de_change: 'Bureau de change', clinic: 'Clinique',
  physiotherapist: 'Kinésithérapeute', nursing_home: 'Maison de retraite', social_facility: 'Aide sociale', community_centre: 'Centre social',
  arts_centre: 'Centre culturel', attraction: 'Attraction', viewpoint: 'Point de vue', zoo: 'Zoo', playground: 'Aire de jeux',
  information: 'Information', toilets: 'Toilettes', drinking_water: 'Point d’eau', fountain: 'Fontaine', memorial: 'Mémorial', monument: 'Monument',
  castle: 'Château', ruins: 'Ruines', church: 'Église', bus: 'Arrêt de bus', bus_stop: 'Arrêt de bus', parking: 'Parking',
  bicycle_parking: 'Parking vélos', bicycle_rental: 'Location de vélos', charging_station: 'Borne de recharge', car_rental: 'Location de voitures',
  taxi: 'Taxi', ferry_terminal: 'Embarcadère', aerodrome: 'Aérodrome', marina: 'Port de plaisance', golf: 'Golf', pitch: 'Terrain de sport',
  lodging: 'Hébergement', guest_house: 'Chambre d’hôtes', hostel: 'Auberge de jeunesse', camp_site: 'Camping', motel: 'Motel',
  food_court: 'Aire de restauration', biergarten: 'Brasserie', beer: 'Bar', alcohol_shop: 'Cave', fitness: 'Salle de sport',
  railway: 'Gare', town_hall: 'Mairie', courthouse: 'Tribunal', fire_station: 'Pompiers', prison: 'Prison', embassy: 'Ambassade',
  grave_yard: 'Cimetière', cemetery: 'Cimetière', stationery: 'Papeterie', optometrist: 'Opticien', hearing_aids: 'Audioprothésiste',
  medical_supply: 'Matériel médical', erotic: 'Boutique pour adultes', second_hand: 'Dépôt-vente', charity: 'Boutique solidaire',
  hairdresser_supply: 'Fournitures coiffure', convenience_store: 'Épicerie', art_gallery: 'Galerie d’art', gallery: 'Galerie d’art', ice_cream: 'Glacier', nightclub: 'Boîte de nuit', marketplace: 'Marché', artwork: 'Œuvre d’art',
};
/** Catégorie précise en français ; « Établissement » quand la source n'en donne pas (ou une que l'on ne sait pas traduire). */
export const poiLabel = (cls?: string, sub?: string) => SUB_FR[sub ?? ''] ?? SUB_FR[cls ?? ''] ?? 'Établissement';

export function poiMatches(cat: PoiCategory, cls: string, sub: string) {
  return cat.match.some(([c, s]) => (c === cls || c === sub) && (!s || s === sub));
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/**
 * « coiffeur à Tours » → catégorie + ville ; « banque » → catégorie seule (zone visible) ;
 * « Café des Arts Tours » → texte libre.
 */
export function parseQuery(q: string): { cat?: PoiCategory; where?: string; text: string } {
  const t = norm(q);
  for (const cat of POI_CATEGORIES) {
    for (const w of [...cat.words].sort((a, b) => b.length - a.length)) {
      const nw = norm(w);
      if (t === nw) return { cat, text: q };
      const m = t.match(new RegExp(`^${nw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?:a|au|aux|en|dans|sur|pres de|vers|de)?\\s*(.+)$`));
      if (m) return { cat, where: q.slice(q.length - m[1].length).trim(), text: q };
    }
  }
  return { text: q };
}

export interface PlaceResult {
  id: string;
  name: string;
  category: string;       // libellé français
  address: string;        // une ligne
  city?: string;
  postcode?: string;
  country?: string;
  lng: number;
  lat: number;
  kind: 'poi' | 'address' | 'city';
  extent?: [number, number, number, number]; // [ouest, sud, est, nord]
  source: string;
  website?: string;
  phone?: string;
  hours?: string;
  /** Département, région ou pays : pour distinguer les homonymes. */
  area?: string;
}

export class PlaceError extends Error {}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | number | number[] | undefined> & { extent?: number[] };
}

function fromPhoton(f: PhotonFeature): PlaceResult {
  const p = f.properties;
  const s = (k: string) => (p[k] == null ? undefined : String(p[k]));
  const key = s('osm_key'), val = s('osm_value'), type = s('type');
  const isCity = key === 'place' && ['city', 'town', 'village', 'municipality', 'hamlet', 'suburb', 'province', 'state'].includes(val ?? ''); // Tokyo : « province » dans OSM
  const isAddr = !isCity && (type === 'house' && !s('name') || key === 'building' || key === 'highway');
  const street = [s('housenumber'), s('street')].filter(Boolean).join(' ');
  const city = s('city') ?? (isCity ? s('name') : undefined);
  const name = s('name') ?? (street || city || 'Lieu');
  const e = p.extent as number[] | undefined;
  return {
    id: `${s('osm_type')}${s('osm_id')}`,
    name,
    category: isCity ? (val === 'province' || val === 'state' ? 'Ville-région' : 'Commune') : isAddr ? 'Adresse' : poiLabel(key, val),
    address: [street !== name ? street : '', [s('postcode'), city].filter(Boolean).join(' '), s('country') !== 'France' ? s('country') : '']
      .filter(Boolean).join(', '),
    city, postcode: s('postcode'), country: s('country'),
    lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    kind: isCity ? 'city' : isAddr ? 'address' : 'poi',
    extent: e && e.length === 4 ? [e[0], e[3], e[2], e[1]] : undefined,
    source: 'OpenStreetMap (Photon)',
    area: [s('county') ?? s('state'), s('country') !== 'France' ? s('country') : ''].filter(Boolean).join(', ') || undefined,
  };
}

async function photon(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<PlaceResult[]> {
  const url = new URL(path, PHOTON_URL);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 6000);
  signal?.addEventListener('abort', () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(url, { signal: ctrl.signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new PlaceError(navigator.onLine ? 'Le service de recherche de lieux ne répond pas. Réessayez dans un instant.' : 'Pas de connexion : la recherche de lieux est indisponible.');
  } finally {
    window.clearTimeout(timer);
  }
  if (res.status === 429) throw new PlaceError('Trop de recherches d’affilée. Patientez quelques secondes.');
  if (!res.ok) throw new PlaceError(`Le service de recherche a répondu une erreur (${res.status}).`);
  const d = (await res.json()) as { features?: PhotonFeature[] };
  return (d.features ?? []).map(fromPhoton);
}

// ---------- Secours : Nominatim ----------
interface NomItem {
  osm_type: string; osm_id: number; lat: string; lon: string; category: string; type: string; addresstype?: string; name?: string;
  display_name: string; boundingbox?: string[]; address?: Record<string, string>; extratags?: Record<string, string> | null;
}
function fromNominatim(n: NomItem): PlaceResult {
  const a = n.address ?? {};
  const isCity = ['city', 'town', 'village', 'municipality', 'hamlet'].includes(n.addresstype ?? '') || (n.category === 'boundary' && n.type === 'administrative');
  const isAddr = !isCity && (n.category === 'place' && n.type === 'house' || n.category === 'building' || n.category === 'highway');
  const city = a.city ?? a.town ?? a.village ?? a.municipality;
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const name = n.name || street || city || n.display_name.split(',')[0];
  const bb = n.boundingbox?.map(Number);
  const x = n.extratags ?? {};
  return {
    id: `${n.osm_type.charAt(0).toUpperCase()}${n.osm_id}`,
    name,
    category: isCity ? 'Commune' : isAddr ? 'Adresse' : poiLabel(n.category, n.type),
    address: [street !== name ? street : '', [a.postcode, city].filter(Boolean).join(' '), a.country && a.country !== 'France' ? a.country : ''].filter(Boolean).join(', '),
    city, postcode: a.postcode, country: a.country,
    lng: Number(n.lon), lat: Number(n.lat),
    kind: isCity ? 'city' : isAddr ? 'address' : 'poi',
    extent: bb && bb.length === 4 && isCity ? [bb[2], bb[0], bb[3], bb[1]] : undefined,
    source: 'OpenStreetMap (Nominatim)',
    website: x.website ?? x['contact:website'], phone: x.phone ?? x['contact:phone'], hours: x.opening_hours,
    area: [a.county ?? a.state, a.country && a.country !== 'France' ? a.country : ''].filter(Boolean).join(', ') || undefined,
  };
}
async function getJson<T>(url: URL, signal?: AbortSignal, ms = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 429) throw new PlaceError('Trop de recherches d’affilée. Patientez quelques secondes.');
    if (!res.ok) throw new PlaceError(`Le service de recherche a répondu une erreur (${res.status}).`);
    return (await res.json()) as T;
  } catch (e) {
    if (signal?.aborted || e instanceof PlaceError) throw e;
    throw new PlaceError(navigator.onLine ? 'Les services de recherche de lieux ne répondent pas. Réessayez dans un instant.' : 'Pas de connexion : la recherche de lieux est indisponible.');
  } finally {
    window.clearTimeout(timer);
  }
}
async function nominatim(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<PlaceResult[]> {
  const url = new URL(path, NOMINATIM_URL);
  for (const [k, v] of Object.entries({ format: 'jsonv2', addressdetails: '1', extratags: '1', 'accept-language': 'fr', ...params })) url.searchParams.set(k, v);
  const d = await getJson<NomItem[] | NomItem>(url, signal);
  return (Array.isArray(d) ? d : 'lat' in d ? [d] : []).map(fromNominatim);
}
/** Photon d'abord (orienté vers la zone regardée) ; s'il est lent ou en panne, Nominatim. */
async function withFallback(first: () => Promise<PlaceResult[]>, second: () => Promise<PlaceResult[]>, signal?: AbortSignal) {
  try {
    return await first();
  } catch (e) {
    if (signal?.aborted) throw e;
    return second();
  }
}

// ---------- IGN (France) : communes et adresse d'un point, rapides et fiables ----------
/** « 37, Indre-et-Loire, Centre-Val de Loire » → « Indre-et-Loire (37) » */
const dept = (ctx: string) => { const [n, d] = ctx.split(', '); return d ? `${d} (${n})` : ctx; };
interface IgnFeature { geometry: { coordinates: [number, number] }; properties: Record<string, string | number> }
export const norm2 = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-'’]/g, ' ').replace(/\s+/g, ' ').trim();
async function ignCities(q: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const url = new URL(`${IGN}/search`);
  url.searchParams.set('q', q); url.searchParams.set('index', 'address'); url.searchParams.set('type', 'municipality'); url.searchParams.set('limit', '5');
  try {
    const d = await getJson<{ features?: IgnFeature[] }>(url, signal, 5000);
    return (d.features ?? []).map((f) => ({
      id: `ign${f.properties.citycode}`, name: String(f.properties.name), category: 'Commune', address: '', area: dept(String(f.properties.context)),
      city: String(f.properties.name), postcode: String(f.properties.postcode), country: 'France',
      lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], kind: 'city' as const, source: 'Géoplateforme IGN',
    }));
  } catch (e) {
    if (signal?.aborted) throw e;
    return [];
  }
}

/** Recherche par nom ou adresse, orientée vers la zone regardée (sans s'y limiter). */
export function searchPlaces(q: string, near: { lng: number; lat: number; zoom: number }, signal?: AbortSignal) {
  const d = Math.max(0.05, 40 / 2 ** Math.min(16, Math.max(6, near.zoom)) * 8); // demi-côté de la zone favorisée, en degrés
  return withFallback(
    () => photon('/api/', { q, limit: '12', lang: 'fr', lat: near.lat.toFixed(4), lon: near.lng.toFixed(4), zoom: String(Math.round(Math.min(16, Math.max(8, near.zoom)))) }, signal),
    () => nominatim('/search', { q, limit: '12', viewbox: [near.lng - d, near.lat + d, near.lng + d, near.lat - d].map((x) => x.toFixed(4)).join(',') }, signal),
    signal,
  );
}

/** Adresses, rues et communes françaises (Base Adresse Nationale via l'IGN). */
async function ignSearch(q: string, signal?: AbortSignal): Promise<(PlaceResult & { score: number })[]> {
  const url = new URL(`${IGN}/search`);
  url.searchParams.set('q', q); url.searchParams.set('index', 'address'); url.searchParams.set('limit', '6');
  try {
    const d = await getJson<{ features?: IgnFeature[] }>(url, signal, 5000);
    return (d.features ?? []).map((f) => {
      const p = f.properties;
      const type = String(p.type);
      const city = String(p.city ?? p.name);
      const isCity = type === 'municipality';
      return {
        id: `ign${p.id}`, name: isCity ? String(p.name) : String(p.name), category: isCity ? 'Commune' : type === 'street' ? 'Rue' : type === 'locality' ? 'Lieu-dit' : 'Adresse',
        address: isCity ? '' : `${p.postcode} ${city}`, city, postcode: String(p.postcode), country: 'France', area: dept(String(p.context)),
        lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], kind: (isCity ? 'city' : 'address') as PlaceResult['kind'],
        source: 'Géoplateforme IGN', score: Number(p.score ?? 0),
      };
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    return [];
  }
}

const near = (a: PlaceResult, b: PlaceResult) => {
  const dx = (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180), dy = a.lat - b.lat;
  return Math.hypot(dx, dy) * 111_000 < (a.kind === 'city' || b.kind === 'city' ? 5000 : 80);
};

/**
 * Recherche libre (ville, adresse, nom d'établissement) :
 * lieux visibles sur la carte (mêmes données que les points), adresses et communes françaises (IGN),
 * puis le reste du monde (Photon, secours Nominatim). Ordre : correspondance exacte d'abord.
 */
export async function searchAll(q: string, zone: { lng: number; lat: number; zoom: number }, local: PlaceResult[], signal?: AbortSignal): Promise<PlaceResult[]> {
  const nq = norm2(q);
  const [fr, world] = await Promise.all([
    ignSearch(q, signal),
    searchPlaces(q, zone, signal).catch((e) => { if (signal?.aborted) throw e; return null; }),
  ]);
  if (!fr.length && world === null && !local.length) throw new PlaceError('Les services de recherche ne répondent pas. Réessayez dans un instant.');
  const isAddr = /^\s*\d/.test(q);
  const exactCity = (p: PlaceResult) => p.kind === 'city' && norm2(p.name) === nq;
  const frGood = fr.filter((r) => (r.kind === 'city' ? norm2(r.name) === nq || r.score > 0.85 : r.score > (isAddr ? 0.5 : 0.75)));
  const ordered: PlaceResult[] = [
    ...frGood.filter(exactCity), ...(world ?? []).filter(exactCity),
    ...(isAddr ? frGood.filter((r) => r.kind === 'address') : []),
    ...local,
    ...frGood, ...(world ?? []),
  ];
  const out: PlaceResult[] = [];
  for (const r of ordered) {
    if (out.some((o) => o.id === r.id || (norm2(o.name) === norm2(r.name) && o.kind === r.kind && near(o, r)))) continue;
    const { score: _s, ...clean } = r as PlaceResult & { score?: number };
    out.push(clean);
  }
  return out.slice(0, 15);
}

/** Communes correspondant à un nom, partout dans le monde (champ « Ma ville »). France via l'IGN, ailleurs via OSM. */
export async function findCities(q: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const [fr, world] = await Promise.all([
    ignCities(q, signal),
    nominatim('/search', { q, limit: '6', featureType: 'settlement' }, signal).catch((e) => { if (signal?.aborted) throw e; return [] as PlaceResult[]; }),
  ]);
  const out = [...fr.filter((c) => norm2(c.name).startsWith(norm2(q).slice(0, 3))), ...world.filter((w) => w.kind === 'city' && w.country !== 'France')];
  if (!out.length && !fr.length && !world.length) throw new PlaceError('Les services de recherche de communes ne répondent pas. Réessayez dans un instant.');
  return out.slice(0, 6);
}

/** Une ville par son nom : commune française si le nom correspond exactement, sinon recherche mondiale. */
export async function findCity(q: string, signal?: AbortSignal): Promise<PlaceResult | null> {
  const fr = (await ignCities(q, signal)).find((c) => norm2(c.name) === norm2(q));
  if (fr) return fr;
  const r = await withFallback(
    () => photon('/api/', { q, limit: '5', lang: 'fr', osm_tag: 'place' }, signal),
    () => nominatim('/search', { q, limit: '5', featureType: 'settlement' }, signal),
    signal,
  );
  return r.find((x) => x.kind === 'city') ?? r[0] ?? null;
}

/** Adresse la plus proche d'un point (fiche d'un lieu touché sur la carte). IGN en France, OSM ailleurs. */
export async function reverse(lng: number, lat: number, signal?: AbortSignal): Promise<PlaceResult | null> {
  const url = new URL(`${IGN}/reverse`);
  url.searchParams.set('lon', String(lng)); url.searchParams.set('lat', String(lat)); url.searchParams.set('limit', '1'); url.searchParams.set('index', 'address');
  try {
    const d = await getJson<{ features?: IgnFeature[] }>(url, signal, 5000);
    const f = d.features?.[0];
    if (f && Number(f.properties.distance ?? 999) < 50) { // au-delà, l'adresse risque d'être celle du voisin
      const p = f.properties;
      return { id: `ign${p.id}`, name: String(p.name), category: 'Adresse', address: `${p.postcode} ${p.city}`, city: String(p.city), postcode: String(p.postcode), country: 'France',
        lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], kind: 'address', source: 'Géoplateforme IGN' };
    }
  } catch (e) { if (signal?.aborted) throw e; }
  const r = await withFallback(
    () => photon('/reverse', { lon: String(lng), lat: String(lat), lang: 'fr', limit: '1' }, signal),
    () => nominatim('/reverse', { lon: String(lng), lat: String(lat), zoom: '18' }, signal),
    signal,
  );
  return r[0] ?? null;
}

/** Lieu public → lieu de mission (coordonnées du point de l'établissement). */
export function placeToMission(p: PlaceResult): MissionPlace {
  const isCity = p.kind === 'city';
  return {
    label: isCity ? p.name : [p.name, p.address].filter(Boolean).join(', '),
    name: p.name,
    city: p.city,
    postcode: p.postcode,
    lng: p.lng,
    lat: p.lat,
    precision: isCity ? 'commune' : p.kind === 'poi' ? 'lieu' : 'adresse',
    source: p.source,
    sourceId: p.id,
    category: p.kind === 'poi' ? p.category : undefined,
  };
}
