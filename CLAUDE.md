# Kartenmappe – Regeln für Claude Code

Web-App für Lukas' Pokémon-Kartensammlung (suchen, eintragen, Set-Fortschritt, Wert). Fürs iPhone im Hochformat als Homebildschirm-App, läuft auch am Rechner.
Live: https://twoyears777.github.io/kartenmappe/ (GitHub Pages aus `main`, Ordner `/`). Stand: 0.1.0 live, nächste Version 0.2.0.
Alles auf Deutsch. Antworten kurz und kompakt.

## Wo was steht
| Datei | Wann lesen |
|---|---|
| `docs/ARBEITSWEISE.md` | Ablauf Plan → Go → Bau → Veröffentlichung → Zwischenbericht, Fahrplan |
| `docs/NAECHSTES-UPDATE.md` | Plan und Wünsche fürs nächste Update |
| `CHANGELOG.md` | bei jeder Veröffentlichung ergänzen |

## Regeln
1. Claude arbeitet als Studio selbstständig, Lukas ist der Kunde: neue Funktionen nur nach „Go“ auf den Plan, danach ohne Rückfragen bauen und veröffentlichen. Fehlerbehebungen ohne Go.
2. Nach jeder Veröffentlichung: Zwischenbericht im Chat und direkt der Plan fürs nächste Update.
3. Kosten, Konten, Daten außerhalb des Geräts: immer erst fragen.
4. Nie `--force`, kein Rebase gepushter Zweige. GitHub-Einstellungen (Pages) macht Lukas selbst.
5. Kein Build-Schritt, keine Laufzeit-Abhängigkeiten. Logik (`js/logik/`, ohne Browser, mit Tests), Daten (`js/daten/`), Ansicht (`js/ansicht/`), Design (`design/`) getrennt halten.
6. Gespeicherte Sammlungen müssen lesbar bleiben: Änderungen am Format über `ergaenzen()` in `js/logik/sammlung.js` abfangen.

## Ablauf pro Update (Kurzform)
Zweig `vX.Y.Z` → bauen → `npm test` und `npm run ansehen` fehlerfrei → `version.json` + `CHANGELOG.md` → Fast-Forward auf `main`, Tag → Bericht + nächster Plan.

## Technik
- Daten: TCGdex `https://api.tcgdex.net/v2/de` (kein Schlüssel). Preise stehen an der einzelnen Karte unter `pricing.cardmarket` (EUR). Bilder: `<image>/low.webp` bzw. `/high.webp`; manche gelisteten Bilder gibt es nicht (404), die Kacheln fangen das ab.
- Speicher: localStorage `kartenmappe_stand`; Cache für Set-Listen in IndexedDB `kartenmappe-cache`.
- `npm run ansehen` braucht Playwright und Zugriff auf `api.tcgdex.net` und `assets.tcgdex.net`; Bilder landen in `bilder-pruefung/` (nicht im Repo).
