import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, UiIcon } from './Icon';
import { categoryOf, type Mission } from '../lib/types';
import { dateTile, dayLabel, formatDateFr, formatTimeFr } from '../lib/time';
import { shortPlace } from '../lib/places';
import { precisionLabel } from '../lib/geocode';

/** Feuille qui remonte du bas, au-dessus de la barre de commandes. Rapporte sa hauteur. */
export function Sheet({ children, onClose, onHeight, label, className = '' }: {
  children: ReactNode; onClose: () => void; onHeight?: (h: number) => void; label: string; className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !onHeight) return;
    const ro = new ResizeObserver(() => onHeight(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [onHeight]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <section ref={ref} className={`sheet ${className}`} role="dialog" aria-label={label}>
      <div className="sheet__grip" aria-hidden="true" />
      <button type="button" className="sheet__close" onClick={onClose} aria-label="Fermer">
        <UiIcon name="close" />
      </button>
      {children}
    </section>
  );
}

export function Badge({ m, size = 44 }: { m: Mission; size?: number }) {
  const c = categoryOf(m.category);
  return (
    <span className={`badge${m.status === 'done' ? ' badge--done' : ''}`} style={{ ['--c' as string]: c.color, width: size, height: size }}>
      <Icon id={m.icon} size={Math.round(size * 0.5)} />
    </span>
  );
}

export function MissionDetail({ m, onClose, onHeight, onEdit, onDone, onDelete }: {
  m: Mission; onClose: () => void; onHeight: (h: number) => void;
  onEdit: () => void; onDone: () => void; onDelete: () => void;
}) {
  const c = categoryOf(m.category);
  const t = dateTile(m.date);
  return (
    <Sheet onClose={onClose} onHeight={onHeight} label={`Mission ${m.title}`} className="sheet--detail">
      <article className="invite" data-testid="mission-detail" style={{ ['--c' as string]: c.color }}>
        <div className="invite__body">
        <p className="invite__kicker">
          <Badge m={m} size={26} /> <span>{c.label}{m.status === 'done' ? ' · Terminée' : ''}</span>
        </p>
        <h2 className="invite__title">{m.title}</h2>
        <div className="invite__when">
          <span className="tile" aria-hidden="true">
            <span className="tile__wd">{t.wd}</span>
            <span className="tile__day">{t.day}</span>
            <span className="tile__mo">{t.month}</span>
          </span>
          <span className="invite__whentext" data-testid="detail-when">
            <span className="invite__date">{formatDateFr(m.date)}</span>
            <strong className="invite__time">{formatTimeFr(m.time)}</strong>
          </span>
        </div>
        <p className="invite__place">
          <UiIcon name="pin" size={18} />
          <span>
            <span data-testid="detail-place">{m.place.label}</span>{' '}
            <span className={`tag tag--${m.place.precision}`}>{precisionLabel(m.place.precision)}</span>
          </span>
        </p>
        {m.note && <p className="invite__note" data-testid="detail-note">« {m.note} »</p>}
        </div>
        <div className="invite__perf" aria-hidden="true" />
        <div className="invite__actions">
          <button type="button" className="btn btn--ghost" onClick={onEdit}><UiIcon name="edit" /> Modifier</button>
          {m.status === 'active' && (
            <button type="button" className="btn btn--accent" onClick={onDone}><UiIcon name="check" /> Terminer</button>
          )}
          <button type="button" className="btn btn--danger" onClick={onDelete}><UiIcon name="trash" /> Supprimer</button>
        </div>
      </article>
    </Sheet>
  );
}

export function MissionRow({ m, onOpen }: { m: Mission; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="row" onClick={onOpen}>
        <Badge m={m} />
        <span className="row__main">
          <strong className="row__title">{m.title}</strong>
          <span className="row__place">{shortPlace(m)}</span>
        </span>
        <span className="row__when">
          <span>{dayLabel(m.date)}</span>
          <strong>{formatTimeFr(m.time)}</strong>
        </span>
      </button>
    </li>
  );
}

export function MissionList({ active, done, onClose, onOpen, onNew }: {
  active: Mission[]; done: Mission[]; onClose: () => void; onOpen: (m: Mission) => void; onNew: () => void;
}) {
  const [tab, setTab] = useState<'active' | 'done'>('active');
  const items = tab === 'active' ? active : done;
  return (
    <Sheet onClose={onClose} label="Missions" className="sheet--list">
      <h2 className="sheet__title">Missions</h2>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'active'} className={`tab${tab === 'active' ? ' is-on' : ''}`} onClick={() => setTab('active')}>
          En cours <span className="tab__n">{active.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'done'} className={`tab${tab === 'done' ? ' is-on' : ''}`} onClick={() => setTab('done')}>
          Terminées <span className="tab__n">{done.length}</span>
        </button>
      </div>
      {items.length === 0 ? (
        <div className="empty">
          <p>{tab === 'active' ? 'Aucune mission en cours.' : 'Aucune mission terminée pour l’instant.'}</p>
          {tab === 'active' && (
            <button type="button" className="btn btn--primary" onClick={onNew}><UiIcon name="plus" /> Nouvelle mission</button>
          )}
        </div>
      ) : (
        <ul className="rows" data-testid={`list-${tab}`}>
          {items.map((m) => <MissionRow key={m.id} m={m} onOpen={() => onOpen(m)} />)}
        </ul>
      )}
    </Sheet>
  );
}

export function GroupList({ missions, onClose, onOpen }: { missions: Mission[]; onClose: () => void; onOpen: (m: Mission) => void }) {
  return (
    <Sheet onClose={onClose} label="Missions à cet endroit" className="sheet--list">
      <h2 className="sheet__title">{missions.length} missions à cet endroit</h2>
      <p className="sheet__sub">{missions[0]?.place.label}</p>
      <ul className="rows" data-testid="group-list">
        {missions.map((m) => <MissionRow key={m.id} m={m} onOpen={() => onOpen(m)} />)}
      </ul>
    </Sheet>
  );
}

export function Confirm({ title, text, confirm, onConfirm, onCancel }: {
  title: string; text: string; confirm: string; onConfirm: () => void; onCancel: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => btn.current?.focus(), []);
  return (
    <div className="scrim" onClick={onCancel}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-d" onClick={(e) => e.stopPropagation()}>
        <h2 id="cf-t">{title}</h2>
        <p id="cf-d">{text}</p>
        <div className="confirm__actions">
          <button ref={btn} type="button" className="btn btn--ghost" onClick={onCancel}>Annuler</button>
          <button type="button" className="btn btn--danger" onClick={onConfirm}>{confirm}</button>
        </div>
      </div>
    </div>
  );
}
