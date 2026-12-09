import { useEffect, useRef } from 'react';
import type { Mission } from '../lib/types';
import { dayLabel, formatTimeFr } from '../lib/time';
import { cityOf } from '../lib/places';

/**
 * Fil fin qui relie le pied de la balise sélectionnée au bord de la fiche : on voit d'un coup d'œil
 * que la fiche « sort » de ce point de la carte. Suivi image par image pendant que la carte bouge.
 */
export function Tether() {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = svg.current;
      const foot = document.querySelector('.pin--sel .pin__foot');
      const sheet = document.querySelector('.sheet--detail');
      if (!el) return;
      if (!foot || !sheet) { el.style.opacity = '0'; return; }
      const f = foot.getBoundingClientRect();
      const s = sheet.getBoundingClientRect();
      const x1 = f.left + f.width / 2;
      const y1 = f.top + f.height / 2 + 5;
      const x2 = Math.min(Math.max(x1, s.left + 24), s.right - 24);
      const y2 = s.top;
      const visible = y2 - y1 > 18 && f.width > 0;
      el.style.opacity = visible ? '1' : '0';
      const line = el.firstElementChild as SVGPathElement;
      const dot = el.lastElementChild as SVGCircleElement;
      line.setAttribute('d', `M${x1} ${y1} L${x1} ${y1 + (y2 - y1) * 0.55} L${x2} ${y2}`);
      dot.setAttribute('cx', String(x2));
      dot.setAttribute('cy', String(y2));
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <svg ref={svg} className="tether" aria-hidden="true">
      <path d="" />
      <circle r="3" />
    </svg>
  );
}

/** Pendant le trajet : où l'on va, et comment reprendre la main. */
export function FlightHud({ m }: { m: Mission }) {
  return (
    <div className="hud" role="status" aria-live="polite" data-testid="flight-hud">
      <span className="hud__lock" aria-hidden="true" />
      <span className="hud__main">
        <strong>Cap sur {m.place.precision === 'adresse' ? m.place.name : cityOf(m)}</strong>
        <small>{m.title} · {dayLabel(m.date)} · {formatTimeFr(m.time)}</small>
      </span>
      <span className="hud__hint">Touchez la carte pour reprendre la main</span>
    </div>
  );
}
