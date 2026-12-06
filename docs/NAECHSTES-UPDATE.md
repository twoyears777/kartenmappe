# Nächstes Update: 0.8.3 – Pflege

Status: **wartet** (auf Rückmeldungen von Lukas). 0.8.2 (Delta-Herrschaft-Altlast beim Start umbuchen, Spalte „Kürzel + Nr.“ in der Tabelle, Kürzel neuer Sets) ist veröffentlicht, davor 0.8.1 (Set-Kürzel) und 0.8.0 (Sammlung als Tabelle).

## Umfang

1. Fehler und Wünsche aus Lukas' Rückmeldungen (Punkte unten).
2. Erscheint ein neues Set: Kürzel- und Ausführungstabelle neu erzeugen (`werkzeuge/kuerzel-holen.mjs`, `werkzeuge/varianten-holen.mjs`), Lauf gegen die echte Kartendatenbank.
3. Kleinigkeiten aus den Durchsichten (nur falls Zeit): Prüfung des Menüs beim langen Drücken mit einer Karte, bei der Datenbank und Tabelle verschiedene Ausführungen kennen. Spalte „Kürzel“ in der Tabelle: Bei Sets, die neuer sind als die Kürzel-Tabelle, ist sie leer, solange weder Suche noch „Sets“ geöffnet waren (bewusst nicht vor dem Speichern nachgeladen: das Teilen-Menü auf dem iPhone braucht den direkten Tipp).

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

000. **Neu in 0.8.2:** App öffnen (ohne eine Karte anzutippen). Stehen Delta-Herrschaft-Karten, die es nur als Holo gibt (z. B. DLR 104, 125), nach ein paar Sekunden bei „Holo“? Und in der Tabelle (CSV) die neue Spalte „Kürzel + Nr.“ („DLR 001“ mit führenden Nullen).
00. **Neu in 0.8.1:** Reiter „Sets“: Delta-Herrschaft und SVP Black Star Promos zeigen links „DLR“ bzw. „SVP“ statt eines leeren Rahmens.
0. **Neu in 0.8.0:** „Mehr“ → „Als Tabelle speichern (CSV)“ → „In Dateien sichern“, dann in Numbers oder Excel öffnen. Stehen die Spalten richtig, und stimmen die Summe der Anzahl und der Wert mit der App überein?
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

- Live-Lauf 4.12.2026: Jeder volle `LIVE=1`-Lauf hatte 1–4 wechselnde Ausfälle (Karten/Sets laden nicht, CORS-Meldungen im Browser), jede betroffene Prüfung einzeln grün, `curl` immer 200. Vermutlich zeitweise Fehlerantworten von TCGdex oder dem Netz der Cloud-Umgebung. Beim nächsten Update beobachten; tritt es wieder auf, die Statuscodes im Browser mitschreiben. **6.12.2026 (0.8.2):** wieder 1–2 Ausfälle (Rundgang, Rundgang dunkel), einzeln grün. Ursache belegt: `curl` bekam im selben Moment 503 von TCGdex; 503-Antworten haben keinen CORS-Kopf, daher die CORS-Meldung im Browser. Kein Fehler der App (sie wiederholt dreimal und zeigt dann „nicht erreichbar“).

- Tabellen (`kuerzel.js`, `varianten-tabelle.js`) beim nächsten neuen Set neu erzeugen. Stand 3.12.2026: Beide kennen alle Sets bis Delta-Herrschaft (me06) und „30 Jahre“.
- TCGdex antwortet zeitweise mit „503 no available server“ (3.12.2026 abends). Scheitert ein Live-Lauf an CORS-Meldungen, zuerst mit `curl -s -o /dev/null -w "%{http_code}" https://api.tcgdex.net/v2/de/sets/me06` nachsehen.
- Erledigt in 0.7.4: Karten, die die Kartendatenbank nicht kennt (404), merken sich ihre eingetragenen Ausführungen als „verfügbar“. Das bleibt so, es verhindert endloses Nachfragen; seit 0.7.2 lässt sich trotzdem alles wählen.

## Wünsche

- Suche nach Set-Kürzel („dlr24“) – erledigt in 0.7.1.
- Holo-Auswahl beim neuen Set – erledigt in 0.7.1.
- Reverse Holo bei DLR 001 wählbar – erledigt in 0.7.2, von selbst seit 0.7.3, mit eigenem Preis seit 0.7.4 (TCGdex liefert ihn jetzt).
- Sammlung als Tabelle exportieren – erledigt in 0.8.0.
