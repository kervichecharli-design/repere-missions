import { forwardRef } from 'react';
import { Badge } from './Sheets';
import { UiIcon } from './Icon';
import type { Mission } from '../lib/types';
import { dayLabel, formatTimeFr } from '../lib/time';
import { cityOf } from '../lib/places';

interface Props {
  missions: Mission[];      // missions actives et futures, déjà triées (la plus proche d'abord)
  collapsed: boolean;
  onToggle: () => void;
  onOpen: (m: Mission) => void;
  onSeeAll: () => void;
  today: string;
}

const MAX = 2;

/**
 * Bandeau « Missions à venir » (haut gauche). Replié, il garde son titre et la prochaine échéance.
 * « Toutes les missions » est toujours présent : à venir, passées et terminées.
 */
export const Upcoming = forwardRef<HTMLElement, Props>(function Upcoming(
  { missions, collapsed, onToggle, onOpen, onSeeAll, today }, ref,
) {
  const next = missions[0];
  return (
    <section ref={ref} className={`up${collapsed ? ' up--closed' : ''}`} aria-label="Missions à venir" data-testid="upcoming">
      <button type="button" className="up__head" onClick={onToggle} aria-expanded={!collapsed}
        aria-label={`Missions à venir (${missions.length}) — ${collapsed ? 'déplier' : 'replier'}`}>
        <span className="up__title">
          Missions à venir
          {collapsed && <small className="up__peek">{next ? `${dayLabel(next.date, today)} · ${formatTimeFr(next.time)}` : 'Aucune'}</small>}
        </span>
        <span className="up__count">{missions.length}</span>
        <span className={`up__chev${collapsed ? '' : ' is-open'}`} aria-hidden="true"><UiIcon name="chevron" size={14} /></span>
      </button>

      {!collapsed && (
        <div className="up__body">
          {missions.length === 0 ? (
            <p className="up__empty">Aucune mission à venir</p>
          ) : (
            <ol className="up__list">
              {missions.slice(0, MAX).map((m, i) => (
                <li key={m.id}>
                  <button type="button" className={`up__row${i === 0 ? ' up__row--next' : ''}`} onClick={() => onOpen(m)} data-testid="upcoming-row">
                    <Badge m={m} size={22} />
                    <span className="up__main">
                      <strong className="up__name">{m.title}</strong>
                      <span className="up__meta">{dayLabel(m.date, today)} · {formatTimeFr(m.time)} · {cityOf(m)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="up__all" onClick={onSeeAll}>
            <span>Toutes les missions</span><UiIcon name="arrow" size={14} />
          </button>
        </div>
      )}
    </section>
  );
});
