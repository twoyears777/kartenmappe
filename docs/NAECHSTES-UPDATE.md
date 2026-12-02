# Nächstes Update: 0.7.1 – Pflege

Status: **wartet** (auf TCGdex und auf Rückmeldungen von Lukas). 0.7.0 ist veröffentlicht, die App gilt laut Fahrplan als fertig.

## Umfang

1. **Lauf gegen die echte Kartendatenbank** (`LIVE=1 npm run pruefen`, dazu `ARCA_DATEI=… LIVE=1 npm run pruefen` mit Lukas' Export aus dem Drive, nur lokal), sobald das Zertifikat von `api.tcgdex.net` erneuert ist (am 2.12.2026 abends noch abgelaufen). Auffälligkeiten beheben.
2. Fehler und Wünsche aus Lukas' Rückmeldungen.

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

1. **Große Schrift:** Einstellungen → Anzeige & Helligkeit → Textgröße größer stellen, App neu öffnen. Wächst die Schrift mit, und passt alles?
2. **Diagramm** im Reiter „Wert“: mit dem Finger entlangziehen (Werte ablesen) und auf dem Diagramm senkrecht wischen (Seite scrollt). In der Browser-Prüfung klappt beides.
3. **Preisbasis „Ø 30 Tage“:** näher an Arca? (Arca rechnet zusätzlich Holo-Karten mit dem Reverse-Preis, siehe README; ganz gleich wird es nicht.)
4. Aus 0.4.0/0.5.0 noch offen: Arca-Export übernehmen („Mehr“ → „CSV-Datei auswählen“), Konto anlegen und am Rechner anmelden (dieselbe Sammlung?), „Sicherungsdatei speichern“ als Homebildschirm-App („In Dateien sichern“?), langes Drücken auf das Plus, Kaufpreise eintragen → „Einsatz und Gewinn“.
5. Hinweis: Solange TCGdex gestört ist, kann die App keine neuen Preise und Bilder holen. Das ist kein Fehler der App.

## Später (nur auf Wunsch, kostet ggf. Geld oder braucht neue Dienste – vorher fragen)

- Karten per Kamera erkennen, japanische und englische Karten, bewertete Karten (PSA).
- Wunschliste und Tauschliste (für 0.6.0 geplant, von Lukas gestrichen).

## Wünsche

(noch keine)
