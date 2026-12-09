import type { StyleSpecification, ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { GLYPHS_URL, TILEJSON_URL } from './config';

/**
 * Style cartographique « Repère », 2e version.
 * Données : tuiles vectorielles au schéma OpenMapTiles (OpenStreetMap), source inchangée.
 * Toute la personnalisation passe par les couches : couleurs, épaisseurs, typo, ordre.
 *
 * Trois échelles, trois hiérarchies :
 *  - Monde (z0–5)    : côtes soulignées, déserts/glaces/forêts en aplats doux, pays en capitales espacées.
 *  - Région (z6–12)  : villes, grandes routes, cours d'eau marqués, massifs boisés.
 *  - Quartier (z13+) : rues hiérarchisées, noms de rues, bâtiments avec ombre portée « maquette ».
 */
export const PALETTE = {
  land: '#f5efdf',        // ivoire chaud
  landShade: '#ece4cf',
  urban: '#e5e8ee',       // zones bâties bleu-gris clair
  urbanEdge: '#d6dce5',
  water: '#8fd9d3',       // océans et lacs : turquoise doux
  waterDeep: '#7fcfcb',
  coast: '#5fbcbc',
  river: '#47b3c8',       // rivières : bleu plus marqué
  waterLabel: '#1f6f7a',
  sage: '#bcd3a6',        // parcs : vert sauge
  forest: '#a9c795',      // bois : sauge plus dense
  sand: '#f1dfb4',
  ice: '#fbfdff',
  building: '#d6dde8',
  buildingEdge: '#bfc8d6',
  buildingShadow: 'rgba(76, 92, 120, 0.22)',
  major: '#fff3c9',       // axes principaux crème
  majorCase: '#dcc48c',
  motorway: '#ffe9a3',    // jaune très pâle
  motorwayCase: '#cfae5e',
  minor: '#ffffff',
  minorCase: '#d5d9df',
  path: '#a3a9b3',
  rail: '#9aa3b3',
  label: '#334a68',       // bleu ardoise
  labelSoft: '#56698a',
  halo: 'rgba(253, 250, 242, 0.92)',
  boundary: '#9b8bbf',
};

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];

const z = (...stops: number[]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const lin = (...stops: (number | string)[]): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const cls = (...c: string[]): ExpressionSpecification => ['match', ['get', 'class'], c, true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

/** Niveaux de route : du plus discret au plus important (ordre d'affichage). */
const ROADS: { id: string; classes: string[]; min: number; width: number[]; fill: string; casing: string; caseMin: number }[] = [
  { id: 'service', classes: ['service', 'track'], min: 14, width: [14, 0.5, 16, 2, 18, 6], fill: PALETTE.minor, casing: PALETTE.minorCase, caseMin: 15 },
  { id: 'minor', classes: ['minor'], min: 12, width: [12, 0.35, 14, 1.4, 16, 4, 18, 11], fill: PALETTE.minor, casing: PALETTE.minorCase, caseMin: 14 },
  { id: 'tertiary', classes: ['tertiary'], min: 10, width: [10, 0.4, 13, 1.5, 16, 5.5, 18, 14], fill: PALETTE.minor, casing: PALETTE.minorCase, caseMin: 12 },
  { id: 'secondary', classes: ['secondary'], min: 8, width: [8, 0.5, 12, 1.8, 16, 7.5, 18, 18], fill: PALETTE.major, casing: PALETTE.majorCase, caseMin: 10 },
  { id: 'primary', classes: ['primary'], min: 6, width: [6, 0.5, 12, 2.4, 16, 9.5, 18, 22], fill: PALETTE.major, casing: PALETTE.majorCase, caseMin: 9 },
  { id: 'trunk', classes: ['trunk'], min: 5, width: [5, 0.6, 12, 2.8, 16, 10, 18, 24], fill: PALETTE.major, casing: PALETTE.majorCase, caseMin: 8 },
  { id: 'motorway', classes: ['motorway'], min: 4, width: [4, 0.6, 9, 1.6, 12, 3.2, 16, 11, 18, 26], fill: PALETTE.motorway, casing: PALETTE.motorwayCase, caseMin: 7 },
];

function roadLayers(): LayerSpecification[] {
  const casings: LayerSpecification[] = [];
  const fills: LayerSpecification[] = [];
  for (const r of ROADS) {
    const filter: ExpressionSpecification = ['all', cls(...r.classes), notTunnel];
    const casingW = r.width.map((v, i) => (i % 2 === 0 ? v : v * 1.3 + 1.2));
    casings.push({
      id: `road-${r.id}-casing`, type: 'line', source: 'omt', 'source-layer': 'transportation',
      minzoom: r.caseMin, filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': r.casing, 'line-width': z(...casingW), 'line-opacity': lin(r.caseMin, 0, r.caseMin + 1, 1) },
    });
    fills.push({
      id: `road-${r.id}`, type: 'line', source: 'omt', 'source-layer': 'transportation',
      minzoom: r.min, filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        // Avant l'apparition du liseré, la route prend la couleur du liseré pour rester visible sur l'ivoire.
        'line-color': ['step', ['zoom'], r.casing, r.caseMin, r.fill],
        'line-width': z(...r.width),
        'line-opacity': lin(r.min, 0.5, r.min + 1.5, 1),
      },
    });
  }
  return [...casings, ...fills];
}

const halo = (w = 1.4) => ({ 'text-halo-color': PALETTE.halo, 'text-halo-width': w, 'text-halo-blur': 0.4 });

export function buildStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'Repère',
    glyphs: GLYPHS_URL,
    sources: { omt: { type: 'vector', url: TILEJSON_URL } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': PALETTE.land } },

      // ---- Grands aplats naturels (lisibles dès la vue monde) ----
      {
        id: 'landcover-ice', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('ice', 'glacier'), paint: { 'fill-color': PALETTE.ice, 'fill-opacity': 0.9 },
      },
      {
        id: 'landcover-sand', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('sand', 'rock'), paint: { 'fill-color': PALETTE.sand, 'fill-opacity': lin(0, 0.8, 12, 0.5) },
      },
      {
        id: 'landcover-farm', type: 'fill', source: 'omt', 'source-layer': 'landcover', minzoom: 8,
        filter: cls('farmland'), paint: { 'fill-color': PALETTE.landShade, 'fill-opacity': 0.6 },
      },
      {
        id: 'landcover-grass', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('grass', 'wetland'), paint: { 'fill-color': PALETTE.sage, 'fill-opacity': lin(4, 0.35, 12, 0.6) },
      },
      {
        id: 'landcover-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('wood', 'forest'),
        paint: { 'fill-color': PALETTE.forest, 'fill-opacity': lin(0, 0.55, 8, 0.75, 14, 0.85) },
      },
      {
        id: 'landuse-urban', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 6,
        filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial', 'railway', 'school', 'university', 'hospital'),
        paint: { 'fill-color': PALETTE.urban, 'fill-opacity': lin(6, 0.6, 10, 0.9) },
      },
      {
        id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park',
        paint: { 'fill-color': PALETTE.sage, 'fill-opacity': lin(4, 0.45, 10, 0.8) },
      },
      {
        id: 'park-outline', type: 'line', source: 'omt', 'source-layer': 'park', minzoom: 12,
        paint: { 'line-color': '#93b77d', 'line-width': 1, 'line-opacity': 0.6 },
      },
      {
        id: 'landuse-green', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 11,
        filter: cls('cemetery', 'stadium', 'pitch', 'playground', 'garden'),
        paint: { 'fill-color': PALETTE.sage, 'fill-opacity': 0.7 },
      },

      // ---- Eau ----
      {
        id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
        filter: notTunnel,
        paint: { 'fill-color': ['match', ['get', 'class'], 'ocean', PALETTE.waterDeep, PALETTE.water] },
      },
      {
        // Côtes et berges soulignées : donne du relief au monde et aux lacs.
        id: 'water-shore', type: 'line', source: 'omt', 'source-layer': 'water',
        filter: notTunnel,
        paint: { 'line-color': PALETTE.coast, 'line-width': lin(0, 0.6, 6, 1, 14, 1.6), 'line-opacity': 0.85 },
      },
      {
        id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 6,
        filter: notTunnel,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': PALETTE.river,
          'line-width': ['interpolate', ['linear'], ['zoom'],
            6, ['match', ['get', 'class'], 'river', 0.8, 0],
            10, ['match', ['get', 'class'], 'river', 1.6, 'canal', 1, 0.4],
            14, ['match', ['get', 'class'], 'river', 4, 'canal', 3, 1.5],
            18, ['match', ['get', 'class'], 'river', 9, 'canal', 6, 3]],
        },
      },
      {
        id: 'aeroway', type: 'fill', source: 'omt', 'source-layer': 'aeroway', minzoom: 11,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': PALETTE.urbanEdge },
      },

      // ---- Bâtiments : ombre portée façon maquette ----
      {
        id: 'building-shadow', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14,
        paint: {
          'fill-color': PALETTE.buildingShadow,
          'fill-translate': ['interpolate', ['linear'], ['zoom'], 14, ['literal', [1, 1]], 18, ['literal', [4, 4]]],
          'fill-opacity': lin(14, 0, 15, 1),
        },
      },
      {
        id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
        paint: {
          'fill-color': PALETTE.building,
          'fill-outline-color': PALETTE.buildingEdge,
          'fill-opacity': lin(13, 0, 14, 1),
        },
      },

      // ---- Réseaux ----
      {
        id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
        filter: ['all', cls('path'), notTunnel, ['!=', ['get', 'subclass'], 'pedestrian']],
        paint: { 'line-color': PALETTE.path, 'line-width': z(14, 0.5, 18, 1.6), 'line-dasharray': [2, 1.5] },
      },
      {
        id: 'pedestrian', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 13,
        filter: ['all', ['any', ['==', ['get', 'subclass'], 'pedestrian'], ['==', ['get', 'class'], 'pedestrian']], notTunnel],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#fbf4e4', 'line-width': z(13, 1, 16, 5, 18, 14) },
      },
      {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: ['all', cls('rail', 'transit'), notTunnel],
        paint: { 'line-color': PALETTE.rail, 'line-width': z(10, 0.6, 16, 1.6, 18, 2.6), 'line-dasharray': [3, 2] },
      },
      ...roadLayers(),

      // ---- Frontières ----
      {
        id: 'boundary-country', type: 'line', source: 'omt', 'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': PALETTE.boundary, 'line-width': lin(1, 0.6, 6, 1.4, 12, 2), 'line-opacity': 0.75, 'line-dasharray': [5, 2] },
      },
      {
        id: 'boundary-region', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 5, maxzoom: 11,
        filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': PALETTE.boundary, 'line-width': 0.8, 'line-opacity': 0.35, 'line-dasharray': [3, 3] },
      },

      // ---- Étiquettes (bleu ardoise, halo clair discret) ----
      {
        id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': NAME, 'text-font': FONT_ITALIC, 'symbol-placement': 'point', 'text-max-width': 7,
          'text-size': lin(1, 10, 6, 13, 12, 14), 'text-letter-spacing': 0.12,
        },
        paint: { 'text-color': PALETTE.waterLabel, 'text-halo-color': 'rgba(200,240,236,0.8)', 'text-halo-width': 1 },
      },
      {
        id: 'waterway-name', type: 'symbol', source: 'omt', 'source-layer': 'waterway', minzoom: 11,
        filter: cls('river', 'canal'),
        layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': lin(11, 11, 16, 14), 'symbol-placement': 'line', 'text-letter-spacing': 0.12 },
        paint: { 'text-color': PALETTE.waterLabel, 'text-halo-color': 'rgba(220,246,243,0.9)', 'text-halo-width': 1.4 },
      },
      {
        id: 'road-name-minor', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 15,
        filter: cls('minor', 'service', 'tertiary', 'path', 'track'),
        layout: {
          'text-field': NAME, 'text-font': FONT, 'symbol-placement': 'line',
          'text-size': lin(15, 10.5, 18, 14), 'text-padding': 4,
        },
        paint: { 'text-color': PALETTE.labelSoft, ...halo(1.5) },
      },
      {
        id: 'road-name-major', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
        filter: cls('primary', 'secondary', 'trunk'),
        layout: {
          'text-field': NAME, 'text-font': FONT_BOLD, 'symbol-placement': 'line',
          'text-size': lin(13, 10.5, 18, 15), 'text-padding': 4,
        },
        paint: { 'text-color': PALETTE.label, ...halo(1.6) },
      },
      {
        id: 'road-shield', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 8,
        filter: ['all', cls('motorway', 'trunk'), ['has', 'ref'], ['<=', ['length', ['get', 'ref']], 6]],
        layout: {
          'text-field': ['get', 'ref'], 'text-font': FONT_BOLD, 'text-size': 10, 'symbol-placement': 'line',
          'symbol-spacing': 500, 'text-rotation-alignment': 'viewport', 'text-padding': 8,
        },
        paint: { 'text-color': '#7a5410', 'text-halo-color': PALETTE.motorway, 'text-halo-width': 3 },
      },
      {
        id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 12.5,
        filter: cls('suburb', 'quarter', 'neighbourhood', 'hamlet', 'isolated_dwelling'),
        layout: {
          'text-field': NAME, 'text-font': FONT_BOLD, 'text-transform': 'uppercase', 'text-letter-spacing': 0.14,
          'text-size': lin(12.5, 9.5, 16, 12), 'text-max-width': 8,
        },
        paint: { 'text-color': PALETTE.labelSoft, 'text-opacity': 0.85, ...halo(1.3) },
      },
      {
        id: 'place-village', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 10, maxzoom: 16,
        filter: cls('village'),
        layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': lin(10, 11, 14, 14), 'text-max-width': 8 },
        paint: { 'text-color': PALETTE.label, ...halo(1.6) },
      },
      {
        id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 7.5, maxzoom: 16,
        filter: cls('town'),
        layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': lin(7.5, 11, 12, 15, 15, 17), 'text-max-width': 8 },
        paint: { 'text-color': PALETTE.label, ...halo(1.8) },
      },
      {
        id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, maxzoom: 15,
        filter: ['all', cls('city'), ['any', ['>=', ['zoom'], 6], ['<=', ['coalesce', ['get', 'rank'], 99], 3]]],
        layout: {
          'text-field': NAME, 'text-font': FONT_BOLD, 'text-max-width': 8,
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['<=', ['coalesce', ['get', 'rank'], 99], 2], 12, 10], 8, 15, 12, 21],
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        paint: { 'text-color': PALETTE.label, ...halo(2) },
      },
      {
        id: 'place-state', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 5, maxzoom: 7,
        filter: cls('state'),
        layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 11, 'text-transform': 'uppercase', 'text-letter-spacing': 0.18, 'text-max-width': 8 },
        paint: { 'text-color': '#7d8aa3', ...halo(1.2) },
      },
      {
        // Vue monde : peu de texte, pays en capitales espacées, grands pays d'abord.
        id: 'place-country', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 1, maxzoom: 7,
        filter: ['all', cls('country'), ['any', ['>=', ['zoom'], 3], ['<=', ['coalesce', ['get', 'rank'], 9], 2]]],
        layout: {
          'text-field': NAME, 'text-font': FONT_BOLD, 'text-transform': 'uppercase', 'text-letter-spacing': 0.16,
          'text-size': lin(1, 9, 6, 14), 'text-max-width': 7, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 9],
        },
        paint: { 'text-color': '#3b4f6e', ...halo(1.4) },
      },
    ],
  };
}
