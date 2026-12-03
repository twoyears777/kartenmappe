# Nächstes Update: 0.8.0 – Sammlung als Tabelle

Status: **in Arbeit** (von Lukas am 3.12.2026 freigegeben, zusammen mit 0.7.4). 0.7.4 (Pflege nach dem Lauf gegen die echte Kartendatenbank) ist veröffentlicht.

## Umfang

1. Unter „Mehr“: **„Als Tabelle speichern (CSV)“**. Die Datei lässt sich in Excel, Numbers oder Google Sheets öffnen.
2. Eine Zeile je Karte und Ausführung. Name, Set, Kürzel, Nummer, Ausführung, Anzahl, Seltenheit, Stückpreis, Wert, Zustand, Kaufpreis, Kaufdatum, Erwerb, Notiz, eingetragen am, TCGdex-ID. Angaben zu einzelnen Exemplaren bekommen eigene Zeilen, damit die Summe der Anzahl stimmt und jeder Kaufpreis beim richtigen Exemplar steht.
3. Format für deutsche Tabellenprogramme: Semikolon, Dezimalkomma, UTF-8 mit BOM. Preise ohne „€“, damit sich mit ihnen rechnen lässt. Schutz vor Formeln in Texten (Notizen aus Arca).
4. Stückpreis nach der eingestellten Preisbasis (Trend oder Ø 30 Tage).
5. Auf dem iPhone als Homebildschirm-App über „Teilen“ (wie die Sicherungsdatei).

Bewusst nicht dabei: eine Summenzeile (würde beim Sortieren und Filtern stören), ein Rückimport der Tabelle (dafür gibt es die Sicherungsdatei).

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

1. **Neu in 0.7.4:** Einmal „Preise aktualisieren“. Danach sollten Delta-Herrschaft-Karten, die es nur als Holo gibt und die bisher als „Normal“ standen, bei „Holo“ stehen. In deinem Arca-Export waren das 11 Karten, z. B. DLR 011, 104 und 125. Der Wert bleibt gleich.
2. **Neu in 0.7.4:** DLR 001 öffnen: Reverse Holo hat jetzt einen eigenen Preis (0,05 €), „wie Normal“ steht nicht mehr da.
3. **Neu in 0.7.4:** Suche „025/165“ zeigt Pikachu aus 151 und Karte 25 aus Expedition (beide Sets haben 165 Karten), aber nichts aus TURBOstart mehr.
4. **Große Schrift:** Einstellungen → Anzeige & Helligkeit → Textgröße größer stellen, App neu öffnen. Wächst die Schrift mit, und passt alles?
5. **Diagramm** im Reiter „Wert“: mit dem Finger entlangziehen (Werte ablesen) und auf dem Diagramm senkrecht wischen (Seite scrollt).
6. **Preisbasis „Ø 30 Tage“:** näher an Arca? (Arca rechnet zusätzlich Holo-Karten mit dem Reverse-Preis, siehe README; ganz gleich wird es nicht.)
7. Aus 0.4.0/0.5.0 noch offen: Konto anlegen und am Rechner anmelden (dieselbe Sammlung?), „Sicherungsdatei speichern“ als Homebildschirm-App („In Dateien sichern“?), langes Drücken auf das Plus, Kaufpreise eintragen → „Einsatz und Gewinn“.
8. Suche „DLR 024“ oder „dlr24“ (Set-Kürzel wie unten links auf der Karte).

## Später (nur auf Wunsch, kostet ggf. Geld oder braucht neue Dienste – vorher fragen)

- Karten per Kamera erkennen, japanische und englische Karten, bewertete Karten (PSA).
- Wunschliste und Tauschliste (für 0.6.0 geplant, von Lukas gestrichen).
- Verworfen (3.12.2026): „Was kostet der Rest des Sets?“ – bräuchte für jede fehlende Karte eine eigene Abfrage bei TCGdex (Preise stehen nur an der einzelnen Karte). Das sind Massenabfragen an ein freies Gemeinschaftsprojekt.

## Offene Nacharbeit (Technik)

- Tabellen (`kuerzel.js`, `varianten-tabelle.js`) beim nächsten neuen Set neu erzeugen. Stand 3.12.2026: Beide kennen alle Sets bis Delta-Herrschaft (me06) und „30 Jahre“.
- TCGdex antwortet zeitweise mit „503 no available server“ (3.12.2026 abends). Scheitert ein Live-Lauf an CORS-Meldungen, zuerst mit `curl -s -o /dev/null -w "%{http_code}" https://api.tcgdex.net/v2/de/sets/me06` nachsehen.
- Erledigt in 0.7.4: Karten, die die Kartendatenbank nicht kennt (404), merken sich ihre eingetragenen Ausführungen als „verfügbar“. Das bleibt so, es verhindert endloses Nachfragen; seit 0.7.2 lässt sich trotzdem alles wählen.

## Wünsche

- Suche nach Set-Kürzel („dlr24“) – erledigt in 0.7.1.
- Holo-Auswahl beim neuen Set – erledigt in 0.7.1.
- Reverse Holo bei DLR 001 wählbar – erledigt in 0.7.2, von selbst seit 0.7.3, mit eigenem Preis seit 0.7.4 (TCGdex liefert ihn jetzt).
- Sammlung als Tabelle exportieren – in Arbeit (0.8.0).
