import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

/**
 * Amis (Supabase). Chaque téléphone a un compte anonyme (aucun e-mail, aucun mot de passe) et un pseudo.
 * On n'enregistre côté serveur que : pseudo, invitations, liens d'amitié. Missions et agenda restent sur l'appareil :
 * être amis ne donne accès à rien de personnel.
 */
export const friendsConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
let client: SupabaseClient | null = null;
const sb = () => (client ??= createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, storageKey: 'repere:auth' } }));

export interface Profile { id: string; pseudo: string }
export interface Invite { token: string; created_at: string; expires_at: string; status: 'pending' | 'accepted' | 'revoked'; accepted_by: string | null; accepted_at: string | null }
export type AcceptResult = 'ok' | 'introuvable' | 'soi-meme' | 'deja-ami' | 'deja-utilisee' | 'annulee' | 'expiree';

export class FriendsError extends Error {}
const fail = (e: { message: string } | null, what: string): never => {
  const m = e?.message ?? '';
  if (/anonymous sign-ins are disabled/i.test(m)) throw new FriendsError('Le service d’amis n’est pas encore activé (connexions anonymes désactivées dans Supabase).');
  if (/schema cache|does not exist/i.test(m)) throw new FriendsError('Le service d’amis n’est pas encore installé (tables manquantes dans Supabase).');
  if (/fetch|network|Failed to/i.test(m)) throw new FriendsError(navigator.onLine ? 'Le service d’amis ne répond pas. Réessayez dans un instant.' : 'Pas de connexion : les amis sont indisponibles hors ligne.');
  throw new FriendsError(`${what} : ${m || 'erreur inconnue'}`);
};

/** Compte de l'appareil (créé à la première utilisation de l'espace Amis). */
export async function me(): Promise<{ id: string; profile: Profile | null }> {
  const { data } = await sb().auth.getSession();
  let id = data.session?.user.id;
  if (!id) {
    const r = await sb().auth.signInAnonymously();
    if (r.error || !r.data.user) fail(r.error, 'Création du compte');
    id = r.data.user!.id;
  }
  const p = await sb().from('profiles').select('id, pseudo').eq('id', id).maybeSingle();
  if (p.error) fail(p.error, 'Lecture du profil');
  return { id, profile: (p.data as Profile | null) ?? null };
}

export async function savePseudo(id: string, pseudo: string): Promise<Profile> {
  const r = await sb().from('profiles').upsert({ id, pseudo: pseudo.trim() }).select('id, pseudo').single();
  if (r.error) fail(r.error, 'Enregistrement du pseudo');
  return r.data as Profile;
}

export async function listFriends(myId: string): Promise<Profile[]> {
  const f = await sb().from('friendships').select('a, b, created_at').order('created_at', { ascending: false });
  if (f.error) fail(f.error, 'Lecture des amis');
  const ids = (f.data ?? []).map((x: { a: string; b: string }) => (x.a === myId ? x.b : x.a));
  if (!ids.length) return [];
  const p = await sb().from('profiles').select('id, pseudo').in('id', ids);
  if (p.error) fail(p.error, 'Lecture des amis');
  const byId = new Map((p.data as Profile[]).map((x) => [x.id, x]));
  return ids.map((id) => byId.get(id) ?? { id, pseudo: 'Ami' });
}

export async function listInvites(myId: string): Promise<Invite[]> {
  const r = await sb().from('invitations').select('token, created_at, expires_at, status, accepted_by, accepted_at')
    .eq('inviter', myId).order('created_at', { ascending: false }).limit(20);
  if (r.error) fail(r.error, 'Lecture des invitations');
  return r.data as Invite[];
}

export async function createInvite(myId: string): Promise<Invite> {
  const r = await sb().from('invitations').insert({ inviter: myId }).select('token, created_at, expires_at, status, accepted_by, accepted_at').single();
  if (r.error) fail(r.error, 'Création de l’invitation');
  return r.data as Invite;
}

export async function revokeInvite(token: string) {
  const r = await sb().from('invitations').update({ status: 'revoked' }).eq('token', token);
  if (r.error) fail(r.error, 'Annulation');
}

export async function peekInvite(token: string): Promise<{ inviter_pseudo: string; status: Invite['status']; expired: boolean; mine: boolean } | null> {
  const r = await sb().rpc('peek_invitation', { t: token });
  if (r.error) fail(r.error, 'Lecture de l’invitation');
  return (r.data as { inviter_pseudo: string; status: Invite['status']; expired: boolean; mine: boolean }[])[0] ?? null;
}

export async function acceptInvite(token: string): Promise<AcceptResult> {
  const r = await sb().rpc('accept_invitation', { t: token });
  if (r.error) fail(r.error, 'Acceptation');
  return r.data as AcceptResult;
}

export async function removeFriend(myId: string, other: string) {
  const [a, b] = myId < other ? [myId, other] : [other, myId];
  const r = await sb().from('friendships').delete().eq('a', a).eq('b', b);
  if (r.error) fail(r.error, 'Retrait');
}

/** Lien d'invitation à partager (SMS, messagerie…) : ouvre l'appli sur l'écran d'acceptation. */
/** Lien vers la page de l'appli (même chemin, ex. /repere-missions/), avec le jeton seul. */
export const inviteLink = (token: string) => {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('invite', token);
  return u.toString();
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function inviteFromUrl(): string | null {
  const t = new URLSearchParams(location.search).get('invite');
  return t && UUID.test(t) ? t : null;
}
