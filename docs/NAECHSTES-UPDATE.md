# Nächstes Update: 0.5.0 – Wertentwicklung

Status: **als Nächstes dran** (Plan: Vorschlag Claude, Reihenfolge laut Fahrplan)

## Ziel

Sehen, wie sich der Wert der Sammlung und einzelner Karten entwickelt, und was die Sammlung gekostet hat.

## Umfang

1. **Wertverlauf als richtiges Diagramm** mit Zeitraum-Auswahl (30 Tage, 90 Tage, 1 Jahr, alles) und ablesbaren Werten.
2. **Gewinner und Verlierer:** Karten mit der größten Wertänderung seit dem letzten Preisabruf und über 30 Tage. Dafür merkt sich die App je Karte frühere Preise.
3. **Wertvollste Karten** und **Wert je Set** als Übersicht.
4. **Einsatz und Gewinn:** Summe der eingetragenen Kaufpreise gegenüber dem heutigen Wert, soweit Kaufpreise eingetragen sind.
5. **Preisbasis wählbar:** Cardmarket-Trend (bisher) oder 30-Tage-Schnitt.
6. **Sicherung des eigenen Kartenbestands gegen Ausfälle der Kartendatenbank:** Preise und Bilder der eigenen Karten bleiben auch bei längerer Störung von TCGdex nutzbar; die App zeigt, wie alt die Preise sind.

## Bewusst nicht in 0.5.0

- Karten per Kamera erkennen.
- Wunschliste.

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

1. Arca-Export übernehmen: „Mehr“ → „CSV-Datei auswählen“ (die Datei liegt in deinem Drive: `arca_collection_export_20261202_1258.csv`).
2. Konto anlegen, dann am Rechner anmelden: erscheint dieselbe Sammlung?
3. „Sicherungsdatei speichern“ als Homebildschirm-App: öffnet sich „Teilen“ und klappt „In Dateien sichern“?
4. Bietet das iPhone an, das Passwort zu speichern?
5. Langes Drücken auf das Plus: öffnet sich die Auswahl der Ausführung, ohne dass die Seite scrollt oder ein Browser-Menü erscheint?

## Noch zu erledigen aus 0.4.0

- Lauf gegen die echte Kartendatenbank (`LIVE=1 npm run pruefen`), sobald TCGdex wieder erreichbar ist.

## Wünsche

(noch keine)
