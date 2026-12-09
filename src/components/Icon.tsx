import { iconSvg, illusSvg } from '../lib/icons';
import { poiIconId, poiIconSvg } from '../lib/poiIcons';
import type { IconId } from '../lib/types';

/** Pictogramme statique (contenu SVG fixe défini dans le code, jamais saisi par l'utilisateur). */
export function Icon({ id, size = 22, stroke = 2 }: { id: IconId; size?: number; stroke?: number }) {
  return <span className="ico" dangerouslySetInnerHTML={{ __html: iconSvg(id, size, stroke) }} />;
}

/** Petites icônes d'interface. */
const UI: Record<string, string> = {
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1.2" fill="currentColor"/><circle cx="4" cy="12" r="1.2" fill="currentColor"/><circle cx="4" cy="18" r="1.2" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  wifiOff: '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.6M19 13a10 10 0 0 0-2.4-1.7M2 9.5a15 15 0 0 1 4.3-2.6M12 20h.01"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>',
  arrow: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4.5l3 1.8"/>',
  share: '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12v7.5h14V12"/>',
  map: '<path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  users: '<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="8" r="2.6"/><path d="M15.5 13.2c2.6-.3 4.6 1.4 5 4.3"/>',
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  grid: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M9.3 4v16M14.7 4v16"/>',
  tilt: '<path d="M3 17 8 8h8l5 9z"/><path d="M8 8V4.5M16 8V4.5"/>',
  flat: '<rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M4 12h16M12 6v12"/>',
  quote: '<path d="M6 17c-1.5-1-2-2.5-2-4.5C4 9 6 7 9 6.5M15 17c-1.5-1-2-2.5-2-4.5 0-3.5 2-5.5 5-6"/>',
};
export function UiIcon({ name, size = 20 }: { name: keyof typeof UI | string; size?: number }) {
  return (
    <span
      className="ico"
      dangerouslySetInnerHTML={{
        __html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${size <= 16 ? 2.2 : 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI[name] ?? ''}</svg>`,
      }}
    />
  );
}

/** Pastille pastel illustrée (même dessin que la balise sur la carte). */
export function Illus({ id, color, size = 40, className = '' }: { id: IconId; color: string; size?: number; className?: string }) {
  return (
    <span className={`illus ${className}`} style={{ ['--c' as string]: color, width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: illusSvg(id, Math.round(size * 0.74)) }} />
  );
}

/** Rond + pictogramme d'un lieu public (infobulle, fiche, résultats). Contenu SVG fixe défini dans le code. */
export function PoiBadge({ p, size = 30 }: { p: { category: string; kind?: string }; size?: number }) {
  const id = poiIconId(p);
  return (
    <span className="pbadge" data-icon={id} style={{ width: size, height: size }} aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: poiIconSvg(id, Math.round(size * 0.56)) }} />
  );
}
