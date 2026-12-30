-- Klusbord, uitbreiding 3: klussen koppelen aan een persoon. Uitvoeren in Supabase > SQL Editor.
-- Geeft leden de namen van de andere leden (geen e-mailadressen). Opnieuw uitvoeren mag.
create or replace function public.klusbord_people() returns table (user_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(nullif(m.name, ''), split_part(u.email, '@', 1))
  from public.klusbord_members m join auth.users u on u.id = m.user_id
  where exists (select 1 from public.klusbord_members x where x.user_id = (select auth.uid()))
  order by 2
$$;
revoke all on function public.klusbord_people() from public, anon;
grant execute on function public.klusbord_people() to authenticated;

-- Controle: iedereen met toegang en de naam die in het bord verschijnt.
select coalesce(nullif(m.name, ''), split_part(u.email, '@', 1)) as naam_in_bord
  from public.klusbord_members m join auth.users u on u.id = m.user_id order by 1;
