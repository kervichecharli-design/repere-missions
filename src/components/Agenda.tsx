import { useMemo, useState } from 'react';
import { Illus, UiIcon } from './Icon';
import { categoryOf, type Mission } from '../lib/types';
import { dayLabel, formatTimeFr, todayLocal } from '../lib/time';
import { shortPlace } from '../lib/places';
import { isDemo } from '../lib/demo';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const longDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** En-tête d'un jour : « Aujourd'hui · mercredi 9 décembre », « Demain · … » ou « Vendredi 11 décembre ». */
function dayTitle(date: string, today: string) {
  const l = dayLabel(date, today);
  return l === 'Aujourd’hui' || l === 'Demain' ? { strong: l, rest: longDate(date) } : { strong: cap(longDate(date)), rest: '' };
}

/**
 * Agenda : les mêmes missions que la carte (mêmes données), en vue liste par jour ou en vue mois.
 * Toucher une ligne ouvre la fiche habituelle ; « Nouvelle mission » reprend le jour choisi.
 */
export function Agenda({ missions, onOpen, onNew }: { missions: Mission[]; onOpen: (m: Mission) => void; onNew: (date?: string) => void }) {
  const today = todayLocal();
  const [mode, setMode] = useState<'liste' | 'mois'>('liste');
  const [sel, setSel] = useState(today);
  const [month, setMonth] = useState(() => today.slice(0, 7));

  const active = useMemo(() => missions.filter((m) => m.status === 'active').sort((a, b) => a.startsAt.localeCompare(b.startsAt)), [missions]);
  const byDay = useMemo(() => {
    const g = new Map<string, Mission[]>();
    for (const m of active) (g.get(m.date) ?? g.set(m.date, []).get(m.date)!).push(m);
    return g;
  }, [active]);
  const upcomingDays = [...byDay.keys()].filter((d) => d >= today).sort();

  const goToday = () => { setSel(today); setMonth(today.slice(0, 7)); document.getElementById(`day-${today}`)?.scrollIntoView({ block: 'start' }); };

  return (
    <section className="screen" data-testid="agenda">
      <header className="screen__head">
        <h2>Agenda</h2>
        <div className="seg seg--2" role="tablist" aria-label="Affichage">
          <button type="button" role="tab" aria-selected={mode === 'liste'} className={`seg__opt${mode === 'liste' ? ' is-on' : ''}`} onClick={() => setMode('liste')}><UiIcon name="list" size={15} /> Liste</button>
          <button type="button" role="tab" aria-selected={mode === 'mois'} className={`seg__opt${mode === 'mois' ? ' is-on' : ''}`} onClick={() => setMode('mois')}><UiIcon name="grid" size={15} /> Mois</button>
        </div>
        <button type="button" className="btn btn--sm btn--ghost" onClick={goToday}>Aujourd’hui</button>
      </header>

      {mode === 'liste' ? (
        <div className="screen__body agenda" data-testid="agenda-list">
          {upcomingDays.length === 0 ? (
            <div className="empty empty--card">
              <p>Aucun rendez-vous à venir.</p>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => onNew()}><UiIcon name="plus" size={16} /> Nouvelle mission</button>
            </div>
          ) : upcomingDays.map((d) => {
            const t = dayTitle(d, today);
            return (
              <div key={d} id={`day-${d}`} className={`day${d === today ? ' day--today' : ''}`}>
                <h3 className="day__title"><strong>{t.strong}</strong>{t.rest && <span> · {t.rest}</span>}</h3>
                <ul className="day__list">{byDay.get(d)!.map((m) => <Line key={m.id} m={m} onOpen={onOpen} />)}</ul>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="screen__body" data-testid="agenda-month">
          <Month month={month} setMonth={setMonth} sel={sel} setSel={setSel} today={today} byDay={byDay} />
          <div className="day day--sel">
            <h3 className="day__title"><strong>{cap(longDate(sel))}</strong></h3>
            {(byDay.get(sel) ?? []).length === 0 ? (
              <p className="day__empty">Rien de prévu ce jour-là.</p>
            ) : <ul className="day__list">{byDay.get(sel)!.map((m) => <Line key={m.id} m={m} onOpen={onOpen} />)}</ul>}
            <button type="button" className="btn btn--sm" onClick={() => onNew(sel)} data-testid="new-on-day">
              <UiIcon name="plus" size={16} /> Nouvelle mission ce jour
            </button>
          </div>
        </div>
      )}
      {mode === 'liste' && upcomingDays.length > 0 && (
        <button type="button" className="cta cta--fab" onClick={() => onNew()} data-testid="agenda-new">
          <span className="cta__plus" aria-hidden="true"><UiIcon name="plus" size={18} /></span><span>Nouvelle mission</span>
        </button>
      )}
    </section>
  );
}

function Line({ m, onOpen }: { m: Mission; onOpen: (m: Mission) => void }) {
  return (
    <li>
      <button type="button" className="aline" onClick={() => onOpen(m)} data-testid="agenda-row">
        <span className="aline__time">{formatTimeFr(m.time)}</span>
        <Illus id={m.icon} color={categoryOf(m.category).color} size={30} />
        <span className="aline__main">
          <strong className="aline__title">{m.title}</strong>
          <span className="aline__place">{isDemo(m) && <span className="pill pill--demo">Exemple</span>}{shortPlace(m)}</span>
        </span>
      </button>
    </li>
  );
}

function Month({ month, setMonth, sel, setSel, today, byDay }: {
  month: string; setMonth: (m: string) => void; sel: string; setSel: (d: string) => void; today: string; byDay: Map<string, Mission[]>;
}) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7; // semaine commençant le lundi
  const days = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => ymd(new Date(y, m - 1, i + 1)))];
  while (cells.length % 7) cells.push(null);
  const shift = (k: number) => { const d = new Date(y, m - 1 + k, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };
  const title = cap(new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(first));
  return (
    <div className="month">
      <div className="month__head">
        <button type="button" className="iconbtn iconbtn--plain" onClick={() => shift(-1)} aria-label="Mois précédent"><span className="ico rot90"><UiIcon name="chevron" size={16} /></span></button>
        <strong>{title}</strong>
        <button type="button" className="iconbtn iconbtn--plain" onClick={() => shift(1)} aria-label="Mois suivant"><span className="ico rot-90"><UiIcon name="chevron" size={16} /></span></button>
      </div>
      <div className="month__grid" role="grid">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i} className="month__wd" aria-hidden="true">{d}</span>)}
        {cells.map((d, i) => d ? (
          <button key={d} type="button" className={`month__day${d === sel ? ' is-sel' : ''}${d === today ? ' is-today' : ''}${d < today ? ' is-past' : ''}`}
            onClick={() => setSel(d)} aria-label={`${longDate(d)}${byDay.get(d)?.length ? `, ${byDay.get(d)!.length} mission(s)` : ''}`} aria-pressed={d === sel}>
            {Number(d.slice(8))}
            {byDay.get(d)?.length ? <span className="month__dots">{byDay.get(d)!.slice(0, 3).map((x) => <i key={x.id} style={{ ['--c' as string]: categoryOf(x.category).color }} />)}</span> : null}
          </button>
        ) : <span key={`e${i}`} />)}
      </div>
    </div>
  );
}
