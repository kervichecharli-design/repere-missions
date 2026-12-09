import { iconSvg } from '../lib/icons';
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
