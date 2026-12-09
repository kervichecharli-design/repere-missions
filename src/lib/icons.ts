import type { IconId } from './types';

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
  flag: { label: 'Drapeau', svg: '<path d="M5.5 21V3.5M5.5 4h12l-2.5 4.2 2.5 4.3h-12"/>' },
};

export const ICON_IDS = Object.keys(ICONS) as IconId[];

export function iconSvg(id: IconId, size = 22, stroke = 2): string {
  const i = ICONS[id] ?? ICONS.star;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i.svg}</svg>`;
}
