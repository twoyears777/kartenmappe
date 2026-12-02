# Konto-Server (Supabase-Projekt „kartenmappe“)

Eigenes Projekt im kostenlosen Tarif (Organisation „Manna“, Region Frankfurt), getrennt von Manna und Idle Church.
Projekt-Kennung: `ooyidrnrxhbxlfohvxrm`. Entscheidung Lukas, 2.12.2026: eigenes Projekt, Anmeldung mit Nutzername und Passwort, kein E-Mail-Versand.

## Was dort liegt

| Was | Wozu |
|---|---|
| Tabelle `sammlungen` | eine Sammlung je Konto, mit Fassungsnummer gegen gegenseitiges Überschreiben |
| Tabelle `sammlung_staende` | letzter Stand jedes Tages, höchstens 7 Tage je Konto |
| Tabelle `registrierungen` | Zähler gegen Missbrauch der Registrierung (nur Prüfsummen, kein Zugriff für Nutzer) |
| Funktion `konto_loeschen()` | löscht das eigene Konto samt Sammlung |
| Funktion `wach()` | wird alle drei Tage von GitHub aufgerufen, damit das Projekt nicht pausiert |
| Edge-Funktion `registrieren` | legt ein Konto mit Nutzername und Passwort an |

Zugriffsregeln: Jedes Konto sieht und ändert ausschließlich die eigene Zeile. Ohne Anmeldung ist nichts lesbar.

## Konten ohne E-Mail

Supabase kennt nur Konten mit E-Mail-Adresse. Die Edge-Funktion legt deshalb jedes Konto mit der Kunstadresse
`<name>@nutzer.kartenmappe.invalid` an. Die Endung `.invalid` ist weltweit reserviert; dorthin kann nie eine E-Mail gehen.
Folge: Ein vergessenes Passwort lässt sich nicht per E-Mail zurücksetzen. Lukas kann es im Supabase-Dashboard unter
Authentication → Users neu setzen.

Grenzen: höchstens 10 Registrierungsversuche je Stunde insgesamt (5 je Herkunft), höchstens 50 Konten, 1,5 MB je Sammlung
(rund 3000 verschiedene Karten). Die öffentliche Registrierung von Supabase ist per Datenbank-Regel gesperrt: Konten
entstehen nur über die Edge-Funktion. Wer mehr Konten braucht, ändert die Zahl in `registrierung_erlaubt`.

## Änderungen

Jede Änderung an der Datenbank steht als Datei in `migrations/` und wird über das Supabase-Werkzeug angewendet.
Die Edge-Funktion steht in `functions/registrieren/index.ts`.

## Geprüft am 2.12.2026 (mit Wegwerf-Konten, danach gelöscht)

Registrieren, doppelter Name, falsches Passwort, Speichern, Schutz vor veralteter Fassung, zweites Konto sieht und ändert
nichts vom ersten, ohne Anmeldung kein Zugriff, Tagesstände nur lesbar, Konto löschen entfernt alles.
`LIVE_KONTO=1 NUR=Konto npm run pruefen` wiederholt die Prüfung über die App.
