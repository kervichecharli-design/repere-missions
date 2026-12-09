import type { IconId } from './types';
import { poiPath } from './poiIcons';

/** Pictogrammes originaux, tracés au trait dans une grille de 24 × 24. */
export const ICONS: Record<IconId, { label: string; svg: string }> = {
  calendar: { label: 'Agenda', svg: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none"/>' },
  scissors: { label: 'Ciseaux', svg: '<circle cx="6.5" cy="6.5" r="2.8"/><circle cx="6.5" cy="17.5" r="2.8"/><path d="M8.6 8.4 20 19M8.6 15.6 20 5M12.2 12h.01"/>' },
  glass: { label: 'Verre', svg: '<path d="M6.5 3.5h11L16 10a4 4 0 0 1-8 0z"/><path d="M12 14v6.5M8 20.5h8M7.6 7h8.8"/>' },
  run: { label: 'Course', svg: '<circle cx="15" cy="4.5" r="2"/><path d="M13.5 8 10 12l3 2.5-1.5 6.5M10 12l-4 .5M13.5 8l3 3 3.5-.5M11 15.5 8 20.5"/>' },
  camera: { label: 'Appareil photo', svg: '<path d="M3.5 8.5h3.2L8.8 5.5h6.4l2.1 3h3.2v11h-17z"/><circle cx="12" cy="13.5" r="3.4"/>' },
  star: { label: 'Étoile', svg: '<path d="m12 3.2 2.6 5.6 6.1.7-4.5 4.1 1.2 6.1L12 16.6l-5.4 3.1 1.2-6.1-4.5-4.1 6.1-.7z"/>' },
  heart: { label: 'Cœur', svg: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>' },
  music: { label: 'Musique', svg: '<path d="M9 18V6.5l10-2.5v11.5"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>' },
  food: { label: 'Repas', svg: '<path d="M6.5 3v6.5a2.5 2.5 0 0 0 5 0V3M9 12v9M17.5 3c-2.3 2.2-2.3 7 0 8.5V21"/>' },
  medical: { label: 'Santé', svg: '<path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6z"/>' },
  cart: { label: 'Courses', svg: '<path d="M3 4h2.5l2.4 11h10.3l2.1-8H6.6"/><circle cx="9.5" cy="19" r="1.6"/><circle cx="16.5" cy="19" r="1.6"/>' },
  envelope: { label: 'Enveloppe', svg: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>' },
  euro: { label: 'Banque', svg: poiPath('bank') },
  glasses: { label: 'Lunettes', svg: poiPath('glasses') },
  book: { label: 'Livre', svg: poiPath('book') },
  cup: { label: 'Café', svg: poiPath('cup') },
  bread: { label: 'Boulangerie', svg: poiPath('bread') },
  bag: { label: 'Boutique', svg: poiPath('bag') },
  pin: { label: 'Lieu', svg: poiPath('pin') },
  flag: { label: 'Drapeau', svg: '<path d="M5.5 21V3.5M5.5 4h12l-2.5 4.2 2.5 4.3h-12"/>' },
};

export const ICON_IDS = Object.keys(ICONS) as IconId[];

export function iconSvg(id: IconId, size = 22, stroke = 2): string {
  const i = ICONS[id] ?? ICONS.star;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i.svg}</svg>`;
}

/**
 * Repères illustrés (famille de quatre) : dessins pastel à contour encre, pensés pour 20–40 px.
 * Grille 32 × 32, contour 1,6. Les autres pictogrammes restent au trait.
 */
const INK = '#2a2840';
const ILLUS: Partial<Record<IconId, string>> = {
  glass:
    `<path d="M9.5 5.5h13l-1.4 8.2a5.1 5.1 0 0 1-10.2 0z" fill="#fff"/>` +
    `<path d="M10.6 11.2h10.8l-.6 2.6a4.8 4.8 0 0 1-9.6 0z" fill="#ff9d84" stroke="none"/>` +
    `<path d="M9.5 5.5h13l-1.4 8.2a5.1 5.1 0 0 1-10.2 0z"/><path d="M16 19v6.3M11.8 26.3h8.4"/>` +
    `<circle cx="19.3" cy="13.2" r=".9" fill="#fff" stroke="none"/><path d="M23.5 4.2l1.6-1.6M25 7.3h2" stroke-width="1.3"/>`,
  scissors:
    `<path d="M14.2 14.6 25.5 5.3M14.2 17.4l11.3 9.3" />` +
    `<path d="M14 14.4 25.4 5.6l1 1.4-10.6 9z" fill="#fff"/><path d="M14 17.6l11.4 8.8 1-1.4-10.6-9z" fill="#fff"/>` +
    `<circle cx="9" cy="10" r="4.2" fill="#9fe6c4"/><circle cx="9" cy="22" r="4.2" fill="#9fe6c4"/>` +
    `<circle cx="9" cy="10" r="1.6" fill="#fff"/><circle cx="9" cy="22" r="1.6" fill="#fff"/><circle cx="15" cy="16" r="1.1" fill="${INK}" stroke="none"/>`,
  camera:
    `<rect x="4" y="9.5" width="24" height="16" rx="4" fill="#ffd98f"/>` +
    `<path d="M11 9.5l1.6-3h6.8l1.6 3" fill="#fff"/>` +
    `<circle cx="16" cy="17.5" r="5.2" fill="#fff"/><circle cx="16" cy="17.5" r="2.6" fill="#9fd0ff"/>` +
    `<circle cx="23.6" cy="13.2" r=".9" fill="${INK}" stroke="none"/><circle cx="14.8" cy="16.3" r=".8" fill="#fff" stroke="none"/>`,
  envelope:
    `<rect x="4" y="8" width="24" height="17" rx="2.6" fill="#fff"/>` +
    `<path d="M4.6 9.2 16 18l11.4-8.8" fill="#ffe7dd"/>` +
    `<path d="M16 21.6c-2.3-1.5-3.6-2.7-3.6-4.1a1.8 1.8 0 0 1 3.6-.5 1.8 1.8 0 0 1 3.6.5c0 1.4-1.3 2.6-3.6 4.1z" fill="#ff8f75"/>`,
};
export const ILLUSTRATED = new Set(Object.keys(ILLUS) as IconId[]);

/** Illustration pastel si elle existe, sinon pictogramme au trait. */
export function illusSvg(id: IconId, size = 28): string {
  const d = ILLUS[id];
  if (!d) return iconSvg(id, Math.round(size * 0.72), 2);
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}
