const env = import.meta.env;

export const TILEJSON_URL: string = env.VITE_TILEJSON_URL || 'https://tiles.openfreemap.org/planet';
export const GLYPHS_URL: string =
  env.VITE_GLYPHS_URL || 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const MAP_STYLE_URL: string = env.VITE_MAP_STYLE_URL || '';
export const GEOCODER_URL: string = env.VITE_GEOCODER_URL || 'https://data.geopf.fr/geocodage/search';

/**
 * Emprise des deux communes de départ (contours administratifs, arrondis vers l'extérieur).
 * Le cadrage initial est calculé à partir de leur union.
 * [lngOuest, latSud, lngEst, latNord]
 */
export const HOME_COMMUNES: { name: string; bbox: [number, number, number, number] }[] = [
  { name: 'Tours', bbox: [0.643, 47.348, 0.735, 47.44] },
  { name: 'Ballan-Miré', bbox: [0.567, 47.315, 0.648, 47.371] },
];

export function homeBounds(): [[number, number], [number, number]] {
  const b = HOME_COMMUNES.reduce(
    (a, c) => [Math.min(a[0], c.bbox[0]), Math.min(a[1], c.bbox[1]), Math.max(a[2], c.bbox[2]), Math.max(a[3], c.bbox[3])],
    [180, 90, -180, -90],
  );
  return [[b[0], b[1]], [b[2], b[3]]];
}

export function homeCenter(): [number, number] {
  const [[w, s], [e, n]] = homeBounds();
  return [(w + e) / 2, (s + n) / 2];
}
