import { forwardRef } from 'react';
import { Illus, UiIcon } from './Icon';
import { categoryOf, type Mission } from '../lib/types';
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

/** Nombre de lignes discrètes sous la prochaine mission (petits écrans : on reste compact). */
const MORE = 2;

/** « Vendredi » → « Ven. » pour les lignes courtes ; « Demain » et « Aujourd'hui » restent entiers. */
const shortDay = (s: string) => (/^(Aujourd|Demain)/.test(s) ? s : s.replace(/^(\p{L}{3})\p{L}+$/u, '$1.'));

/**
 * « Missions à venir » : le point de départ. La prochaine mission en carte illustrée
 * (titre + « Vendredi · 18 h · Tours »), les suivantes en lignes discrètes, dans l'ordre.
 * Replié, il garde son titre et la prochaine échéance. « Toutes les missions » reste toujours accessible.
 */
export const Upcoming = forwardRef<HTMLElement, Props>(function Upcoming(
  { missions, collapsed, onToggle, onOpen, onSeeAll, onNew, today }, ref,
) {
  const [next, ...rest] = missions;
  const when = (m: Mission) => `${dayLabel(m.date, today)} · ${formatTimeFr(m.time)}`;
  return (
    <section ref={ref} className={`up${collapsed ? ' up--closed' : ''}`} aria-label="Missions à venir" data-testid="upcoming">
      <button type="button" className="up__head" onClick={onToggle} aria-expanded={!collapsed}
        aria-label={`Missions à venir (${missions.length}) — ${collapsed ? 'déplier' : 'replier'}`}>
        <span className="up__title">
          <span className="up__eyebrow">Missions à venir</span>
          {collapsed && <small className="up__peek">{next ? `${when(next)} · ${next.title}` : 'Aucune'}</small>}
        </span>
        {missions.length > 0 && <span className="up__count">{missions.length}</span>}
        <span className={`up__chev${collapsed ? '' : ' is-open'}`} aria-hidden="true"><UiIcon name="chevron" size={14} /></span>
      </button>

      {!collapsed && (
        <div className="up__body">
          {!next ? (
            <div className="up__empty" data-testid="upcoming-empty">
              <span className="up__emptyart" aria-hidden="true">
                <Illus id="envelope" color="#ffc4b0" size={34} />
                <Illus id="glass" color="#cbb8ff" size={26} className="illus--tilt" />
              </span>
              <p>Rien de prévu pour l’instant.</p>
              <button type="button" className="up__first" onClick={onNew}>
                <UiIcon name="plus" size={16} /> Ajouter mon premier plan
              </button>
            </div>
          ) : (
            <ol className="up__list">
              <li>
                <button type="button" className="up__next" onClick={() => onOpen(next)} data-testid="upcoming-row"
                  aria-label={`Prochaine mission : ${next.title}, ${when(next)}, ${cityOf(next)}`}>
                  <span className="up__name">{next.title}</span>
                  <Illus id={next.icon} color={categoryOf(next.category).color} size={40} />
                  <span className="up__when"><strong>{when(next)}</strong> · {cityOf(next)}</span>
                  <span className="up__go" aria-hidden="true"><UiIcon name="arrow" size={16} /></span>
                </button>
              </li>
              {rest.slice(0, MORE).map((m) => (
                <li key={m.id}>
                  <button type="button" className="up__row" onClick={() => onOpen(m)} data-testid="upcoming-row"
                    aria-label={`${m.title}, ${when(m)}, ${cityOf(m)}`}>
                    <Illus id={m.icon} color={categoryOf(m.category).color} size={24} />
                    <span className="up__rowname">{m.title}</span>
                    <span className="up__rowtime">{shortDay(dayLabel(m.date, today))} {formatTimeFr(m.time)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="up__all" onClick={onSeeAll}>
            <span>Toutes les missions{missions.length > 1 + MORE ? ` (${missions.length})` : ''}</span><UiIcon name="arrow" size={14} />
          </button>
        </div>
      )}
    </section>
  );
});
