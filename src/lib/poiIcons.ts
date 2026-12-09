import type { IconId } from './types';
/**
 * Pictogrammes des lieux publics : une seule famille au trait (grille 24 × 24, trait 1.8),
 * utilisée dans l'infobulle, la fiche du lieu et les résultats de recherche.
 */
export type PoiIconId =
  | 'glasses' | 'scissors' | 'cutlery' | 'glass' | 'cup' | 'bread' | 'cross' | 'bank' | 'school' | 'train'
  | 'bag' | 'tree' | 'dumbbell' | 'health' | 'ticket' | 'bed' | 'city' | 'home' | 'pin' | 'book' | 'flower' | 'car' | 'paw';

const P: Record<PoiIconId, string> = {
  glasses: '<circle cx="6.8" cy="14" r="3.3"/><circle cx="17.2" cy="14" r="3.3"/><path d="M10.1 13.4c1.2-.8 2.6-.8 3.8 0M3.6 13.2 5.2 8.5h1.6M20.4 13.2l-1.6-4.7h-1.6"/>',
  scissors: '<circle cx="6.5" cy="6.8" r="2.6"/><circle cx="6.5" cy="17.2" r="2.6"/><path d="M8.6 8.4 19.5 18M8.6 15.6 19.5 6"/>',
  cutlery: '<path d="M6.5 3.5v6a2.3 2.3 0 0 0 4.6 0v-6M8.8 3.5V21M17.5 21V3.5c-2.4 1.6-3.4 4.3-3.4 7.6v2.4h3.4"/>',
  glass: '<path d="M7 3.5h10l-.8 5.3a4.2 4.2 0 0 1-8.4 0z"/><path d="M12 13v7M8.5 20.5h7M7.6 7h8.8"/>',
  cup: '<path d="M4.5 9.5h11.5v4.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c-.7.9-.7 1.9 0 2.8M11.6 3.5c-.7.9-.7 1.9 0 2.8"/>',
  bread: '<path d="M4.5 11.2a7.5 5.3 0 0 1 15 0V18a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z"/><path d="M9 9.8l1 3M13.2 9.3l1 3"/>',
  cross: '<path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z"/>',
  bank: '<circle cx="12" cy="12" r="8.5"/><path d="M15.6 8.6a4.4 4.4 0 1 0 0 6.8M7 10.7h6.2M7 13.3h6.2"/>',
  school: '<path d="M2.5 9.3 12 4.8l9.5 4.5L12 13.8z"/><path d="M6.5 11.3v4.4c3 2.4 8 2.4 11 0v-4.4M21.5 9.3v5"/>',
  train: '<rect x="6" y="3.5" width="12" height="13" rx="3"/><path d="M6 10.5h12M9 20.5l1.6-4M15 20.5l-1.6-4"/><circle cx="9.5" cy="13.4" r=".6"/><circle cx="14.5" cy="13.4" r=".6"/>',
  bag: '<path d="M5 8h14l-1.1 12.5H6.1z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
  tree: '<path d="M12 21v-6.5"/><path d="M12 14.5c-3.9 0-6.3-2.4-6.3-5.5S8.4 3.5 12 3.5s6.3 2.4 6.3 5.5-2.4 5.5-6.3 5.5z"/>',
  dumbbell: '<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',
  health: '<path d="M12 20s-7.3-4.5-7.3-10a4.2 4.2 0 0 1 7.3-2.8A4.2 4.2 0 0 1 19.3 10c0 5.5-7.3 10-7.3 10z"/><path d="M12 10v4.5M9.8 12.2h4.4"/>',
  ticket: '<path d="M3.5 7.5h17v3a1.8 1.8 0 0 0 0 3.6v3h-17v-3a1.8 1.8 0 0 0 0-3.6z"/><path d="M14.5 7.5v10" stroke-dasharray="1.6 1.8"/>',
  bed: '<path d="M3.5 18.5v-12M3.5 14h17v4.5M20.5 14v-2.2a3 3 0 0 0-3-3H11V14"/><circle cx="7.2" cy="11.2" r="1.8"/>',
  city: '<path d="M4 20.5V9.5l5-2.8v13.8M9 20.5V4h7v16.5M16 20.5v-9h4v9M3 20.5h18M11.5 7.5h2M11.5 10.5h2M11.5 13.5h2"/>',
  home: '<path d="M4 11.2 12 4.5l8 6.7"/><path d="M6.2 9.6v10.4h11.6V9.6M10 20v-5h4v5"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  book: '<path d="M12 6.5c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/>',
  flower: '<circle cx="12" cy="9" r="2"/><path d="M12 11v9.5M12 7c0-2.3 1.2-3.5 2.6-3.5S17 5 15.5 7.3M12 7c0-2.3-1.2-3.5-2.6-3.5S7 5 8.5 7.3M14 9.6c2.3.4 3.3 1.8 2.8 3.1s-2.5 1.6-3.9-.6M10 9.6c-2.3.4-3.3 1.8-2.8 3.1s2.5 1.6 3.9-.6M12 17c1.5-2 4-2.5 5.5-2M12 17c-1.5-2-4-2.5-5.5-2"/>',
  car: '<path d="M4 16.5v-4l2-5h12l2 5v4z"/><path d="M4 12.5h16M6.5 16.5v2M17.5 16.5v2"/><circle cx="7.5" cy="14.5" r=".8"/><circle cx="16.5" cy="14.5" r=".8"/>',
  paw: '<circle cx="7" cy="10" r="1.8"/><circle cx="10.2" cy="6.5" r="1.8"/><circle cx="13.8" cy="6.5" r="1.8"/><circle cx="17" cy="10" r="1.8"/><path d="M12 11.5c-2.6 0-4.8 3-4.8 5.3 0 1.6 1.3 2.4 2.6 2.2 1-.2 1.4-.6 2.2-.6s1.2.4 2.2.6c1.3.2 2.6-.6 2.6-2.2 0-2.3-2.2-5.3-4.8-5.3z"/>',
};

/** Choix du pictogramme d'après la catégorie française affichée (même logique partout). */
const RULES: [RegExp, PoiIconId][] = [
  [/opticien|lunett|audioproth/i, 'glasses'],
  [/coiff|barbier|onglerie|beauté|tatou|cosmét|parfum|massage/i, 'scissors'],
  [/restaura|rapide|traiteur|aire de restauration|pizz|kebab|sushi|crêper/i, 'cutlery'],
  [/\bbar\b|pub|brasserie|boîte de nuit|cave|vins/i, 'glass'],
  [/café|salon de thé|glacier|confiserie|chocolat/i, 'cup'],
  [/boulang|pâtiss|fromag|primeur|boucherie/i, 'bread'],
  [/pharmac/i, 'cross'],
  [/banque|distributeur|change|prêt/i, 'bank'],
  [/école|collège|lycée|universit|enseignement|crèche|maternelle/i, 'book'],
  [/gare|tram|métro|arrêt|embarcad|aérodrome/i, 'train'],
  [/biblioth|librair|presse|papeterie/i, 'book'],
  [/fleur/i, 'flower'],
  [/garage|station-service|location de voitures|parking|recharge|taxi/i, 'car'],
  [/animal|vétérin/i, 'paw'],
  [/parc|jardin|aire de jeux|point de vue|zoo/i, 'tree'],
  [/sport|piscine|stade|fitness|golf|terrain|escalade|vélo/i, 'dumbbell'],
  [/médecin|dentiste|hôpital|clinique|kiné|santé|infirm|médical|retraite/i, 'health'],
  [/musée|cinéma|théâtre|galerie|culturel|attraction|monument|château|musique|spectacle/i, 'ticket'],
  [/hôtel|hébergement|chambre d|auberge|camping|motel/i, 'bed'],
  [/commerce|magasin|supermarché|épicerie|vêtement|chaussure|bijout|bazar|cadeau|jouet|bricolage|quincaill|électron|téléphon|ameubl|décor|maroquin|dépôt|centre commercial|grand magasin|marché|tabac|boutique/i, 'bag'],
];

export function poiIconId(p: { category: string; kind?: string }): PoiIconId {
  if (p.kind === 'city' || p.category === 'Commune') return 'city';
  if (p.kind === 'address' || p.category === 'Adresse' || p.category === 'Rue') return 'home';
  for (const [re, id] of RULES) if (re.test(p.category)) return id;
  return 'pin';
}

export const poiIconSvg = (id: PoiIconId, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[id]}</svg>`;

/** Pictogramme de mission correspondant à celui d'une enseigne (même dessin partout). */
const TO_MISSION: Partial<Record<PoiIconId, IconId>> = {
  glasses: 'glasses', scissors: 'scissors', cutlery: 'food', glass: 'glass', cup: 'cup', bread: 'bread', cross: 'medical',
  bank: 'euro', school: 'book', book: 'book', bag: 'bag', health: 'medical', dumbbell: 'run', ticket: 'star', flower: 'heart',
};
export const missionIconForPlace = (p: { category: string; kind?: string }): IconId => TO_MISSION[poiIconId(p)] ?? 'pin';
/** Tracé brut (grille 24) réutilisé par les pictogrammes de mission. */
export const poiPath = (id: PoiIconId) => P[id];
