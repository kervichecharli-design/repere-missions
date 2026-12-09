import type { StyleSpecification, ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { GLYPHS_URL, TILEJSON_URL } from './config';

/**
 * Style cartographique original « Repère ».
 * Données : tuiles vectorielles au schéma OpenMapTiles, dérivées d'OpenStreetMap.
 * Toute la personnalisation passe par les couches : couleurs, épaisseurs, typo, ordre.
 */
export const PALETTE = {
  land: '#dde2e8',       // gris clair légèrement froid
  landDeep: '#d3d9e1',
  water: '#2fc3cc',      // bleu turquoise
  waterDeep: '#22aeb9',
  waterLabel: '#0b5961',
  green: '#a9d5a4',      // végétation vert doux
  wood: '#93c79a',
  building: '#a7b4c6',   // bleu-gris
  buildingEdge: '#8f9db2',
  major: '#fff1cf',      // axes principaux ivoire chaud
  majorCase: '#c9b48a',
  motorway: '#ffe2a6',
  motorwayCase: '#c49a52',
  minor: '#fbfcfd',
  minorCase: '#b9c2cf',
  path: '#8c97a8',
  rail: '#8a93a3',
  label: '#18253a',
  labelSoft: '#3b4a61',
  halo: '#f4f7fa',
  boundary: '#7d6aa8',
};

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];

const z = (...stops: number[]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...stops] as unknown as ExpressionSpecification;

const cls = (...c: string[]): ExpressionSpecification => ['match', ['get', 'class'], c, true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

/** Niveaux de route : du plus fin au plus important (ordre d'affichage). */
const ROADS: { id: string; classes: string[]; min: number; width: number[]; fill: string; casing: string }[] = [
  { id: 'service', classes: ['service', 'track'], min: 14, width: [14, 0.6, 16, 2.4, 18, 7], fill: PALETTE.minor, casing: PALETTE.minorCase },
  { id: 'minor', classes: ['minor'], min: 12, width: [12, 0.4, 14, 1.6, 16, 4.5, 18, 13], fill: PALETTE.minor, casing: PALETTE.minorCase },
  { id: 'tertiary', classes: ['tertiary'], min: 10, width: [10, 0.5, 13, 1.8, 16, 6, 18, 16], fill: PALETTE.minor, casing: PALETTE.minorCase },
  { id: 'secondary', classes: ['secondary'], min: 8, width: [8, 0.5, 12, 2, 16, 8, 18, 20], fill: PALETTE.major, casing: PALETTE.majorCase },
  { id: 'primary', classes: ['primary'], min: 7, width: [7, 0.6, 12, 2.6, 16, 10, 18, 24], fill: PALETTE.major, casing: PALETTE.majorCase },
  { id: 'trunk', classes: ['trunk'], min: 5, width: [5, 0.6, 12, 3, 16, 11, 18, 26], fill: PALETTE.major, casing: PALETTE.majorCase },
  { id: 'motorway', classes: ['motorway'], min: 4, width: [4, 0.6, 10, 2.2, 12, 3.4, 16, 12, 18, 28], fill: PALETTE.motorway, casing: PALETTE.motorwayCase },
];

function roadLayers(): LayerSpecification[] {
  const casings: LayerSpecification[] = [];
  const fills: LayerSpecification[] = [];
  for (const r of ROADS) {
    const filter: ExpressionSpecification = ['all', cls(...r.classes), notTunnel];
    const w = r.width;
    const casingW = w.map((v, i) => (i % 2 === 0 ? v : v * 1.35 + 1));
    casings.push({
      id: `road-${r.id}-casing`, type: 'line', source: 'omt', 'source-layer': 'transportation',
      minzoom: Math.max(r.min, 11), filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': r.casing, 'line-width': z(...casingW), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 13, 1] },
    });
    fills.push({
      id: `road-${r.id}`, type: 'line', source: 'omt', 'source-layer': 'transportation',
      minzoom: r.min, filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': r.fill, 'line-width': z(...w) },
    });
  }
  return [...casings, ...fills];
}

export function buildStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'Repère',
    glyphs: GLYPHS_URL,
    sources: { omt: { type: 'vector', url: TILEJSON_URL } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': PALETTE.land } },
      {
        id: 'landuse-urban', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 9,
        filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial'),
        paint: { 'fill-color': PALETTE.landDeep, 'fill-opacity': 0.8 },
      },
      {
        id: 'landcover-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('wood', 'forest'),
        paint: { 'fill-color': PALETTE.wood, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.45, 10, 0.75] },
      },
      {
        id: 'landcover-grass', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: cls('grass', 'wetland', 'farmland'),
        paint: { 'fill-color': PALETTE.green, 'fill-opacity': ['match', ['get', 'class'], 'farmland', 0.25, 0.6] },
      },
      {
        id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park',
        paint: { 'fill-color': PALETTE.green, 'fill-opacity': 0.75 },
      },
      {
        id: 'landuse-green', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: cls('cemetery', 'stadium', 'pitch', 'playground', 'garden'),
        paint: { 'fill-color': PALETTE.green, 'fill-opacity': 0.55 },
      },
      {
        id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: { 'fill-color': PALETTE.water },
      },
      {
        id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 8,
        filter: notTunnel,
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': PALETTE.water,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['match', ['get', 'class'], 'river', 1, 0.3], 14, ['match', ['get', 'class'], 'river', 4, 'canal', 3, 1.4], 18, ['match', ['get', 'class'], 'river', 10, 4]],
        },
      },
      {
        id: 'aeroway', type: 'fill', source: 'omt', 'source-layer': 'aeroway', minzoom: 11,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': PALETTE.landDeep },
      },
      {
        id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
        paint: {
          'fill-color': PALETTE.building,
          'fill-outline-color': PALETTE.buildingEdge,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 0.85],
        },
      },
      {
        id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
        filter: ['all', cls('path'), notTunnel, ['!=', ['get', 'subclass'], 'pedestrian']],
        paint: { 'line-color': PALETTE.path, 'line-width': z(14, 0.5, 18, 1.6), 'line-dasharray': [2, 1.5] },
      },
      {
        // Rues piétonnes (ex. rue Nationale à Tours) : tracées comme des rues, sans liseré.
        id: 'pedestrian', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 13,
        filter: ['all', ['any', ['==', ['get', 'subclass'], 'pedestrian'], ['==', ['get', 'class'], 'pedestrian']], notTunnel],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#f3ede0', 'line-width': z(13, 1, 16, 5, 18, 14) },
      },
      {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: ['all', cls('rail', 'transit'), notTunnel],
        paint: { 'line-color': PALETTE.rail, 'line-width': z(10, 0.6, 16, 1.8, 18, 3), 'line-dasharray': [3, 2] },
      },
      ...roadLayers(),
      {
        id: 'boundary-country', type: 'line', source: 'omt', 'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': PALETTE.boundary, 'line-width': z(2, 0.6, 8, 1.6), 'line-opacity': 0.7 },
      },
      {
        id: 'boundary-region', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 5,
        filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': PALETTE.boundary, 'line-width': 0.8, 'line-opacity': 0.35, 'line-dasharray': [4, 3] },
      },
      // ---- Étiquettes ----
      {
        id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 8, 13],
          'symbol-placement': 'point', 'text-max-width': 6,
        },
        paint: { 'text-color': PALETTE.waterLabel, 'text-halo-color': 'rgba(210,246,248,0.85)', 'text-halo-width': 1.2 },
      },
      {
        id: 'waterway-name', type: 'symbol', source: 'omt', 'source-layer': 'waterway', minzoom: 12,
        filter: cls('river', 'canal'),
        layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 12, 'symbol-placement': 'line', 'text-letter-spacing': 0.1 },
        paint: { 'text-color': PALETTE.waterLabel, 'text-halo-color': 'rgba(210,246,248,0.85)', 'text-halo-width': 1.2 },
      },
      {
        id: 'road-name-minor', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 15,
        filter: cls('minor', 'service', 'tertiary', 'path', 'track'),
        layout: {
          'text-field': NAME, 'text-font': FONT, 'symbol-placement': 'line',
          'text-size': ['interpolate', ['linear'], ['zoom'], 15, 10.5, 18, 14], 'text-padding': 4,
        },
        paint: { 'text-color': PALETTE.labelSoft, 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.4 },
      },
      {
        id: 'road-name-major', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
        filter: cls('primary', 'secondary', 'trunk'),
        layout: {
          'text-field': NAME, 'text-font': FONT_BOLD, 'symbol-placement': 'line',
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 18, 15], 'text-padding': 4,
        },
        paint: { 'text-color': PALETTE.label, 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.6 },
      },
      {
        id: 'road-shield', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 8,
        filter: ['all', cls('motorway', 'trunk'), ['has', 'ref']],
        layout: { 'text-field': ['get', 'ref'], 'text-font': FONT_BOLD, 'text-size': 10, 'symbol-placement': 'line', 'symbol-spacing': 400, 'text-rotation-alignment': 'viewport' },
        paint: { 'text-color': '#6b4a12', 'text-halo-color': PALETTE.motorway, 'text-halo-width': 2.5 },
      },
      {
        id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 12,
        filter: cls('suburb', 'quarter', 'neighbourhood', 'hamlet', 'isolated_dwelling'),
        layout: {
          'text-field': NAME, 'text-font': FONT, 'text-transform': 'uppercase', 'text-letter-spacing': 0.08,
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 13], 'text-max-width': 8,
        },
        paint: { 'text-color': PALETTE.labelSoft, 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.4 },
      },
      {
        id: 'place-village', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 9.5,
        filter: cls('village'),
        layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 14, 14], 'text-max-width': 8 },
        paint: { 'text-color': PALETTE.label, 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.6 },
      },
      {
        id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 7,
        filter: cls('town'),
        layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11, 12, 15, 15, 17], 'text-max-width': 8 },
        paint: { 'text-color': PALETTE.label, 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.8 },
      },
      {
        id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 3, maxzoom: 15.5,
        filter: cls('city'),
        layout: {
          'text-field': NAME, 'text-font': FONT_BOLD, 'text-max-width': 8,
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['<=', ['get', 'rank'], 2], 13, 10], 8, 15, 12, 20],
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': PALETTE.label, 'text-halo-color': PALETTE.halo, 'text-halo-width': 2 },
      },
      {
        id: 'place-state', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, maxzoom: 7,
        filter: cls('state'),
        layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 11, 'text-transform': 'uppercase', 'text-letter-spacing': 0.15, 'text-max-width': 8 },
        paint: { 'text-color': '#5d6b80', 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.2 },
      },
      {
        id: 'place-country', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 7,
        filter: cls('country'),
        layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 6, 15], 'text-max-width': 7 },
        paint: { 'text-color': '#2a3a55', 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.8 },
      },
    ],
  };
}
