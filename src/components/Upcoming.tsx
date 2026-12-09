import { forwardRef } from 'react';
import { Badge } from './Sheets';
import { UiIcon } from './Icon';
import type { Mission } from '../lib/types';
import { dayLabel, formatTimeFr } from '../lib/time';
import { shortPlace } from '../lib/places';

interface Props {
  missions: Mission[];      // missions actives et futures, déjà triées
  collapsed: boolean;
  onToggle: () => void;
  onOpen: (m: Mission) => void;
  onSeeAll: () => void;
  onNew: () => void;
  today: string;
}

const MAX = 3;

/** Panneau « Missions à venir », en haut à gauche, repliable. */
export const Upcoming = forwardRef<HTMLElement, Props>(function Upcoming(
  { missions, collapsed, onToggle, onOpen, onSeeAll, onNew, today }, ref,
) {
  const next = missions[0];
  return (
    <section ref={ref} className={`up${collapsed ? ' up--closed' : ''}`} aria-label="Missions à venir" data-testid="upcoming">
      <button type="button" className="up__head" onClick={onToggle} aria-expanded={!collapsed}>
        <span className="up__logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 2.5 20 7v10l-8 4.5L4 17V7z" fill="#ff6f61"/><path d="M12 7.5 16 10v4.5l-4 2.3-4-2.3V10z" fill="#13223a"/></svg>
        </span>
        <span className="up__title">
          Missions à venir
          {collapsed && next && (
            <small className="up__peek">{dayLabel(next.date, today)} · {formatTimeFr(next.time)} · {next.title}</small>
          )}
        </span>
        <span className="up__count">{missions.length}</span>
        <span className={`up__chev${collapsed ? '' : ' is-open'}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
        </span>
      </button>

      {!collapsed && (
        <div className="up__body">
          {missions.length === 0 ? (
            <div className="up__empty">
              <p>Aucune mission à venir</p>
              <button type="button" className="btn btn--primary btn--sm" onClick={onNew}><UiIcon name="plus" size={18} /> Nouvelle mission</button>
            </div>
          ) : (
            <ol className="up__list">
              {missions.slice(0, MAX).map((m, i) => (
                <li key={m.id}>
                  <button type="button" className={`up__row${i === 0 ? ' up__row--next' : ''}`} onClick={() => onOpen(m)} data-testid="upcoming-row">
                    <Badge m={m} size={30} />
                    <span className="up__main">
                      <strong className="up__name">{m.title}</strong>
                      <span className="up__meta">
                        <span className="up__when">{dayLabel(m.date, today)} · {formatTimeFr(m.time)}</span>
                        <span className="up__place"> · {shortPlace(m)}</span>
                      </span>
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
