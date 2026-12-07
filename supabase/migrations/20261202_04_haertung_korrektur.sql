-- Kartenmappe: Korrektur zur Härtung (20261202_03).
-- Angewendet am 2.12.2026 auf das Supabase-Projekt „kartenmappe“ (Server-Migration 20261202163127 „haertung_korrektur“).
-- Stand im Repo erst seit 7.12.2026 (bei der Pflege für 0.9.0 nachgetragen, wörtlich vom Server übernommen).

-- Die Bedingung "sofort bestätigt" hat auch die eigene Registrierung blockiert (das Konto wird erst nach dem Anlegen
-- als bestätigt markiert). Es genügt die Kunstadresse: Die öffentliche Registrierung lehnt ".invalid"-Adressen selbst ab,
-- alle anderen Adressen lehnt diese Regel ab.
create or replace function public.nur_kartenmappe_konten() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null
     or new.email not like '%@nutzer.kartenmappe.invalid'
     or coalesce(new.is_anonymous, false) then
    raise exception 'Konten werden nur über die Kartenmappe angelegt';
  end if;
  return new;
end $$;
revoke execute on function public.nur_kartenmappe_konten() from public, anon, authenticated;

-- Die Herkunft einer Anfrage lässt sich nicht fälschungssicher bestimmen. Verlässlich ist nur die Gesamtgrenze:
-- höchstens 10 Registrierungsversuche je Stunde insgesamt (zusätzlich weiterhin 5 je Herkunft, soweit erkennbar).
create or replace function public.registrierung_erlaubt(p_herkunft text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  je_herkunft int;
  insgesamt int;
begin
  perform pg_advisory_xact_lock(7234501);
  delete from public.registrierungen where zeit < now() - interval '1 day';
  insert into public.registrierungen (herkunft) values (left(p_herkunft, 64));
  select count(*) filter (where herkunft = left(p_herkunft, 64)), count(*)
    into je_herkunft, insgesamt
    from public.registrierungen where zeit > now() - interval '1 hour';
  if je_herkunft > 5 or insgesamt > 10 then
    return 'zu_oft';
  end if;
  if (select count(*) from auth.users) >= 50 then
    return 'voll';
  end if;
  return 'ok';
end $$;
revoke execute on function public.registrierung_erlaubt(text) from public, anon, authenticated;
grant execute on function public.registrierung_erlaubt(text) to service_role;
delete from public.registrierungen;
