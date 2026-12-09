/**
 * Modèle de mission. Pensé pour la V2 (missions de groupe) :
 * - `id` est un UUID stable généré sur l'appareil, réutilisable côté serveur ;
 * - `visibility` vaut toujours "private" en V1 ; la V2 ajoutera "shared"
 *   mission par mission, avec `ownerId`, `participants` et des droits d'accès.
 */
export type Category = 'rdv' | 'sortie' | 'sport' | 'photo' | 'autre';
export type IconId =
  | 'calendar' | 'scissors' | 'glass' | 'run' | 'camera' | 'star'
  | 'heart' | 'music' | 'food' | 'medical' | 'cart' | 'flag' | 'envelope'
  // Pictogrammes partagés avec les enseignes (une mission créée depuis un lieu hérite du sien).
  | 'euro' | 'glasses' | 'book' | 'cup' | 'bread' | 'bag' | 'pin';
/** commune : centre de la commune ; adresse : point BAN ; lieu : point d'un établissement. */
export type Precision = 'commune' | 'adresse' | 'lieu';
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
  sourceId?: string;    // identifiant BAN ou OSM si fourni
  adjusted?: boolean;   // point déplacé à la main dans le formulaire
  category?: string;    // catégorie d'un établissement (« Coiffeur »)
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
  // Couleurs pastel : fond des pastilles illustrées, lisibles sur la carte de jour comme de nuit.
  { id: 'rdv', label: 'Rendez-vous', icon: 'scissors', color: '#9fd0ff' },
  { id: 'sortie', label: 'Sortie', icon: 'glass', color: '#cbb8ff' },
  { id: 'sport', label: 'Sport', icon: 'run', color: '#9fe6c4' },
  { id: 'photo', label: 'Photo', icon: 'camera', color: '#ffd98f' },
  { id: 'autre', label: 'Autre', icon: 'envelope', color: '#ffc4b0' },
];

export const categoryOf = (c: Category) => CATEGORIES.find((x) => x.id === c) ?? CATEGORIES[4];
