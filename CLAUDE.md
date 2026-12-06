# Kartenmappe – Regeln für Claude Code

Web-App für Lukas' Pokémon-Kartensammlung (suchen, eintragen, Set-Fortschritt, Wert). Fürs iPhone im Hochformat als Homebildschirm-App, läuft auch am Rechner.
Live: https://twoyears777.github.io/kartenmappe/ (GitHub Pages aus `main`, Ordner `/`). Stand: 0.8.2 live (0.7.0 galt als fertig; 0.8.0 brachte den Export als Tabelle, 0.8.1 Kürzel statt leerer Set-Logos, 0.8.2 Pflege), danach Pflege und Wünsche.
Alles auf Deutsch. Antworten kurz und kompakt.

## Wo was steht
| Datei | Wann lesen |
|---|---|
| `docs/ARBEITSWEISE.md` | Ablauf Plan → Go → Bau → Veröffentlichung → Zwischenbericht, Fahrplan |
| `docs/NAECHSTES-UPDATE.md` | Plan und Wünsche fürs nächste Update |
| `CHANGELOG.md` | bei jeder Veröffentlichung ergänzen |
| `supabase/README.md` | Konto-Server: Tabellen, Zugriffsregeln, Konten ohne E-Mail |

## Regeln
1. Claude arbeitet als Studio selbstständig, Lukas ist der Kunde. Seit 2.12.2026 gilt: automatisch von Update zu Update weiterarbeiten, Lukas prüft im Nachhinein anhand der Zwischenberichte. Der Fahrplan in `docs/ARBEITSWEISE.md` gibt die Reihenfolge vor; Wünsche von Lukas haben Vorrang.
2. Vorrang hat Stabilität (Wunsch Lukas, 2.12.2026): erst fehlerfrei und sicher, dann neue Funktionen. Gründlich arbeiten: jede Änderung mit Test, Fehlerfälle mitprüfen.
3. Nach jeder Veröffentlichung: Zwischenbericht im Chat und der Plan fürs nächste Update in `docs/NAECHSTES-UPDATE.md`.
4. Immer erst fragen bei: Kosten, neuen Diensten, neuen Arten von Daten außerhalb des Geräts. Das Supabase-Projekt „manna“ (Manna, Idle Church) wird von hier aus nicht angefasst. Änderungen am eigenen Projekt „kartenmappe“ sind erlaubt, wenn sie als Datei in `supabase/migrations/` stehen und keine vorhandenen Daten löschen.
5. Nie `--force`, kein Rebase gepushter Zweige. GitHub-Einstellungen (Pages) macht Lukas selbst.
6. Kein Build-Schritt, keine Laufzeit-Abhängigkeiten. Logik (`js/logik/`, ohne Browser, mit Tests), Daten (`js/daten/`), Ansicht (`js/ansicht/`), Design (`design/`) getrennt halten.
7. Gespeicherte Sammlungen müssen lesbar bleiben: Änderungen am Format über `ergaenzen()` in `js/logik/sammlung.js` abfangen.

## Ablauf pro Update (Kurzform)
Zweig `vX.Y.Z` → bauen → `npm test` und `npm run pruefen` fehlerfrei (vor der Veröffentlichung zusätzlich einmal `LIVE=1 npm run pruefen`) → `version.json` + `CHANGELOG.md` → Fast-Forward auf `main` → Bericht + nächster Plan.

## Technik
- Daten: TCGdex `https://api.tcgdex.net/v2/de` (kein Schlüssel). Preise stehen an der einzelnen Karte unter `pricing.cardmarket` (EUR). Bilder: `<image>/low.webp` bzw. `/high.webp`; manche gelisteten Bilder gibt es nicht (404), die Kacheln fangen das ab.
- Speicher: localStorage `kartenmappe_stand`; Cache für Set-Listen in IndexedDB `kartenmappe-cache`; Preisgedächtnis (frühere Preise je Karte, nur Gerät, nur echte Abrufe) in IndexedDB `kartenmappe-preise`; Bilder der eigenen Karten im Cache `kartenmappe-eigene-bilder-v1` (wird vom Service Worker nie gelöscht).
- Ansichten teilen sich `#haupt`; `haupt.dataset.ansicht` sagt, welche offen ist. `aktualisieren()` einer Ansicht muss das prüfen.
- Preisbasis (Trend/30-Tage-Schnitt) ist eine Geräte-Einstellung (`js/daten/einstellungen.js`); Wertfunktionen bekommen sie als Parameter.
- Browser-Prüfung: `page.waitForFunction` wartet bei async-Funktionen nicht – dafür `warteBis()` nehmen. `unroute` immer mit dem Handler aufrufen, sonst verschwinden auch die Muster-Antworten.
- `npm run pruefen` braucht Playwright; läuft mit aufgezeichneten Antworten (`tests/muster/api`, neu holen mit `node werkzeuge/muster-holen.mjs`). `LIVE=1` braucht Zugriff auf `api.tcgdex.net` und `assets.tcgdex.net`. Bilder landen in `bilder-pruefung/` (nicht im Repo).
- TCGdex ist ein freies Gemeinschaftsprojekt: keine Lasttests, keine Massenabfragen, Prüfungen laufen gegen die Muster.
- Speicherformat 2 (`js/logik/sammlung.js`, Kopf der Datei): `geaendert` je Karte und `entfernt` sind für den Geräte-Abgleich da; Preis-Aktualisierungen zählen nicht als Änderung.
- Preise: Cardmarket-Spalten mit `-holo` meinen die Reverse-Ausführung (gegen TCGplayer geprüft). Arca rechnet anders, siehe README.
- Lukas' eigener Arca-Export gehört nicht ins Repo (öffentlich). Muster für Tests: `tests/muster/arca-beispiel.csv`.
- Konto und Abgleich: Supabase-Projekt „kartenmappe“ (`ooyidrnrxhbxlfohvxrm`, Entscheidung Lukas 2.12.2026: eigenes Projekt, Nutzername + Passwort, kein E-Mail-Versand). Regeln des Zusammenführens in `js/logik/abgleich.js`, Ablauf in `js/logik/abgleich-ablauf.js`, Zeitpunkte in `js/abgleich-dienst.js`. Wer `geaendert`/`entfernt` anfasst, muss die Abgleich-Tests mitdenken.
- `LIVE_KONTO=1 NUR=Konto npm run pruefen` prüft gegen den echten Konto-Server (Wegwerf-Konten `pruef-…`, werden am Ende gelöscht). Die Registrierung erlaubt 5 Versuche je Stunde und Herkunft; bei Bedarf Tabelle `registrierungen` leeren. Vor jeder Veröffentlichung prüfen, dass keine `pruef-`Konten übrig sind.
- Neue JS-Datei? In `sw.js` unter `GRUNDAUSSTATTUNG` eintragen und den Cache-Namen hochzählen (Test `tests/aufbau.test.mjs` erinnert daran).
- Suche (`js/logik/suche.js`): Die Kartendatenbank wird nur nach dem Namen gefragt, Nummer und Set grenzt die App selbst ein. Serien werden aus der Bild-Adresse oder der Set-Kennung abgeleitet (`serieVonSet`); neue Serien in `SERIEN` nachtragen. Pocket-Sets (Handyspiel) werden ausgeblendet.
- Set-Kürzel („DLR“): feste Tabelle `js/daten/kuerzel.js`, erzeugt mit `werkzeuge/kuerzel-holen.mjs` aus einem Klon von `tcgdex/cards-database` (keine API-Abfragen). Sets, die neuer sind als die Tabelle, holt `kuerzelNachladen()` (höchstens 3, aus dem Set-Cache). Tabelle gelegentlich neu erzeugen.
- Ausführungen: Die Kartendatenbank hinkt dem Archiv manchmal hinterher (DLR 001, Dez. 2026). Feste Tabelle `js/daten/varianten-tabelle.js` (Karmesin & Purpur, Mega-Entwicklung), erzeugt mit `werkzeuge/varianten-holen.mjs` aus demselben Klon wie die Kürzel; zusammen mit der Kürzel-Tabelle neu erzeugen. Angezeigt wird, was Datenbank ODER Tabelle kennt. Die Tabelle darf `verfuegbar` nie aus dem Nichts füllen (sonst kein Nachladen, kein Preis).
- Delta-Herrschaft (`me06`) galt bei TCGdex und Arca bis 15.11.2026 als „nur Normal“. `aktualisiereKarte()` bucht dort ein Normal auf Holo um, wenn Kartendatenbank und Tabelle kein Normal kennen (Liste `VERALTET_NUR_NORMAL` in `js/logik/sammlung.js`; andere Sets nie, Holo/Reverse nie).
- Live-Läufe schicken keine Massenabfragen: Prüfungen mit vielen erfundenen Karten leiten Bilder und Kartenabrufe auch bei `LIVE=1` lokal um. `NICHT=Konto` lässt Prüfungen aus.
- Ersatzbilder: `https://assets.tcgdex.net/en/<serie>/<set>/<nummer>`; Kacheln wechseln per `onerror` vom deutschen aufs englische Bild.
- TCGdex-Störung am 2.12.2026 (Zertifikat von `api.tcgdex.net` abgelaufen): Wenn `LIVE=1` scheitert, zuerst `curl -v https://api.tcgdex.net/v2/de/sets` prüfen, bevor in der App gesucht wird.
- Cloud-Umgebung: Für dieses Repo gibt es die Umgebung „kartenmappe“ (erlaubt `api.tcgdex.net`, `assets.tcgdex.net`, `tcgdex.dev` und den Konto-Server). Neue Sitzungen dort starten, sonst scheitern `LIVE=1` und `LIVE_KONTO=1` am Netzwerk.
- Foto-Scan (0.9.0, Entscheidung Lukas 6.12.2026): Fotos dürfen zur Erkennung an Anthropic; Aufruf nur über eine Edge Function im Projekt „kartenmappe“, Schlüssel nur als Supabase-Secret (nie im Repo, die Seite ist öffentlich). Bezahlt aus dem monatlichen API-Guthaben von Lukas' Ultra-Abo; Workspace mit Ausgabengrenze. Details im Plan.
- Neue Sitzung? Zuerst `docs/NAECHSTES-UPDATE.md` lesen: Dort stehen der Plan fürs nächste Update, offene Nacharbeiten und was Lukas noch auf dem iPhone ausprobieren wollte.
