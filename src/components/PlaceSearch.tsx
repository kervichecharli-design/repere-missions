import { useEffect, useRef, useState } from 'react';
import { PoiBadge, UiIcon } from './Icon';
import { findCity, parseQuery, PlaceError, POI_CATEGORIES, searchAll, type PlaceResult, type PoiCategory } from '../lib/poi';

/** « Type · commune (ou département, pays) » : de quoi distinguer les homonymes. */
const subtitle = (r: PlaceResult) => {
  const where = r.kind === 'city' ? r.area : [r.city, r.country && r.country !== 'France' ? r.country : ''].filter(Boolean).join(', ') || r.area;
  return [r.category, where].filter(Boolean).join(' · ');
};

export interface SearchZone { lng: number; lat: number; zoom: number; label: string }

interface Props {
  zone: () => SearchZone;                                        // zone regardée (centre, zoom, nom lisible)
  onClose: () => void;
  onPick: (p: PlaceResult) => void;                              // ouvre la fiche du lieu
  /** Catégorie dans une zone : la carte s'y rend puis lit les lieux de ses tuiles. */
  onCategory: (cat: PoiCategory, where: PlaceResult | null) => Promise<{ places: PlaceResult[]; zoneLabel: string }>;
  onResults: (places: PlaceResult[]) => void;                    // repères publics affichés sur la carte
  findLocal: (q: string) => PlaceResult[];                       // lieux dessinés sur la carte, par leur nom
}

/**
 * « Rechercher un lieu » : nom, adresse ou catégorie (« coiffeur à Tours », « banque »).
 * Sans ville dans la requête, on cherche autour de la zone regardée.
 */
export function PlaceSearch({ zone, onClose, onPick, onCategory, onResults, findLocal }: Props) {
  const [q, setQ] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'empty' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [where, setWhere] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); return () => ctrl.current?.abort(); }, []);

  async function run(text: string, forced?: PoiCategory) {
    const t = text.trim();
    if (!t && !forced) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setState('loading');
    setMsg('');
    try {
      const parsed = forced ? { cat: forced, where: undefined, text: t } : parseQuery(t);
      let list: PlaceResult[];
      let zoneLabel: string;
      if (parsed.cat) {
        const city = parsed.where ? await findCity(parsed.where, c.signal) : null;
        if (parsed.where && !city) {
          setState('empty');
          setMsg(`Je ne trouve pas la ville « ${parsed.where} ».`);
          return;
        }
        const r = await onCategory(parsed.cat, city);
        list = r.places;
        zoneLabel = r.zoneLabel;
        if (!list.length) setMsg(`Aucun résultat « ${parsed.cat.one.toLowerCase()} » ${zoneLabel}. Zoomez ailleurs ou essayez une autre catégorie.`);
      } else {
        const z = zone();
        list = await searchAll(t, z, findLocal(t), c.signal);
        zoneLabel = `pour « ${t} »`;
        if (!list.length) setMsg(`Aucun lieu, adresse ou ville trouvé pour « ${t} » (recherche autour de ${z.label} puis partout). Vérifiez l’orthographe ou ajoutez une ville.`);
      }
      if (c.signal.aborted) return;
      setResults(list);
      setWhere(zoneLabel);
      onResults(list.filter((r) => r.kind !== 'city'));
      setState(list.length ? 'done' : 'empty');
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setResults([]);
      setMsg(e instanceof PlaceError ? e.message : 'La recherche a échoué. Réessayez.');
      setState('error');
    }
  }

  return (
    <div className="psearch" role="dialog" aria-label="Rechercher un lieu" data-testid="place-search">
      <form className="psearch__bar" onSubmit={(e) => { e.preventDefault(); void run(q); }}>
        <UiIcon name="search" size={18} />
        <input ref={input} className="psearch__input" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Ville, adresse, lieu ou « opticien à Tours »" aria-label="Rechercher un lieu" autoComplete="off" />
        <button type="button" className="closebtn" onClick={onClose} aria-label="Fermer la recherche"><UiIcon name="close" size={16} /><span>Fermer</span></button>
      </form>
      <div className="psearch__chips" role="group" aria-label="Catégories">
        {POI_CATEGORIES.map((c) => (
          <button key={c.id} type="button" className="chip chip--sm" onClick={() => { setQ(c.one); void run(c.one, c); }}>{c.label}</button>
        ))}
      </div>
      {state !== 'idle' && (
        <div className="psearch__panel">
          {state === 'loading' && <p className="psearch__status"><span className="spin" /> Recherche…</p>}
          {(state === 'empty' || state === 'error') && (
            <p className={`psearch__status${state === 'error' ? ' warn' : ''}`} role="status">
              {msg} {state === 'error' && <button type="button" className="linkbtn" onClick={() => run(q)}>Relancer</button>}
            </p>
          )}
          {state === 'done' && (
            <>
              <p className="psearch__status">{results.length} résultat{results.length > 1 ? 's' : ''} {where}{msg ? ` · ${msg}` : ''}</p>
              <ul className="psearch__list" role="listbox" aria-label="Résultats">
                {results.map((r) => (
                  <li key={r.id}>
                    <button type="button" role="option" aria-selected={false} className="presult" onClick={() => onPick(r)}>
                      <PoiBadge p={r} size={32} />
                      <span className="presult__main">
                        <strong>{r.name}</strong>
                        <small>{subtitle(r)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="addr__attr">Lieux © contributeurs OpenStreetMap · recherche Photon / Nominatim · adresses et communes IGN</p>
        </div>
      )}
    </div>
  );
}
