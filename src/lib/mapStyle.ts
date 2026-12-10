import type * as GeoJSON from 'geojson';
import type { StyleSpecification, ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { DEM_ATTRIBUTION, DEM_URL, GLYPHS_URL, RELIEF, TILEJSON_URL } from './config';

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
 * Jour « ville miniature » : pierre claire, toits ardoise, verts nuancés, eau bleu-vert mate.
 * Nuit : eau bleu pétrole, bâtiments bleu ardoise, quelques accents ambrés sur les grands axes.
 * Aube et crépuscule : palette intermédiaire légèrement rosée (voir mixPalette).
 * La hiérarchie vient du ton et de l'épaisseur ; aucune couleur saturée hors des repères.
 */
export type Palette = Record<
  | 'land' | 'landShade' | 'urban' | 'urbanEdge' | 'ocean' | 'water' | 'coast' | 'river' | 'waterLabel' | 'sage' | 'forest' | 'sand' | 'ice'
  | 'building' | 'buildingEdge' | 'path' | 'rail' | 'minor' | 'minorCase' | 'major' | 'majorCase' | 'motorway' | 'motorwayCase'
  | 'minorLow' | 'majorLow' | 'motorwayLow' | 'shieldText' | 'label' | 'labelSoft' | 'labelFaint' | 'halo' | 'boundary' | 'grid' | 'oceanDeep' | 'buildingTop' | 'roof' | 'hillShadow' | 'hillHighlight', string>;

export const DAY: Palette = {
  land: '#ece7dc',
  landShade: '#e5dfd1',
  urban: '#e7e1d4',
  urbanEdge: '#dcd4c3',
  ocean: '#9ec3c2',
  water: '#a4c8c4',
  coast: '#86afac',
  river: '#93bdb9',
  waterLabel: '#3d6b6b',
  sage: '#d2ddc0',
  forest: '#bccfa8',
  sand: '#eee4cf',
  ice: '#f6f6f2',
  building: '#dcd3c1',
  buildingEdge: '#c8bea9',
  path: '#c8bfab',
  rail: '#bbb29f',
  minor: '#faf7f0',
  minorCase: '#d9d0bd',
  major: '#fffcf6',
  majorCase: '#cbc0a9',
  motorway: '#f8ecda',
  motorwayCase: '#d3bd9c',
  minorLow: '#d6cdba',
  majorLow: '#cabfa8',
  motorwayLow: '#cfb894',
  shieldText: '#59554a',
  label: '#2f323d',
  labelSoft: '#5e606b',
  labelFaint: '#8a8a8c',
  halo: '#f1ede4',
  boundary: '#b2a78f',
  grid: '#a7b6b8',
  oceanDeep: '#8ab3b3',
  buildingTop: '#efe8da',
  roof: '#b3bac3',
  hillShadow: '#6d6858',
  hillHighlight: '#ffffff',
};

export const NIGHT: Palette = {
  land: '#161c28',
  landShade: '#161c28',
  urban: '#1a202d',
  urbanEdge: '#1f2635',
  ocean: '#0b2730',
  water: '#0f3039',
  coast: '#2a5660',
  river: '#2d606b',
  waterLabel: '#7eaab1',
  sage: '#17231f',
  forest: '#15201c',
  sand: '#1c2028',
  ice: '#232933',
  building: '#212a3a',
  buildingEdge: '#2b3449',
  path: '#2b3242',
  rail: '#2d3343',
  minor: '#272e3f',
  minorCase: '#161c28',
  major: '#4a4337',
  majorCase: '#161c28',
  motorway: '#7d6440',
  motorwayCase: '#161c28',
  minorLow: '#222939',
  majorLow: '#3c3833',
  motorwayLow: '#655237',
  shieldText: '#d4cec2',
  label: '#e7e3d9',
  labelSoft: '#a3a5b2',
  labelFaint: '#6f7487',
  halo: '#121824',
  boundary: '#474d63',
  grid: '#4d6677',
  oceanDeep: '#092129',
  buildingTop: '#2b3448',
  roof: '#3c4762',
  hillShadow: '#05070b',
  hillHighlight: '#394858',
};

function parse(c: string): [number, number, number] {
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
function mixHex(x: string, y: string, t: number) {
  const a = parse(x);
  const b = parse(y);
  return '#' + [0, 1, 2].map((i) => hex(a[i] + (b[i] - a[i]) * t)).join('');
}
function mix2(A: Palette, B: Palette, t: number): Palette {
  const out = {} as Palette;
  for (const k of Object.keys(A) as (keyof Palette)[]) out[k] = mixHex(A[k], B[k], t);
  return out;
}
/** Aube / crépuscule : mi-chemin jour–nuit, légèrement réchauffé (rose cendré) sur le sol et les bâtiments, pas sur l'eau. */
const WARM: Partial<Record<keyof Palette, string>> = { land: '#c9a597', landShade: '#c9a597', urban: '#c49e92', urbanEdge: '#b8948a', building: '#b99a90', buildingTop: '#c4a296', roof: '#6d6278', halo: '#8a7480' };
export const DUSK: Palette = (() => {
  const m = mix2(DAY, NIGHT, 0.5);
  for (const [k, w] of Object.entries(WARM) as [keyof Palette, string][]) m[k] = mixHex(m[k], w, 0.35);
  return m;
})();
/** t = 0 plein jour, 0,5 soleil à l'horizon (aube/crépuscule), 1 nuit. */
export function mixPalette(t: number): Palette {
  return t <= 0.5 ? mix2(DAY, DUSK, t * 2) : mix2(DUSK, NIGHT, t * 2 - 1);
}

const FONT = ['Noto Sans Regular'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];

/** Épaisseurs : au-delà du dernier palier, on continue à l'échelle réelle (× 2 par niveau) jusqu'au zoom 21 (vue de rue). */
const z = (...stops: number[]): ExpressionSpecification => {
  const lastZ = stops[stops.length - 2], lastV = stops[stops.length - 1];
  const ext = lastZ < 21 ? [21, lastV * 2 ** (21 - lastZ) * 0.9] : [];
  return ['interpolate', ['exponential', 1.6], ['zoom'], ...stops, ...ext] as unknown as ExpressionSpecification;
};
const lin = (...stops: (number | string)[]): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const cls = (...c: string[]): ExpressionSpecification => ['match', ['get', 'class'], c, true, false];
/** Hauteur d'un bâtiment (m) : celle du schéma OpenMapTiles, bornée pour garder des proportions crédibles. */
const BH: ExpressionSpecification = ['max', 3, ['coalesce', ['get', 'render_height'], 5]];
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

/** Points d'intérêt utiles (pas les bornes, poubelles, parkings…). */
export const POI_CLASSES = ['restaurant', 'fast_food', 'bar', 'beer', 'cafe', 'ice_cream', 'hairdresser', 'bakery', 'pharmacy', 'bank', 'school', 'college',
  'kindergarten', 'railway', 'shop', 'grocery', 'clothing_store', 'butcher', 'park', 'sports_centre', 'doctors', 'dentist', 'hospital', 'museum',
  'cinema', 'theatre', 'library', 'lodging', 'town_hall', 'post', 'art_gallery', 'stadium', 'swimming_pool', 'fitness', 'attraction', 'music'];
const POI_FILTER: ExpressionSpecification = ['all', ['match', ['get', 'class'], POI_CLASSES, true, false], ['has', 'name']];

/** Nom de la couche au-dessus de laquelle se pose l'ombre jour/nuit mondiale (sous les libellés). */
export const FIRST_LABEL_LAYER = 'water-name';

export function buildStyle(P: Palette = DAY, relief = RELIEF): StyleSpecification {
  return {
    version: 8,
    name: 'Repère',
    glyphs: GLYPHS_URL,
    sources: {
      omt: { type: 'vector', url: TILEJSON_URL },
      graticule: { type: 'geojson', data: graticule() },
      ...(relief ? {
        dem: { type: 'raster-dem', tiles: [DEM_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 12, attribution: DEM_ATTRIBUTION },
      } : {}),
    } as StyleSpecification['sources'],
    transition: { duration: 900, delay: 0 },
    // Lumière douce venue du sud-ouest : façades nuancées, sans ombres dures.
    light: { anchor: 'map', position: [1.2, 215, 35], color: '#fffaf2', intensity: 0.38 },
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

      ...(relief ? [{
        // Relief ombré : visible sur le globe (grands massifs) puis de plus en plus discret en ville.
        id: 'hillshade', type: 'hillshade', source: 'dem',
        paint: {
          'hillshade-shadow-color': P.hillShadow,
          'hillshade-highlight-color': P.hillHighlight,
          'hillshade-accent-color': P.hillShadow,
          'hillshade-exaggeration': lin(0, 0.9, 3, 0.75, 6, 0.5, 11, 0.3, 14, 0),
          'hillshade-illumination-direction': 315,
        },
      } as LayerSpecification] : []),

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
        // Empreintes au sol : texture des îlots dès l'échelle de la ville, avant les volumes.
        id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
        paint: {
          'fill-color': lin(13, P.building, 14.5, P.roof),
          'fill-outline-color': P.buildingEdge,
          'fill-opacity': lin(13, 0, 13.8, 0.9),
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

      // ---- Bâtiments en volume : empreinte OSM, hauteur réelle (height ou étages) ; sinon valeur basse par défaut du schéma.
      // Apparition progressive au zoom de quartier ; murs pierre, toit ardoise (fine dalle posée au sommet).
      {
        id: 'building-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14,
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: {
          'fill-extrusion-color': P.buildingTop,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, BH],
          'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_min_height'], 0]],
          'fill-extrusion-opacity': lin(14, 0, 14.6, 0.95),
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'building-roof', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14,
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: {
          'fill-extrusion-color': P.roof,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['+', BH, 0.7]],
          'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, BH],
          'fill-extrusion-opacity': lin(14, 0, 14.6, 0.95),
          'fill-extrusion-vertical-gradient': false,
        },
      },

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
      // ---- Lieux publics du fond de carte (restaurants, coiffeurs, banques…) : discrets, touchables ----
      {
        id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: POI_FILTER,
        paint: {
          'circle-radius': lin(15, 2, 18, 4), 'circle-color': P.labelSoft, 'circle-stroke-color': P.halo, 'circle-stroke-width': 1,
          'circle-opacity': lin(15, 0, 15.6, 0.75), 'circle-stroke-opacity': lin(15, 0, 15.6, 0.7),
        },
      },
      {
        id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 16.2, filter: POI_FILTER,
        layout: {
          'text-field': NAME, 'text-font': FONT, 'text-size': 10.5, 'text-anchor': 'left', 'text-offset': [0.7, 0],
          'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        paint: { 'text-color': P.labelSoft, ...halo(P, 1.2) },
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
