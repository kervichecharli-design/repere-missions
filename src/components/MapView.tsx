import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createCritterLayer, type CritterLayer } from '../lib/critters';
import { CAFE, createCafeSceneLayer, type CafeSceneLayer } from '../lib/cafeScene';
import { createLandmarkLayer, type LandmarkLayer } from '../lib/landmarkScene';
import { LANDMARKS, type Landmark } from '../lib/landmarks';

/** Monuments faits main (cathédrale, hôtel de ville…), chargés à l'approche. */
const SHOWN: Landmark[] = LANDMARKS.filter((l) => !l.demoOnly);
import { createTownLayer, type TownLayer } from '../lib/townModel';
import { buildStyle, FIRST_LABEL_LAYER, mixPalette, type Palette } from '../lib/mapStyle';
import { lightNow, MERC_MAX_LAT, onLightChange, shadeImage, sunAltitude, themeMode } from '../lib/sun';
import { MAP_STYLE_URL } from '../lib/config';
import { homeCity, homeView } from '../lib/home';
import { norm2, poiLabel, poiMatches, type PlaceResult, type PoiCategory } from '../lib/poi';
import { poiIconId, poiIconSvg } from '../lib/poiIcons';
import type * as GeoJSON from 'geojson';
import { illusSvg } from '../lib/icons';
import { categoryOf, type Mission } from '../lib/types';

maplibregl.setWorkerUrl(workerUrl);

export interface MapHandle {
  /** Centre la carte sur la mission en laissant `bottomPx` libres en bas (fiche). */
  focus: (m: Mission, bottomPx: number, topPx?: number) => void;
  recenter: () => void;
  /** Revient à la vue mondiale (globe) au-dessus du centre actuel. */
  globe: () => void;
  /**
   * Trajet continu jusqu'au repère (globe → quartier). Le lieu est cadré au-dessus de la zone
   * `bottomPx` où la fiche va remonter. `arrived` est appelé à l'arrivée, `aborted` si l'utilisateur
   * a repris la main pendant le trajet.
   */
  fly: (m: Mission, bottomPx: number, topPx: number, arrived: () => void, aborted: () => void) => void;
  map: () => maplibregl.Map | null;
  /** Bascule vue inclinée (bâtiments en volume) ↔ vue à plat. */
  toggleTilt: () => void;
  /** Vol simple vers un point (lieu public, aperçu). */
  flyToPoint: (lng: number, lat: number, zoom?: number, offsetY?: number) => void;
  /** Repères publics (résultats de recherche). */
  setPlaces: (places: PlaceResult[], selectedId?: string | null) => void;
  /** Lieux d'une catégorie dans une ville donnée ou dans la zone visible (lus dans les tuiles). */
  categoryIn: (cat: PoiCategory, city: PlaceResult | null) => Promise<{ places: PlaceResult[]; zoneLabel: string }>;
  view: () => { lng: number; lat: number; zoom: number };
  /** Lieux dessinés sur la carte (zone affichée) dont le nom correspond : ils doivent se retrouver par la recherche. */
  findByName: (q: string) => PlaceResult[];
  /** Ville → cadre la commune ; adresse → centre dessus. */
  frame: (p: PlaceResult, bottomPx?: number) => void;
}

interface Props {
  missions: Mission[];          // missions à afficher (actives + éventuelle sélection)
  selectedId: string | null;
  nextId?: string | null;       // prochaine mission : sa balise porte l'accent même sans sélection
  bottomInset: number;          // hauteur occupée par la barre du bas
  getTopInset: () => number;    // bas du panneau « Missions à venir » (lu dans le DOM)
  onSelect: (ids: string[]) => void;
  onStatus: (s: { mapError: boolean }) => void;
  onTilt?: (tilted: boolean) => void;
  /** Lieu public touché (résultat de recherche ou point d'intérêt du fond de carte). */
  onPlace?: (p: PlaceResult) => void;
  /** Lien direct vers une mission : la carte s'ouvre sur elle. */
  initialFocus?: { lng: number; lat: number; zoom: number } | null;
}

const VIEW_KEY = 'repere:view';
const TILT_KEY = 'repere:tilt';
/** Inclinaison d'arrivée dans un quartier : assez pour lire les volumes, pas assez pour cacher les rues. */
export const TILT = 50;
const tiltPref = () => { try { return localStorage.getItem(TILT_KEY) !== '0'; } catch { return true; } };
const setTiltPref = (v: boolean) => { try { localStorage.setItem(TILT_KEY, v ? '1' : '0'); } catch { /* ignore */ } };
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Ambiance de la carte selon le Soleil réel au centre de la vue.
 * Vue monde (z ≤ 3) : palette de jour + ombre de nuit mondiale. De z3 à z5, l'ombre s'efface
 * et la palette locale (jour, crépuscule ou nuit au centre de la carte) prend le relais.
 */
/** 0 plein jour (soleil ≥ 6°), 0,5 soleil à l'horizon, 1 nuit (≤ −6°) ; « Jour » / « Nuit » forcés dans les options. */
function localNight(lng: number, lat: number) {
  const m = themeMode();
  if (m === 'day') return 0;
  if (m === 'night') return 1;
  return Math.min(1, Math.max(0, (6 - sunAltitude(lat, lng)) / 12));
}
/** Panneaux ivoire le jour, bleu nuit le soir : suit la lumière du lieu regardé (même sur le globe). */
function setUiTheme(lng: number, lat: number) {
  const ui = localNight(lng, lat) >= 0.5 ? 'night' : 'day';
  if (document.documentElement.dataset.ui !== ui) document.documentElement.dataset.ui = ui;
}
/**
 * Vue monde (z ≤ 3) : palette de jour + ombre de nuit mondiale. De z3 à z5, l'ombre s'efface
 * et la palette locale (jour, crépuscule ou nuit au centre de la carte) prend le relais.
 */
(window as unknown as { __sun?: (lng: number, lat: number) => number[] }).__sun = (lng, lat) => [sunAltitude(lat, lng), localNight(lng, lat)]; // aide aux tests
function themeAt(lng: number, lat: number, zoom: number) {
  const w = Math.min(1, Math.max(0, (zoom - 3) / 2));
  const local = localNight(lng, lat);
  const t = w * local;
  return Math.round(t * 50) / 50; // pas de 2 % : évite des mises à jour inutiles
}

/** Mission posée au café de la démo (à quelques mètres de son seuil) : elle profite du décor 3D. */
function near(m: Mission, p: { lng: number; lat: number }, r = 12) {
  const dx = (m.place.lng - p.lng) * 111320 * Math.cos((p.lat * Math.PI) / 180), dy = (m.place.lat - p.lat) * 111320;
  return m.place.precision !== 'commune' && Math.hypot(dx, dy) < r;
}
function atCafe(m: Mission) { return near(m, CAFE); }
/** Mission posée au pied du monument (mode démo) : cadrage dédié. */
function landmarkAt(m: Mission) { return SHOWN.find((l) => near(m, l.anchor, 15)) ?? null; }
/** Dans l'emprise du décor, les noms d'enseignes de la carte flotteraient devant les façades : on les retire. */
function hidePoisInScene(map: maplibregl.Map, c: { lng: number; lat: number } = CAFE, m = 26) {
  const r = m / 111320, rx = m / (111320 * Math.cos((c.lat * Math.PI) / 180));
  const poly: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[
    [c.lng - rx, c.lat - r], [c.lng + rx, c.lat - r], [c.lng + rx, c.lat + r], [c.lng - rx, c.lat + r], [c.lng - rx, c.lat - r]]] };
  for (const id of ['poi-label', 'poi-dot']) {
    if (!map.getLayer(id)) continue;
    const f = map.getFilter(id);
    map.setFilter(id, (f ? ['all', f, ['!', ['within', poly]]] : ['!', ['within', poly]]) as maplibregl.FilterSpecification);
  }
}

function applyPalette(map: maplibregl.Map, P: Palette) {
  // Seules les couleurs changent : pas de rechargement des tuiles, zoom et sélection conservés.
  for (const layer of buildStyle(P).layers) {
    const paint = (layer as { paint?: Record<string, unknown> }).paint;
    if (!paint || !map.getLayer(layer.id)) continue;
    for (const [k, v] of Object.entries(paint)) {
      if (k.endsWith('color')) map.setPaintProperty(layer.id, k as never, v as never);
    }
  }
  document.documentElement.style.setProperty('--land', P.land);
}

const SHADE_COORDS: [[number, number], [number, number], [number, number], [number, number]] = [
  [-180, MERC_MAX_LAT], [180, MERC_MAX_LAT], [180, -MERC_MAX_LAT], [-180, -MERC_MAX_LAT],
];

function safeTop() {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--sat');
  return parseFloat(v) || 0;
}

/** Regroupe les missions situées au même endroit (≈ 1 m). */
function groupByPlace(missions: Mission[]) {
  const groups = new Map<string, Mission[]>();
  for (const m of missions) {
    const k = `${m.place.lng.toFixed(5)},${m.place.lat.toFixed(5)}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(m);
  }
  return [...groups.entries()];
}

export const MapView = forwardRef<MapHandle, Props>(function MapView(
  { missions, selectedId, nextId = null, bottomInset, getTopInset, onSelect, onStatus, onTilt, onPlace, initialFocus = null },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const cafeRef = useRef<CafeSceneLayer | null>(null);
  const lmRefs = useRef(new Map<string, LandmarkLayer>());
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const insetRef = useRef(bottomInset);
  insetRef.current = bottomInset;
  const topRef = useRef(getTopInset);
  topRef.current = getTopInset;
  const onPlaceRef = useRef(onPlace);
  onPlaceRef.current = onPlace;
  const placesRef = useRef<PlaceResult[]>([]);
  const onTiltRef = useRef(onTilt);
  onTiltRef.current = onTilt;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const homePadding = () => ({
    top: Math.max(safeTop() + 24, topRef.current() + 12),
    bottom: insetRef.current + 24,
    left: 28,
    right: 28,
  });

  useImperativeHandle(ref, () => ({
    focus(m, bottomPx, topPx) {
      const map = mapRef.current;
      if (!map) return;
      const h = map.getContainer().clientHeight;
      // Le repère doit se trouver au milieu de la zone visible au-dessus de la fiche.
      const visibleTop = topPx ?? safeTop() + 64;
      // Décor du café : le seuil juste au-dessus de la fiche (la façade remplit la zone visible).
      const targetY = (atCafe(m) && cafeRef.current) || (!!landmarkAt(m) && lmRefs.current.has(landmarkAt(m)!.id)) ? Math.max(visibleTop + (h - bottomPx - visibleTop) / 2, h - bottomPx - 120) : visibleTop + (h - bottomPx - visibleTop) / 2;
      map.easeTo({
        center: [m.place.lng, m.place.lat],
        zoom: Math.max(map.getZoom(), m.place.precision === 'commune' ? 13 : 16),
        offset: [0, targetY - h / 2],
        duration: reduceMotion() ? 0 : 800,
      });
    },
    fly(m, bottomPx, topPx, arrived, aborted) {
      const map = mapRef.current;
      if (!map) return;
      // Le café de la démo a un décor 3D : cadrage dédié (au-dessus du trottoir, angle bas) et préchargement.
      const lmk = landmarkAt(m);
      const scene = atCafe(m) ? cafeRef.current : lmk ? lmRefs.current.get(lmk.id) ?? null : null;
      const sv = lmk && !atCafe(m) ? lmk.view : CAFE.view;
      if (scene) void scene.prefetch().catch(() => {});
      const zoom = scene ? sv.zoom : m.place.precision === 'commune' ? 13 : 18.9; // zoom de rue : façades et petits bouts visibles
      const hh = map.getContainer().clientHeight;
      // Décor : le seuil se pose juste au-dessus de la fiche, la façade occupe la zone visible.
      const offset: [number, number] = [0, scene ? Math.max((topPx - bottomPx) / 2, hh - bottomPx - 120 - hh / 2) : (topPx - bottomPx) / 2];
      const pitch = scene ? sv.pitch : tiltPref() && zoom >= 15 ? TILT : 0;
      const bearing = scene ? sv.bearing : map.getBearing();
      if (reduceMotion()) {
        map.jumpTo({ center: [m.place.lng, m.place.lat], zoom, pitch, bearing });
        map.panBy([-offset[0], -offset[1]], { duration: 0 });
        arrived();
        return;
      }
      // Lieu déjà visible à une échelle de rue : on garde le cadrage (la fiche décalera juste ce qu'il faut).
      const here = map.project([m.place.lng, m.place.lat]);
      const box = map.getContainer().getBoundingClientRect();
      if (map.getZoom() >= zoom - 2.5 && here.x > 30 && here.x < box.width - 30 && here.y > topPx && here.y < box.height - 60) {
        window.setTimeout(arrived, 120); // le temps que le repère sélectionné soit dessiné
        return;
      }
      let userTook = false;
      const take = () => { userTook = true; };
      const evs = ['mousedown', 'touchstart', 'wheel'] as const;
      evs.forEach((e) => map.on(e, take));
      map.stop();
      // Écouteur posé avant le départ : un trajet très court peut se terminer immédiatement.
      map.once('moveend', () => {
        evs.forEach((e) => map.off(e, take));
        if (userTook) return aborted();
        // La fiche remonte quand les rues sont dessinées (au plus 2,5 s d'attente sur réseau lent).
        let done = false;
        const go = () => { if (!done) { done = true; arrived(); } };
        // avec un décor : la fiche attend qu'il soit chargé (au plus 2,5 s, sinon la carte reste utilisable)
        const ok = () => (!scene || scene.ready()) && map.loaded() && map.areTilesLoaded();
        if (ok()) return go();
        const poll = window.setInterval(() => { if (ok() || done) { window.clearInterval(poll); go(); } }, 120);
        window.setTimeout(() => { window.clearInterval(poll); go(); }, 2500);
      });
      map.flyTo({
        center: [m.place.lng, m.place.lat], zoom, offset, pitch, bearing,
        curve: 1.5, essential: true, // mouvement réduit géré plus haut
        // Durée fixée d'après l'écart d'échelle (avec speed seul, un trop long trajet devient un saut).
        duration: Math.min(5600, Math.max(900, 900 + Math.abs(zoom - map.getZoom()) * 320)), maxDuration: 8000,
        easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
      });
    },
    globe() {
      const map = mapRef.current;
      if (!map) return;
      const c = map.getCenter();
      map.flyTo({ center: [c.lng, Math.max(-50, Math.min(55, c.lat))], zoom: 1.25, pitch: 0, duration: reduceMotion() ? 0 : 2200, essential: true });
    },
    recenter() {
      const map = mapRef.current;
      if (!map) return;
      // Retour à « Ma ville » d'où que l'on soit (autre pays, globe) : trajet continu, vue à plat, nord en haut.
      const cam = map.cameraForBounds(homeView(), { padding: homePadding() });
      if (!cam) return;
      const far = map.getCenter().distanceTo(maplibregl.LngLat.convert(cam.center!)) > 200_000;
      const opts = { center: cam.center, zoom: cam.zoom, pitch: 0, bearing: 0 };
      if (reduceMotion()) map.jumpTo(opts);
      else map.flyTo({ ...opts, duration: far ? 3200 : 1100, essential: true, curve: 1.5 });
    },
    flyToPoint(lng, lat, zoom = 16, offsetY = 0) {
      const map = mapRef.current;
      if (!map) return;
      // offsetY < 0 : le point est cadré plus haut, au-dessus de la fiche qui va remonter.
      const far = map.getCenter().distanceTo(new maplibregl.LngLat(lng, lat)) > 50_000;
      map.flyTo({ center: [lng, lat], zoom, offset: [0, offsetY], pitch: 0, duration: reduceMotion() ? 0 : far ? 2400 : 1200, essential: true });
    },
    toggleTilt() {
      const map = mapRef.current;
      if (!map) return;
      const tilted = map.getPitch() > 5 || Math.abs(map.getBearing()) > 2;
      setTiltPref(!tilted);
      // À plat : retour vertical immédiat. Incliné : on se rapproche du quartier si l'on est trop loin pour voir les volumes.
      map.easeTo({ pitch: tilted ? 0 : TILT, bearing: tilted ? 0 : map.getBearing(), zoom: tilted ? map.getZoom() : Math.max(map.getZoom(), 15.5), duration: reduceMotion() ? 0 : 700 });
    },
    map: () => mapRef.current,
    view() {
      const map = mapRef.current;
      const c = map?.getCenter();
      return { lng: c?.lng ?? homeCity().lng, lat: c?.lat ?? homeCity().lat, zoom: map?.getZoom() ?? 12 };
    },
    setPlaces(places, selectedId = null) {
      placesRef.current = places;
      const src = mapRef.current?.getSource('places') as maplibregl.GeoJSONSource | undefined;
      src?.setData({
        type: 'FeatureCollection',
        features: places.map((p) => ({ type: 'Feature', properties: { id: p.id, name: p.name, sel: p.id === selectedId }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })),
      });
    },
    findByName(q) {
      const map = mapRef.current;
      const nq = norm2(q);
      if (!map || nq.length < 2 || map.getZoom() < 12) return [];
      const b = map.getBounds(), c = map.getCenter();
      const seen = new Set<string>();
      const out: (PlaceResult & { d: number })[] = [];
      for (const f of map.querySourceFeatures('omt', { sourceLayer: 'poi' })) {
        const pr = f.properties as Record<string, string>;
        const name = pr['name:fr'] || pr.name;
        if (!name || !norm2(name).includes(nq)) continue;
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
        if (!b.contains([lng, lat])) continue;
        const key = `${name}|${lng.toFixed(5)}|${lat.toFixed(5)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ id: `t${f.id ?? key}`, name, category: poiLabel(pr.class, pr.subclass), address: '', lng, lat, kind: 'poi',
          source: 'OpenStreetMap (OpenFreeMap)', area: 'sur la carte', d: c.distanceTo(new maplibregl.LngLat(lng, lat)) });
      }
      out.sort((x, y) => Number(norm2(y.name) === nq) - Number(norm2(x.name) === nq) || x.d - y.d);
      return out.slice(0, 5).map(({ d: _d, ...p }) => p);
    },
    frame(p, bottomPx = 0) {
      const map = mapRef.current;
      if (!map) return;
      const calm = reduceMotion();
      if (p.kind === 'city') {
        // Emprise administrative parfois immense (Tokyo inclut des îles à 1 000 km) : on l'ignore si elle
        // déborde largement du centre-ville, pour cadrer la ville elle-même.
        let e = p.extent;
        if (e) {
          const c = maplibregl.LngLat.convert([p.lng, p.lat]);
          const far = Math.max(c.distanceTo(maplibregl.LngLat.convert([e[0], e[1]])), c.distanceTo(maplibregl.LngLat.convert([e[2], e[3]])));
          if (far > 60_000) e = undefined;
        }
        const pad = { ...homePadding(), bottom: Math.max(homePadding().bottom, bottomPx + 20) };
        const cam = e ? map.cameraForBounds([[e[0], e[1]], [e[2], e[3]]], { padding: pad, maxZoom: 13.5 }) : null;
        const target = cam ?? { center: [p.lng, p.lat] as [number, number], zoom: 12.5 };
        const far = map.getCenter().distanceTo(maplibregl.LngLat.convert(target.center as [number, number])) > 200_000;
        map.flyTo({ ...target, pitch: 0, bearing: 0, duration: calm ? 0 : far ? 3200 : 1400, essential: true });
      } else {
        map.flyTo({ center: [p.lng, p.lat], zoom: 17.5, pitch: 0, offset: [0, -bottomPx / 2], duration: calm ? 0 : 1400, essential: true });
      }
    },
    async categoryIn(cat, city) {
      const map = mapRef.current;
      if (!map) return { places: [], zoneLabel: '' };
      // Ville nommée : on s'y rend. Sinon : zone visible, rapprochée au niveau quartier si l'on est trop loin.
      if (city) {
        const b = city.extent;
        const cam = b ? map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40 }) : null;
        map.jumpTo({ center: cam?.center ?? [city.lng, city.lat], zoom: Math.max(14, Math.min(cam?.zoom ?? 14, 15)), pitch: 0, bearing: 0 });
      } else if (map.getZoom() < 14) {
        map.jumpTo({ zoom: 14 });
      }
      await new Promise<void>((r) => { if (map.loaded() && map.areTilesLoaded()) r(); else { map.once('idle', () => r()); window.setTimeout(r, 6000); } });
      const bounds = map.getBounds();
      const c = map.getCenter();
      const seen = new Set<string>();
      const out: (PlaceResult & { d: number })[] = [];
      for (const f of map.querySourceFeatures('omt', { sourceLayer: 'poi' })) {
        const pr = f.properties as Record<string, string>;
        if (!pr.name || !poiMatches(cat, pr.class, pr.subclass)) continue;
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
        if (!bounds.contains([lng, lat])) continue;
        const key = `${pr.name}|${lng.toFixed(4)}|${lat.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          id: `t${f.id ?? key}`, name: pr['name:fr'] || pr.name, category: poiLabel(pr.class, pr.subclass), address: '', ...(city ? { city: city.name } : {}),
          lng, lat, kind: 'poi', source: 'OpenStreetMap (OpenFreeMap)', d: c.distanceTo(new maplibregl.LngLat(lng, lat)),
        });
      }
      out.sort((a, b) => a.d - b.d);
      return { places: out.slice(0, 60).map(({ d: _d, ...p }) => p), zoneLabel: city ? `à ${city.name}` : 'dans la zone affichée' };
    },
  }));

  useEffect(() => {
    if (!el.current) return;
    // Point de départ : lien vers une mission → la mission ; sinon le cadrage laissé pendant cette session ;
    // sinon « Ma ville » (commune et alentours). Jamais de passage par le globe avant le cadrage.
    let saved: { c: [number, number]; z: number; p?: number; b?: number } | null = null;
    if (initialFocus) saved = { c: [initialFocus.lng, initialFocus.lat], z: initialFocus.zoom };
    else {
      try { saved = JSON.parse(sessionStorage.getItem(VIEW_KEY) || 'null'); } catch { /* stockage indisponible */ }
    }
    const hc = homeCity();
    const startC = saved?.c ?? [hc.lng, hc.lat];
    const startT = themeAt(startC[0], startC[1], saved?.z ?? 12);
    const startStyle = buildStyle(mixPalette(startT));
    if (reduceMotion()) startStyle.transition = { duration: 0, delay: 0 };
    document.documentElement.style.setProperty('--land', mixPalette(startT).land);
    setUiTheme(startC[0], startC[1]);
    const map = new maplibregl.Map({
      container: el.current,
      style: MAP_STYLE_URL || startStyle,
      ...(saved
        ? { center: saved.c, zoom: saved.z, pitch: saved.p ?? 0, bearing: saved.b ?? 0 }
        : { bounds: homeView(hc), fitBoundsOptions: { padding: homePadding() } }),
      minZoom: 0,
      maxZoom: 22,
      attributionControl: false,
      dragRotate: true,      // rotation à deux doigts ; « À plat » remet le nord en haut
      pitchWithRotate: false,
      touchPitch: true,
      maxPitch: 70, // le coin de rue en maquette se regarde de près, angle bas
      renderWorldCopies: true,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 60 }), 'bottom-left');
    mapRef.current = map;
    (window as unknown as { __map: maplibregl.Map }).__map = map; // aide aux tests
    (window as unknown as { __pinLngLat: (id: string) => maplibregl.LngLat | null }).__pinLngLat = (id) => {
      for (const mk of markers.current.values()) if (mk.getElement().dataset.ids?.split(',').includes(id)) return mk.getLngLat();
      return null;
    };

    let errorTimer = 0;
    map.on('error', (e) => {
      console.warn('[carte]', e.error?.message);
      window.clearTimeout(errorTimer);
      onStatus({ mapError: true });
    });
    map.on('data', (e) => {
      if (e.dataType === 'source' && (e as unknown as { isSourceLoaded?: boolean }).isSourceLoaded) {
        errorTimer = window.setTimeout(() => onStatus({ mapError: false }), 300);
      }
    });
    map.on('moveend', () => {
      try {
        const c = map.getCenter();
        sessionStorage.setItem(VIEW_KEY, JSON.stringify({ c: [c.lng, c.lat], z: map.getZoom(), p: map.getPitch(), b: map.getBearing() }));
      } catch {
        /* ignore */
      }
    });
    // ---- Jour / nuit ----
    let curT = startT;
    let shadeAt = 0;
    const themed = !MAP_STYLE_URL;
    const updateLight = (force = false) => {
      if (!themed || !map.getLayer('background')) return; // pas isStyleLoaded : faux tant que des tuiles chargent (pendant un trajet)
      const c = map.getCenter();
      const t = themeAt(c.lng, c.lat, map.getZoom());
      if (force || t !== curT) {
        curT = t;
        applyPalette(map, mixPalette(t));
        critters?.setNight(t);
        cafeRef.current?.setNight(t);
        lmRefs.current.forEach((l) => l.setNight(t));
        townRef?.setNight(t);
      }
      const now = lightNow().getTime();
      const src = map.getSource('night') as maplibregl.ImageSource | undefined;
      if (src && (force || Math.abs(now - shadeAt) > 120_000)) {
        shadeAt = now;
        src.updateImage({ url: shadeImage(new Date(now)), coordinates: SHADE_COORDS });
      }
      el.current?.setAttribute('data-night', String(curT));
      setUiTheme(c.lng, c.lat);
    };
    let critters: CritterLayer | null = null;
    let townRef: TownLayer | null = null;
    map.on('load', () => {
      // Petits bouts : créatures qui marchent dans les rues au zoom de rue (masquées par les bâtiments).
      if (map.getLayer('building-roof')) {
        const before = map.getLayer('boundary-country') ? 'boundary-country' : undefined;
        // Maquette automatique de la ville (Tours) au zoom de rue : vraies emprises, façades interprétées.
        const town: TownLayer = createTownLayer(map, SHOWN.map((l) => l.townSkip));
        map.addLayer(town, before);
        town.setNight(curT);
        townRef = town;
        (window as unknown as { __town?: TownLayer }).__town = town;
        // Coin de rue en maquette (café de la démo) : décor Blender + deux personnages, chargé à l'approche.
        cafeRef.current = createCafeSceneLayer(map, { still: reduceMotion(), base: import.meta.env.BASE_URL });
        map.addLayer(cafeRef.current, before);
        cafeRef.current.setNight(curT);
        hidePoisInScene(map);
        // volumes génériques remplacés par un monument (seulement ceux qui ne sont pas fusionnés avec leurs voisins)
        const hide = SHOWN.flatMap((l) => l.hideIds ?? []);
        if (hide.length) for (const id of ['building-3d', 'building-roof']) {
          if (!map.getLayer(id)) continue;
          const f = map.getFilter(id);
          const not = ['!', ['in', ['id'], ['literal', hide]]];
          map.setFilter(id, (f ? ['all', f, not] : not) as maplibregl.FilterSpecification);
        }
        for (const lm of SHOWN) {
          // Monument fait main : modèle (+ petits bouts sur un trajet piéton vérifié), chargé à l'approche.
          const layer = createLandmarkLayer(map, lm, { still: reduceMotion(), base: import.meta.env.BASE_URL });
          map.addLayer(layer, before);
          layer.setNight(curT);
          hidePoisInScene(map, lm.origin, lm.labelRadiusM);
          lmRefs.current.set(lm.id, layer);
        }
        (window as unknown as { __landmarks?: Map<string, LandmarkLayer>; __landmark?: LandmarkLayer }).__landmarks = lmRefs.current;
        (window as unknown as { __landmark?: LandmarkLayer }).__landmark = lmRefs.current.get('saint-gatien');
        critters = createCritterLayer(map, { still: reduceMotion(), suppress: () => !!cafeRef.current?.active() || [...lmRefs.current.values()].some((l) => l.active()) });
        map.addLayer(critters, before);
        critters.setNight(curT);
        (window as unknown as { __critters?: CritterLayer }).__critters = critters; // aide aux tests
        (window as unknown as { __cafe?: CafeSceneLayer; __cafeLL?: typeof CAFE }).__cafe = cafeRef.current;
        (window as unknown as { __cafeLL?: typeof CAFE }).__cafeLL = CAFE;
      }
      // Repères publics : ronds sombres à cœur clair, regroupés quand ils se serrent. Les missions restent au-dessus (DOM).
      map.addSource('places', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 38, clusterMaxZoom: 15 });
      map.addLayer({ id: 'places-cluster', type: 'circle', source: 'places', filter: ['has', 'point_count'],
        paint: { 'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 30, 19], 'circle-color': '#2a2840', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'places-count', type: 'symbol', source: 'places', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-allow-overlap': true },
        paint: { 'text-color': '#ffffff' } });
      map.addLayer({ id: 'places-dot', type: 'circle', source: 'places', filter: ['!', ['has', 'point_count']],
        paint: { 'circle-radius': ['case', ['get', 'sel'], 9, 7], 'circle-color': '#2a2840', 'circle-stroke-color': ['case', ['get', 'sel'], '#ff7a59', '#ffffff'], 'circle-stroke-width': ['case', ['get', 'sel'], 3, 2.2] } });
      map.addLayer({ id: 'places-name', type: 'symbol', source: 'places', minzoom: 13, filter: ['!', ['has', 'point_count']],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-max-width': 9, 'text-optional': true },
        paint: { 'text-color': '#2a2840', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } });
      // ---- Enseignes : survol (ordinateur), appui (téléphone), fiche du lieu ----
      const PLACE_LAYERS = ['places-dot', 'poi-dot', 'poi-label'];
      const toPlace = (f: maplibregl.MapGeoJSONFeature): PlaceResult => {
        const pr = f.properties as Record<string, string>;
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates; // coordonnées exactes du repère
        const found = f.layer.id === 'places-dot' ? placesRef.current.find((p) => p.id === pr.id) : undefined;
        return found ?? {
          id: `t${f.id ?? `${pr.name}|${lng.toFixed(6)}|${lat.toFixed(6)}`}`, name: pr['name:fr'] || pr.name || pr['name:latin'] || 'Établissement',
          category: poiLabel(pr.class, pr.subclass), address: '', lng, lat, kind: 'poi', source: 'OpenStreetMap (OpenFreeMap)',
        };
      };
      /** Enseigne la plus proche du doigt ou du pointeur (zone de tolérance : les points sont petits). */
      const placeAt = (pt: maplibregl.Point, tol: number) => {
        const layers = PLACE_LAYERS.filter((l) => map.getLayer(l));
        const fs = map.queryRenderedFeatures([[pt.x - tol, pt.y - tol], [pt.x + tol, pt.y + tol]], { layers });
        let best: maplibregl.MapGeoJSONFeature | null = null, bd = Infinity;
        for (const f of fs) {
          if (f.geometry.type !== 'Point') continue;
          const q = map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
          // Les résultats de recherche passent devant les points du fond de carte à distance égale.
          const d = q.dist(pt) - (f.layer.id === 'places-dot' ? 6 : 0);
          if (d < bd) { bd = d; best = f; }
        }
        return best;
      };
      const onMarker = (ev: Event) => (ev.target as HTMLElement | null)?.closest?.('.maplibregl-marker'); // une mission est sous le pointeur
      const tipEl = document.createElement('div');
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'ptip', maxWidth: '260px', anchor: 'bottom' });
      let tipKey = '';
      const hideTip = () => { if (tipKey) { tip.remove(); tipKey = ''; } map.getCanvas().style.cursor = ''; };
      // Survol : décidé par le type de pointeur réel (souris), pas par une media query — certains PC Windows
      // (écran tactile, appli de bureau) répondent « pas de survol » alors qu'une souris est branchée.
      // Même détection et mêmes couches que le clic (placeAt, tolérance MOUSE_TOL).
      const MOUSE_TOL = 8, TOUCH_TOL = 16;
      let lastPointer: string = 'mouse';
      const box = map.getCanvasContainer();
      let raf = 0;
      let pending: PointerEvent | null = null;
      const hover = () => {
        raf = 0;
        const ev = pending; pending = null;
        if (!ev) return;
        if (onMarker(ev) || map.isMoving()) return hideTip();
        const r = box.getBoundingClientRect();
        const f = placeAt(new maplibregl.Point(ev.clientX - r.left, ev.clientY - r.top), MOUSE_TOL);
        if (!f) return hideTip();
        const p = toPlace(f);
        map.getCanvas().style.cursor = 'pointer';
        if (tipKey === p.id) return;
        tipKey = p.id;
        tipEl.replaceChildren();
        tipEl.className = 'ptip__row';
        const ic = document.createElement('span'); ic.className = 'pbadge pbadge--sm'; ic.dataset.icon = poiIconId(p);
        ic.innerHTML = poiIconSvg(poiIconId(p), 13); // SVG fixe défini dans le code
        const tx = document.createElement('span'); tx.className = 'ptip__txt';
        const n = document.createElement('strong'); n.textContent = p.name;
        const c = document.createElement('span'); c.textContent = ` · ${p.category}`;
        tx.append(n, c);
        tipEl.append(ic, tx);
        tip.setLngLat([p.lng, p.lat]).setDOMContent(tipEl).addTo(map);
      };
      box.addEventListener('pointerdown', (ev) => { lastPointer = ev.pointerType; if (ev.pointerType !== 'mouse') hideTip(); });
      box.addEventListener('pointermove', (ev) => {
        lastPointer = ev.pointerType;
        if (ev.pointerType !== 'mouse' || ev.buttons) return; // pas d'infobulle au doigt ni pendant un glisser
        pending = ev;
        if (!raf) raf = requestAnimationFrame(hover);
      });
      box.addEventListener('pointerleave', hideTip);
      map.on('movestart', hideTip);
      (window as unknown as { __placeAt?: (x: number, y: number) => string | null }).__placeAt = (x, y) => {
        const f = placeAt(new maplibregl.Point(x, y), 14); return f ? toPlace(f).name : null;
      }; // aide aux tests
      map.on('click', (e) => {
        if (onMarker(e.originalEvent)) return; // la mission garde la priorité
        const cl = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: ['places-cluster'] })[0];
        if (cl) { map.easeTo({ center: (cl.geometry as GeoJSON.Point).coordinates as [number, number], zoom: map.getZoom() + 2 }); return; }
        const f = placeAt(e.point, lastPointer === 'mouse' ? MOUSE_TOL : TOUCH_TOL); // au doigt, une zone plus large
        if (!f) return;
        hideTip();
        onPlaceRef.current?.(toPlace(f));
      });
      map.on('mouseenter', 'places-cluster', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'places-cluster', () => { map.getCanvas().style.cursor = ''; });
      if (!themed) return;
      shadeAt = lightNow().getTime();
      map.addSource('night', { type: 'image', url: shadeImage(new Date(shadeAt)), coordinates: SHADE_COORDS });
      map.addLayer({
        id: 'night-shade', type: 'raster', source: 'night',
        paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 2.5, 1, 4.5, 0], 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
      }, FIRST_LABEL_LAYER);
      updateLight();
    });
    map.on('moveend', () => updateLight());
    // Au plus près du café en maquette : les noms de la carte (rues, enseignes) ne flottent pas devant les façades,
    // et la tige du repère s'allonge pour que sa tête passe au-dessus du store.
    let sceneOn = false;
    const sceneLabels = () => {
      const on = (!!cafeRef.current?.active() && map.getZoom() > 19.6) || ([...lmRefs.current.values()].some((l) => l.active()) && map.getZoom() > 18);
      if (on === sceneOn) return;
      sceneOn = on;
      el.current?.toggleAttribute('data-scene', on);
      for (const l of map.getStyle().layers) {
        if (l.type !== 'symbol' || l.id.startsWith('places')) continue;
        map.setPaintProperty(l.id, 'text-opacity', on ? 0 : 1);
        map.setPaintProperty(l.id, 'icon-opacity', on ? 0 : 1);
      }
    };
    map.on('render', sceneLabels);
    map.on('pitchend', () => onTiltRef.current?.(map.getPitch() > 5 || Math.abs(map.getBearing()) > 2));
    map.on('rotateend', () => onTiltRef.current?.(map.getPitch() > 5 || Math.abs(map.getBearing()) > 2));
    // Pendant un trajet (globe → rue), l'ambiance suit la descente au lieu de basculer à l'arrivée.
    let lastLight = 0;
    map.on('move', () => {
      const n = performance.now();
      if (n - lastLight > 250) { lastLight = n; updateLight(); }
    });
    const onVis = () => document.visibilityState === 'visible' && updateLight();
    document.addEventListener('visibilitychange', onVis);
    const tick = window.setInterval(() => updateLight(), 60_000);
    const offLight = onLightChange(() => updateLight(true));
    (window as unknown as { __light: () => number }).__light = () => curT; // aide aux tests

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(tick);
      offLight();
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markers.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Préchargement des tuiles autour des missions : la descente globe → rue ne traverse pas de zone vide.
  const warmed = useRef(new Set<string>());
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const warm = () => {
      const src = map.getSource('omt') as maplibregl.VectorTileSource | undefined;
      const tpl = src?.tiles?.[0];
      if (!tpl) return;
      for (const m of missions.slice(0, 6)) {
        const key = `${m.place.lng.toFixed(4)},${m.place.lat.toFixed(4)}`;
        if (warmed.current.has(key)) continue;
        warmed.current.add(key);
        for (const z of [5, 7, 9, 11, 12, 13, 14]) {
          const n = 2 ** z;
          const fx = ((m.place.lng + 180) / 360) * n;
          const r = (m.place.lat * Math.PI) / 180;
          const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
          const xs = z >= 13 ? [Math.floor(fx - 0.5), Math.floor(fx + 0.5)] : [Math.floor(fx)];
          const ys = z >= 13 ? [Math.floor(fy - 0.5), Math.floor(fy + 0.5)] : [Math.floor(fy)];
          for (const x of xs) for (const y of ys) {
            fetch(tpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))).catch(() => {});
          }
        }
      }
    };
    if (map.getSource('omt') && (map.getSource('omt') as maplibregl.VectorTileSource).tiles) warm();
    else map.once('idle', warm);
  }, [missions]);

  // Synchronise les repères DOM avec les missions.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const [key, group] of groupByPlace(missions)) {
      const sorted = [...group].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const isSel = sorted.some((m) => m.id === selectedId);
      const lead = sorted.find((m) => m.id === selectedId) ?? sorted[0];
      const cat = categoryOf(lead.category);
      const isNext = !isSel && sorted.some((m) => m.id === nextId);
      const sig = `${key}|${sorted.map((m) => m.id + m.icon + m.category + m.status + m.title).join(',')}|${isSel}|${isNext}`;
      seen.add(key);
      const existing = markers.current.get(key);
      if (existing && existing.getElement().dataset.sig === sig) continue;
      existing?.remove();

      const node = document.createElement('button');
      node.type = 'button';
      node.className = `pin${isSel ? ' pin--sel' : ''}${isNext ? ' pin--next' : ''}${lead.status === 'done' ? ' pin--done' : ''}`;
      node.dataset.sig = sig;
      node.dataset.ids = sorted.map((m) => m.id).join(',');
      node.style.setProperty('--c', cat.color);
      node.setAttribute(
        'aria-label',
        sorted.length > 1 ? `${sorted.length} missions à cet endroit` : `Mission : ${lead.title}`,
      );
      // Balise : tête ronde (pictogramme), tige fine, point au sol. Sélectionnée : réticule au sol.
      node.innerHTML = `<span class="pin__ret" aria-hidden="true"></span><span class="pin__foot"></span><span class="pin__stem"></span><span class="pin__head">${illusSvg(lead.icon, 24)}</span>${
        sorted.length > 1 ? `<span class="pin__count">${sorted.length}</span>` : ''
      }`;
      node.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectRef.current(sorted.map((m) => m.id));
      });
      const mk = new maplibregl.Marker({ element: node, anchor: 'bottom', opacityWhenCovered: '0' })
        .setLngLat([lead.place.lng, lead.place.lat])
        .addTo(map);
      if (isSel) mk.getElement().style.zIndex = '5';
      markers.current.set(key, mk);
    }
    for (const [k, mk] of markers.current) {
      if (!seen.has(k)) {
        mk.remove();
        markers.current.delete(k);
      }
    }
  }, [missions, selectedId, nextId]);

  return <div ref={el} className="map" data-testid="map" />;
});
