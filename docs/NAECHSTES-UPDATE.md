# Nächstes Update: 0.8.3 – Pflege

Status: **wartet** (auf Rückmeldungen von Lukas). 0.8.2 (Delta-Herrschaft-Altlast beim Start umbuchen, Spalte „Kürzel + Nr.“ in der Tabelle, Kürzel neuer Sets) ist veröffentlicht, davor 0.8.1 (Set-Kürzel) und 0.8.0 (Sammlung als Tabelle).

## Umfang

1. Fehler und Wünsche aus Lukas' Rückmeldungen (Punkte unten).
2. Erscheint ein neues Set: Kürzel- und Ausführungstabelle neu erzeugen (`werkzeuge/kuerzel-holen.mjs`, `werkzeuge/varianten-holen.mjs`), Lauf gegen die echte Kartendatenbank.
3. **Karten mit der Kamera ablesen, ohne Dienst (Vorstufe zu 0.9.0):** Kamera-Knopf am Suchfeld, der die iOS-Funktion „Text scannen“ anstößt (Fotos verlassen das Gerät nicht). Suche toleranter für das, was die Kamera liest: „DLR DE 024/103“, Reihenfolge vertauscht („024/103 DLR“), O statt 0, Leerzeichen/Bindestriche. Mit Tests in `tests/suche.test.mjs`.
4. Kleinigkeiten aus den Durchsichten (nur falls Zeit): Prüfung des Menüs beim langen Drücken mit einer Karte, bei der Datenbank und Tabelle verschiedene Ausführungen kennen. Spalte „Kürzel“ in der Tabelle: Bei Sets, die neuer sind als die Kürzel-Tabelle, ist sie leer, solange weder Suche noch „Sets“ geöffnet waren (bewusst nicht vor dem Speichern nachgeladen: das Teilen-Menü auf dem iPhone braucht den direkten Tipp).

## Danach: 0.9.0 – Foto-Scan mit Claude (freigegeben von Lukas, 6.12.2026)

Ziel: Karte fotografieren → App erkennt Name, Set, Nummer und (wenn sichtbar) Ausführung → Treffer zum Eintragen, wie bei der Suche.

**Entscheidungen Lukas (6.12.2026):** Fotos dürfen dafür an Anthropic gehen. Neue Funktion auf dem Konto-Server „kartenmappe“ ist in Ordnung. Bezahlt wird aus dem monatlichen API-Guthaben seines Ultra-Abos (200 $/Monat, verfällt monatlich, ohne gekauftes Guthaben keine Abbuchung; Quelle: platform.claude.com/docs/en/about-claude/api-credits-for-subscribers).

**Vorher von Lukas – erledigt am 7.12.2026:** Console-Organisation (Einzelperson) mit dem Ultra-Abo verknüpft, Organisationslimit 5 $/Monat, Workspace „Kartenmappe“ (Region USA, nicht änderbar), Schlüssel ohne Ablaufdatum (Lukas kann ihn in der Console jederzeit abschalten), Secret `ANTHROPIC_API_KEY` im Supabase-Projekt „kartenmappe“ angelegt. Offen: eigenes Workspace-Limit 5 $ gesetzt? (empfohlen, damit es bleibt, wenn das Organisationslimit später steigt).

**Ursprüngliche Schritte:**
1. claude.ai → Einstellungen → Abrechnung → „API credits“ → „Link organization“: Console-Organisation verknüpfen (gleiche E-Mail wie claude.ai; geht nur einmal, Ändern nur über den Support – lieber eine allgemeine Organisation, Projekte über Workspaces trennen).
2. In der Console einen Workspace „Kartenmappe“ mit Ausgabengrenze (Vorschlag 5 $/Monat) und darin einen API-Schlüssel anlegen.
3. Den Schlüssel selbst im Supabase-Projekt „kartenmappe“ als Secret `ANTHROPIC_API_KEY` eintragen (Dashboard → Edge Functions → Secrets). Nie in den Chat, nie ins Repo.

**Bau (Claude):**
- Edge Function `supabase/functions/karte-erkennen`: nur für angemeldete Konten (JWT prüfen), Tagesgrenze je Konto (Vorschlag 200 Scans, Zähler-Tabelle per Migration in `supabase/migrations/`, löscht nichts), Bildgröße begrenzen, Schlüssel nur als Secret. Modell `claude-haiku-5-5`, Antwort als strukturierte Ausgabe (JSON: name, setKuerzel, nummer, gesamt, ausfuehrung, sicher). Vor dem Bau die API-Doku zur Bild-Eingabe und zu strukturierten Ausgaben frisch lesen (Skill `claude-api`), nicht aus dem Gedächtnis.
- App: Knopf „Foto-Scan“ in der Suche (nur mit Konto sichtbar; ohne Konto Hinweis), Foto auf dem Gerät auf ca. 1000 px verkleinern, an die Funktion schicken, Ergebnis in die bestehende Suche geben (`js/logik/suche.js`), Treffer wie gewohnt anzeigen. Mehrere Karten nacheinander („Serienscan“) erst wenn der Einzelscan sitzt.
- Fehlerfälle: kein Netz, Tagesgrenze erreicht, Guthaben aufgebraucht („credit balance is too low“ → verständliche Meldung), Karte nicht erkannt, unscharfes Foto, falsche Sprache. Nichts wird ohne Bestätigung eingetragen.
- Prüfungen: Logik (Antwort → Suchbegriff) mit Tests; Browser-Prüfung mit umgeleiteter Funktion (Muster-Antworten, keine echten Abrufe); einmal live mit 3–5 echten Fotos (kostet unter 1 Cent), Trefferquote im Bericht nennen. Lässt sich Haiku nicht genug treffen, Sonnet 5.5 vorschlagen (ca. 0,7 Cent/Scan) – Lukas fragen.
- Datenschutz-Hinweis in der App (einmalig vor dem ersten Scan): Das Foto geht zur Erkennung an Anthropic und wird von der Kartenmappe nicht gespeichert. README ergänzen.
- Kosten im Bericht: geschätzt ca. 0,03 Cent je Scan mit Haiku (≈ 1.300 Eingabe-, 400 Ausgabe-Tokens).

## Vorgeschlagen, noch nicht freigegeben: Verwaltung der Sammlung

Aus dem Gespräch am 6.12.2026: Aufbewahrungsort je Exemplar („Ordner 2, Seite 14“) mit Filter, eigene Etiketten („Deck“, „Verkaufen“), Mehrfachauswahl zum gemeinsamen Bearbeiten; danach „verkauft für …“ (fließt in „Einsatz und Gewinn“), Ordner-Ansicht (9er-Seiten), mehr Filter (Zustand, Ausführung, Preisspanne, Kaufdatum). Neue Felder im Speicherformat über `ergaenzen()`. Nach 0.9.0 mit Lukas klären.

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

- Japanische und englische Karten, bewertete Karten (PSA). (Karten per Kamera: jetzt als 0.9.0 eingeplant.)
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
