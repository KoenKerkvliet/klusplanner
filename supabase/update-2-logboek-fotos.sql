-- Klusbord, uitbreiding 2: logboek en foto's. Uitvoeren in Supabase > SQL Editor, na schema.sql.
-- Opnieuw uitvoeren mag.

-- Naam die in het logboek verschijnt.
alter table public.klusbord_members add column if not exists name text;

-- ---------- Foto's ----------
create table if not exists public.klusbord_photos (
  id uuid primary key,
  card_id text not null,
  kind text not null check (kind in ('voor', 'tijdens', 'na')),
  path text not null,
  thumb text not null,
  created_at timestamptz not null default now()
);
alter table public.klusbord_photos enable row level security;
revoke all on public.klusbord_photos from anon, authenticated;
grant select, insert, update, delete on public.klusbord_photos to authenticated;
drop policy if exists "leden" on public.klusbord_photos;
create policy "leden" on public.klusbord_photos for all to authenticated
  using (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())))
  with check (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));

-- Besloten opslag: bestanden zijn alleen voor ingelogde leden te openen.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('klusbord-fotos', 'klusbord-fotos', false, 10485760, array['image/jpeg'])
  on conflict (id) do update set public = false;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'klusbord leden lezen') then
    create policy "klusbord leden lezen" on storage.objects for select to authenticated
      using (bucket_id = 'klusbord-fotos' and exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'klusbord leden toevoegen') then
    create policy "klusbord leden toevoegen" on storage.objects for insert to authenticated
      with check (bucket_id = 'klusbord-fotos' and exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'klusbord leden verwijderen') then
    create policy "klusbord leden verwijderen" on storage.objects for delete to authenticated
      using (bucket_id = 'klusbord-fotos' and exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'klusbord_photos') then
    alter publication supabase_realtime add table public.klusbord_photos;
  end if;
end $$;

-- ---------- Logboek ----------
-- De database vult het logboek zelf; leden kunnen het lezen maar niet wijzigen of wissen.
create table if not exists public.klusbord_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  who text not null,
  action text not null,   -- insert, update, delete
  kind text not null,     -- card, item, settings, photo
  ref text,
  title text,
  changes jsonb           -- {veld: [oud, nieuw]}
);
create index if not exists klusbord_log_at on public.klusbord_log (at desc);
alter table public.klusbord_log enable row level security;
revoke all on public.klusbord_log from anon, authenticated;
grant select on public.klusbord_log to authenticated;
drop policy if exists "leden lezen" on public.klusbord_log;
create policy "leden lezen" on public.klusbord_log for select to authenticated
  using (exists (select 1 from public.klusbord_members m where m.user_id = (select auth.uid())));

create or replace function public.klusbord_write_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_who text; v_kind text; v_ref text; v_title text; v_changes jsonb;
begin
  select coalesce(nullif(m.name, ''), split_part(u.email, '@', 1)) into v_who
    from auth.users u left join public.klusbord_members m on m.user_id = u.id where u.id = auth.uid();
  if tg_table_name = 'klusbord_photos' then
    v_kind := 'photo'; v_ref := r->>'card_id';
    select c.data->>'title' into v_title from public.klusbord_cards c where c.id = v_ref;
    o := case when o = '{}'::jsonb then o else jsonb_build_object('kind', o->'kind') end;
    n := case when n = '{}'::jsonb then n else jsonb_build_object('kind', n->'kind') end;
  else
    v_kind := case when tg_table_name = 'klusbord_cards' then 'card' when r->>'id' like 'item:%' then 'item' else 'settings' end;
    v_ref := r->>'id'; v_title := coalesce(r->'data'->>'title', r->'data'->>'name');
    o := coalesce(o->'data', '{}'::jsonb); n := coalesce(n->'data', '{}'::jsonb);
  end if;
  -- Alleen velden die echt veranderd zijn; leeg, nul en ontbrekend tellen als gelijk.
  select jsonb_object_agg(k, jsonb_build_array(o->k, n->k)) into v_changes
    from (select jsonb_object_keys(o || n) as k) x
    where k not in ('order', 'budget', 'room')
      and coalesce(nullif(nullif(nullif(nullif(o->k, 'null'), '""'), '[]'), 'false'), 'null')
          is distinct from coalesce(nullif(nullif(nullif(nullif(n->k, 'null'), '""'), '[]'), 'false'), 'null');
  if tg_op = 'UPDATE' and v_changes is null then return null; end if;
  insert into public.klusbord_log (who, action, kind, ref, title, changes)
    values (coalesce(v_who, 'Supabase-beheer'), lower(tg_op), v_kind, v_ref, v_title, v_changes);
  return null;
end $$;
revoke all on function public.klusbord_write_log() from public, anon, authenticated;

drop trigger if exists klusbord_log on public.klusbord_cards;
create trigger klusbord_log after insert or update or delete on public.klusbord_cards
  for each row execute function public.klusbord_write_log();
drop trigger if exists klusbord_log on public.klusbord_settings;
create trigger klusbord_log after insert or update or delete on public.klusbord_settings
  for each row execute function public.klusbord_write_log();
drop trigger if exists klusbord_log on public.klusbord_photos;
create trigger klusbord_log after insert or update or delete on public.klusbord_photos
  for each row execute function public.klusbord_write_log();

-- Iemand toegang geven, met naam voor het logboek (maak eerst de gebruiker aan onder Authentication > Users):
--   insert into public.klusbord_members (user_id, name)
--     select id, 'Naam' from auth.users where lower(email) = lower('naam@voorbeeld.nl')
--     on conflict (user_id) do update set name = excluded.name;
