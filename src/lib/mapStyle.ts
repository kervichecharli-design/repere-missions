import type * as GeoJSON from 'geojson';
import type { StyleSpecification, ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { GLYPHS_URL, TILEJSON_URL } from './config';

/**
 * Style cartographique « Repère », 3e version : deux palettes (jour, nuit) de même hiérarchie.
 * Données : tuiles vectorielles au schéma OpenMapTiles (OpenStreetMap), source inchangée.
 * Toute la personnalisation passe par les couches : couleurs, épaisseurs, typo, ordre.
 *
 * Trois échelles, trois hiérarchies :
 *  - Monde (z0–5)    : côtes soulignées, déserts/glaces/forêts en aplats doux, pays en capitales espacées.
 *  - Région (z6–12)  : villes, grandes routes, cours d'eau marqués, massifs boisés.
 *  - Quartier (z13+) : rues hiérarchisées, noms de rues, bâtiments avec ombre portée « maquette ».
 */

/**
 * Jour « papier froid » : gris très clair, eau bleu-gris, végétation à peine teintée, routes blanches fines
 * sans liseré jaune. La hiérarchie vient du ton et de l'épaisseur, pas de la couleur.
 */
export type Palette = Record<
  | 'land' | 'landShade' | 'urban' | 'urbanEdge' | 'ocean' | 'water' | 'coast' | 'river' | 'waterLabel' | 'sage' | 'forest' | 'sand' | 'ice'
  | 'building' | 'buildingEdge' | 'path' | 'rail' | 'minor' | 'minorCase' | 'major' | 'majorCase' | 'motorway' | 'motorwayCase'
  | 'minorLow' | 'majorLow' | 'motorwayLow' | 'shieldText' | 'label' | 'labelSoft' | 'labelFaint' | 'halo' | 'boundary' | 'grid' | 'oceanDeep', string>;

export const DAY: Palette = {
  land: '#eceef1',
  landShade: '#e7eaee',
  urban: '#e4e7eb',
  urbanEdge: '#d9dde3',
  ocean: '#bccddc',
  water: '#c3d3e1',
  coast: '#9fb6ca',
  river: '#a2bbd0',
  waterLabel: '#5a7591',
  sage: '#dde6db',
  forest: '#d3dfd0',
  sand: '#ebe6da',
  ice: '#f8f9fb',
  building: '#dfe3e9',
  buildingEdge: '#cfd5de',
  path: '#c2c8d0',
  rail: '#b9c0ca',
  minor: '#ffffff',
  minorCase: '#dfe3e8',
  major: '#ffffff',
  majorCase: '#cdd3db',
  motorway: '#fbfbfc',
  motorwayCase: '#bcc4cf',
  minorLow: '#d6dbe1',
  majorLow: '#c9d0d9',
  motorwayLow: '#b9c1cc',
  shieldText: '#55606f',
  label: '#252e3d',
  labelSoft: '#5f6a7c',
  labelFaint: '#8a94a4',
  halo: '#eef0f3',
  boundary: '#a9b1c2',
  grid: '#9fb0c4',
  oceanDeep: '#a4b9cc',
};

/**
 * Nuit « encre » (esprit Minimo Night) : terrain bleu-noir, eau plus profonde soulignée d'un trait bleu,
 * routes en lignes fines à peine plus claires, libellés pâles et calmes.
 */
export const NIGHT: Palette = {
  land: '#111827',
  landShade: '#111827',
  urban: '#141c2d',
  urbanEdge: '#182236',
  ocean: '#080d18',
  water: '#090f1c',
  coast: '#2a4a7a',
  river: '#2f5690',
  waterLabel: '#6d8fbf',
  sage: '#121d26',
  forest: '#121c25',
  sand: '#151c2a',
  ice: '#1c2536',
  building: '#19223a',
  buildingEdge: '#202b46',
  path: '#2a3550',
  rail: '#2c3752',
  minor: '#232e45',
  minorCase: '#111827',
  major: '#34425f',
  majorCase: '#111827',
  motorway: '#43537a',
  motorwayCase: '#111827',
  minorLow: '#1f2940',
  majorLow: '#2e3b56',
  motorwayLow: '#3d4c70',
  shieldText: '#c9d2e3',
  label: '#d9e0ec',
  labelSoft: '#8a96ad',
  labelFaint: '#64708a',
  halo: '#0d1320',
  boundary: '#3b4566',
  grid: '#4a6a9c',
  oceanDeep: '#070b16',
};

function parse(c: string): [number, number, number] {
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
/** Mélange jour → nuit : t = 0 jour, t = 1 nuit. */
export function mixPalette(t: number): Palette {
  const out = {} as Palette;
  for (const k of Object.keys(DAY) as (keyof Palette)[]) {
    const a = parse(DAY[k]);
    const b = parse(NIGHT[k]);
    out[k] = '#' + [0, 1, 2].map((i) => hex(a[i] + (b[i] - a[i]) * t)).join('');
  }
  return out;
}

const FONT = ['Noto Sans Regular'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];

const z = (...stops: number[]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const lin = (...stops: (number | string)[]): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const cls = (...c: string[]): ExpressionSpecification => ['match', ['get', 'class'], c, true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

type Key = keyof Palette;
/** Niveaux de route, du plus discret au plus important. Traits fins : la géographie reste dominante. */
const ROADS: { id: string; classes: string[]; min: number; width: number[]; fill: Key; casing: Key; low: Key; caseMin: number }[] = [
  { id: 'service', classes: ['service', 'track'], min: 14, width: [14, 0.4, 16, 1.2, 18, 4], fill: 'minor', casing: 'minorCase', low: 'minorLow', caseMin: 16 },
  { id: 'minor', classes: ['minor'], min: 12, width: [12, 0.3, 14, 0.9, 16, 2.6, 18, 7.5], fill: 'minor', casing: 'minorCase', low: 'minorLow', caseMin: 15 },
  { id: 'tertiary', classes: ['tertiary'], min: 10, width: [10, 0.35, 13, 1, 16, 3.6, 18, 10], fill: 'minor', casing: 'minorCase', low: 'minorLow', caseMin: 14 },
  { id: 'secondary', classes: ['secondary'], min: 8, width: [8, 0.4, 12, 1.2, 16, 5, 18, 13], fill: 'major', casing: 'majorCase', low: 'majorLow', caseMin: 13 },
  { id: 'primary', classes: ['primary'], min: 7, width: [7, 0.45, 12, 1.6, 16, 6.5, 18, 16], fill: 'major', casing: 'majorCase', low: 'majorLow', caseMin: 12 },
  { id: 'trunk', classes: ['trunk'], min: 5, width: [5, 0.45, 12, 1.9, 16, 7, 18, 17], fill: 'major', casing: 'majorCase', low: 'majorLow', caseMin: 11 },
  { id: 'motorway', classes: ['motorway'], min: 5, width: [5, 0.5, 9, 1.1, 12, 2.2, 16, 7.5, 18, 18], fill: 'motorway', casing: 'motorwayCase', low: 'motorwayLow', caseMin: 10 },
];

function roadLayers(P: Palette): LayerSpecification[] {
  const casings: LayerSpecification[] = [];
  const fills: LayerSpecification[] = [];
  for (const r of ROADS) {
    const filter: ExpressionSpecification = ['all', cls(...r.classes), notTunnel];
    const casingW = r.width.map((v, i) => (i % 2 === 0 ? v : v * 1.25 + 1));
    casings.push({
      id: `road-${r.id}-casing`, type: 'line', source: 'omt', 'source-layer': 'transportation',
      minzoom: r.caseMin, filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': P[r.casing], 'line-width': z(...casingW), 'line-opacity': lin(r.caseMin, 0, r.caseMin + 1, 1) },
    });
    fills.push({
      id: `road-${r.id}`, type: 'line', source: 'omt', 'source-layer': 'transportation',
      minzoom: r.min, filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        // Avant l'apparition du liseré, couleur « basse échelle » : le liseré le jour, le trait lui-même la nuit.
        'line-color': ['step', ['zoom'], P[r.low], r.caseMin, P[r.fill]],
        'line-width': z(...r.width),
        'line-opacity': lin(r.min, 0.4, r.min + 1.5, 1),
      },
    });
  }
  return [...casings, ...fills];
}

/** Méridiens tous les 15°, parallèles tous les 15°, densifiés pour épouser la courbure du globe. */
function graticule(): GeoJSON.FeatureCollection {
  const f: GeoJSON.Feature[] = [];
  for (let lng = -180; lng < 180; lng += 15) {
    const c: [number, number][] = [];
    for (let lat = -80; lat <= 80; lat += 4) c.push([lng, lat]);
    f.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const c: [number, number][] = [];
    for (let lng = -180; lng <= 180; lng += 4) c.push([lng, lat]);
    f.push({ type: 'Feature', properties: { eq: lat === 0 }, geometry: { type: 'LineString', coordinates: c } });
  }
  return { type: 'FeatureCollection', features: f };
}

const halo = (P: Palette, w = 1.3) => ({ 'text-halo-color': P.halo, 'text-halo-width': w, 'text-halo-blur': 0.5 });
/** Vue globe : pas de halo (il fait des pavés sur l'ombre de nuit), ton neutre lisible de jour comme de nuit. */
const GLOBE_INK = '#8792a6';
const globeText = (P: Palette, color: string, w: number) => ({
  'text-color': lin(3, GLOBE_INK, 4.6, color),
  'text-halo-color': P.halo,
  'text-halo-width': lin(3, 0, 4.6, w),
  'text-halo-blur': 0.5,
});

/** Nom de la couche au-dessus de laquelle se pose l'ombre jour/nuit mondiale (sous les libellés). */
export const FIRST_LABEL_LAYER = 'water-name';

export function buildStyle(P: Palette = DAY): StyleSpecification {
  return {
    version: 8,
    name: 'Repère',
    glyphs: GLYPHS_URL,
    sources: { omt: { type: 'vector', url: TILEJSON_URL }, graticule: { type: 'geojson', data: graticule() } },
    transition: { duration: 900, delay: 0 },
    // Globe à l'échelle mondiale ; MapLibre repasse seul en projection plane en s'approchant du sol.
    projection: { type: 'globe' },
    // Halo atmosphérique bleuté très fin, visible autour du globe et effacé à l'approche de la ville.
    sky: {
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.28, 4, 0.18, 6, 0],
      'sky-color': '#03050a',
      'horizon-color': '#0b1630',
      'fog-color': '#0b1630',
      'sky-horizon-blend': 0.4,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.9,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': P.land } },

      // ---- Aplats naturels : très doux, ils ne doivent pas concurrencer les repères ----
      {
        id: 'landcover-ice', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('ice', 'glacier'), paint: { 'fill-color': P.ice, 'fill-opacity': lin(0, 0.12, 4, 0.2, 7, 0.9) },
      },
      {
        id: 'landcover-sand', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('sand', 'rock'), paint: { 'fill-color': P.sand, 'fill-opacity': lin(0, 0.7, 12, 0.4) },
      },
      {
        id: 'landcover-farm', type: 'fill', source: 'omt', 'source-layer': 'landcover', minzoom: 9,
        filter: cls('farmland'), paint: { 'fill-color': P.landShade, 'fill-opacity': 0.5 },
      },
      {
        id: 'landcover-grass', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('grass', 'wetland'), paint: { 'fill-color': P.sage, 'fill-opacity': lin(4, 0.3, 12, 0.55) },
      },
      {
        id: 'landcover-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('wood', 'forest'),
        paint: { 'fill-color': P.forest, 'fill-opacity': lin(0, 0.5, 8, 0.7, 14, 0.8) },
      },
      {
        id: 'landuse-urban', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 7,
        filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial', 'railway', 'school', 'university', 'hospital'),
        paint: { 'fill-color': P.urban, 'fill-opacity': lin(7, 0.5, 10, 0.9) },
      },
      {
        id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park',
        paint: { 'fill-color': P.sage, 'fill-opacity': lin(4, 0.4, 10, 0.8) },
      },
      {
        id: 'landuse-green', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 11,
        filter: cls('cemetery', 'stadium', 'pitch', 'playground', 'garden'),
        paint: { 'fill-color': P.sage, 'fill-opacity': 0.65 },
      },

      // ---- Eau : mers un peu plus profondes que lacs et fleuves ----
      {
        id: 'water-ocean', type: 'fill', source: 'omt', 'source-layer': 'water',
        filter: ['all', notTunnel, ['==', ['get', 'class'], 'ocean']],
        // Océans un peu plus profonds vus de loin : le globe garde du relief entre terres et mers.
        paint: { 'fill-color': lin(1, P.oceanDeep, 6, P.ocean) },
      },
      {
        id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
        filter: ['all', notTunnel, ['!=', ['get', 'class'], 'ocean']],
        paint: { 'fill-color': P.water },
      },
      {
        // Côtes : un trait fin qui dessine les continents à l'échelle du monde.
        id: 'water-shore', type: 'line', source: 'omt', 'source-layer': 'water',
        filter: notTunnel,
        paint: { 'line-color': P.coast, 'line-width': lin(0, 0.5, 6, 0.8, 14, 1.2), 'line-opacity': lin(0, 0.9, 12, 0.75) },
      },
      {
        // Cours d'eau : la Loire et le Cher ressortent dès l'échelle régionale.
        id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 6,
        filter: notTunnel,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.river,
          'line-width': ['interpolate', ['linear'], ['zoom'],
            6, ['match', ['get', 'class'], 'river', 0.7, 0],
            9, ['match', ['get', 'class'], 'river', 1.3, 0],
            12, ['match', ['get', 'class'], 'river', 2, 'canal', 1, 0.5],
            15, ['match', ['get', 'class'], 'river', 4, 'canal', 2.5, 1.2],
            18, ['match', ['get', 'class'], 'river', 8, 'canal', 5, 2.5]],
        },
      },
      {
        id: 'aeroway', type: 'fill', source: 'omt', 'source-layer': 'aeroway', minzoom: 11,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': P.urbanEdge },
      },

      // ---- Bâtiments ----
      {
        id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13.5,
        paint: {
          'fill-color': P.building,
          'fill-outline-color': P.buildingEdge,
          'fill-opacity': lin(13.5, 0, 15, 1),
        },
      },

      // ---- Réseaux ----
      {
        id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 15,
        filter: ['all', cls('path'), notTunnel, ['!=', ['get', 'subclass'], 'pedestrian']],
        paint: { 'line-color': P.path, 'line-width': z(15, 0.5, 18, 1.2), 'line-dasharray': [2, 1.5] },
      },
      {
        id: 'pedestrian', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
        filter: ['all', ['any', ['==', ['get', 'subclass'], 'pedestrian'], ['==', ['get', 'class'], 'pedestrian']], notTunnel],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': P.minor, 'line-width': z(14, 0.6, 16, 2.5, 18, 8), 'line-opacity': 0.8 },
      },
      {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11,
        filter: ['all', cls('rail', 'transit'), notTunnel],
        paint: { 'line-color': P.rail, 'line-width': z(11, 0.5, 16, 1.2, 18, 2), 'line-dasharray': [3, 2] },
      },
      ...roadLayers(P),

      // ---- Frontières ----
      {
        id: 'boundary-country', type: 'line', source: 'omt', 'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': P.boundary, 'line-width': lin(1, 0.5, 6, 1, 12, 1.4), 'line-opacity': 0.6, 'line-dasharray': [4, 2] },
      },

      // ---- Graticule : méridiens et parallèles très fins, visibles seulement sur le globe ----
      {
        id: 'graticule', type: 'line', source: 'graticule', maxzoom: 5,
        paint: { 'line-color': P.grid, 'line-width': 0.6, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.35, 3, 0.18, 4.5, 0] },
      },

      // ---- Étiquettes ----
      {
        id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': NAME, 'text-font': FONT_ITALIC, 'symbol-placement': 'point', 'text-max-width': 7,
          'text-size': lin(1, 9.5, 6, 12, 12, 13), 'text-letter-spacing': 0.1,
        },
        paint: globeText(P, P.waterLabel, 0.8),
      },
      {
        id: 'waterway-name', type: 'symbol', source: 'omt', 'source-layer': 'waterway', minzoom: 10,
        filter: cls('river'),
        layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': lin(10, 10.5, 16, 13), 'symbol-placement': 'line', 'text-letter-spacing': 0.1, 'symbol-spacing': 350 },
        paint: { 'text-color': P.waterLabel, ...halo(P, 1.2) },
      },
      {
        id: 'road-name-minor', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 15,
        filter: cls('minor', 'service', 'tertiary', 'path', 'track'),
        layout: {
          'text-field': NAME, 'text-font': FONT, 'symbol-placement': 'line',
          'text-size': lin(15, 10, 18, 12.5), 'text-padding': 4,
        },
        paint: { 'text-color': P.labelSoft, ...halo(P, 1.3) },
      },
      {
        id: 'road-name-major', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
        filter: cls('primary', 'secondary', 'trunk'),
        layout: {
          'text-field': NAME, 'text-font': FONT, 'symbol-placement': 'line',
          'text-size': lin(13, 10, 18, 13.5), 'text-padding': 4,
        },
        paint: { 'text-color': P.label, ...halo(P, 1.4) },
      },
      {
        id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 13,
        filter: cls('suburb', 'quarter', 'neighbourhood'),
        layout: {
          'text-field': NAME, 'text-font': FONT, 'text-transform': 'uppercase', 'text-letter-spacing': 0.12,
          'text-size': lin(13, 9, 16, 11), 'text-max-width': 8,
        },
        paint: { 'text-color': P.labelFaint, ...halo(P, 1.1) },
      },
      {
        id: 'place-village', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 9.5, maxzoom: 16,
        filter: cls('village'),
        layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': lin(9.5, 10, 14, 13), 'text-max-width': 8 },
        paint: { 'text-color': P.labelSoft, ...halo(P, 1.3) },
      },
      {
        id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 8, maxzoom: 16,
        filter: cls('town'),
        layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': lin(8, 10.5, 12, 13.5, 15, 15), 'text-max-width': 8, 'text-letter-spacing': 0.03 },
        paint: { 'text-color': P.label, ...halo(P, 1.5) },
      },
      {
        id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 3, maxzoom: 15,
        filter: ['all', cls('city'), ['any', ['>=', ['zoom'], 6], ['<=', ['coalesce', ['get', 'rank'], 99], 2]]],
        layout: {
          'text-field': NAME, 'text-font': FONT, 'text-max-width': 8, 'text-letter-spacing': 0.06,
          'text-size': lin(3, 10, 8, 13.5, 12, 19),
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        paint: globeText(P, P.label, 1.6),
      },
      {
        // Vue monde : peu de texte, grands pays d'abord, en capitales espacées.
        id: 'place-country', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 1, maxzoom: 7,
        filter: ['all', cls('country'), ['any', ['>=', ['zoom'], 3], ['<=', ['coalesce', ['get', 'rank'], 9], 2]]],
        layout: {
          'text-field': NAME, 'text-font': FONT, 'text-transform': 'uppercase', 'text-letter-spacing': 0.18,
          'text-size': lin(1, 8.5, 6, 12), 'text-max-width': 7, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 9],
        },
        paint: globeText(P, P.labelSoft, 1.1),
      },
    ],
  };
}
