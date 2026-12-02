-- Kartenmappe: eine Sammlung je Konto, dazu Tagesstände zum Zurückholen.
-- Angewendet am 2.12.2026 auf das Supabase-Projekt „kartenmappe“ (ooyidrnrxhbxlfohvxrm).

create table public.sammlungen (
  nutzer uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  daten jsonb not null,
  fassung bigint not null default 1,
  geaendert timestamptz not null default now(),
  constraint sammlungen_daten_ist_objekt check (jsonb_typeof(daten) = 'object'),
  constraint sammlungen_daten_groesse check (octet_length(daten::text) < 3000000)
);
comment on table public.sammlungen is 'Eine Sammlung je Konto. fassung zählt bei jeder Änderung hoch und dient als Schutz vor gegenseitigem Überschreiben.';

create table public.sammlung_staende (
  nutzer uuid not null references auth.users (id) on delete cascade,
  tag date not null,
  daten jsonb not null,
  erstellt timestamptz not null default now(),
  primary key (nutzer, tag)
);
comment on table public.sammlung_staende is 'Letzter Stand jedes Tages (höchstens 14 Tage je Konto), zum Zurückholen.';

alter table public.sammlungen enable row level security;
alter table public.sammlung_staende enable row level security;

-- Jeder sieht und ändert ausschließlich die eigene Sammlung.
create policy "eigene sammlung lesen" on public.sammlungen for select to authenticated using (nutzer = (select auth.uid()));
create policy "eigene sammlung anlegen" on public.sammlungen for insert to authenticated with check (nutzer = (select auth.uid()));
create policy "eigene sammlung aendern" on public.sammlungen for update to authenticated using (nutzer = (select auth.uid())) with check (nutzer = (select auth.uid()));
create policy "eigene sammlung loeschen" on public.sammlungen for delete to authenticated using (nutzer = (select auth.uid()));
-- Tagesstände: nur lesen; geschrieben werden sie ausschließlich vom Auslöser unten.
create policy "eigene staende lesen" on public.sammlung_staende for select to authenticated using (nutzer = (select auth.uid()));

revoke all on public.sammlungen, public.sammlung_staende from anon;
revoke all on public.sammlung_staende from authenticated;
grant select on public.sammlung_staende to authenticated;

-- Bei jeder Änderung: Fassung hochzählen, Zeit setzen, Besitzer unveränderlich.
create function public.sammlung_vor_aenderung() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.nutzer := old.nutzer;
  new.fassung := old.fassung + 1;
  new.geaendert := now();
  return new;
end $$;

create trigger sammlung_vor_aenderung before update on public.sammlungen
for each row execute function public.sammlung_vor_aenderung();

-- Nach jedem Speichern: Stand des Tages festhalten, nur die letzten 14 Tage behalten.
create function public.sammlung_tagesstand() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sammlung_staende (nutzer, tag, daten)
  values (new.nutzer, (now() at time zone 'Europe/Berlin')::date, new.daten)
  on conflict (nutzer, tag) do update set daten = excluded.daten, erstellt = now();
  delete from public.sammlung_staende s
  where s.nutzer = new.nutzer
    and s.tag not in (select t.tag from public.sammlung_staende t where t.nutzer = new.nutzer order by t.tag desc limit 14);
  return null;
end $$;

create trigger sammlung_tagesstand after insert or update on public.sammlungen
for each row execute function public.sammlung_tagesstand();

revoke execute on function public.sammlung_vor_aenderung() from public, anon, authenticated;
revoke execute on function public.sammlung_tagesstand() from public, anon, authenticated;

-- Eigenes Konto samt Sammlung löschen.
create function public.konto_loeschen() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.konto_loeschen() from public, anon;
grant execute on function public.konto_loeschen() to authenticated;

-- Wachhalten: im kostenlosen Tarif pausiert ein Projekt nach einer Woche ohne Aktivität.
create function public.wach() returns boolean
language sql stable set search_path = '' as $$ select true $$;
grant execute on function public.wach() to anon, authenticated;

-- Schutz der Registrierung vor Missbrauch: Versuche je Herkunft (nur als Prüfsumme) der letzten Stunde.
create table public.registrierungen (
  id bigint generated always as identity primary key,
  herkunft text not null,
  zeit timestamptz not null default now()
);
create index registrierungen_herkunft_zeit on public.registrierungen (herkunft, zeit desc);
alter table public.registrierungen enable row level security;
revoke all on public.registrierungen from anon, authenticated;
comment on table public.registrierungen is 'Nur für die Edge-Funktion registrieren (Dienstschlüssel). Kein Zugriff für App-Nutzer.';
