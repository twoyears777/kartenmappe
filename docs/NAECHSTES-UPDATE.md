# Nächstes Update: 0.7.3 – Pflege

Status: **wartet** (auf TCGdex und auf Rückmeldungen von Lukas). 0.7.2 („Andere Ausführung eintragen“, Fall DLR 001 Reverse) ist veröffentlicht.

## Umfang

1. **Lauf gegen die echte Kartendatenbank** (für 0.7.0 bis 0.7.2 noch offen; dabei auch die Kürzel-Suche „DLR 024“ und die Ausführungen von Delta-Herrschaft-Karten live ansehen) (`LIVE=1 npm run pruefen`, dazu `ARCA_DATEI=… LIVE=1 npm run pruefen` mit Lukas' Export aus dem Drive, nur lokal), sobald das Zertifikat von `api.tcgdex.net` erneuert ist (am 2.12.2026 abends noch abgelaufen). Auffälligkeiten beheben.
2. Fehler und Wünsche aus Lukas' Rückmeldungen.

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

1. **Große Schrift:** Einstellungen → Anzeige & Helligkeit → Textgröße größer stellen, App neu öffnen. Wächst die Schrift mit, und passt alles?
2. **Diagramm** im Reiter „Wert“: mit dem Finger entlangziehen (Werte ablesen) und auf dem Diagramm senkrecht wischen (Seite scrollt). In der Browser-Prüfung klappt beides.
3. **Preisbasis „Ø 30 Tage“:** näher an Arca? (Arca rechnet zusätzlich Holo-Karten mit dem Reverse-Preis, siehe README; ganz gleich wird es nicht.)
4. Aus 0.4.0/0.5.0 noch offen: Arca-Export übernehmen („Mehr“ → „CSV-Datei auswählen“), Konto anlegen und am Rechner anmelden (dieselbe Sammlung?), „Sicherungsdatei speichern“ als Homebildschirm-App („In Dateien sichern“?), langes Drücken auf das Plus, Kaufpreise eintragen → „Einsatz und Gewinn“.
5. **Neu in 0.7.1:** Suche „DLR 024“ oder „dlr24“ (Set-Kürzel wie unten links auf der Karte). Holo-Karten, die per „+“ als „Normal“ eingetragen wurden, wandern zu „Holo“, sobald TCGdex wieder antwortet. Danach kurz prüfen; was dann noch falsch steht: Karte öffnen, bei „Normal“ minus, bei „Holo“ plus.
6. **Neu in 0.7.2:** DLR 001 öffnen → „Andere Ausführung eintragen“ → bei „Reverse Holo“ plus. Fehlt bei anderen Delta-Herrschaft-Karten auch Reverse, genauso. Sobald TCGdex wieder läuft, einmal „Preise aktualisieren“: Dann stimmen die gespeicherten Ausführungen wieder von selbst.
7. Hinweis: Solange TCGdex gestört ist, kann die App keine neuen Preise und Bilder holen. Das ist kein Fehler der App.

## Später (nur auf Wunsch, kostet ggf. Geld oder braucht neue Dienste – vorher fragen)

- Karten per Kamera erkennen, japanische und englische Karten, bewertete Karten (PSA).
- Wunschliste und Tauschliste (für 0.6.0 geplant, von Lukas gestrichen).

## Offene Nacharbeit (Technik)

- Kennt die Kartendatenbank eine Karte nicht (Antwort 404), merkt sich `vervollstaendigen()` in `js/zustand.js` die eingetragenen Ausführungen als „verfügbar“. Seit 0.7.2 lässt sich trotzdem alles wählen; prüfen, ob das Merken anders gelöst werden sollte.

- Bildschirmfoto von Lukas (2.12.2026, 23:40): DLR 001 frisch von TCGdex geladen (kein Hinweis „gespeicherte Daten“), trotzdem nur „Normal“ und kein Reverse-Preis. Die laufende TCGdex-API liefert also noch nicht die Ausführungen, die seit 15.11. in `tcgdex/cards-database` stehen. Beim Live-Lauf `variants` und `variants_detailed` von `me06-001` ansehen. Vorschlag für 0.7.3: Bei gewöhnlichen Karten (Häufig, Nicht so häufig, Selten) aus Karmesin & Purpur und Mega-Entwicklung Reverse immer mit anbieten, wenn TCGdex nur „Normal“ meldet.

## Wünsche

- Suche nach Set-Kürzel („dlr24“) – erledigt in 0.7.1.
- Holo-Auswahl beim neuen Set – erledigt in 0.7.1 (Ursache: Auswahl fehlte, solange die Ausführungen unbekannt waren).
- Kürzel-Tabelle (`js/daten/kuerzel.js`) beim nächsten neuen Set neu erzeugen; bis dahin holt die App das Kürzel selbst nach.
- Reverse Holo bei DLR 001 wählbar – erledigt in 0.7.2 (Ursache: TCGdex hatte die Ausführungen von Delta-Herrschaft bis 15.11. nicht, die App hatte „nur Normal“ gespeichert).
