import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { buildStyle, FIRST_LABEL_LAYER, mixPalette, type Palette } from '../lib/mapStyle';
import { lightNow, MERC_MAX_LAT, nightness, onLightChange, shadeImage, sunAltitude, themeMode } from '../lib/sun';
import { homeBounds, homeCenter, MAP_STYLE_URL } from '../lib/config';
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
function themeAt(lng: number, lat: number, zoom: number) {
  const w = Math.min(1, Math.max(0, (zoom - 3) / 2));
  const m = themeMode();
  const local = m === 'day' ? 0 : m === 'night' ? 1 : nightness(sunAltitude(lat, lng));
  const t = w * local;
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
  { missions, selectedId, nextId = null, bottomInset, getTopInset, onSelect, onStatus, onTilt },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const insetRef = useRef(bottomInset);
  insetRef.current = bottomInset;
  const topRef = useRef(getTopInset);
  topRef.current = getTopInset;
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
      const targetY = visibleTop + (h - bottomPx - visibleTop) / 2;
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
      const zoom = m.place.precision === 'commune' ? 13 : 16.5;
      const offset: [number, number] = [0, (topPx - bottomPx) / 2];
      const pitch = tiltPref() && zoom >= 15 ? TILT : 0;
      if (reduceMotion()) {
        map.jumpTo({ center: [m.place.lng, m.place.lat], zoom, pitch });
        map.panBy([-offset[0], -offset[1]], { duration: 0 });
        arrived();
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
        if (map.loaded() && map.areTilesLoaded()) return go();
        map.once('idle', go);
        window.setTimeout(go, 2500);
      });
      map.flyTo({
        center: [m.place.lng, m.place.lat], zoom, offset, pitch,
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
      mapRef.current?.fitBounds(homeBounds(), { padding: homePadding(), pitch: 0, duration: reduceMotion() ? 0 : 900 });
    },
    toggleTilt() {
      const map = mapRef.current;
      if (!map) return;
      const tilted = map.getPitch() > 5;
      setTiltPref(!tilted);
      // À plat : retour vertical immédiat. Incliné : on se rapproche du quartier si l'on est trop loin pour voir les volumes.
      map.easeTo({ pitch: tilted ? 0 : TILT, zoom: tilted ? map.getZoom() : Math.max(map.getZoom(), 15.5), duration: reduceMotion() ? 0 : 700 });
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
    // Ouverture sur le globe, tourné vers Tours : la démo part toujours de la vue mondiale.
    saved = { c: [homeCenter()[0] + 8, 32], z: 1.25 };
    const startT = themeAt(saved.c[0], saved.c[1], saved.z);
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
      touchPitch: true,   // inclinaison à deux doigts ; la rotation reste désactivée (nord toujours en haut)
      maxPitch: 60,
      renderWorldCopies: true,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 60 }), 'bottom-left');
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
      if (!themed || !map.getLayer('background')) return; // pas isStyleLoaded : faux tant que des tuiles chargent (pendant un trajet)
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
    map.on('pitchend', () => onTiltRef.current?.(map.getPitch() > 5));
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
