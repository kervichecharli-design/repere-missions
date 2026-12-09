-- Repère : comptes, invitations et amis (Supabase).
-- À exécuter une fois dans Supabase : SQL Editor → New query → coller → Run.
-- Aucune mission ni aucun agenda n'est stocké ici : être amis ne donne accès à rien de personnel.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  pseudo text not null check (char_length(btrim(pseudo)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.invitations (
  token uuid primary key default gen_random_uuid(),
  inviter uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz
);

create table if not exists public.friendships (
  a uuid not null references public.profiles (id) on delete cascade,
  b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

alter table public.profiles enable row level security;
alter table public.invitations enable row level security;
alter table public.friendships enable row level security;

-- Profils : chacun gère le sien et voit ceux de ses amis.
drop policy if exists "profil lisible" on public.profiles;
create policy "profil lisible" on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from public.friendships f
    where (f.a = auth.uid() and f.b = profiles.id) or (f.b = auth.uid() and f.a = profiles.id)
  )
);
drop policy if exists "profil créé" on public.profiles;
create policy "profil créé" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "profil modifié" on public.profiles;
create policy "profil modifié" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Invitations : seul l'auteur les voit, les crée et les annule. L'acceptation passe par accept_invitation().
drop policy if exists "invitations lues" on public.invitations;
create policy "invitations lues" on public.invitations for select using (inviter = auth.uid() or accepted_by = auth.uid());
drop policy if exists "invitations créées" on public.invitations;
create policy "invitations créées" on public.invitations for insert with check (inviter = auth.uid());
drop policy if exists "invitations annulées" on public.invitations;
create policy "invitations annulées" on public.invitations for update using (inviter = auth.uid() and status = 'pending')
  with check (inviter = auth.uid() and status in ('pending', 'revoked'));

-- Amitiés : visibles et supprimables par les deux personnes concernées.
drop policy if exists "amis lus" on public.friendships;
create policy "amis lus" on public.friendships for select using (auth.uid() in (a, b));
drop policy if exists "amis retirés" on public.friendships;
create policy "amis retirés" on public.friendships for delete using (auth.uid() in (a, b));

-- Aperçu d'une invitation avant de l'accepter : pseudo de l'auteur et état, rien d'autre.
create or replace function public.peek_invitation(t uuid)
returns table (inviter_pseudo text, status text, expired boolean, mine boolean)
language sql security definer set search_path = public as $$
  select p.pseudo, i.status, i.expires_at < now(), i.inviter = auth.uid()
  from invitations i join profiles p on p.id = i.inviter where i.token = t;
$$;

-- Acceptation : une seule fois, avant expiration, jamais par son auteur. Crée l'amitié.
create or replace function public.accept_invitation(t uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare inv invitations; me uuid := auth.uid();
begin
  if me is null then raise exception 'non connecté'; end if;
  if not exists (select 1 from profiles where id = me) then raise exception 'profil manquant'; end if;
  select * into inv from invitations where token = t for update;
  if not found then return 'introuvable'; end if;
  if inv.inviter = me then return 'soi-meme'; end if;
  if inv.status = 'accepted' then return case when inv.accepted_by = me then 'deja-ami' else 'deja-utilisee' end; end if;
  if inv.status = 'revoked' then return 'annulee'; end if;
  if inv.expires_at < now() then return 'expiree'; end if;
  update invitations set status = 'accepted', accepted_by = me, accepted_at = now() where token = t;
  insert into friendships (a, b) values (least(me, inv.inviter), greatest(me, inv.inviter)) on conflict do nothing;
  return 'ok';
end $$;

grant execute on function public.peek_invitation(uuid) to authenticated;
grant execute on function public.accept_invitation(uuid) to authenticated;

-- Les projets Supabase récents n'accordent plus les droits de table automatiquement : on les donne, la RLS filtre ensuite.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update on public.invitations to authenticated;
grant select, delete on public.friendships to authenticated;
