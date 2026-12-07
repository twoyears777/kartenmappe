# Nächstes Update: 0.9.2 – Nacharbeit zu 0.9.0

Status: **Vorschlag Claude** (7.12.2026). 0.9.0 ist veröffentlicht (Foto-Scan, 3D-Ansicht, Etiketten, Rückgängig, mehr Stände, Schutz vor Datenverlust), 0.9.1 brachte Lukas' Wunsch „Wertentwicklung nur durch Preise“. 0.9.2 ist ein Pflege-Update: Was Lukas auf dem iPhone findet, hat Vorrang; der Rest unten folgt danach.

## Entscheidungen, die Lukas treffen muss (vorher wird nichts davon gebaut)

1. **Konten nur mit Einladungs-Code?** (empfohlen) Heute kann jeder, der die Seite kennt, eines der 10 Konten anlegen. Folgen: Ein Fremder könnte die Plätze belegen, mit mehreren Konten die Tagesgrenze des Foto-Scans aufbrauchen (5 Konten × 200 Scans = 1000 am Tag, das ist die Gesamtgrenze; kostet dann Guthaben bis zur Ausgabengrenze von 5 $) oder Speicher füllen. Mit Code: Registrieren geht nur mit einem Wort, das Lukas kennt (als Supabase-Secret, nicht im Repo). Aufwand klein, löscht nichts. Alternative ohne Code: Scan-Grenze je Konto senken (z. B. 50 am Tag).
2. **Supabase-Einstellungen (macht Lukas im Dashboard, Authentication):** „Secure password change“ an, Passwort-Mindestlänge 8, Schutz vor geleakten Passwörtern (falls im Tarif verfügbar). „Allow new users to sign up“ ließe sich vermutlich abschalten, weil die App Konten über die eigene Funktion `registrieren` anlegt – danach bitte Bescheid geben, dann prüfe ich es mit `LIVE_KONTO=1 NUR=Konto npm run pruefen`.
3. **Workspace-Limit 5 $** in der Anthropic-Console gesetzt? (empfohlen, damit es bleibt, wenn das Organisationslimit später steigt)
4. Unter `twoyears777.github.io` keine fremden oder Test-Seiten veröffentlichen – sie könnten die Anmeldung der Kartenmappe mitlesen (gleiche Herkunft im Browser).

## Umfang 0.9.2 (Vorschlag)

1. **Rückmeldungen vom iPhone** zu Foto-Scan, 3D-Ansicht und Etiketten (Liste unten). Fehler sofort.
2. **Trefferquote der Ausführung auswerten:** Nach den ersten echten Scans die Tabelle `scan_erfahrungen` ansehen (nur Text): Wo lag der Vorschlag daneben? Danach die Anweisung an das Modell oder die Regeln in `ausfuehrungVorschlag` nachschärfen. Trifft Haiku die Karte selbst zu selten, Sonnet 5.5 vorschlagen (ca. 0,7 Cent je Scan) – vorher fragen.
3. **Schreibrate je Konto am Konto-Server** (heute keine): gegen ein Konto, das im Sekundentakt große Stände schreibt. Bewusst nicht in 0.9.0 gebaut, weil ein Fehler darin den laufenden Abgleich stören würde; braucht eigene Tests gegen den echten Server.
4. **Frühere Stände sparsamer laden:** Die Liste holt heute alle (bis zu 14) Stände samt Inhalt. Erst die Übersicht, den Inhalt nur für den gewählten Stand.
5. **Kleinigkeiten aus der Durchsicht:** Beim Tippen eines Etiketts wird bei Änderungen von außen das ganze Blatt neu gezeichnet (Eingabe bleibt erhalten, kann aber kurz zucken). „Zurück“ schließt 3D-Ansicht und Kartenblatt zusammen statt nur die 3D-Ansicht.
6. **Etiketten-Filter** in der Sammlung – nur, wenn Lukas ihn möchte.

Nicht drin: Serienscan, Booster öffnen, Aufbewahrungsort, Mehrfachauswahl, verkauft/abgegeben, Ordner-Ansicht, Fehlliste, Master-Set, eigener Preis, bewertete Karten (alles von Lukas am 7.12.2026 gestrichen). Fotos auf dem Server speichern: nur nach erneuter Frage.

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

**Neu in 0.9.1**

- **Wert → „Nur Preise“:** Stimmt die Zahl ungefähr mit dem Gefühl überein? Ist die Aufteilung „durch Preise / durch neue Karten“ verständlich? Hinweis: Das Preisgedächtnis gibt es erst seit 0.5.0 und nur auf dem Gerät – die Rechnung reicht also nur so weit zurück.

**Neu in 0.9.0**

1. **Foto-Scan:** Suche → Kamera-Knopf. Drei, vier Karten fotografieren (eine normale, eine Holo, eine Reverse, eine ältere ohne Set-Kürzel). Stimmt die Karte? Stimmt die vorgeschlagene Ausführung? Öffnet sich die Kamera zuverlässig, auch bei „Nächste Karte“?
2. **Foto-Scan bei schlechtem Netz** (z. B. Mobilfunk mit einem Balken): Kommt eine verständliche Meldung, und geht „Noch einmal versuchen“?
3. **Karte groß ansehen:** im Kartenblatt aufs Bild tippen. Lässt sie sich flüssig neigen, dreht ein Tipp sie um, sieht der Glanz bei Holo/Reverse gut aus? Auch einmal in Safari (nicht nur als Homebildschirm-App).
4. **Etiketten:** im Kartenblatt zwei, drei vergeben, eines über einen Vorschlag. Erscheinen sie am Rechner (Konto) und in der Tabelle?
5. **Rückgängig:** bei einer Karte mit Kaufpreis auf „−“ tippen, dann „Rückgängig“. Ist alles wieder da?
6. **Mehr:** „Frühere Stände“ im Konto und die Stände „auf diesem Gerät“ – verständlich?
7. Lädt die App nach dem Update normal (Bilder, Set-Logos)? Die Seite ist jetzt strenger abgesichert; fehlt irgendwo etwas, bitte Bescheid geben.

**Aus früheren Versionen noch offen**

- 0.8.2: Stehen Delta-Herrschaft-Karten, die es nur als Holo gibt (z. B. DLR 104, 125), nach dem Start bei „Holo“? Tabelle (CSV): Spalte „Kürzel + Nr.“.
- 0.8.0: „Als Tabelle speichern (CSV)“ → „In Dateien sichern“, in Numbers oder Excel öffnen: Spalten, Summe der Anzahl, Wert.
- Große Schrift (Einstellungen → Textgröße), Diagramm im Reiter „Wert“ mit dem Finger, Preisbasis „Ø 30 Tage“.
- Konto am Rechner anmelden (dieselbe Sammlung?), Sicherungsdatei als Homebildschirm-App speichern, langes Drücken auf das Plus, Kaufpreise → „Einsatz und Gewinn“.

## Später (nur auf Wunsch, kostet ggf. Geld oder braucht neue Dienste – vorher fragen)

- Japanische und englische Karten, bewertete Karten (PSA).
- Wunschliste und Tauschliste (für 0.6.0 geplant, von Lukas gestrichen).
- Verworfen (3.12.2026): „Was kostet der Rest des Sets?“ – bräuchte für jede fehlende Karte eine eigene Abfrage bei TCGdex. Das sind Massenabfragen an ein freies Gemeinschaftsprojekt.

## Offene Nacharbeit (Technik)

- Live-Läufe (`LIVE=1`): TCGdex antwortet zeitweise mit „503 no available server“; 503-Antworten haben keinen CORS-Kopf, daher CORS-Meldungen im Browser. Kein Fehler der App. Scheitert ein Live-Lauf, zuerst mit `curl -s -o /dev/null -w "%{http_code}" https://api.tcgdex.net/v2/de/sets/me06` nachsehen und die betroffene Prüfung einzeln wiederholen.
- Live-Lauf zur Veröffentlichung von 0.9.0 (7.12.2026): 28 von 33 im vollen Lauf grün, die übrigen fünf einzeln wiederholt grün (Ausfälle wie oben: CORS-Meldungen, Karten/Sets laden nicht; `curl` zur selben Zeit durchgehend 200). Einmal öffnete im Foto-Scan die Eingabetaste auf dem Kamera-Knopf die Kamera nicht (Schritt 11 der Prüfung); in drei Wiederholungen und in allen Läufen mit Muster-Antworten nicht wieder aufgetreten. Beobachten.
- `LIVE=1` und `LIVE_KONTO=1` legen Wegwerf-Konten an. Die Registrierung erlaubt 5 je Stunde und Herkunft und 10 je Stunde insgesamt (gezählt werden nur zugelassene); vor einem vollen Live-Lauf bei Bedarf die Tabelle `registrierungen` leeren. Nach gescheiterten Läufen nach `pruef-`Konten sehen.
- Tabellen (`kuerzel.js`, `varianten-tabelle.js`) beim nächsten neuen Set neu erzeugen. Stand 6.12.2026: alle Sets bis Delta-Herrschaft (me06) und „30 Jahre“.
- Bekannte Grenzen des Konto-Servers stehen in `supabase/README.md` („Bekannte Grenzen“).
- Abgleich: Die Etiketten-Liste einer Karte gilt als Ganzes (jüngste Änderung gewinnt). Zwei Geräte, die gleichzeitig verschiedene Etiketten an dieselbe Karte hängen, behalten nur die des späteren.

## Wünsche

- Suche nach Set-Kürzel („dlr24“) – erledigt in 0.7.1.
- Holo-Auswahl beim neuen Set – erledigt in 0.7.1.
- Reverse Holo bei DLR 001 wählbar – erledigt in 0.7.2, von selbst seit 0.7.3, mit eigenem Preis seit 0.7.4.
- Sammlung als Tabelle exportieren – erledigt in 0.8.0.
- Karten per Kamera erkennen, Holo/Reverse erkennen, 3D-Ansicht mit Rückseite, Etiketten – erledigt in 0.9.0.
- Bereinigte Wertentwicklung ohne neue Karten – erledigt in 0.9.1 („Wert“ → „Nur Preise“).
