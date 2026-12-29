-- Klusbord: tabellen en beveiliging. Uitvoeren in Supabase > SQL Editor.
-- Alleen gebruikers die in klusbord_members staan kunnen lezen en schrijven.
create table if not exists public.klusbord_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.klusbord_cards (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.klusbord_settings (
  id text primary key,
  data jsonb not null
);

alter table public.klusbord_members enable row level security;
alter table public.klusbord_cards enable row level security;
alter table public.klusbord_settings enable row level security;

revoke all on public.klusbord_members, public.klusbord_cards, public.klusbord_settings from anon, authenticated;
grant select on public.klusbord_members to authenticated;
grant select, insert, update, delete on public.klusbord_cards, public.klusbord_settings to authenticated;

drop policy if exists "eigen lidmaatschap" on public.klusbord_members;
create policy "eigen lidmaatschap" on public.klusbord_members for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "leden" on public.klusbord_cards;
create policy "leden" on public.klusbord_cards for all to authenticated
  using (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())))
  with check (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));

drop policy if exists "leden" on public.klusbord_settings;
create policy "leden" on public.klusbord_settings for all to authenticated
  using (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())))
  with check (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));

-- Wijzigingen direct bij iedereen tonen.
do $$
declare t text;
begin
  foreach t in array array['klusbord_cards', 'klusbord_settings'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Iemand toegang geven (maak eerst de gebruiker aan onder Authentication > Users):
--   insert into public.klusbord_members select id from auth.users where email = 'naam@voorbeeld.nl';
-- Toegang intrekken:
--   delete from public.klusbord_members where user_id = (select id from auth.users where email = 'naam@voorbeeld.nl');
