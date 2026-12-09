import { useEffect, useRef, useState } from 'react';
import { UiIcon } from './Icon';
import { setThemeMode, themeMode, type ThemeMode } from '../lib/sun';

/** Menu secondaire (haut droite) : options peu fréquentes, regroupées loin des actions principales. */
export function OptionsMenu({ onClose, onAll, onHistory }: { onClose: () => void; onAll: () => void; onHistory: () => void }) {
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
          <span>Fond de carte : OpenFreeMap · © OpenMapTiles · données © contributeurs OpenStreetMap. Adresses : Géoplateforme IGN. Vos missions restent sur cet appareil.</span>
        </p>
      </div>
    </div>
  );
}
