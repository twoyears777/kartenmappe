-- Kartenmappe: Ein Stand im Konto darf nicht durch einen aus einem älteren Speicherformat ersetzt werden.
-- Angewendet am 7.12.2026 auf das Supabase-Projekt „kartenmappe“ (ooyidrnrxhbxlfohvxrm).
--
-- Warum: Seit 0.9.0 (Format 3) tragen Karten Etiketten. Eine ältere App-Version (0.8.2, Format 2) kennt das Feld nicht,
-- wirft es beim Einlesen weg und würde beim nächsten Speichern die Etiketten im Konto löschen. Die App schickt ihr
-- Format in daten.version mit; ist es kleiner als das, was im Konto liegt, wird die Änderung abgelehnt. Die alte
-- Version zeigt dann „Der Konto-Server hat gerade ein Problem“ und bietet die neue zum Laden an; ab 0.9.0 erkennt die
-- App die Meldung („format“) und sagt, was zu tun ist. Es werden keine Daten geändert oder gelöscht.

create or replace function public.sammlung_vor_aenderung() returns trigger
language plpgsql set search_path = '' as $$
declare
  alt numeric := case when jsonb_typeof(old.daten->'version') = 'number' then (old.daten->>'version')::numeric else 0 end;
  neu numeric := case when jsonb_typeof(new.daten->'version') = 'number' then (new.daten->>'version')::numeric else 0 end;
begin
  if neu < alt then
    raise exception 'format: im Konto liegt Format %, gesendet wurde Format %', alt, neu using errcode = 'P0001';
  end if;
  new.nutzer := old.nutzer;
  new.fassung := old.fassung + 1;
  new.geaendert := now();
  return new;
end $$;

revoke execute on function public.sammlung_vor_aenderung() from public, anon, authenticated;
