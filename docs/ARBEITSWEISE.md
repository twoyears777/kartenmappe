# Arbeitsweise: Studio und Kunde

Lukas ist der Kunde, Claude das Entwicklungsstudio. Ziel: Die App wird so gut, dass sie Lukas' bisherige Karten-App (4 € im Monat) ablöst. Claude arbeitet selbstständig von Update zu Update; Lukas prüft und gibt frei.

## Der Kreislauf

1. **Plan.** Claude schreibt den Plan fürs nächste Update in `docs/NAECHSTES-UPDATE.md`: Ziel, Umfang, was bewusst nicht drin ist, offene Fragen mit Vorschlag.
2. **Freigabe.** Lukas liest den Plan und schreibt „Go“ (gern mit Änderungen). Ohne Go wird kein neues Update gebaut.
3. **Bau.** Zweig `vX.Y.Z` von `main`. Logik mit Tests (`npm test`), sichtbare Änderungen mit dem Browser-Durchlauf (`npm run ansehen`, iPhone-Breite hell und dunkel sowie breit, mit echten Kartendaten). Beides muss fehlerfrei sein.
4. **Veröffentlichung.** `version.json` hochzählen, `CHANGELOG.md` ergänzen, Zweig per Fast-Forward auf `main` (= live über GitHub Pages). Kein `--force`. Der Zweig `vX.Y.Z` bleibt als Marke der Version stehen.
5. **Zwischenbericht.** Kurz im Chat: was neu ist, was Lukas ausprobieren soll, bekannte Grenzen, Bildschirmfotos. Im selben Bericht steht der Plan fürs nächste Update zur Freigabe (zurück zu Schritt 1).

## Was ohne Freigabe geht

- Fehlerbehebungen an bereits freigegebenen Funktionen (`0.X.Y`), mit Eintrag im Changelog.
- Aufräumen, Tests, Doku.

## Was immer eine Freigabe braucht

- Neue Funktionen und alles, was sichtbar anders funktioniert als bisher.
- Alles, was Geld kostet, ein Konto braucht oder Daten das Gerät verlassen lässt (z. B. Abgleich über einen Server).
- Änderungen am Speicherformat, die alte Sicherungen unlesbar machen würden (grundsätzlich vermeiden; `ergaenzen()` hält alte Stände lesbar).

## Rückmeldungen von Lukas

- Fehler: sofort beheben (`0.X.Y`).
- Wünsche: kommen in `docs/NAECHSTES-UPDATE.md` unter „Wünsche“ und werden im nächsten Plan eingeordnet.

## Fahrplan (Vorschlag Claude, wird pro Update neu bestätigt)

| Version | Thema |
|---|---|
| 0.1.0 | Grundgerüst: suchen, eintragen, Sets, Wert (erledigt) |
| 0.2.0 | Schneller eintragen und besser finden |
| 0.3.0 | Sammlung auf mehreren Geräten, automatische Sicherung |
| 0.4.0 | Wertentwicklung: Diagramme, Gewinner und Verlierer, Kaufpreise |
| später | Wunschliste, Karten per Kamera erkennen, japanische und englische Karten, bewertete Karten (PSA) |
