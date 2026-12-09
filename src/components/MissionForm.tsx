import { useState, type FormEvent } from 'react';
import { AddressSearch } from './AddressSearch';
import { Icon, UiIcon } from './Icon';
import { ICON_IDS, ICONS } from '../lib/icons';
import { CATEGORIES, categoryOf, type Category, type IconId, type Mission, type MissionPlace } from '../lib/types';
import { deviceTimeZone, formatDateFr, formatTimeFr, todayLocal, wallTimeToIso } from '../lib/time';
import { newId } from '../lib/db';

interface Props {
  initial: Mission | null;
  onCancel: () => void;
  onSave: (m: Mission) => void;
}

function nextHour() {
  const h = (new Date().getHours() + 1) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}

export function MissionForm({ initial, onCancel, onSave }: Props) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [place, setPlace] = useState<MissionPlace | null>(initial?.place ?? null);
  const [date, setDate] = useState(initial?.date ?? todayLocal());
  const [time, setTime] = useState(initial?.time ?? nextHour());
  const [category, setCategory] = useState<Category>(initial?.category ?? 'rdv');
  const [icon, setIcon] = useState<IconId>(initial?.icon ?? categoryOf('rdv').icon);
  const [iconTouched, setIconTouched] = useState(Boolean(initial));
  const [note, setNote] = useState(initial?.note ?? '');
  const [tried, setTried] = useState(false);

  const errors = {
    title: !title.trim() ? 'Donnez un titre à la mission.' : '',
    place: !place ? 'Choisissez un lieu dans les résultats de recherche.' : '',
    date: !date ? 'Choisissez une date.' : '',
    time: !time ? 'Choisissez une heure.' : '',
  };
  const valid = !Object.values(errors).some(Boolean);

  function chooseCategory(c: Category) {
    setCategory(c);
    if (!iconTouched) setIcon(categoryOf(c).icon);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!valid || !place) {
      const first = errors.title ? 'f-title' : errors.place ? 'f-place' : errors.date ? 'f-date' : 'f-time';
      document.getElementById(first)?.focus();
      return;
    }
    const now = new Date().toISOString();
    // On garde le fuseau d'origine si seule la date/l'heure change d'un appareil à l'autre.
    const tz = initial?.timeZone ?? deviceTimeZone();
    onSave({
      id: initial?.id ?? newId(),
      schemaVersion: 1,
      title: title.trim(),
      place,
      date,
      time,
      timeZone: tz,
      startsAt: wallTimeToIso(date, time, tz),
      category,
      icon,
      note: note.trim(),
      status: initial?.status ?? 'active',
      visibility: 'private',
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
      completedAt: initial?.completedAt,
    });
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title">
      <form className="form" onSubmit={submit} noValidate>
        <header className="form__head">
          <button type="button" className="btn btn--ghost" onClick={onCancel}>Annuler</button>
          <h2 id="form-title">{initial ? 'Modifier la mission' : 'Nouvelle mission'}</h2>
          <span className="form__spacer" />
        </header>

        <div className="form__body">
          <label className="field">
            <span className="field__label">Titre <em>obligatoire</em></span>
            <input id="f-title" className={`input${tried && errors.title ? ' is-invalid' : ''}`} value={title}
              onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Passage chez le coiffeur" maxLength={120}
              enterKeyHint="next" autoComplete="off" />
            {tried && errors.title && <span className="field__err">{errors.title}</span>}
          </label>

          <div className="field">
            <label className="field__label" htmlFor="f-place">Lieu <em>obligatoire</em></label>
            <AddressSearch value={place} onChange={setPlace} invalid={tried && !!errors.place} />
            {tried && errors.place && <span className="field__err">{errors.place}</span>}
          </div>

          <div className="field field--row">
            <label className="field">
              <span className="field__label">Date <em>obligatoire</em></span>
              <input id="f-date" type="date" className={`input${tried && errors.date ? ' is-invalid' : ''}`} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field__label">Heure <em>obligatoire</em></span>
              <input id="f-time" type="time" step={300} className={`input${tried && errors.time ? ' is-invalid' : ''}`} value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
          {date && time ? (
            <p className="field__hint" data-testid="when-preview">
              <UiIcon name="clock" size={16} /> {formatDateFr(date)} à {formatTimeFr(time)}
            </p>
          ) : (
            tried && <span className="field__err">{errors.date || errors.time}</span>
          )}

          <fieldset className="field">
            <legend className="field__label">Catégorie</legend>
            <div className="chips">
              {CATEGORIES.map((c) => (
                <button key={c.id} type="button" className={`chip${category === c.id ? ' is-on' : ''}`}
                  style={{ ['--c' as string]: c.color }} aria-pressed={category === c.id} onClick={() => chooseCategory(c.id)}>
                  <Icon id={c.icon} size={16} /> {c.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="field">
            <legend className="field__label">Icône du repère</legend>
            <div className="icongrid">
              {ICON_IDS.map((id) => (
                <button key={id} type="button" className={`iconbtn${icon === id ? ' is-on' : ''}`} aria-pressed={icon === id}
                  aria-label={ICONS[id].label} title={ICONS[id].label}
                  style={{ ['--c' as string]: categoryOf(category).color }}
                  onClick={() => { setIcon(id); setIconTouched(true); }}>
                  <Icon id={id} size={22} />
                </button>
              ))}
            </div>
          </fieldset>

          <label className="field">
            <span className="field__label">Phrase personnelle <em>facultatif</em></span>
            <textarea className="input input--area" rows={2} value={note} maxLength={280}
              onChange={(e) => setNote(e.target.value)} placeholder="Ex. Clara appréciera cette action." />
          </label>
        </div>

        <footer className="form__foot">
          <button type="submit" className="btn btn--primary btn--block">
            <UiIcon name="check" /> Enregistrer la mission
          </button>
        </footer>
      </form>
    </div>
  );
}
