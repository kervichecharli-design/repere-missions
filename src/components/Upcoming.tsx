import { forwardRef } from 'react';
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
 * Bandeau « Missions à venir », façon tableau des départs : l'heure d'abord (grande, chiffres alignés),
 * le jour dessous, puis le titre et le lieu. La prochaine mission porte l'accent.
 * Replié, il garde son titre et la prochaine échéance. « Toutes les missions » est toujours présent.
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
          <span className="up__eyebrow">Missions à venir</span>
          {collapsed && (
            <small className="up__peek">{next ? `${dayLabel(next.date, today)} · ${formatTimeFr(next.time)} · ${next.title}` : 'Aucune'}</small>
          )}
        </span>
        <span className="up__count">{missions.length}</span>
        <span className={`up__chev${collapsed ? '' : ' is-open'}`} aria-hidden="true"><UiIcon name="chevron" size={14} /></span>
      </button>

      {!collapsed && (
        <div className="up__body">
          {missions.length === 0 ? (
            <p className="up__empty">Rien de prévu. Ajoutez votre prochain rendez-vous avec « Nouvelle mission ».</p>
          ) : (
            <ol className="up__list">
              {missions.slice(0, MAX).map((m, i) => (
                <li key={m.id}>
                  <button type="button" className={`up__row${i === 0 ? ' up__row--next' : ''}`} onClick={() => onOpen(m)} data-testid="upcoming-row"
                    aria-label={`${m.title}, ${dayLabel(m.date, today)} à ${formatTimeFr(m.time)}, ${cityOf(m)}`}>
                    <span className="up__main">
                      <strong className="up__name">{m.title}</strong>
                      <span className="up__meta">{m.place.precision === 'adresse' ? `${m.place.name} · ${cityOf(m)}` : cityOf(m)}</span>
                    </span>
                    <span className="up__time">
                      <strong>{formatTimeFr(m.time)}</strong>
                      <small>{dayLabel(m.date, today)}</small>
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
