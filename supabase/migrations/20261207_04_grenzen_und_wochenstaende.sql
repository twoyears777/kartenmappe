-- Kartenmappe: Ergebnisse der Sicherheits- und Datenverlust-Durchsicht für 0.9.0 (7.12.2026).
-- Angewendet am 7.12.2026 auf das Supabase-Projekt „kartenmappe“ (ooyidrnrxhbxlfohvxrm).
-- Es werden keine vorhandenen Daten geändert oder gelöscht.

-- 1. Registrierung: erst prüfen, dann zählen.
--    Bisher legte jede Anfrage eine Zeile an, auch eine abgelehnte: Wer weiter Anfragen schickte, hielt die Sperre für
--    alle am Leben und ließ die Tabelle wachsen. Jetzt zählen nur noch zugelassene Versuche (5 je Herkunft und Stunde,
--    10 je Stunde insgesamt).
--    Dazu höchstens 10 Konten statt 50: Mit Sammlung und bis zu 14 früheren Ständen je Konto (je höchstens 1,5 MB) bleiben
--    auch voll ausgeschöpfte Konten deutlich unter den 500 MB des kostenlosen Tarifs (50 Konten wären darüber gewesen).
--    Rückgabe wie bisher: 'ok' | 'zu_oft' | 'voll'
create or replace function public.registrierung_erlaubt(p_herkunft text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  je_herkunft int;
  insgesamt int;
begin
  -- Immer nur eine Prüfung zur selben Zeit.
  perform pg_advisory_xact_lock(7234501);
  delete from public.registrierungen where zeit < now() - interval '1 day';
  select count(*) filter (where herkunft = left(p_herkunft, 64)), count(*)
    into je_herkunft, insgesamt
    from public.registrierungen where zeit > now() - interval '1 hour';
  -- Die Herkunft lässt sich nicht fälschungssicher bestimmen; verlässlich ist nur die Gesamtgrenze.
  if je_herkunft >= 5 or insgesamt >= 10 then
    return 'zu_oft';
  end if;
  if (select count(*) from auth.users) >= 10 then
    return 'voll';
  end if;
  insert into public.registrierungen (herkunft) values (left(p_herkunft, 64));
  return 'ok';
end $$;
revoke execute on function public.registrierung_erlaubt(text) from public, anon, authenticated;
grant execute on function public.registrierung_erlaubt(text) to service_role;

-- 2. Zugriffsrechte einheitlich: nur, was die App wirklich braucht.
--    Beides war schon durch den Zugriffsschutz der Zeilen gedeckt (nicht ausnutzbar), aber uneinheitlich.
revoke all on public.scan_zaehler from anon, authenticated;
revoke all on public.sammlungen from anon, authenticated;
grant select, insert, update, delete on public.sammlungen to authenticated;

-- 3. Frühere Stände länger aufheben.
--    Bisher: der letzte Stand jedes Tages, die 7 jüngsten Tage. Ein Fehler, der erst nach einer Woche auffällt, steckte
--    dann schon in allen Ständen. Jetzt bleiben zusätzlich der erste Stand jeder der 4 jüngsten Wochen und der erste
--    Stand jedes der 3 jüngsten Monate (jeweils mit Ständen) – höchstens 14 Zeilen je Konto, meist weniger, weil sich
--    die Regeln überschneiden. Die neue Regel behält alles, was die alte behalten hat.
create or replace function public.sammlung_tagesstand() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sammlung_staende (nutzer, tag, daten)
  values (new.nutzer, (now() at time zone 'Europe/Berlin')::date, new.daten)
  on conflict (nutzer, tag) do update set daten = excluded.daten, erstellt = now();
  delete from public.sammlung_staende s
  where s.nutzer = new.nutzer
    and s.tag not in (
      select a.tag from (
        select t.tag from public.sammlung_staende t where t.nutzer = new.nutzer order by t.tag desc limit 7
      ) a
      union
      select b.tag from (
        select min(t.tag) as tag from public.sammlung_staende t where t.nutzer = new.nutzer
        group by date_trunc('week', t.tag::timestamp) order by 1 desc limit 4
      ) b
      union
      select c.tag from (
        select min(t.tag) as tag from public.sammlung_staende t where t.nutzer = new.nutzer
        group by date_trunc('month', t.tag::timestamp) order by 1 desc limit 3
      ) c
    );
  return null;
end $$;
revoke execute on function public.sammlung_tagesstand() from public, anon, authenticated;
comment on table public.sammlung_staende is 'Frühere Stände zum Zurückholen: letzter Stand jedes Tages für die 7 jüngsten Tage, dazu der erste Stand der 4 jüngsten Wochen und der 3 jüngsten Monate (höchstens 14 je Konto).';
