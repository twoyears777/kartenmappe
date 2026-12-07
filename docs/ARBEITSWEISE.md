# Arbeitsweise: Studio und Kunde

Lukas ist der Kunde, Claude das Entwicklungsstudio. Ziel: Die App wird so gut, dass sie Lukas' bisherige Karten-App (4 € im Monat) ablöst. Claude arbeitet selbstständig von Update zu Update; Lukas prüft und gibt frei.

## Der Kreislauf

Seit 2.12.2026 arbeitet Claude automatisch von Update zu Update weiter; Lukas prüft im Nachhinein.

1. **Plan.** Der Plan fürs nächste Update steht in `docs/NAECHSTES-UPDATE.md`: Ziel, Umfang, was bewusst nicht drin ist. Die Reihenfolge folgt dem Fahrplan unten; Wünsche von Lukas haben Vorrang.
2. **Bau.** Zweig `vX.Y.Z` von `main`. Logik mit Tests (`npm test`), Abläufe und Fehlerfälle mit der Browser-Prüfung (`npm run pruefen`: iPhone-Breite hell und dunkel, breit, Import, Sicherung, beschädigter Speicher, ohne Verbindung). Vor der Veröffentlichung einmal gegen die echte Kartendatenbank (`LIVE=1`). Alles muss fehlerfrei sein; dazu eine zweite, unabhängige Durchsicht des Codes.
3. **Veröffentlichung.** `version.json` hochzählen, `CHANGELOG.md` ergänzen, Zweig per Fast-Forward auf `main` (= live über GitHub Pages). Kein `--force`. Der Zweig `vX.Y.Z` bleibt als Marke der Version stehen.
4. **Zwischenbericht.** Kurz im Chat: was neu ist, was Lukas ausprobieren soll, bekannte Grenzen, Bildschirmfotos, und was als Nächstes gebaut wird.

## Wo Claude vorher fragt

- Alles, was Geld kostet oder einen neuen Dienst oder ein neues Konto braucht.
- Alles, wodurch neue Arten von Daten das Gerät verlassen. Das Supabase-Projekt „manna“ (Manna, Idle Church) wird von der Kartenmappe aus nicht angefasst.
- Änderungen am Speicherformat, die alte Sicherungen unlesbar machen würden (grundsätzlich vermeiden; `ergaenzen()` hält alte Stände lesbar).

## Rückmeldungen von Lukas

- Fehler: sofort beheben (`0.X.Y`).
- Wünsche: kommen in `docs/NAECHSTES-UPDATE.md` unter „Wünsche“ und werden im nächsten Plan eingeordnet.

## Fahrplan (Vorschlag Claude, wird pro Update neu bestätigt)

Vorrang laut Lukas (2.12.2026): erst stabil und sicher, dann neue Funktionen.

| Version | Thema |
|---|---|
| 0.1.0 | Grundgerüst: suchen, eintragen, Sets, Wert (erledigt) |
| 0.2.0 | Sammlung aus Arca übernehmen, Daten absichern (erledigt) |
| 0.3.0 | Konto: Sammlung automatisch sichern und zwischen Geräten abgleichen (erledigt) |
| 0.4.0 | Schneller eintragen und besser finden (erledigt) |
| 0.5.0 | Wertentwicklung: Diagramme, Gewinner und Verlierer, Einsatz und Gewinn, Preisbasis, Schutz bei Störungen der Kartendatenbank (erledigt) |
| 0.6.0 | ~~Wunschliste und Tauschliste~~ – gestrichen (Lukas, 2.12.2026: nicht nötig) |
| 0.7.0 | Feinschliff und Abnahme: echte Sammlungsgröße, Tempo, Barrierefreiheit, Abnahme-Durchsicht (erledigt) – die App gilt als fertig |
| 0.7.x | Pflege: Lauf gegen die echte Kartendatenbank (erledigt in 0.7.4), Rückmeldungen von Lukas |
| 0.8.0 | Sammlung als Tabelle (CSV) (erledigt) |
| 0.8.x | Pflege: Rückmeldungen von Lukas, Tabellen bei neuen Sets |
| 0.9.0 | Großes Update: Foto-Scan mit Claude inkl. Holo/Reverse-Erkennung, 3D-Ansicht der Karte, Etiketten, Pflege; dazu Prüfung auf Stabilität, Sicherheit und Datenverlust (Auswahl Lukas 7.12.2026) (erledigt) |
| 0.9.x | Pflege: Rückmeldungen von Lukas zum Foto-Scan, Trefferquote der Ausführung, offene Entscheidungen zum Konto-Server (siehe Plan) |
| später | japanische und englische Karten |
