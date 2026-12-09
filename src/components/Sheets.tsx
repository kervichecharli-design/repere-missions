import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Illus, UiIcon } from './Icon';
import { categoryOf, type Mission } from '../lib/types';
import { dayLabel, formatDateFr, formatTimeFr, relativeFr } from '../lib/time';
import { isDemo } from '../lib/demo';
import { shortPlace } from '../lib/places';
import { precisionLabel } from '../lib/geocode';

/** Feuille qui remonte du bas, au-dessus de la barre de commandes. Rapporte sa hauteur. */
export function Sheet({ children, onClose, onHeight, label, className = '', head }: {
  children: ReactNode; onClose: () => void; onHeight?: (h: number) => void; label: string; className?: string; head?: ReactNode;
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
      <header className="sheet__head">
        <div className="sheet__headmain">{head}</div>
        <button type="button" className="closebtn" onClick={onClose} aria-label="Fermer">
          <UiIcon name="close" size={16} /><span>Fermer</span>
        </button>
      </header>
      {children}
    </section>
  );
}

export function Badge({ m, size = 44 }: { m: Mission; size?: number }) {
  const c = categoryOf(m.category);
  return (
    <Illus id={m.icon} color={c.color} size={size} className={m.status === 'done' ? 'illus--done' : ''} />
  );
}

export function MissionDetail({ m, onClose, onHeight, onEdit, onDone, onDelete, onShowMap }: {
  m: Mission; onClose: () => void; onHeight: (h: number) => void;
  onEdit: () => void; onDone: () => void; onDelete: () => void;
  /** Fiche ouverte depuis l'agenda : retour à la carte, sur le repère. */
  onShowMap?: () => void;
}) {
  const c = categoryOf(m.category);
  const [more, setMore] = useState(false);
  const past = m.status === 'active' && m.startsAt < new Date().toISOString();
  const demo = isDemo(m);
  const state = m.status === 'done' ? 'Terminée' : past ? 'Passée' : relativeFr(m.startsAt);
  return (
    <Sheet onClose={onClose} onHeight={onHeight} label={`Mission ${m.title}`} className="sheet--detail"
      head={
        <p className="invite__kicker" style={{ ['--c' as string]: c.color }}>
          <span className="invite__dot" aria-hidden="true" />
          <span>{c.label}</span><span className="invite__state">{state}</span>
          {demo && <span className="tag tag--demo">Exemple</span>}
        </p>
      }>
      <article className="invite" data-testid="mission-detail" style={{ ['--c' as string]: c.color }}>
        <div className="invite__body">
          <div className="invite__top">
            <div>
              <h2 className="invite__title">{m.title}</h2>
              <p className="invite__when" data-testid="detail-when">
                <span className="invite__day">{dayLabel(m.date)}</span>
                <span className="invite__hour">{formatTimeFr(m.time)}</span>
                <span className="invite__date">{formatDateFr(m.date)}</span>
              </p>
            </div>
            {/* Le « timbre » de l'invitation : même illustration que la balise sur la carte. */}
            <span className="invite__stamp" style={{ ['--c' as string]: c.color }} aria-hidden="true">
              <Illus id={m.icon} color={c.color} size={46} />
            </span>
          </div>
          <p className="invite__place">
            <UiIcon name="pin" size={15} />
            <span>
              <span data-testid="detail-place">{m.place.label}</span>{' '}
              <span className={`tag tag--${m.place.precision}`}>{(m.place.precision === 'lieu' && m.place.category) || precisionLabel(m.place.precision)}</span>
            </span>
          </p>
          {m.note && (
            <blockquote className="invite__note" data-testid="detail-note">
              <span className="invite__from">Le petit mot</span>{m.note}
            </blockquote>
          )}
          {demo && <p className="invite__demo">Mission d’exemple : elle n’est pas enregistrée avec vos missions.</p>}
        </div>
        <div className="invite__actions">
          {onShowMap && (
            <button type="button" className="qbtn qbtn--map" onClick={onShowMap} data-testid="show-on-map"><UiIcon name="map" size={16} /> Voir sur la carte</button>
          )}
          <button type="button" className="qbtn" onClick={onEdit}><UiIcon name="edit" size={16} /> Modifier</button>
          {m.status === 'active' && (
            <button type="button" className="qbtn" onClick={onDone}><UiIcon name="check" size={16} /> Terminer</button>
          )}
          <div className="morewrap">
            <button type="button" className={`qbtn qbtn--icon${more ? ' is-on' : ''}`} aria-haspopup="menu" aria-expanded={more}
              aria-label="Autres actions pour cette mission" onClick={() => setMore((v) => !v)}>
              <UiIcon name="more" size={18} /> Plus
            </button>
            {more && (
              <div className="popmenu" role="menu" aria-label="Autres actions">
                <button type="button" role="menuitem" className="popmenu__item popmenu__item--danger" onClick={() => { setMore(false); onDelete(); }}>
                  <UiIcon name="trash" size={16} /> {demo ? 'Masquer l’exemple' : 'Supprimer la mission'}
                </button>
              </div>
            )}
          </div>
        </div>
      </article>
    </Sheet>
  );
}

export function MissionRow({ m, onOpen, state }: { m: Mission; onOpen: () => void; state?: ListTab }) {
  return (
    <li>
      <button type="button" className="row" onClick={onOpen}>
        <Badge m={m} size={30} />
        <span className="row__main">
          <strong className="row__title">{m.title}</strong>
          <span className="row__place">
            {state === 'past' && <span className="pill pill--past">Passée</span>}
            {state === 'done' && <span className="pill pill--done">Terminée</span>}
            {isDemo(m) && <span className="pill pill--demo">Exemple</span>}
            {shortPlace(m)}
          </span>
        </span>
        <span className="row__when">
          <span>{dayLabel(m.date)}</span>
          <strong>{formatTimeFr(m.time)}</strong>
        </span>
      </button>
    </li>
  );
}

export type ListTab = 'upcoming' | 'past' | 'done';

export function MissionList({ upcoming, past, done, initialTab, onClose, onOpen, onNew }: {
  upcoming: Mission[]; past: Mission[]; done: Mission[]; initialTab: ListTab;
  onClose: () => void; onOpen: (m: Mission) => void; onNew: () => void;
}) {
  const [tab, setTab] = useState<ListTab>(initialTab);
  const tabs: { id: ListTab; label: string; items: Mission[]; empty: string }[] = [
    { id: 'upcoming', label: 'À venir', items: upcoming, empty: 'Rien de prévu pour l’instant. Votre prochain rendez-vous apparaîtra ici et sur la carte.' },
    { id: 'past', label: 'Passées', items: past, empty: 'Aucun rendez-vous passé en attente. Les missions dont l’heure est passée arrivent ici jusqu’à ce que vous les terminiez.' },
    { id: 'done', label: 'Terminées', items: done, empty: 'Aucune mission terminée. « Terminer » dans une fiche la range ici.' },
  ];
  const cur = tabs.find((t) => t.id === tab)!;
  return (
    <Sheet onClose={onClose} label="Toutes les missions" className="sheet--list" head={<h2 className="sheet__title">Toutes les missions</h2>}>
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`tab${tab === t.id ? ' is-on' : ''}`} onClick={() => setTab(t.id)}>
            {t.label} <span className="tab__n">{t.items.length}</span>
          </button>
        ))}
      </div>
      {cur.items.length === 0 ? (
        <div className="empty">
          <p>{cur.empty}</p>
          {tab === 'upcoming' && (
            <button type="button" className="btn btn--primary btn--sm" onClick={onNew}><UiIcon name="plus" size={16} /> Nouvelle mission</button>
          )}
        </div>
      ) : (
        <ul className="rows" data-testid={`list-${tab === 'upcoming' ? 'active' : tab}`}>
          {cur.items.map((m) => <MissionRow key={m.id} m={m} onOpen={() => onOpen(m)} state={tab} />)}
        </ul>
      )}
    </Sheet>
  );
}

export function GroupList({ missions, onClose, onOpen }: { missions: Mission[]; onClose: () => void; onOpen: (m: Mission) => void }) {
  return (
    <Sheet onClose={onClose} label="Missions à cet endroit" className="sheet--list" head={<h2 className="sheet__title">{missions.length} missions à cet endroit</h2>}>
      <p className="sheet__sub">{missions[0]?.place.label}</p>
      <ul className="rows" data-testid="group-list">
        {missions.map((m) => <MissionRow key={m.id} m={m} onOpen={() => onOpen(m)} />)}
      </ul>
    </Sheet>
  );
}

export function Confirm({ title, text, confirm, cancel = 'Annuler', onConfirm, onCancel }: {
  title: string; text: string; confirm: string; cancel?: string; onConfirm: () => void; onCancel: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => btn.current?.focus(), []);
  return (
    <div className="scrim" onClick={onCancel}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-d" onClick={(e) => e.stopPropagation()}>
        <h2 id="cf-t">{title}</h2>
        <p id="cf-d">{text}</p>
        <div className="confirm__actions">
          <button ref={btn} type="button" className="btn btn--ghost" onClick={onCancel}>{cancel}</button>
          <button type="button" className="btn btn--danger" onClick={onConfirm}>{confirm}</button>
        </div>
      </div>
    </div>
  );
}
