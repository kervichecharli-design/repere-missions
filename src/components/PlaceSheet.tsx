import { PoiBadge, UiIcon } from './Icon';
import { Sheet } from './Sheets';
import type { PlaceResult } from '../lib/poi';

/** Fiche légère d'un lieu public : seulement ce que la source fournit réellement. */
export function PlaceSheet({ p, loadingAddress, onClose, onHeight, onCreate }: {
  p: PlaceResult; loadingAddress?: boolean; onClose: () => void; onHeight: (h: number) => void; onCreate: () => void;
}) {
  return (
    <Sheet onClose={onClose} onHeight={onHeight} label={`Lieu ${p.name}`} className="sheet--detail sheet--place"
      head={<p className="invite__kicker invite__kicker--place"><PoiBadge p={p} size={34} /><span>{p.category}</span></p>}>
      <article className="invite" data-testid="place-sheet">
        <div className="invite__body">
          <h2 className="invite__title">{p.name}</h2>
          <p className="invite__place">
            <UiIcon name="pin" size={15} />
            <span>{p.address || (loadingAddress ? 'Recherche de l’adresse…' : 'Adresse non fournie : la mission gardera la position exacte du repère')}</span>
          </p>
          {p.website && <p className="invite__place"><UiIcon name="share" size={15} /><a href={p.website} target="_blank" rel="noreferrer">{p.website.replace(/^https?:\/\//, '')}</a></p>}
          {p.hours && <p className="invite__place"><UiIcon name="clock" size={15} /><span>{p.hours}</span></p>}
          <p className="invite__demo">Source : {p.source}. Horaires, photos et avis ne sont pas fournis par cette source.</p>
        </div>
        <div className="invite__actions">
          <button type="button" className="btn btn--primary btn--block" onClick={onCreate} data-testid="create-here">
            <UiIcon name="plus" size={18} /> Nouvelle mission ici
          </button>
        </div>
      </article>
    </Sheet>
  );
}
