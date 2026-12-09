import type { Mission } from './types';
/** Lieu court identique partout (liste, panneau) : commune seule, ou « voie, commune ». */
export const shortPlace = (m: Mission) =>
  m.place.precision === 'commune' ? m.place.label : `${m.place.name}${m.place.city ? `, ${m.place.city}` : ''}`;
