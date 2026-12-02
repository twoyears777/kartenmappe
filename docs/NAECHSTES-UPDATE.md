# Nächstes Update: 0.6.0 – Wunschliste und Tauschen

Status: **als Nächstes dran** (Plan: Vorschlag Claude, Reihenfolge laut Fahrplan)

## Ziel

Festhalten, welche Karten noch fehlen oder gesucht werden, und doppelte Karten zum Tauschen anbieten können.

## Umfang

1. **Wunschliste:** Karten aus Suche, Set und Kartenblatt merken (Herz statt Plus), mit Wunsch-Ausführung und optionalem Höchstpreis.
2. **Fehlende Karten eines Sets** mit einem Tipp auf die Wunschliste setzen (z. B. „alle fehlenden aus 151“), ohne Einzelaufwand.
3. **Wunschliste als Ansicht:** Gesamtpreis der Wunschliste, sortiert nach Preis oder Set, Hinweis, wenn eine Karte unter den Höchstpreis fällt (in der App, kein Push).
4. **Tauschliste:** Doppelte Exemplare als Liste, als Text teilbar (z. B. für Messenger), wahlweise mit Preisen.
5. Gekaufte Wunschkarte: beim Eintragen in die Sammlung von der Wunschliste nehmen.

## Frage an Lukas vor dem Bau

- Die Wunschliste würde wie die Sammlung im Konto gesichert und zwischen den Geräten abgeglichen. Das wäre eine neue Art von Daten, die das Gerät verlässt. Einverstanden? Ohne Zustimmung bleibt die Wunschliste nur auf dem Gerät.

## Bewusst nicht in 0.6.0

- Karten per Kamera erkennen (bräuchte wahrscheinlich einen Bilderkennungsdienst, also Kosten oder einen neuen Dienst: vorher fragen).
- Japanische und englische Karten, bewertete Karten (PSA).

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

1. Neuer Reiter „Wert“: Diagramm antippen und mit dem Finger entlangziehen. Lässt sich die Seite dabei noch normal nach oben und unten scrollen?
2. „Wert“ → „Preisbasis“ auf „Ø 30 Tage“ stellen: Passt der Wert jetzt besser zu Arca?
3. Bei ein paar Karten im Kartenblatt einen Kaufpreis eintragen, dann „Einsatz und Gewinn“ ansehen.
4. Ab morgen (zweiter Preisabruf): Erscheinen unter „Gewinner und Verlierer“ Karten?
5. Aus 0.4.0 noch offen: Arca-Export übernehmen („Mehr“ → „CSV-Datei auswählen“; Datei `arca_collection_export_20261202_1258.csv` in deinem Drive), Konto anlegen und am Rechner anmelden (dieselbe Sammlung?), „Sicherungsdatei speichern“ als Homebildschirm-App („In Dateien sichern“?), Passwort speichern, langes Drücken auf das Plus.

## Noch zu erledigen

- Lauf gegen die echte Kartendatenbank (`LIVE=1 npm run pruefen`), sobald TCGdex wieder erreichbar ist (Zertifikat von `api.tcgdex.net` war am 2.12.2026 auch bei der Veröffentlichung von 0.5.0 noch abgelaufen). Auffälligkeiten als 0.5.1 beheben.
- Mit echter Sammlung (Arca-Export, `ARCA_DATEI=… LIVE=1 npm run pruefen`) prüfen, wie schnell die Ansicht „Wert“ und das Speichern bei vielen Karten sind.

## Wünsche

(noch keine)
