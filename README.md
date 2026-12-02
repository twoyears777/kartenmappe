# Kartenmappe

Web-App zum Verwalten einer Pokémon-Sammelkarten-Sammlung: Karten suchen, eintragen, Set-Fortschritt und Wert sehen.
Läuft im Browser und als Homebildschirm-App auf dem Handy.

Live: https://twoyears777.github.io/kartenmappe/

- Kartendaten und Bilder: [TCGdex](https://tcgdex.dev) (frei, deutsch)
- Preise: Cardmarket-Trend in Euro (über TCGdex, täglich aktualisiert)
- Die Sammlung liegt im Browser des Geräts. Mit einem Konto (Nutzername und Passwort, unter „Mehr“) wird sie von selbst gesichert und zwischen Geräten abgeglichen; der Server ist in [supabase/README.md](supabase/README.md) beschrieben

## Wie der Wert berechnet wird

- Normal und Holo zählen mit dem Cardmarket-Trendpreis der Karte, Reverse Holo mit dem Trendpreis der Reverse-Ausführung.
- Fehlt der Trendpreis, gilt der 30-Tage-Schnitt. Gibt es bei Cardmarket noch gar keinen Preis, bleibt ein aus Arca übernommener Wert stehen, bis einer vorliegt.
- Arca rechnet anders: mit dem 30-Tage-Schnitt und bei Holo-Karten mit dem Preis der Reverse-Ausführung. Dadurch zeigt Arca für dieselbe Sammlung einen höheren Wert (Stand 2.12.2026: 130,63 € gegenüber 107,50 € hier). Der Abgleich mit den TCGplayer-Preisen bestätigt, dass die zweite Preisspalte von Cardmarket die Reverse-Ausführung meint (43 von 44 geprüften Karten).

## Entwickeln

```bash
npm start
```

```bash
npm test
```

```bash
npm run pruefen
```

`npm test` prüft die Logik, `npm run pruefen` klickt die App im Browser durch (braucht Playwright; nutzt aufgezeichnete Antworten aus `tests/muster/api`, mit `LIVE=1` die echte Kartendatenbank).

Kein Build-Schritt, keine Abhängigkeiten: reines HTML, CSS und JavaScript.
Was sich wann geändert hat steht in [CHANGELOG.md](CHANGELOG.md), der Plan fürs nächste Update in [docs/NAECHSTES-UPDATE.md](docs/NAECHSTES-UPDATE.md).

Private, nicht kommerzielle App. Keine Verbindung zu Nintendo, The Pokémon Company oder Cardmarket.
