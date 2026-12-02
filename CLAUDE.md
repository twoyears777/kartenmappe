# Kartenmappe – Regeln für Claude Code

Web-App für Lukas' Pokémon-Kartensammlung (suchen, eintragen, Set-Fortschritt, Wert). Fürs iPhone im Hochformat als Homebildschirm-App, läuft auch am Rechner.
Live: https://twoyears777.github.io/kartenmappe/ (GitHub Pages aus `main`, Ordner `/`). Stand: 0.2.0 live, nächste Version 0.3.0.
Alles auf Deutsch. Antworten kurz und kompakt.

## Wo was steht
| Datei | Wann lesen |
|---|---|
| `docs/ARBEITSWEISE.md` | Ablauf Plan → Go → Bau → Veröffentlichung → Zwischenbericht, Fahrplan |
| `docs/NAECHSTES-UPDATE.md` | Plan und Wünsche fürs nächste Update |
| `CHANGELOG.md` | bei jeder Veröffentlichung ergänzen |

## Regeln
1. Claude arbeitet als Studio selbstständig, Lukas ist der Kunde. Seit 2.12.2026 gilt: automatisch von Update zu Update weiterarbeiten, Lukas prüft im Nachhinein anhand der Zwischenberichte. Der Fahrplan in `docs/ARBEITSWEISE.md` gibt die Reihenfolge vor; Wünsche von Lukas haben Vorrang.
2. Vorrang hat Stabilität (Wunsch Lukas, 2.12.2026): erst fehlerfrei und sicher, dann neue Funktionen. Gründlich arbeiten: jede Änderung mit Test, Fehlerfälle mitprüfen.
3. Nach jeder Veröffentlichung: Zwischenbericht im Chat und der Plan fürs nächste Update in `docs/NAECHSTES-UPDATE.md`.
4. Immer erst fragen bei: Kosten, neuen Konten/Diensten, Daten außerhalb des Geräts, Eingriffen in die gemeinsame Supabase-Datenbank „manna“ (dort laufen auch Manna und Idle Church).
5. Nie `--force`, kein Rebase gepushter Zweige. GitHub-Einstellungen (Pages) macht Lukas selbst.
6. Kein Build-Schritt, keine Laufzeit-Abhängigkeiten. Logik (`js/logik/`, ohne Browser, mit Tests), Daten (`js/daten/`), Ansicht (`js/ansicht/`), Design (`design/`) getrennt halten.
7. Gespeicherte Sammlungen müssen lesbar bleiben: Änderungen am Format über `ergaenzen()` in `js/logik/sammlung.js` abfangen.

## Ablauf pro Update (Kurzform)
Zweig `vX.Y.Z` → bauen → `npm test` und `npm run pruefen` fehlerfrei (vor der Veröffentlichung zusätzlich einmal `LIVE=1 npm run pruefen`) → `version.json` + `CHANGELOG.md` → Fast-Forward auf `main` → Bericht + nächster Plan.

## Technik
- Daten: TCGdex `https://api.tcgdex.net/v2/de` (kein Schlüssel). Preise stehen an der einzelnen Karte unter `pricing.cardmarket` (EUR). Bilder: `<image>/low.webp` bzw. `/high.webp`; manche gelisteten Bilder gibt es nicht (404), die Kacheln fangen das ab.
- Speicher: localStorage `kartenmappe_stand`; Cache für Set-Listen in IndexedDB `kartenmappe-cache`.
- `npm run pruefen` braucht Playwright; läuft mit aufgezeichneten Antworten (`tests/muster/api`, neu holen mit `node werkzeuge/muster-holen.mjs`). `LIVE=1` braucht Zugriff auf `api.tcgdex.net` und `assets.tcgdex.net`. Bilder landen in `bilder-pruefung/` (nicht im Repo).
- TCGdex ist ein freies Gemeinschaftsprojekt: keine Lasttests, keine Massenabfragen, Prüfungen laufen gegen die Muster.
- Speicherformat 2 (`js/logik/sammlung.js`, Kopf der Datei): `geaendert` je Karte und `entfernt` sind für den Geräte-Abgleich da; Preis-Aktualisierungen zählen nicht als Änderung.
- Preise: Cardmarket-Spalten mit `-holo` meinen die Reverse-Ausführung (gegen TCGplayer geprüft). Arca rechnet anders, siehe README.
- Lukas' eigener Arca-Export gehört nicht ins Repo (öffentlich). Muster für Tests: `tests/muster/arca-beispiel.csv`.
