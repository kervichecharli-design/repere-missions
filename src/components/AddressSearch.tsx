import { useEffect, useRef, useState } from 'react';
import { geocode, GeocodeError, kindLabel, precisionLabel, toPlace, type GeoResult } from '../lib/geocode';
import type { MissionPlace } from '../lib/types';
import { UiIcon } from './Icon';

interface Props {
  value: MissionPlace | null;
  onChange: (p: MissionPlace | null) => void;
  invalid?: boolean;
}

const MIN = 3;
const DEBOUNCE = 350;

export function AddressSearch({ value, onChange, invalid }: Props) {
  const [q, setQ] = useState(value?.label ?? '');
  const [results, setResults] = useState<GeoResult[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'empty' | 'error'>('idle');
  const [error, setError] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef(0);
  const skipNext = useRef(true);

  async function run(query: string) {
    window.clearTimeout(timer.current);
    ctrl.current?.abort();
    const text = query.trim();
    if (text.length < MIN) {
      setResults([]);
      setState('idle');
      return;
    }
    const c = new AbortController();
    ctrl.current = c;
    setState('loading');
    try {
      const r = await geocode(text, c.signal);
      if (c.signal.aborted) return;
      setResults(r);
      setState(r.length ? 'done' : 'empty');
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setResults([]);
      setError(e instanceof GeocodeError ? e.message : 'La recherche a échoué. Relancez-la.');
      setState('error');
    }
  }

  // Saisie assistée temporisée.
  useEffect(() => {
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    if (value && q === value.label) return;
    timer.current = window.setTimeout(() => run(q), DEBOUNCE);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => () => ctrl.current?.abort(), []);

  function edit(text: string) {
    setQ(text);
    // Toute modification du texte annule la sélection : il faudra choisir un nouveau résultat.
    if (value && text !== value.label) onChange(null);
  }

  function pick(r: GeoResult) {
    const place = toPlace(r);
    onChange(place);
    setQ(place.label);
    setResults([]);
    setState('idle');
  }

  const needsPick = !value && q.trim().length > 0;

  return (
    <div className="addr">
      <div className={`addr__row${invalid ? ' is-invalid' : ''}`}>
        <input
          id="f-place"
          className="input"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Commune ou adresse en France"
          value={q}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              run(q);
            }
          }}
          aria-describedby="place-help"
          aria-invalid={invalid || undefined}
        />
        <button type="button" className="addr__go" onClick={() => run(q)} aria-label="Rechercher">
          <UiIcon name="search" size={18} />
        </button>
      </div>

      {value && (
        <div className="addr__picked" data-testid="picked-place">
          <span className={`tag tag--${value.precision}`}>{(value.precision === 'lieu' && value.category) || precisionLabel(value.precision)}</span>
          <span className="addr__label">{value.label}</span>
        </div>
      )}

      <div id="place-help" className="addr__status" role="status" aria-live="polite">
        {state === 'loading' && <span className="muted">Recherche…</span>}
        {state === 'empty' && <span className="warn">Aucun résultat pour « {q.trim()} ». Vérifiez l’orthographe ou ajoutez la commune.</span>}
        {state === 'error' && (
          <span className="warn">
            {error}{' '}
            <button type="button" className="linkbtn" onClick={() => run(q)}>Relancer</button>
          </span>
        )}
        {state === 'idle' && needsPick && q.trim().length < MIN && <span className="muted">Tapez au moins {MIN} caractères.</span>}
        {state !== 'loading' && state !== 'error' && needsPick && results.length > 0 && (
          <span className="muted">Sélectionnez un résultat pour valider le lieu.</span>
        )}
      </div>

      {results.length > 0 && (
        <ul className="addr__results" role="listbox" aria-label="Résultats de recherche">
          {results.map((r, i) => (
            <li key={`${r.sourceId ?? r.label}-${i}`}>
              <button type="button" role="option" aria-selected={false} className="addr__opt" onClick={() => pick(r)}>
                <span className={`tag tag--${r.precision}`}>{kindLabel(r.kind)}</span>
                <span className="addr__optmain">
                  <strong>{r.name}</strong>
                  <small>
                    {[r.postcode, r.kind !== 'municipality' ? r.city : null, r.context].filter(Boolean).join(' · ')}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="addr__attr">Recherche : Géoplateforme IGN – Base Adresse Nationale</p>
    </div>
  );
}
