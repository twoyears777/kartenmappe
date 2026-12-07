-- Foto-Scan (0.9.0): Erfahrungen mit der Ausführung (Normal, Holo, Reverse), damit die Vorschläge besser werden.
-- Festgehalten wird nur Text: welche Karte, was es von ihr gibt, was das Modell auf dem Foto gesehen hat, was die App
-- vorgeschlagen hat und was am Ende eingetragen wurde. Keine Fotos (Entscheidung Lukas, 7.12.2026).
-- Eine Zeile entsteht nur, wenn mehrere Ausführungen zur Wahl standen und die Karte eingetragen wurde.

create table public.scan_erfahrungen (
  id bigint generated always as identity primary key,
  nutzer uuid not null default auth.uid() references auth.users (id) on delete cascade,
  zeit timestamptz not null default now(),
  -- Kennung der Karte in der Kartendatenbank („sv04-024“)
  karte text not null check (karte ~ '^[A-Za-z0-9.-]{3,40}$'),
  -- Seltenheit laut Kartendatenbank, nur für die Auswertung
  selten text not null default '' check (char_length(selten) <= 60),
  -- Ausführungen, die zur Wahl standen: n = Normal, h = Holo, r = Reverse, e = 1. Edition
  verfuegbar text not null check (verfuegbar ~ '^[nhre]{2,4}$'),
  -- Was das Modell gesehen hat, drei Zeichen: Einschätzung (n/h/r/u), Glanz im Bild (j/n/u), Glanz um das Bild (j/n/u)
  gesehen text not null check (gesehen ~ '^[nhru][jnu][jnu]$'),
  vorschlag text not null check (vorschlag in ('normal', 'holo', 'reverse', 'firstEdition')),
  -- Woher der Vorschlag kam
  grund text not null check (grund in ('erfahrung', 'gesehen', 'glanz', 'standard')),
  richtig text not null check (richtig in ('normal', 'holo', 'reverse', 'firstEdition'))
);
create index scan_erfahrungen_nutzer on public.scan_erfahrungen (nutzer, id desc);
comment on table public.scan_erfahrungen is 'Foto-Scan: vorgeschlagene und eingetragene Ausführung je Scan (nur Text, höchstens 300 Zeilen je Konto).';

alter table public.scan_erfahrungen enable row level security;
create policy "eigene Erfahrungen lesen" on public.scan_erfahrungen
  for select to authenticated using (nutzer = (select auth.uid()));
create policy "eigene Erfahrungen eintragen" on public.scan_erfahrungen
  for insert to authenticated with check (nutzer = (select auth.uid()));
-- Kein Ändern und kein Löschen einzelner Zeilen; mit dem Konto verschwinden sie (on delete cascade).

-- Nur diese Spalten kommen von der App; Konto, Zeit und Nummer setzt die Datenbank.
revoke all on public.scan_erfahrungen from anon, authenticated;
grant select on public.scan_erfahrungen to authenticated;
grant insert (karte, selten, verfuegbar, gesehen, vorschlag, grund, richtig) on public.scan_erfahrungen to authenticated;

-- Grenzen je Konto: höchstens 250 neue Zeilen am Tag (es gibt höchstens 200 Scans am Tag) und höchstens 300 Zeilen
-- insgesamt – die ältesten fallen weg. So kann ein Konto die Datenbank nicht füllen.
create function public.scan_erfahrung_grenzen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.zeit := now();
  if (select count(*) from public.scan_erfahrungen e where e.nutzer = new.nutzer and e.zeit > now() - interval '1 day') >= 250 then
    raise exception 'scan_erfahrungen: Tagesgrenze erreicht' using errcode = 'P0001';
  end if;
  delete from public.scan_erfahrungen e
  where e.nutzer = new.nutzer
    and e.id <= (select t.id from public.scan_erfahrungen t where t.nutzer = new.nutzer order by t.id desc offset 299 limit 1);
  return new;
end $$;
revoke execute on function public.scan_erfahrung_grenzen() from public, anon, authenticated;
create trigger scan_erfahrung_grenzen before insert on public.scan_erfahrungen
  for each row execute function public.scan_erfahrung_grenzen();
