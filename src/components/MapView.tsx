import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { buildStyle, FIRST_LABEL_LAYER, mixPalette, type Palette } from '../lib/mapStyle';
import { lightNow, MERC_MAX_LAT, nightness, onLightChange, shadeImage, sunAltitude } from '../lib/sun';
import { homeBounds, homeCenter, MAP_STYLE_URL } from '../lib/config';
import { iconSvg } from '../lib/icons';
import { categoryOf, type Mission } from '../lib/types';

maplibregl.setWorkerUrl(workerUrl);

export interface MapHandle {
  /** Centre la carte sur la mission en laissant `bottomPx` libres en bas (fiche). */
  focus: (m: Mission, bottomPx: number, topPx?: number) => void;
  recenter: () => void;
  map: () => maplibregl.Map | null;
}

interface Props {
  missions: Mission[];          // missions à afficher (actives + éventuelle sélection)
  selectedId: string | null;
  bottomInset: number;          // hauteur occupée par la barre du bas
  getTopInset: () => number;    // bas du panneau « Missions à venir » (lu dans le DOM)
  onSelect: (ids: string[]) => void;
  onStatus: (s: { mapError: boolean }) => void;
}

const VIEW_KEY = 'repere:view';
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Ambiance de la carte selon le Soleil réel au centre de la vue.
 * Vue monde (z ≤ 3) : palette de jour + ombre de nuit mondiale. De z3 à z5, l'ombre s'efface
 * et la palette locale (jour, crépuscule ou nuit au centre de la carte) prend le relais.
 */
function themeAt(lng: number, lat: number, zoom: number) {
  const w = Math.min(1, Math.max(0, (zoom - 3) / 2));
  const t = w * nightness(sunAltitude(lat, lng));
  return Math.round(t * 50) / 50; // pas de 2 % : évite des mises à jour inutiles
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
  { missions, selectedId, bottomInset, getTopInset, onSelect, onStatus },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const insetRef = useRef(bottomInset);
  insetRef.current = bottomInset;
  const topRef = useRef(getTopInset);
  topRef.current = getTopInset;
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
      const targetY = visibleTop + (h - bottomPx - visibleTop) / 2;
      map.easeTo({
        center: [m.place.lng, m.place.lat],
        zoom: Math.max(map.getZoom(), m.place.precision === 'commune' ? 13 : 16),
        offset: [0, targetY - h / 2],
        duration: reduceMotion() ? 0 : 800,
      });
    },
    recenter() {
      mapRef.current?.fitBounds(homeBounds(), { padding: homePadding(), duration: reduceMotion() ? 0 : 900 });
    },
    map: () => mapRef.current,
  }));

  useEffect(() => {
    if (!el.current) return;
    let saved: { c: [number, number]; z: number } | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null');
    } catch {
      /* stockage indisponible */
    }
    const startT = saved ? themeAt(saved.c[0], saved.c[1], saved.z) : themeAt(...homeCenter(), 11);
    const startStyle = buildStyle(mixPalette(startT));
    if (reduceMotion()) startStyle.transition = { duration: 0, delay: 0 };
    document.documentElement.style.setProperty('--land', mixPalette(startT).land);
    const map = new maplibregl.Map({
      container: el.current,
      style: MAP_STYLE_URL || startStyle,
      ...(saved ? { center: saved.c, zoom: saved.z } : { bounds: homeBounds(), fitBoundsOptions: { padding: homePadding() } }),
      minZoom: 0,
      maxZoom: 19,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: true,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 80 }), 'bottom-left');
    mapRef.current = map;
    (window as unknown as { __map: maplibregl.Map }).__map = map; // aide aux tests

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
        localStorage.setItem(VIEW_KEY, JSON.stringify({ c: [c.lng, c.lat], z: map.getZoom() }));
      } catch {
        /* ignore */
      }
    });
    // ---- Jour / nuit ----
    let curT = startT;
    let shadeAt = 0;
    const themed = !MAP_STYLE_URL;
    const updateLight = (force = false) => {
      if (!themed || !map.isStyleLoaded()) return;
      const c = map.getCenter();
      const t = themeAt(c.lng, c.lat, map.getZoom());
      if (force || t !== curT) {
        curT = t;
        applyPalette(map, mixPalette(t));
      }
      const now = lightNow().getTime();
      const src = map.getSource('night') as maplibregl.ImageSource | undefined;
      if (src && (force || Math.abs(now - shadeAt) > 120_000)) {
        shadeAt = now;
        src.updateImage({ url: shadeImage(new Date(now)), coordinates: SHADE_COORDS });
      }
      el.current?.setAttribute('data-night', String(curT));
    };
    map.on('load', () => {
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
      const sig = `${key}|${sorted.map((m) => m.id + m.icon + m.category + m.status + m.title).join(',')}|${isSel}`;
      seen.add(key);
      const existing = markers.current.get(key);
      if (existing && existing.getElement().dataset.sig === sig) continue;
      existing?.remove();

      const node = document.createElement('button');
      node.type = 'button';
      node.className = `pin${isSel ? ' pin--sel' : ''}${lead.status === 'done' ? ' pin--done' : ''}`;
      node.dataset.sig = sig;
      node.dataset.ids = sorted.map((m) => m.id).join(',');
      node.style.setProperty('--c', cat.color);
      node.setAttribute(
        'aria-label',
        sorted.length > 1 ? `${sorted.length} missions à cet endroit` : `Mission : ${lead.title}`,
      );
      node.innerHTML = `<span class="pin__halo"></span><span class="pin__body">${iconSvg(lead.icon, 17, 2.2)}</span><span class="pin__tip"></span>${
        sorted.length > 1 ? `<span class="pin__count">${sorted.length}</span>` : ''
      }`;
      node.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectRef.current(sorted.map((m) => m.id));
      });
      const mk = new maplibregl.Marker({ element: node, anchor: 'bottom' })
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
  }, [missions, selectedId]);

  return <div ref={el} className="map" data-testid="map" />;
});
