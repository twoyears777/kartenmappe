# Nächstes Update: 0.7.0 – Feinschliff und Abnahme

Status: **in Arbeit** (Zweig `v0.7.0`). 0.6.0 (Wunschliste, Tauschliste) hat Lukas am 2.12.2026 gestrichen.

## Ziel

Die App gilt nach 0.7.0 als fertig: stabil mit der echten Sammlung, schnell, auch mit VoiceOver und großer Schrift bedienbar.

## Umfang

1. **Tempo und Speicher mit echter Sammlungsgröße:** Lukas' Arca-Export hat 397 verschiedene Karten. Gemessen wird mit 400 und mit 3000 Karten (Sammlung, Wert, Sets, Filtern, Plus, Speichern). Was langsam ist, wird schneller. Die Grenze des Gerätespeichers wird ermittelt und abgesichert.
2. **Barrierefreiheit:** jedes Bedienelement hat einen Namen (VoiceOver), Bilder einen Text, Kontraste reichen hell und dunkel, Tippflächen sind groß genug, große Schrift sprengt nichts, Fokus ist sichtbar, weniger Bewegung wird beachtet. Dazu eine dauerhafte Browser-Prüfung.
3. **Lukas' offene iPhone-Punkte**, soweit sie sich nachstellen lassen: Diagramm wischen und dabei scrollen, langes Drücken auf das Plus, Sicherungsdatei.
4. **Abnahme:** unabhängige Durchsicht des ganzen Codes, alle Mängel beheben.

## Bewusst nicht in 0.7.0

- Karten per Kamera erkennen, japanische und englische Karten, bewertete Karten (siehe Fahrplan „später“).

## Offene Punkte, die Lukas auf dem iPhone ausprobieren sollte

(aus 0.4.0/0.5.0, werden mit dem Bericht zu 0.7.0 neu zusammengestellt)

## Noch zu erledigen

- Lauf gegen die echte Kartendatenbank (`LIVE=1 npm run pruefen`), sobald TCGdex wieder erreichbar ist (Zertifikat von `api.tcgdex.net` am 2.12.2026 abends weiter abgelaufen).

## Wünsche

(noch keine)
