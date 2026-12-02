// Verbindung zum Konto-Server (Supabase-Projekt „kartenmappe“).
// Der Schlüssel ist der ÖFFENTLICHE: Er darf im Code stehen; den Schutz der Daten übernehmen die Zugriffsregeln der Datenbank.
export const SERVER = {
  url: 'https://ooyidrnrxhbxlfohvxrm.supabase.co',
  schluessel: 'sb_publishable_wHLjnlZr63V6ox-Rj1wguA_NQ62N0kN',
  // Konten haben intern eine Kunstadresse, an die nie etwas verschickt werden kann (siehe supabase/functions/registrieren).
  domain: 'nutzer.kartenmappe.invalid',
};
