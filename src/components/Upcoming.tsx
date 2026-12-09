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
  onNew: () => void;
  today: string;
}

const MAX = 2;

/** Panneau « Missions à venir », en haut à gauche : étroit, repliable, la carte reste dominante. */
export const Upcoming = forwardRef<HTMLElement, Props>(function Upcoming(
  { missions, collapsed, onToggle, onOpen, onSeeAll, onNew, today }, ref,
) {
  const next = missions[0];
  return (
    <section ref={ref} className={`up${collapsed ? ' up--closed' : ''}`} aria-label="Missions à venir" data-testid="upcoming">
      <button type="button" className="up__head" onClick={onToggle} aria-expanded={!collapsed}>
        <span className="up__title">
          Missions à venir
          {collapsed && next && <small className="up__peek">{dayLabel(next.date, today)} · {formatTimeFr(next.time)}</small>}
        </span>
        <span className="up__count">{missions.length}</span>
        <span className={`up__chev${collapsed ? '' : ' is-open'}`} aria-hidden="true"><UiIcon name="chevron" size={14} /></span>
      </button>

      {!collapsed && (
        <div className="up__body">
          {missions.length === 0 ? (
            <div className="up__empty">
              <p>Aucune mission à venir</p>
              <button type="button" className="up__new" onClick={onNew}><UiIcon name="plus" size={14} /> Créer une mission</button>
            </div>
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
          {missions.length > MAX && (
            <button type="button" className="up__all" onClick={onSeeAll}>Voir tout ({missions.length})</button>
          )}
        </div>
      )}
    </section>
  );
});
