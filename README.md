# Kartenmappe

Web-App zum Verwalten einer Pokémon-Sammelkarten-Sammlung: Karten suchen, eintragen, Set-Fortschritt und Wert sehen.
Läuft im Browser und als Homebildschirm-App auf dem Handy.

Live: https://twoyears777.github.io/kartenmappe/

- Kartendaten und Bilder: [TCGdex](https://tcgdex.dev) (frei, deutsch)
- Preise: Cardmarket in Euro (über TCGdex, täglich aktualisiert), wahlweise Trend oder 30-Tage-Schnitt
- Die Sammlung liegt im Browser des Geräts. Mit einem Konto (Nutzername und Passwort, unter „Mehr“) wird sie von selbst gesichert und zwischen Geräten abgeglichen; der Server ist in [supabase/README.md](supabase/README.md) beschrieben
- Foto-Scan (seit 0.9.0, nur mit Konto): Karte fotografieren, die App schlägt Karte und Ausführung vor, eingetragen wird erst nach Bestätigung. Das Foto geht zum Erkennen über den Konto-Server an Anthropic (KI-Modell Claude) und wird von der Kartenmappe nicht gespeichert; im Konto gemerkt wird nur, welche Ausführung vorgeschlagen und welche eingetragen wurde

## Wie der Wert berechnet wird

- Normal und Holo zählen mit dem Cardmarket-Trendpreis der Karte, Reverse Holo mit dem Trendpreis der Reverse-Ausführung.
- Unter „Wert“ → „Preisbasis“ lässt sich stattdessen der 30-Tage-Schnitt wählen (gilt auf diesem Gerät für die ganze App). Fehlt der Wert der gewählten Basis, gilt der andere.
- Wertverlauf: je Tag ein Eintrag mit beiden Werten (Trend und 30-Tage-Schnitt; Einträge vor 0.5.0 kennen nur den Trend). Der Verlauf enthält auch neu eingetragene Karten, er misst also nicht nur Preisänderungen.
- Gewinner und Verlierer: Die App merkt sich bei jedem Preisabruf die Preise der eigenen Karten (nur auf dem Gerät, IndexedDB `kartenmappe-preise`) und vergleicht mit dem vorletzten Abruf bzw. mit dem Preis von vor 30 Tagen, jeweils mit der heutigen Anzahl.
- „Wert“ → „Nur Preise“ (seit 0.9.1): bereinigte Wertentwicklung ohne den Zuwachs durch neue Karten. Je Karte zählt die Preisänderung erst ab dem Tag, an dem sie eingetragen wurde (Feld `seit`), gerechnet mit der heutigen Anzahl; entfernte Karten zählen nicht mit. Grundlage ist dasselbe Preisgedächtnis, die Rechnung beginnt also frühestens mit dem ersten Abruf auf dem Gerät. Dazu die Aufteilung der Gesamtänderung in „durch Preise“ und „durch neue, entfernte oder weitere Exemplare“.
- Einsatz und Gewinn zählen nur Exemplare mit eingetragenem Kaufpreis. Gibt es bei Cardmarket noch gar keinen Preis, bleibt ein aus Arca übernommener Wert stehen, bis einer vorliegt.
- Arca rechnet anders: mit dem 30-Tage-Schnitt und bei Holo-Karten mit dem Preis der Reverse-Ausführung. Dadurch zeigt Arca für dieselbe Sammlung einen höheren Wert (Stand 2.12.2026: 130,63 € gegenüber 107,50 € hier). Der Abgleich mit den TCGplayer-Preisen bestätigt, dass die zweite Preisspalte von Cardmarket die Reverse-Ausführung meint (43 von 44 geprüften Karten).

## Grenzen und Bedienung

- Suche: deutscher Kartenname, optional mit Nummer („Glurak 006“, „006/165“) oder Set („Paradoxrift Morpeko“), oder Set-Kürzel und Nummer wie unten links auf der Karte („DLR 024“, „dlr24“, „Furnifraß DLR 24“). Die Kürzel stehen in `js/daten/kuerzel.js` (erzeugt mit `werkzeuge/kuerzel-holen.mjs` aus dem Datenarchiv von TCGdex); Kürzel ganz neuer Sets holt die App aus dem einzelnen Set nach.
- Welche Ausführungen (Normal, Holo, Reverse) es von einer Karte gibt, sagt die Kartendatenbank. Ist das (noch) nicht bekannt, etwa ohne Verbindung, bietet das Kartenblatt alle drei an. Für Karmesin & Purpur und Mega-Entwicklung bringt die App zusätzlich eine Tabelle aus dem Datenarchiv von TCGdex mit, weil die Kartendatenbank neue Angaben manchmal erst spät ausliefert. Fehlt trotzdem eine Ausführung, die du besitzt, hilft im Kartenblatt „Andere Ausführung eintragen“. Delta-Herrschaft galt bei TCGdex (und Arca) bis 15.11.2026 als „nur Normal“: Steht dort eine Karte als Normal, die es nur als Holo gibt, bucht die App sie von selbst auf Holo um.

- Foto-Scan: „Suche“ → „Foto-Scan“. Erkannt werden Name, Set-Kürzel und Nummer; die Karte selbst sucht die App danach wie gewohnt in der Kartendatenbank. Gibt es die Karte in mehreren Ausführungen, schlägt die App eine vor (nach dem Foto und nach deinen bisherigen Scans) – bitte prüfen, Folienglanz ist auf Fotos nicht immer zu sehen. Grenzen: 200 Scans je Konto und Tag.
- Karte groß ansehen: Im Kartenblatt aufs Bild tippen. Mit dem Finger neigen, antippen dreht um. Der Glanz bei Holo und Reverse ist angedeutet, kein Abbild der echten Folie; die Rückseite ist eine eigene der Kartenmappe.
- Etiketten: eigene Schlagworte je Karte im Kartenblatt („Tausch“, „Mappe 1“), höchstens 12 je Karte. Sie wandern mit Abgleich, Sicherungsdatei und Tabelle mit.
- Versehen zurücknehmen: Nach „−“ im Kartenblatt und nach dem Entfernen einer Angabe (Kaufpreis, Notiz) erscheint kurz „Rückgängig“ – es stellt die Karte samt Angaben und Etiketten wieder her. Vor Import, Löschen und Einspielen merkt sich die App die letzten drei Stände („Mehr“ → zurückholen).
- Sicherung: Mit Konto liegt die Sammlung auf dem Konto-Server, dazu frühere Stände (die letzten sieben Tage, dazu ältere aus den letzten Wochen und Monaten, höchstens 14). Ohne Konto erinnert die App nach 30 Tagen ohne Sicherungsdatei daran, eine zu speichern, und bietet es vor jedem Ersetzen der Sammlung an. „Mehr“ zeigt, ob der Browser den Speicher der App dauerhaft behält.
- Ältere und neuere Versionen: Speichert eine neuere Version der App etwas, das eine ältere nicht kennt (seit 0.9.0 z. B. Etiketten), fasst die ältere diesen Stand nicht an und bittet ums Neuladen. So gehen auf einem Gerät, das noch nicht aktualisiert ist, keine Angaben verloren.
- Sammlung als Tabelle: „Mehr“ → „Als Tabelle speichern (CSV)“. Eine Zeile je Karte und Ausführung, Angaben zu einzelnen Exemplaren (Zustand, Kaufpreis, Notiz) in eigenen Zeilen, damit die Summe der Spalte „Anzahl“ stimmt. Etiketten stehen in jeder Zeile der Karte. Semikolon, Dezimalkomma und UTF-8 für deutsches Excel und Numbers; Preise nach der eingestellten Preisbasis, ohne Preis bleibt die Zelle leer. Die Spalte „Nummer“ wird in Excel/Numbers zur Zahl (aus „001“ wird 1, gut zum Sortieren); „Kürzel + Nr.“ („DLR 001“) bleibt Text. Die Tabelle ist keine Sicherung: Einspielen lässt sich nur die Sicherungsdatei.
- Getestet mit 3000 verschiedenen Karten (Lukas' Sammlung: rund 400). Die Sammlung wird in Blöcken zu 120 Karten gezeichnet, weitere beim Scrollen.
- Eine Karte braucht im Gerätespeicher etwa 0,5 KB; der Browser erlaubt pro Seite rund 5 MB, darin liegen die Sammlung und eine Tagessicherung. Wird es eng, opfert die App zuerst die Hilfskopien, dann die Tagessicherung; erst danach erscheint der Hinweis, dass nicht mehr gespeichert werden kann.
- Barrierefreiheit: Bedienelemente haben Namen für VoiceOver, Kontraste nach WCAG AA (hell und dunkel), auf iPhone und iPad folgt die Schrift der Einstellung „Textgröße“. `npm run pruefen` prüft das bei jedem Lauf mit.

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

`npm test` prüft die Logik, `npm run pruefen` klickt die App im Browser durch (braucht Playwright; nutzt aufgezeichnete Antworten aus `tests/muster/api`, mit `LIVE=1` die echte Kartendatenbank). `NUR=Etiketten` prüft nur passende Prüfungen, `NICHT=Konto` lässt welche aus. `LIVE_KONTO=1 NUR=Konto npm run pruefen` läuft gegen den echten Konto-Server (Wegwerf-Konten, werden gelöscht); `LIVE_KONTO=1 SCAN_FOTO=/pfad/foto.jpg NUR=Foto-Scan npm run pruefen` schickt zusätzlich ein eigenes Foto durch den echten Foto-Scan (Kartenfotos gehören nicht ins Repo).

Kein Build-Schritt, keine Abhängigkeiten: reines HTML, CSS und JavaScript.
Was sich wann geändert hat steht in [CHANGELOG.md](CHANGELOG.md), der Plan fürs nächste Update in [docs/NAECHSTES-UPDATE.md](docs/NAECHSTES-UPDATE.md).

Private, nicht kommerzielle App. Keine Verbindung zu Nintendo, The Pokémon Company oder Cardmarket.
