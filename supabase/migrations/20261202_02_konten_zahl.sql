-- Anzahl der Konten, nur für die Edge-Funktion registrieren (Obergrenze im kostenlosen Tarif).
create function public.konten_zahl() returns bigint
language sql stable security definer set search_path = '' as $$ select count(*) from auth.users $$;
revoke execute on function public.konten_zahl() from public, anon, authenticated;
grant execute on function public.konten_zahl() to service_role;
