import { useEffect, useState, type FormEvent, type MutableRefObject } from 'react';
import { Confirm } from './Sheets';
import { AddressSearch } from './AddressSearch';
import { PlacePreview } from './PlacePreview';
import { Icon, Illus, UiIcon } from './Icon';
import { ICON_IDS, ICONS } from '../lib/icons';
import { CATEGORIES, categoryOf, type Category, type IconId, type Mission, type MissionPlace } from '../lib/types';
import { deviceTimeZone, formatDateFr, formatTimeFr, todayLocal, wallTimeToIso } from '../lib/time';
import { newId } from '../lib/db';

interface Props {
  initial: Mission | null;
  /** Nouvelle mission pré-remplie (jour choisi dans l'agenda, lieu choisi sur la carte). */
  prefill?: { date?: string; place?: MissionPlace; title?: string; category?: Category; icon?: IconId } | null;
  onCancel: () => void;
  onSave: (m: Mission, isNew: boolean) => void | Promise<void>;
  /** Interrogé par le bouton retour : false si une saisie risque d'être perdue (le formulaire demande alors). */
  guard?: MutableRefObject<(() => boolean) | null>;
}

function nextHour() {
  const h = (new Date().getHours() + 1) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}

export function MissionForm({ initial, prefill, onCancel, onSave, guard }: Props) {
  const [title, setTitle] = useState(initial?.title ?? prefill?.title ?? '');
  const [place, setPlace] = useState<MissionPlace | null>(initial?.place ?? prefill?.place ?? null);
  const [date, setDate] = useState(initial?.date ?? prefill?.date ?? todayLocal());
  const [time, setTime] = useState(initial?.time ?? nextHour());
  const [category, setCategory] = useState<Category>(initial?.category ?? prefill?.category ?? 'rdv');
  const [icon, setIcon] = useState<IconId>(initial?.icon ?? prefill?.icon ?? categoryOf(prefill?.category ?? 'rdv').icon);
  const [iconTouched, setIconTouched] = useState(Boolean(initial || prefill?.icon)); // icône héritée d'une enseigne : gardée si l'on change de type
  const [note, setNote] = useState(initial?.note ?? '');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  const sig = (p: MissionPlace | null | undefined) => (p ? `${p.label}|${p.lng}|${p.lat}` : null);
  const [start] = useState(() => JSON.stringify([initial?.title ?? prefill?.title ?? '', sig(initial?.place ?? prefill?.place), initial?.date ?? prefill?.date ?? todayLocal(), initial?.time ?? nextHour(), initial?.category ?? prefill?.category ?? 'rdv', initial?.icon ?? prefill?.icon ?? categoryOf(prefill?.category ?? 'rdv').icon, initial?.note ?? '']));
  const dirty = JSON.stringify([title, sig(place), date, time, category, icon, note]) !== start;
  /** Fermer : direct si rien n'a changé, sinon on propose de continuer ou de quitter. */
  const requestClose = () => { if (dirty) { setAskLeave(true); return false; } onCancel(); return true; };
  useEffect(() => {
    if (!guard) return;
    guard.current = () => { if (dirty) { setAskLeave(true); return false; } return true; };
    return () => { guard.current = null; };
  }, [guard, dirty]);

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
    setSaving(true);
    const now = new Date().toISOString();
    // On garde le fuseau d'origine si seule la date/l'heure change d'un appareil à l'autre.
    const tz = initial?.timeZone ?? deviceTimeZone();
    void onSave({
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
    }, !initial);
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title">
      <form className="form" onSubmit={submit} noValidate>
        <header className="form__head">
          <button type="button" className="textbtn" onClick={requestClose}>Annuler</button>
          <h2 id="form-title">{initial ? 'Modifier la mission' : 'Nouvelle mission'}</h2>
          <button type="submit" className="textbtn textbtn--strong" disabled={saving}>Enregistrer</button>
        </header>

        <div className="form__body">
          <label className="field">
            <span className="field__label">Titre <em>obligatoire</em></span>
            <input id="f-title" className={`input${tried && errors.title ? ' is-invalid' : ''}`} value={title}
              onChange={(e) => setTitle(e.target.value)} placeholder={place?.name && !initial ? `Ex. Rendez-vous ${place.precision === 'lieu' ? 'chez ' : 'à '}${place.name}` : 'Ex. Un verre avec Clara'} maxLength={120}
              enterKeyHint="next" autoComplete="off" />
            {tried && errors.title && <span className="field__err">{errors.title}</span>}
          </label>

          <div className="field">
            <label className="field__label" htmlFor="f-place">Lieu <em>obligatoire</em></label>
            <AddressSearch value={place} onChange={setPlace} invalid={tried && !!errors.place} />
            {tried && errors.place && <span className="field__err">{errors.place}</span>}
            {place && (
              <div className="pfix">
                <PlacePreview place={place} onMove={(lng, lat) => setPlace({ ...place, lng, lat, adjusted: true })} />
                <p className="pfix__note" data-testid="place-precision">
                  {place.adjusted
                    ? <span data-testid="adjusted">Position ajustée à la main.</span>
                    : <span>{place.precision === 'commune' ? 'Position au centre de la commune. ' : ''}Faites glisser le repère pour corriger.</span>}
                </p>
              </div>
            )}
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
              <UiIcon name="clock" size={14} /> {formatDateFr(date)} à {formatTimeFr(time)}
            </p>
          ) : (
            tried && <span className="field__err">{errors.date || errors.time}</span>
          )}

          <label className="field">
            <span className="field__label">Petit mot <em>facultatif</em></span>
            <textarea className="input input--area" rows={2} value={note} maxLength={280}
              onChange={(e) => setNote(e.target.value)} placeholder="Ex. Je connais une terrasse qui va te plaire." />
          </label>

          <fieldset className="field field--opts">
            <legend className="field__label">Type</legend>
            <div className="chips" role="group" aria-label="Catégorie">
              {CATEGORIES.map((c) => (
                <button key={c.id} type="button" className={`chip${category === c.id ? ' is-on' : ''}`}
                  style={{ ['--c' as string]: c.color }} aria-pressed={category === c.id} onClick={() => chooseCategory(c.id)}>
                  <Icon id={c.icon} size={15} /> {c.label}
                </button>
              ))}
            </div>
            <div className="icongrid" role="group" aria-label="Icône du repère">
              {ICON_IDS.map((id) => (
                <button key={id} type="button" className={`iconbtn${icon === id ? ' is-on' : ''}`} aria-pressed={icon === id}
                  aria-label={ICONS[id].label} title={ICONS[id].label}
                  style={{ ['--c' as string]: categoryOf(category).color }}
                  onClick={() => { setIcon(id); setIconTouched(true); }}>
                  <Illus id={id} color={categoryOf(category).color} size={30} />
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <footer className="form__foot">
          <button type="submit" className="btn btn--primary btn--block" disabled={saving} aria-busy={saving}>
            {saving ? <span className="spin" aria-hidden="true" /> : <UiIcon name="check" size={18} />}
            {saving ? 'Enregistrement…' : 'Enregistrer la mission'}
          </button>
        </footer>
      </form>
      {askLeave && (
        <Confirm title="Quitter sans enregistrer ?" text="Les informations saisies seront perdues." confirm="Quitter"
          cancel="Continuer la saisie" onCancel={() => setAskLeave(false)} onConfirm={() => { setAskLeave(false); onCancel(); }} />
      )}
    </div>
  );
}
