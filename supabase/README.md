# Konto-Server (Supabase-Projekt „kartenmappe“)

Eigenes Projekt im kostenlosen Tarif (Organisation „Manna“, Region Frankfurt), getrennt von Manna und Idle Church.
Projekt-Kennung: `ooyidrnrxhbxlfohvxrm`. Entscheidung Lukas, 2.12.2026: eigenes Projekt, Anmeldung mit Nutzername und Passwort, kein E-Mail-Versand.

## Was dort liegt

| Was | Wozu |
|---|---|
| Tabelle `sammlungen` | eine Sammlung je Konto, mit Fassungsnummer gegen gegenseitiges Überschreiben |
| Tabelle `sammlung_staende` | frühere Stände zum Zurückholen: letzter Stand jedes Tages (7 jüngste Tage), dazu der erste Stand der 4 jüngsten Wochen und der 3 jüngsten Monate – höchstens 14 je Konto |
| Tabelle `registrierungen` | Zähler gegen Missbrauch der Registrierung (nur Prüfsummen, kein Zugriff für Nutzer) |
| Funktion `konto_loeschen()` | löscht das eigene Konto samt Sammlung |
| Funktion `wach()` | wird alle drei Tage von GitHub aufgerufen, damit das Projekt nicht pausiert |
| Edge-Funktion `registrieren` | legt ein Konto mit Nutzername und Passwort an |
| Tabelle `scan_zaehler` | Foto-Scans je Konto und Tag (nur Zahlen, kein Zugriff für Nutzer) |
| Funktion `scan_erlaubt()` | zählt einen Scan und prüft die Tagesgrenzen (nur für die Edge-Funktion) |
| Edge-Funktion `karte-erkennen` | Foto-Scan: liest von einem Foto Name, Set-Kürzel und Nummer der Karte ab und schätzt die Ausführung ein |
| Tabelle `scan_erfahrungen` | Foto-Scan: vorgeschlagene und eingetragene Ausführung je Scan (nur Text, höchstens 300 Zeilen je Konto) |

Zugriffsregeln: Jedes Konto sieht und ändert ausschließlich die eigene Zeile. Ohne Anmeldung ist nichts lesbar.

## Konten ohne E-Mail

Supabase kennt nur Konten mit E-Mail-Adresse. Die Edge-Funktion legt deshalb jedes Konto mit der Kunstadresse
`<name>@nutzer.kartenmappe.invalid` an. Die Endung `.invalid` ist weltweit reserviert; dorthin kann nie eine E-Mail gehen.
Folge: Ein vergessenes Passwort lässt sich nicht per E-Mail zurücksetzen. Lukas kann es im Supabase-Dashboard unter
Authentication → Users neu setzen.

Grenzen: höchstens 10 Registrierungsversuche je Stunde insgesamt (5 je Herkunft; gezählt werden nur zugelassene
Versuche, abgelehnte verlängern die Sperre nicht), höchstens 10 Konten, 1,5 MB je Sammlung (rund 3000 verschiedene
Karten). Die öffentliche Registrierung von Supabase ist per Datenbank-Regel gesperrt: Konten entstehen nur über die
Edge-Funktion. Wer mehr Konten braucht, ändert die Zahl in `registrierung_erlaubt` – und rechnet nach: je Konto
können bis zu 15 Fassungen der Sammlung liegen (die aktuelle und 14 frühere Stände), also bis zu 22 MB; der
kostenlose Tarif fasst 500 MB.

### Bekannte Grenzen (Durchsicht 7.12.2026)

- Die Registrierung ist offen: Wer die Adresse der App kennt, kann eines der 10 Konten anlegen. Ein solches Konto
  kann den Foto-Scan mit aufbrauchen (Tagesgrenzen siehe unten) und durch sehr häufiges Speichern einer großen
  Sammlung die Datenbank aufblähen (es gibt keine Schreibrate je Konto). Daten anderer Konten sind davon nicht
  berührt; die Sammlungen liegen außerdem immer auch auf den Geräten. Abhilfe, falls gewünscht: Konten nur mit
  Einladungs-Code (Entscheidung Lukas, steht im Plan).
- Supabase-Einstellungen, die nur im Dashboard stehen und nicht im Repo: Authentication → „Allow new users to sign
  up“ sollte sich abschalten lassen (die Edge-Funktion legt Konten über die Verwaltungs-Schnittstelle an; nach dem
  Umstellen einmal `LIVE_KONTO=1 NUR=Konto npm run pruefen` laufen lassen), „Secure password change“ an,
  Mindestlänge des Passworts 8.

## Foto-Scan (seit 0.9.0)

Entscheidung Lukas, 6.12.2026: Fotos dürfen zum Erkennen an Anthropic (Claude) gehen. Der Weg:
App → Edge-Funktion `karte-erkennen` → Anthropic → zurück kommt nur Text (Name, Set-Kürzel, Nummer). Welche Karte
das ist, sucht die App danach selbst in der Kartendatenbank.

- Das Foto wird nirgends gespeichert und nicht protokolliert, weder in der Funktion noch in der Datenbank.
- Der Schlüssel für Anthropic liegt nur als Secret `ANTHROPIC_API_KEY` im Projekt (Edge Functions → Secrets), nie im
  Repo: Die Seite ist öffentlich. Bezahlt wird aus dem API-Guthaben von Lukas (Workspace „Kartenmappe“ mit Ausgabengrenze).
- Nur mit Anmeldung. Die Funktion prüft die Anmeldung selbst (darum ist die Vorprüfung der Plattform, „verify JWT“,
  aus – sie würde bei einem Wechsel der Signaturschlüssel alle Scans ablehnen).
- Grenzen: 200 Scans je Konto und Tag, 1000 am Tag über alle Konten (`scan_erlaubt`), Foto höchstens 1,5 Mio. Zeichen
  (die App verkleinert vorher auf 1792 Pixel Kantenlänge). Ein Scan kostet rund 0,05 Cent.
- Modell: `claude-haiku-5-5`, Antwort als festes Schema. Modell und Anweisung stehen oben in `functions/karte-erkennen/index.ts`.
- Antworten: `{ ok, rest, erkannt, erfahrung }`; konnte nichts abgelesen werden, ist `erkannt` leer und `grund` sagt,
  warum (`unlesbar`: keine brauchbare Antwort, noch einmal versuchen lohnt · `abgelehnt`: das Modell wertet das Bild
  nicht aus). Fehler als `{ fehler }`: `anmeldung` (401), `eingabe` (400), `zu_gross` (413), `grenze_konto` /
  `grenze_gesamt` (429), `guthaben` (Ausgabengrenze oder Guthaben erreicht), `ueberlastet`, `einrichtung` (Schlüssel
  fehlt oder wird abgelehnt, Modell unbekannt), `erkennung` (Anthropic nimmt das Bild nicht an), `server`.
  Zurück geht nur, was im Schema steht, Freitext gekürzt. Gezählt wird jeder Versuch, der bis zur Erkennung kommt.
- Zeit: zwei Versuche zu je 18 Sekunden bei Anthropic; die App wartet 45 Sekunden.
- Ausprobieren gegen den echten Server: `node werkzeuge/scan-probe.mjs foto.jpg …` (legt ein Wegwerf-Konto an und
  löscht es wieder; kostet Guthaben, also nur mit wenigen Bildern). Mit `ERFAHRUNG=1` davor prüft es zusätzlich die
  Zugriffsregeln von `scan_erfahrungen`.

### Ausführung (Normal, Holo, Reverse) und „Lernen“

Welche Ausführung auf dem Foto liegt, lässt sich nur am Folienglanz erkennen, und der ist je nach Licht nicht zu sehen.
Darum gilt diese Reihenfolge (Logik in `js/logik/scan.js`, `ausfuehrungVorschlag`):

1. Gibt es die Karte laut Kartendatenbank nur in einer Ausführung, steht sie fest.
2. Sonst zählt die Erfahrung des Kontos: Wurde in derselben Lage (gleiche Auswahl, gleiche Beobachtung des Modells)
   bisher klar überwiegend eine bestimmte Ausführung eingetragen, wird sie vorgeschlagen (ab 3 Fällen und 70 %).
3. Sonst die Einschätzung des Modells (`ausfuehrung`, `glanzBild`, `glanzRest`), sonst die übliche Ausführung mit
   der Bitte zu prüfen.

Die Erfahrung entsteht so: Trägt jemand eine gescannte Karte ein, bei der mehrere Ausführungen zur Wahl standen,
schreibt die App eine Zeile in `scan_erfahrungen` – Kartenkennung, Seltenheit, was zur Wahl stand, was das Modell
gesehen hat, Vorschlag und eingetragene Ausführung. Nur Text, kein Foto (Entscheidung Lukas, 7.12.2026). Jedes Konto
sieht nur die eigenen Zeilen und kann sie weder ändern noch einzeln löschen; mit dem Konto verschwinden sie. Die
Edge-Funktion schickt die Zeilen des Kontos bei jedem Scan zusammengefasst mit, die App leitet daraus den Vorschlag ab.

Die Erfahrungen gehen nicht als Hinweis an das Modell. Das war ausprobiert (7.12.2026): Die Antwort dauerte doppelt so
lange, und das Modell wich auf „unklar“ aus, wodurch das Gelernte nicht mehr passte.

Auswerten (für die nächste Schärfung der Anweisung), im SQL-Editor:
`select verfuegbar, gesehen, grund, vorschlag, richtig, count(*) from scan_erfahrungen group by 1,2,3,4,5 order by 6 desc;`

## Speicherformat und ältere App-Versionen (seit 0.9.0)

Die App schickt in `daten.version` mit, in welchem Format sie speichert (0.8.2: 2, ab 0.9.0: 3 – Etiketten je Karte).
Eine ältere App-Version kennt neue Felder nicht, wirft sie beim Einlesen weg und würde sie beim nächsten Speichern im
Konto löschen. Deshalb lehnt `sammlung_vor_aenderung()` jede Änderung ab, deren Format kleiner ist als das im Konto
(Fehler `P0001`, Meldung beginnt mit `format`). Die alte Version zeigt dann „Der Konto-Server hat gerade ein Problem“
und bietet wie immer die neue zum Laden an; ihre Änderungen bleiben auf dem Gerät und gehen nach dem Laden mit hoch.

Umgekehrt liest die App (ab 0.9.0) einen Stand mit höherem Format als ihrem eigenen nicht ein und überschreibt ihn
nicht – weder im Konto noch im Gerätespeicher noch aus einer Sicherungsdatei. Sie sagt, dass neu geladen werden muss.

Wer ein neues Feld einführt, zählt `FORMAT` in `js/logik/sammlung.js` hoch; am Server ist dafür nichts zu ändern.
Im Notfall (Format im Konto versehentlich zu hoch): Zeile in `sammlungen` im Dashboard löschen, die App lädt den Stand
des Geräts beim nächsten Abgleich neu hoch.

## Änderungen

Jede Änderung an der Datenbank steht als Datei in `migrations/` und wird über das Supabase-Werkzeug angewendet.
Die Edge-Funktionen stehen in `functions/<name>/index.ts`.

## Geprüft am 2.12.2026 (mit Wegwerf-Konten, danach gelöscht)

Registrieren, doppelter Name, falsches Passwort, Speichern, Schutz vor veralteter Fassung, zweites Konto sieht und ändert
nichts vom ersten, ohne Anmeldung kein Zugriff, Tagesstände nur lesbar, Konto löschen entfernt alles.
`LIVE_KONTO=1 NUR=Konto npm run pruefen` wiederholt die Prüfung über die App.
