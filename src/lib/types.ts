/**
 * Modèle de mission. Pensé pour la V2 (missions de groupe) :
 * - `id` est un UUID stable généré sur l'appareil, réutilisable côté serveur ;
 * - `visibility` vaut toujours "private" en V1 ; la V2 ajoutera "shared"
 *   mission par mission, avec `ownerId`, `participants` et des droits d'accès.
 */
export type Category = 'rdv' | 'sortie' | 'sport' | 'photo' | 'autre';
export type IconId =
  | 'calendar' | 'scissors' | 'glass' | 'run' | 'camera' | 'star'
  | 'heart' | 'music' | 'food' | 'medical' | 'cart' | 'flag';
export type Precision = 'commune' | 'adresse';
export type Status = 'active' | 'done';

export interface MissionPlace {
  label: string;        // libellé complet retenu, ex. « 12 Rue X 37510 Ballan-Miré »
  name: string;         // partie principale, ex. « 12 Rue X » ou « Ballan-Miré »
  city?: string;
  postcode?: string;
  citycode?: string;
  lng: number;
  lat: number;
  precision: Precision;
  source: string;       // service qui a fourni les coordonnées
  sourceId?: string;    // identifiant BAN si fourni
}

export interface Mission {
  id: string;
  schemaVersion: 1;
  title: string;
  place: MissionPlace;
  date: string;        // AAAA-MM-JJ, date locale prévue
  time: string;        // HH:MM, heure locale prévue
  timeZone: string;    // fuseau IANA de l'appareil au moment de la saisie
  startsAt: string;    // instant ISO UTC correspondant, pour trier
  category: Category;
  icon: IconId;
  note: string;        // phrase personnelle (facultative)
  status: Status;
  visibility: 'private';
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export const CATEGORIES: { id: Category; label: string; icon: IconId; color: string }[] = [
  { id: 'rdv', label: 'Rendez-vous', icon: 'calendar', color: '#3fa7ff' },
  { id: 'sortie', label: 'Sortie', icon: 'glass', color: '#b77dff' },
  { id: 'sport', label: 'Sport', icon: 'run', color: '#2fc98a' },
  { id: 'photo', label: 'Photo', icon: 'camera', color: '#ffb02e' },
  { id: 'autre', label: 'Autre', icon: 'star', color: '#9aa9bf' },
];

export const categoryOf = (c: Category) => CATEGORIES.find((x) => x.id === c) ?? CATEGORIES[4];
