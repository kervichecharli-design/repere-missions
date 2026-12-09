import { useEffect, useRef, useState } from 'react';
import { UiIcon } from './Icon';
import { setThemeMode, themeMode, type ThemeMode } from '../lib/sun';
import { homeCity, setHomeCity } from '../lib/home';
import { findCities, PlaceError, type PlaceResult } from '../lib/poi';

/** « Ma ville » : la commune au-dessus de laquelle la carte s'ouvre. Recherche mondiale, sans GPS. */
function HomeCityField({ onChanged }: { onChanged: () => void }) {
  const [cur, setCur] = useState(homeCity().name);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<PlaceResult[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  async function run() {
    if (q.trim().length < 2) return;
    setState('loading');
    try {
      const r = await findCities(q.trim());
      setRes(r);
      setMsg(r.length ? '' : `Aucune commune trouvée pour « ${q.trim()} ».`);
      setState('idle');
    } catch (e) {
      setMsg(e instanceof PlaceError ? e.message : 'Recherche impossible pour le moment.');
      setState('error');
    }
  }
  function pick(p: PlaceResult) {
    setHomeCity({ name: p.name, lng: p.lng, lat: p.lat, bbox: p.extent });
    setCur(p.name);
    setRes(null);
    setQ('');
    onChanged();
  }
  return (
    <div className="homecity" data-testid="home-city">
      <p className="menu__label">Ma ville</p>
      <p className="homecity__cur"><UiIcon name="home" size={16} /> <strong data-testid="home-city-name">{cur}</strong> <span>· la carte s’ouvre ici</span></p>
      <form className="homecity__form" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <input className="input input--sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Autre commune…" aria-label="Changer de ville" autoComplete="off" enterKeyHint="search" />
        <button type="submit" className="btn btn--sm" disabled={state === 'loading'}>{state === 'loading' ? <span className="spin" /> : 'Chercher'}</button>
      </form>
      {msg && <p className={`menu__hint${state === 'error' ? ' warn' : ''}`}>{msg}</p>}
      {res && res.length > 0 && (
        <ul className="homecity__list">
          {res.map((r) => (
            <li key={r.id}><button type="button" className="menu__item" onClick={() => pick(r)}>
              <span><strong>{r.name}</strong> <small className="muted">{[r.postcode, r.country].filter(Boolean).join(' · ')}</small></span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Menu secondaire (haut droite) : options peu fréquentes, regroupées loin des actions principales. */
export function OptionsMenu({ onClose, onAll, onHistory, onHome }: { onClose: () => void; onAll: () => void; onHistory: () => void; onHome: () => void }) {
  const [mode, setMode] = useState<ThemeMode>(themeMode());
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const pick = (m: ThemeMode) => { setMode(m); setThemeMode(m); };
  const modes: { id: ThemeMode; label: string; icon: string }[] = [
    { id: 'auto', label: 'Auto', icon: 'auto' },
    { id: 'day', label: 'Jour', icon: 'sun' },
    { id: 'night', label: 'Nuit', icon: 'moon' },
  ];
  return (
    <div className="menuscrim" onClick={onClose}>
      <div className="menu" role="dialog" aria-label="Options" onClick={(e) => e.stopPropagation()} data-testid="options-menu">
        <header className="menu__head">
          <h2>Options</h2>
          <button type="button" className="closebtn" onClick={onClose} aria-label="Fermer"><UiIcon name="close" size={16} /><span>Fermer</span></button>
        </header>
        <button ref={first} type="button" className="menu__item" onClick={onAll}><UiIcon name="list" size={18} /> Toutes les missions</button>
        <button type="button" className="menu__item" onClick={onHistory}><UiIcon name="history" size={18} /> Missions terminées</button>
        <div className="menu__sep" />
        <HomeCityField onChanged={onHome} />
        <div className="menu__sep" />
        <p className="menu__label">Ambiance de la carte</p>
        <div className="seg" role="radiogroup" aria-label="Ambiance de la carte">
          {modes.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={`seg__opt${mode === m.id ? ' is-on' : ''}`} onClick={() => pick(m.id)}>
              <UiIcon name={m.icon} size={16} /> {m.label}
            </button>
          ))}
        </div>
        <p className="menu__hint">« Auto » suit le Soleil réel : jour ou nuit selon l’endroit regardé.</p>
        <div className="menu__sep" />
        <p className="menu__about">
          <UiIcon name="info" size={16} />
          <span>Fond de carte : OpenFreeMap · © OpenMapTiles · données © contributeurs OpenStreetMap. Adresses : Géoplateforme IGN. Lieux : Photon (komoot). Relief : Terrain Tiles (AWS). Vos missions restent sur cet appareil ; seuls votre pseudo et vos liens d’amis passent par le serveur.</span>
        </p>
      </div>
    </div>
  );
}
