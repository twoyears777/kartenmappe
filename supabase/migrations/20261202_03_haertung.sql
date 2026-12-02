-- Härtung nach der Sicherheits-Durchsicht (2.12.2026).

-- 1. Registrierungs-Grenzen in einem Schritt prüfen und eintragen (gleichzeitige Anfragen können sie nicht unterlaufen).
--    Rückgabe: 'ok' | 'zu_oft' | 'voll'
create function public.registrierung_erlaubt(p_herkunft text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  je_herkunft int;
  insgesamt int;
begin
  -- Immer nur eine Prüfung zur selben Zeit.
  perform pg_advisory_xact_lock(7234501);
  delete from public.registrierungen where zeit < now() - interval '1 day';
  insert into public.registrierungen (herkunft) values (left(p_herkunft, 64));
  select count(*) filter (where herkunft = left(p_herkunft, 64)), count(*)
    into je_herkunft, insgesamt
    from public.registrierungen where zeit > now() - interval '1 hour';
  -- Die Herkunft lässt sich nicht fälschungssicher bestimmen; verlässlich ist nur die Gesamtgrenze.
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
drop function public.konten_zahl();

-- 2. Kleinere Obergrenzen, damit wenige Konten die kostenlose Datenbank nicht füllen können:
--    1,5 MB je Sammlung (rund 3000 verschiedene Karten), Tagesstände der letzten 7 Tage.
alter table public.sammlungen drop constraint sammlungen_daten_groesse;
alter table public.sammlungen add constraint sammlungen_daten_groesse check (octet_length(daten::text) < 1500000);

create or replace function public.sammlung_tagesstand() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sammlung_staende (nutzer, tag, daten)
  values (new.nutzer, (now() at time zone 'Europe/Berlin')::date, new.daten)
  on conflict (nutzer, tag) do update set daten = excluded.daten, erstellt = now();
  delete from public.sammlung_staende s
  where s.nutzer = new.nutzer
    and s.tag not in (select t.tag from public.sammlung_staende t where t.nutzer = new.nutzer order by t.tag desc limit 7);
  return null;
end $$;
revoke execute on function public.sammlung_tagesstand() from public, anon, authenticated;
comment on table public.sammlung_staende is 'Letzter Stand jedes Tages (höchstens 7 Tage je Konto), zum Zurückholen.';

-- 3. Nur Kartenmappe-Konten: Die öffentliche Registrierung von Supabase (/auth/v1/signup) soll keine Konten anlegen
--    können. Konten entstehen ausschließlich über die Edge-Funktion registrieren – erkennbar an der Kunstadresse.
--    (Die öffentliche Registrierung lehnt „.invalid“-Adressen selbst ab; alle anderen Adressen lehnt diese Regel ab.
--    Eine Prüfung auf „sofort bestätigt“ geht nicht: Das Konto wird erst nach dem Anlegen als bestätigt markiert.)
create function public.nur_kartenmappe_konten() returns trigger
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
create trigger nur_kartenmappe_konten before insert on auth.users
for each row execute function public.nur_kartenmappe_konten();

-- Hinweise des Supabase-Sicherheitsprüfers, die bewusst so bleiben:
-- * registrierungen: Zugriffsschutz an, keine Regeln – gewollt, nur die Edge-Funktion (Dienstschlüssel) greift zu.
-- * konto_loeschen(): von angemeldeten Nutzern aufrufbar – gewollt, löscht ausschließlich das eigene Konto.
