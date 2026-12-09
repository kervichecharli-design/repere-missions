import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import { buildStyle, DAY } from '../lib/mapStyle';
import type { MissionPlace } from '../lib/types';

/**
 * Aperçu du lieu choisi dans le formulaire. Le repère se déplace au doigt pour corriger la position :
 * le lieu garde son nom et son adresse, seules les coordonnées changent (et sont marquées « ajustées à la main »).
 */
export function PlacePreview({ place, onMove }: { place: MissionPlace; onMove: (lng: number, lat: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const zoom = place.precision === 'commune' ? 12.5 : 16.5;

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current, style: buildStyle(DAY, false), center: [place.lng, place.lat], zoom,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    // Petit aperçu : crédits repliés derrière le « i » pour ne pas masquer le lieu.
    m.once('load', () => el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    const dot = document.createElement('div');
    dot.className = 'pdrag';
    dot.innerHTML = '<span class="pdrag__head"></span><span class="pdrag__foot"></span>';
    const mk = new maplibregl.Marker({ element: dot, anchor: 'bottom', draggable: true }).setLngLat([place.lng, place.lat]).addTo(m);
    mk.on('dragend', () => { const p = mk.getLngLat(); moveRef.current(p.lng, p.lat); });
    map.current = m;
    marker.current = mk;
    (window as unknown as { __previewMarker?: maplibregl.Marker }).__previewMarker = mk; // aide aux tests
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Nouveau lieu choisi dans la recherche : le repère et la vue le suivent.
  useEffect(() => {
    const mk = marker.current, m = map.current;
    if (!mk || !m) return;
    const cur = mk.getLngLat();
    if (Math.abs(cur.lng - place.lng) > 1e-9 || Math.abs(cur.lat - place.lat) > 1e-9) {
      mk.setLngLat([place.lng, place.lat]);
      m.jumpTo({ center: [place.lng, place.lat], zoom });
    }
  }, [place.lng, place.lat, zoom]);

  return <div ref={el} className="ppreview" data-testid="place-preview" aria-label="Aperçu du lieu : faites glisser le repère pour corriger la position" />;
}
