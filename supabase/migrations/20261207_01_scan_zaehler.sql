-- Foto-Scan (0.9.0): Tagesgrenzen, damit der Scan nicht unbemerkt Guthaben verbraucht.
-- Gezählt wird je Konto und Tag (deutsche Zeit). Fotos werden nirgends gespeichert.

create table public.scan_zaehler (
  nutzer uuid not null references auth.users (id) on delete cascade,
  tag date not null,
  anzahl integer not null default 0 check (anzahl >= 0),
  primary key (nutzer, tag)
);
alter table public.scan_zaehler enable row level security;
comment on table public.scan_zaehler is 'Foto-Scans je Konto und Tag. Nur für die Edge-Funktion karte-erkennen (Dienstschlüssel). Kein Zugriff für App-Nutzer.';

-- Zählt einen Scan und prüft die Grenzen in einem Schritt (gleichzeitige Anfragen können sie nicht unterlaufen).
-- Grenzen: 200 Scans je Konto und Tag, 1000 Scans am Tag über alle Konten.
-- Rückgabe: { "ok": true, "rest": <was das Konto heute noch hat> } oder { "ok": false, "grund": "konto" | "gesamt" }
create function public.scan_erlaubt(p_nutzer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  heute date := (now() at time zone 'Europe/Berlin')::date;
  je_konto constant int := 200;
  insgesamt constant int := 1000;
  bisher int;
  alle int;
begin
  -- Immer nur eine Prüfung zur selben Zeit.
  perform pg_advisory_xact_lock(7234502);
  delete from public.scan_zaehler where tag < heute - 35;
  select coalesce(sum(anzahl), 0) into alle from public.scan_zaehler where tag = heute;
  select coalesce(max(anzahl), 0) into bisher from public.scan_zaehler where nutzer = p_nutzer and tag = heute;
  if bisher >= je_konto then
    return jsonb_build_object('ok', false, 'grund', 'konto');
  end if;
  if alle >= insgesamt then
    return jsonb_build_object('ok', false, 'grund', 'gesamt');
  end if;
  insert into public.scan_zaehler (nutzer, tag, anzahl) values (p_nutzer, heute, 1)
  on conflict (nutzer, tag) do update set anzahl = public.scan_zaehler.anzahl + 1;
  return jsonb_build_object('ok', true, 'rest', je_konto - bisher - 1);
end $$;
revoke execute on function public.scan_erlaubt(uuid) from public, anon, authenticated;
grant execute on function public.scan_erlaubt(uuid) to service_role;

-- Hinweis des Supabase-Sicherheitsprüfers, der bewusst so bleibt:
-- * scan_zaehler: Zugriffsschutz an, keine Regeln – gewollt, nur die Edge-Funktion (Dienstschlüssel) greift zu.
