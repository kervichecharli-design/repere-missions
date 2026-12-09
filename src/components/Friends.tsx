import { useCallback, useEffect, useState } from 'react';
import { Illus, UiIcon } from './Icon';
import { Confirm } from './Sheets';
import {
  acceptInvite, createInvite, FriendsError, inviteLink, listFriends, listInvites, me, peekInvite, removeFriend, revokeInvite, savePseudo,
  type AcceptResult, type Invite, type Profile,
} from '../lib/friends';

const ACCEPT_MSG: Record<AcceptResult, string> = {
  ok: 'C’est fait : vous êtes maintenant amis.',
  introuvable: 'Cette invitation n’existe pas. Demandez un nouveau lien.',
  'soi-meme': 'C’est votre propre invitation : envoyez ce lien à un proche.',
  'deja-ami': 'Vous avez déjà accepté cette invitation.',
  'deja-utilisee': 'Ce lien a déjà été utilisé par quelqu’un d’autre. Demandez un nouveau lien.',
  annulee: 'Cette invitation a été annulée par son auteur.',
  expiree: 'Ce lien a expiré (validité 7 jours). Demandez un nouveau lien.',
};

const fmt = (iso: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' }).format(new Date(iso));

function inviteState(i: Invite, names: Map<string, string>): { label: string; tone: 'wait' | 'ok' | 'off' } {
  if (i.status === 'accepted') return { label: `Acceptée${i.accepted_by && names.get(i.accepted_by) ? ` par ${names.get(i.accepted_by)}` : ''}`, tone: 'ok' };
  if (i.status === 'revoked') return { label: 'Annulée', tone: 'off' };
  if (new Date(i.expires_at) < new Date()) return { label: 'Expirée', tone: 'off' };
  return { label: `En attente · expire le ${fmt(i.expires_at)}`, tone: 'wait' };
}

/** Espace « Amis » : pseudo, amis, invitations par lien. Aucun accès aux contacts du téléphone. */
export function Friends({ incoming, onIncomingDone, toast }: { incoming: string | null; onIncomingDone: () => void; toast: (s: string) => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [myId, setMyId] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pseudo, setPseudo] = useState('');
  const [friends, setFriends] = useState<Profile[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<Invite | null>(null);
  const [peek, setPeek] = useState<{ inviter_pseudo: string; status: Invite['status']; expired: boolean; mine: boolean } | null | 'none'>(null);
  const [acceptMsg, setAcceptMsg] = useState('');
  const [drop, setDrop] = useState<Profile | null>(null);

  const refresh = useCallback(async (id: string) => {
    const [f, i] = await Promise.all([listFriends(id), listInvites(id)]);
    setFriends(f);
    setInvites(i);
  }, []);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await me();
      setMyId(r.id);
      setProfile(r.profile);
      if (r.profile) await refresh(r.id);
      if (incoming) setPeek((await peekInvite(incoming)) ?? 'none');
      setState('ready');
    } catch (e) {
      setError(e instanceof FriendsError ? e.message : 'Impossible de charger vos amis.');
      setState('error');
    }
  }, [incoming, refresh]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) { toast(e instanceof FriendsError ? e.message : (e as Error).message); } finally { setBusy(false); }
  }

  const share = (inv: Invite) => run(async () => {
    const url = inviteLink(inv.token);
    const text = `${profile?.pseudo ?? 'Un ami'} t’invite à le retrouver sur Repère.`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Invitation Repère', text, url }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    await navigator.clipboard?.writeText(url);
    toast('Lien copié. Collez-le dans le message de votre choix.');
  });

  if (state === 'loading') return <section className="screen" data-testid="friends"><Head /><p className="screen__note"><span className="spin" /> Connexion…</p></section>;
  if (state === 'error') {
    return (
      <section className="screen" data-testid="friends">
        <Head />
        <div className="empty empty--card" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn--sm" onClick={load}>Réessayer</button>
        </div>
      </section>
    );
  }

  const names = new Map(friends.map((f) => [f.id, f.pseudo]));
  return (
    <section className="screen" data-testid="friends">
      <Head />
      <div className="screen__body">
        {!profile ? (
          <form className="card card--pad" onSubmit={(e) => { e.preventDefault(); if (pseudo.trim()) void run(async () => { const p = await savePseudo(myId, pseudo); setProfile(p); await refresh(myId); }); }}>
            <h3 className="card__title">Votre prénom ou pseudo</h3>
            <p className="card__text">C’est le nom que verront les amis que vous invitez. Rien d’autre n’est partagé.</p>
            <input className="input" value={pseudo} maxLength={40} onChange={(e) => setPseudo(e.target.value)} placeholder="Ex. Charli" aria-label="Prénom ou pseudo" autoComplete="nickname" />
            <button type="submit" className="btn btn--primary btn--block" disabled={busy || !pseudo.trim()}>Continuer</button>
          </form>
        ) : (
          <p className="screen__me">Vous apparaissez comme <strong>{profile.pseudo}</strong></p>
        )}

        {incoming && peek && profile && (
          <div className="card card--pad card--invite" data-testid="incoming-invite">
            <Illus id="envelope" color="#ffc4b0" size={40} />
            {peek === 'none' ? <p className="card__text">{ACCEPT_MSG.introuvable}</p> : acceptMsg ? <p className="card__text">{acceptMsg}</p> : (
              <>
                <h3 className="card__title">{peek.inviter_pseudo} vous invite à devenir amis</h3>
                {peek.mine ? <p className="card__text">{ACCEPT_MSG['soi-meme']}</p>
                  : peek.status === 'accepted' ? <p className="card__text">{ACCEPT_MSG['deja-utilisee']}</p>
                  : peek.status === 'revoked' ? <p className="card__text">{ACCEPT_MSG.annulee}</p>
                  : peek.expired ? <p className="card__text">{ACCEPT_MSG.expiree}</p>
                  : (
                    <>
                      <p className="card__text">Vous verrez son pseudo, il verra le vôtre. Ni l’un ni l’autre n’aura accès à vos missions.</p>
                      <div className="card__actions">
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setAcceptMsg('Invitation ignorée.'); onIncomingDone(); }}>Ignorer</button>
                        <button type="button" className="btn btn--primary btn--sm" disabled={busy}
                          onClick={() => run(async () => { const r = await acceptInvite(incoming); setAcceptMsg(ACCEPT_MSG[r]); await refresh(myId); onIncomingDone(); })}>
                          Accepter
                        </button>
                      </div>
                    </>
                  )}
              </>
            )}
          </div>
        )}

        {profile && (
          <>
            <button type="button" className="btn btn--primary btn--block" disabled={busy} data-testid="add-friend"
              onClick={() => run(async () => { const i = await createInvite(myId); setFresh(i); setInvites((l) => [i, ...l]); })}>
              <UiIcon name="plus" size={18} /> Ajouter un ami
            </button>

            {fresh && (
              <div className="card card--pad" data-testid="fresh-invite">
                <h3 className="card__title">Lien d’invitation prêt</h3>
                <p className="card__text">Envoyez-le à un proche par le moyen de votre choix. Il fonctionne une seule fois, pendant 7 jours.</p>
                <code className="card__link">{inviteLink(fresh.token)}</code>
                <button type="button" className="btn btn--block" onClick={() => share(fresh)}><UiIcon name="share" size={16} /> Envoyer le lien</button>
              </div>
            )}

            <h3 className="screen__h">Amis <span className="screen__n">{friends.length}</span></h3>
            {friends.length === 0 ? (
              <div className="empty empty--card"><p>Pas encore d’amis ici. « Ajouter un ami » crée un lien à lui envoyer.</p></div>
            ) : (
              <ul className="rows" data-testid="friend-list">
                {friends.map((f) => (
                  <li key={f.id} className="friend">
                    <span className="avatar" aria-hidden="true">{f.pseudo.slice(0, 1).toUpperCase()}</span>
                    <span className="friend__name">{f.pseudo}</span>
                    <button type="button" className="textbtn" onClick={() => setDrop(f)} aria-label={`Retirer ${f.pseudo} de mes amis`}>Retirer</button>
                  </li>
                ))}
              </ul>
            )}

            {invites.length > 0 && (
              <>
                <h3 className="screen__h">Invitations envoyées</h3>
                <ul className="rows" data-testid="invite-list">
                  {invites.map((i) => {
                    const st = inviteState(i, names);
                    const live = st.tone === 'wait';
                    return (
                      <li key={i.token} className="invite-row">
                        <span className={`dot dot--${st.tone}`} aria-hidden="true" />
                        <span className="invite-row__main"><strong>Lien du {fmt(i.created_at)}</strong><small>{st.label}</small></span>
                        {live && <button type="button" className="textbtn" onClick={() => share(i)}>Renvoyer</button>}
                        {live && <button type="button" className="textbtn" onClick={() => run(async () => { await revokeInvite(i.token); await refresh(myId); })}>Annuler</button>}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <p className="screen__note">Être amis ne donne accès ni à votre agenda ni à vos missions.</p>
          </>
        )}
      </div>
      {drop && (
        <Confirm title={`Retirer ${drop.pseudo} ?`} text="Vous ne serez plus amis. Vous pourrez l’inviter à nouveau plus tard." confirm="Retirer"
          onCancel={() => setDrop(null)} onConfirm={() => { const f = drop; setDrop(null); void run(async () => { await removeFriend(myId, f.id); await refresh(myId); }); }} />
      )}
    </section>
  );
}

function Head() {
  return <header className="screen__head"><h2>Amis</h2></header>;
}
