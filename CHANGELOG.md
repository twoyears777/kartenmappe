# Änderungen

Neueste Version oben. Versionen: `0.X.0` = geplantes Update, `0.X.Y` = Fehlerbehebung dazwischen.

## 0.9.1 – 7. Dezember 2026 – Wertentwicklung nur durch Preise

- **Neu (Wunsch Lukas): „Nur Preise“ unter „Wert“.** Zeigt, wie sich der Wert der Karten verändert hat, die du schon hattest – ohne den Zuwachs durch neu eingetragene Karten. Eine neue Karte zählt erst ab dem Tag, an dem du sie eingetragen hast; gerechnet wird mit deiner heutigen Anzahl, entfernte Karten zählen nicht mit. Mit Diagramm (beginnt bei 0 €), Prozent und Werten als Tabelle; die Wahl bleibt gespeichert.
- **Neu: Aufteilung der Gesamtänderung.** „Gesamtwert seit …: +X €, davon +Y € durch Preise und +Z € durch neue, entfernte oder weitere Exemplare“ – unter „Nur Preise“ immer, unter „Gesamtwert“, wenn die Preise für den ganzen Zeitraum bekannt sind.
- Grenze: Die Rechnung stützt sich auf die Preise, die sich dieses Gerät seit 0.5.0 bei jedem Abruf merkt. Sie beginnt also frühestens am ersten gemerkten Tag (die App sagt dann, seit wann) und ist auf einem neuen Gerät zunächst leer.

**Unter der Haube**

- `preisentwicklung()` und `aufteilung()` in `js/logik/wertentwicklung.js` mit 4 neuen Tests (neue Karten, Zeitraum, fehlende Zeit, späterer erster Preis, Folienpreis, Preisbasis); Browser-Prüfung „Wert: nur Preise“ (hell und dunkel). Kein neues Speicherformat.

## 0.9.0 – 7. Dezember 2026 – Foto-Scan, Karte in 3D, Etiketten, mehr Schutz vor Datenverlust

- **Neu: Foto-Scan** (nur mit Konto). In der Suche auf die Kamera tippen, Karte fotografieren: Die App liest Name, Set-Kürzel und Nummer ab, sucht die Karte in der Kartendatenbank und zeigt sie zum Bestätigen. Bei Unsicherheit stehen bis zu sechs Karten zur Auswahl. Eingetragen wird erst nach „Eintragen“; danach lässt es sich zurücknehmen. Das Foto geht zum Erkennen über den Konto-Server an Anthropic (KI-Modell Claude) und wird von der Kartenmappe nicht gespeichert – der Hinweis dazu steht vor dem ersten Scan. Höchstens 200 Scans je Konto und Tag.
- **Neu: Ausführung vorschlagen.** Gibt es eine Karte als Normal, Holo oder Reverse, schlägt der Scan eine vor: nach deinen bisherigen Scans, sonst nach dem Folienglanz auf dem Foto, sonst die übliche – mit dem Hinweis, woher der Vorschlag kommt. Was du am Ende einträgst, merkt sich das Konto (nur Text, kein Foto); unter „Mehr“ steht, wie oft der Vorschlag gleich stimmte.
- **Neu: Karte groß ansehen.** Im Kartenblatt aufs Bild tippen: mit dem Finger neigen, antippen dreht um. Lichtreflex und angedeuteter Folienglanz je Ausführung, eigene Rückseite der Kartenmappe. „Bewegung reduzieren“ wird beachtet.
- **Neu: Etiketten.** Eigene Schlagworte je Karte im Kartenblatt („Tausch“, „Mappe 1“), mit Vorschlägen aus den bisher vergebenen, höchstens 12 je Karte. Sie wandern mit Abgleich, Sicherungsdatei und Tabelle (neue Spalte „Etiketten“) mit.
- **Neu: Rückgängig.** Nach „−“ und nach dem Entfernen einer Angabe erscheint kurz „Rückgängig“. Vorher nahm ein Tipp auf „−“ Kaufpreis, Notiz und beim letzten Exemplar auch die Etiketten endgültig mit.
- **Neu: Mehr Stände zum Zurückholen.** Auf dem Gerät drei Vorher-Stände statt einem (vor Import, Löschen, Einspielen), dazu der Stand vom Tagesbeginn; Zurückholen lässt sich selbst zurücknehmen. Im Konto zusätzlich zu den letzten sieben Tagen ältere Stände aus den letzten Wochen und Monaten (höchstens 14).
- **Neu: Erinnerung ohne Konto.** Nach 30 Tagen ohne Sicherungsdatei ein Hinweis (mit „Später“ für eine Woche Ruhe); vor dem Ersetzen der Sammlung bietet die App an, erst eine Sicherung zu speichern. „Mehr“ zeigt, wenn der Browser nicht zusagt, die Daten dauerhaft zu behalten.
- **Schutz: ältere und neuere Version.** Speichert eine neuere Version etwas, das eine ältere nicht kennt (jetzt die Etiketten), fasst die ältere diesen Stand nicht an und bittet ums Neuladen. Der Konto-Server lehnt den Rückschritt auf ein älteres Format ab. So löscht ein Gerät mit 0.8.2 keine Etiketten im Konto.
- **Sicherheit:** Die Seite lädt Skripte und Stile nur noch aus eigenen Dateien, Bilder und Abrufe nur von TCGdex und vom Konto-Server (Content-Security-Policy). Zahlen aus der Kartendatenbank werden als Zahlen behandelt, Sicherungsdateien strenger geprüft (Größe, Kennungen, Felder), die Tabelle entschärft weitere Formelzeichen.
- **Konto-Server:** höchstens 10 Konten (vorher 50), gezählt werden nur zugelassene Registrierungen; Rechte an den Tabellen enger gefasst. Der Foto-Scan liest Anfragen nur bis zur erlaubten Größe, kürzt Freitext in der Antwort und unterscheidet „Guthaben aufgebraucht“ von „überlastet“.
- **Behoben (Abgleich):** Ein neues Etikett überstimmt keine Mengenänderung eines anderen Geräts mehr. Nach „entfernt und neu eingetragen“ kommen alte Etiketten nicht zurück. Zerschnittene Emojis in Notizen blockieren den Abgleich nicht mehr. Zwei Fenster mit verschiedenen Versionen im selben Browser führen ihre Stände zusammen.
- **Behoben (Bedienung):** Ein Doppeltipp im Foto-Scan oder auf ein Etikett trifft nicht mehr den Knopf, der danach an dieselbe Stelle rückt. Antwortet die Kartendatenbank zäh, wartet der Scan höchstens 18 Sekunden und zeigt solange schon, was abgelesen wurde. Liefert die Erkennung einmal nichts Brauchbares, gibt es „Noch einmal versuchen“ mit demselben Foto. Die 3D-Karte bleibt nicht mehr hängen, wenn der Browser ein Loslassen verschluckt.
- **Schonender:** Beim Nachladen nach großen Importen legt die App zwischen den Abrufen kurze Pausen ein (TCGdex ist ein freies Gemeinschaftsprojekt).

**Unter der Haube**

- Speicherformat 3 (`etiketten`, `etikettenZeit`); ältere Stände und Sicherungen bleiben lesbar (`ergaenzen()`).
- Edge-Funktion `karte-erkennen` (Modell `claude-haiku-5-5`, strukturierte Ausgabe; Schlüssel nur als Secret), Migrationen `scan_zaehler`, `scan_erfahrungen`, `format_schutz`, `haertung_korrektur`, `grenzen_und_wochenstaende`.
- Neue Logik mit Tests: `js/logik/scan.js`, `js/logik/karte3d.js`, `karteWiederherstellen`, `sicherungFaellig`; 230 Logik-Tests, 37 Browser-Prüfungen (neu: Foto-Scan, 3D-Ansicht, Etiketten, Sicherheit, „Konto: Etiketten und andere Versionen“; Doppeltipp je mit Gegenprobe).
- Drei unabhängige Durchsichten (Sicherheit, Datenverlust, Bedienung/Fehlerfälle) vor der Veröffentlichung; Befunde behoben oder in `supabase/README.md` („Bekannte Grenzen“) und `docs/NAECHSTES-UPDATE.md` festgehalten.
- CI: feste Playwright-Version, nur Leserechte. Zeitlimits für den Versionsabruf und das Sichern der Kartenbilder.
- Bekannt: Die Registrierung ist offen (jeder kann eines der 10 Konten anlegen) und es gibt keine Schreibrate je Konto; siehe Plan fürs nächste Update.

## 0.8.2 – 6. Dezember 2026 – Pflege

- **Verbessert:** Delta-Herrschaft-Karten, die noch bei „Normal“ stehen, obwohl es sie nur als Holo gibt (Altlast aus der Zeit, als TCGdex das Set als „nur Normal“ führte), werden jetzt schon beim Start umgebucht – nicht erst beim Öffnen der Karte oder bei „Preise aktualisieren“. Abgefragt werden nur diese Karten (laut mitgelieferter Tabelle ohne Normal), je zwei gleichzeitig. Ohne Verbindung bleibt alles, wie es ist, und es wird beim nächsten Mal nachgeholt. Kennt die Kartendatenbank die Karte doch als Normal (oder gar nicht), bleibt sie, wie sie ist, und wird danach nicht bei jedem Start erneut abgefragt.
- **Verbessert:** Tabelle (CSV) hat die neue Spalte „Kürzel + Nr.“ („DLR 001“). Excel und Numbers machen aus „001“ in der Spalte „Nummer“ die Zahl 1; die neue Spalte bleibt Text mit führenden Nullen, wie unten links auf der Karte.
- **Behoben:** Bei Sets, die neuer sind als die eingebaute Kürzel-Tabelle (gerade keins, aber beim nächsten neuen Set), zeigte der Reiter „Sets“ das Kürzel erst, nachdem einmal die Suche geöffnet war. Ohne Verbindung wurde bis zum nächsten App-Start nicht erneut versucht.

**Unter der Haube**

- `veralteteNormale()` in `js/logik/sammlung.js` (mit Test), Nachladen in `js/zustand.js` (`altlastNachladen`, Teil von `vervollstaendigen`).
- `kuerzelNachladen()` in `js/daten/api.js`: gleichzeitige Aufrufe teilen sich einen Lauf; erledigt erst nach einer Antwort der Kartendatenbank.
- Neue Browser-Prüfungen „Delta-Herrschaft beim Start“ und „Kürzel neuer Sets“ (je mit Gegenprobe: ohne die Änderung schlagen sie fehl).
- Zweite Durchsicht des Updates fand zwei Fehler, beide vor der Veröffentlichung behoben (wiederholte Abfragen bei jedem Start; neu eingetragene Karten wurden während des Nachladens nicht vervollständigt).
- Gefunden durch eine unabhängige Durchsicht von 0.8.0/0.8.1; dabei ohne Befund: Summen, Escaping, Formel-Schutz, BOM und Dezimalkomma der Tabelle.

## 0.8.1 – 4. Dezember 2026 – Set-Liste ohne leere Rahmen

- **Behoben:** In der Set-Liste stand bei manchen Sets (Delta-Herrschaft, SVP- und MEP-Promos, „30 Jahre“, Mega-Entwicklung Energie u. a.) statt eines Logos ein leerer Rahmen, der wie ein kaputtes Bild aussah. Die Kartendatenbank hat für diese Sets weder Logo noch Symbol (auch nicht auf Englisch). Dort steht jetzt das Set-Kürzel wie unten links auf der Karte („DLR“, „SVP“, „30C“), ebenso wenn ein Logo oder Symbol nicht lädt (z. B. XY-Promos).

**Unter der Haube**

- `setAbzeichen()` in `js/logik/suche.js` (mit Test) entscheidet Logo → Symbol → Kürzel; ohne Kürzel die gekürzte Set-Kennung. Das Kürzel wird per `textContent` eingesetzt, nicht als HTML.
- Browser-Prüfung „Sammlung“ prüft Delta-Herrschaft und SVP mit Kürzel, ein vorhandenes Logo als Bild und ein nicht ladendes Logo (151 → „MEW“).

## 0.8.0 – 3. Dezember 2026 – Sammlung als Tabelle

- **Neu: „Als Tabelle speichern (CSV)“** unter „Mehr“. Die Datei öffnet sich in Excel, Numbers oder Google Sheets, z. B. für die Hausratversicherung oder als zweiter Stand außerhalb der App. Spalten: Name, Set, Kürzel, Nummer, Ausführung, Anzahl, Seltenheit, Stückpreis, Wert, Zustand, Kaufpreis, Kaufdatum, Erwerb, Notiz, eingetragen am, TCGdex-ID.
- Eine Zeile je Karte und Ausführung. Gibt es Angaben zu einzelnen Exemplaren, bekommt jedes davon eine eigene Zeile. So ergibt die Summe der Spalte „Anzahl“ immer die Zahl der Karten, und jeder Kaufpreis steht beim richtigen Exemplar. Sortiert nach Set und Nummer.
- Für deutsche Tabellenprogramme: Semikolon als Trenner, Komma als Dezimalzeichen, Umlaute richtig (UTF-8 mit BOM). Preise ohne „€“, damit sich mit ihnen rechnen lässt. Unbekannte Preise bleiben leer statt 0. Die Preise folgen der eingestellten Preisbasis (Trend oder Ø 30 Tage).
- Auf dem iPhone als Homebildschirm-App öffnet sich „Teilen“ (→ „In Dateien sichern“), wie bei der Sicherungsdatei. Die Datei entsteht auf dem Gerät; nichts geht an einen Server.
- Die Tabelle ist keine Sicherung (sie lässt sich nicht einspielen) und zählt deshalb nicht für „Zuletzt als Datei exportiert“.
- Bekannte Grenzen des Formats: Excel macht aus der Nummer „001“ eine 1 (ohne Formel nicht zu verhindern; die TCGdex-ID in der letzten Spalte bleibt eindeutig). Das Dezimalkomma verstehen Numbers und Google Sheets nur mit deutscher Ländereinstellung. Geschützte Texte zeigt Excel mit dem Apostroph davor.
- Dateinamen der Sicherung und der Tabelle tragen jetzt das Datum nach Ortszeit (vorher nach Mitternacht noch den Vortag).

**Unter der Haube**

- `js/logik/tabelle.js` mit `tests/tabelle.test.mjs`: Format, Sonderzeichen, Summen gegen den Gesamtwert der App, Rücklesen mit dem eigenen CSV-Leser, alte und beschädigte Stände.
- Schutz vor Formeln: Texte, die mit `=`, `+`, `-` oder `@` beginnen (z. B. eine aus Arca übernommene Notiz), bekommen ein Apostroph davor, damit das Tabellenprogramm sie nicht ausführt.
- Speichern über „Teilen“ oder Download ist jetzt eine gemeinsame Funktion für Sicherung und Tabelle.
- Neue Browser-Prüfungen „Tabelle“ und „Tabelle dunkel“: Inhalt der heruntergeladenen Datei, Preisbasis, der Weg über „Teilen“ (nachgestellt) für Tabelle und Sicherung, Abbrechen.
- Unabhängige Durchsicht: nichts Ernstes. Behoben: Formel-Schutz auch bei Leerzeichen oder Zeilenumbruch vor dem „=“, Datum im Dateinamen, Prüfung für „Sicherung teilen abgebrochen“. Geprüft wurde auch mit 20.000 zufälligen Sammlungen: Die Summe der Spalte „Anzahl“ stimmt immer.

## 0.7.4 – 3. Dezember 2026 – Pflege nach dem Lauf gegen die echte Kartendatenbank

TCGdex antwortet wieder. Damit lief zum ersten Mal seit 0.7.0 die Prüfung gegen die echte Kartendatenbank.

- **Behoben: Delta-Herrschaft-Karten, die es nur als Holo gibt, standen als „Normal“ in der Sammlung.** Ursache: TCGdex meldete Delta-Herrschaft bis 15.11.2026 als „nur Normal“, auch die Holo-, ex- und Illustrationskarten, und Arca hat dieselben Angaben. In Lukas' Arca-Export betrifft das 11 Karten (z. B. DLR 011, 104, 125). Jetzt gilt für Delta-Herrschaft: Kennen weder die Kartendatenbank noch das Datenarchiv von TCGdex ein Normal, bucht die App die Exemplare auf die richtige Ausführung um (Holo), samt Angaben wie Zustand, Kaufpreis und Notiz. Das geschieht beim Öffnen der Karte oder bei „Preise aktualisieren“ und kommt über das Konto auch auf den anderen Geräten an. Der Wert ändert sich nicht (Cardmarket führt für diese Karten einen einzigen Preis). Holo und Reverse werden nie umgebucht, andere Sets nie angefasst, und „Andere Ausführung eintragen“ bietet bei diesen Karten kein Normal mehr an. Live geprüft mit Maskeregen (DLR 104) und Mega-Tectass-ex (DLR 011).
- **DLR 001 (Skaraborn):** TCGdex liefert jetzt selbst Reverse Holo und einen eigenen Reverse-Preis (0,05 €). Gespeicherte Karten erneuern sich von selbst; „wie Normal“ steht dort nicht mehr.
- **Behoben: Suche „025/165“ fand auch Karten aus Sets mit anderer Kartenzahl.** Auf der Karte steht die offizielle Zahl ohne Geheimkarten. TURBOstart hat 162 offizielle Karten (165 mit Geheimkarten) und erschien trotzdem. Jetzt zählt nur die offizielle Zahl.
- **Langes Drücken auf „+“:** Das Menü zeigt sofort die Ausführungen aus der mitgelieferten Tabelle (z. B. bei Bisasam aus 151 nur Normal und Reverse). Vorher stand dort kurz „Normal, Holo, Reverse“, bis die Kartendatenbank antwortete; bei langsamem Netz ließ sich so eine Ausführung wählen, die es nicht gibt.
- **Set-Übersicht:** „30 Jahre“ und „30 Jahre: Klassische Sammlung“ (Sept. 2026) stehen jetzt unter Mega-Entwicklung statt unter „Weitere“. Die McDonald’s-Kollektionen haben eine eigene Gruppe.

**Unter der Haube**

- Lauf gegen die echte Kartendatenbank (`LIVE=1`): alle 23 Prüfungen bestanden, die 2 Konto-Prüfungen gegen den echten Konto-Server ebenfalls (keine Prüfkonten übrig). Drei Prüfungen waren nur in sich falsch und sind angepasst: eine erfundene Karte gab es live wirklich, der Treffer aus Expedition (ebenfalls 165 Karten) ist richtig, und die Prüfung des echten Arca-Exports kannte das schrittweise Zeichnen der Liste noch nicht.
- Lukas' echter Arca-Export (aus dem Drive, nur lokal, nicht im Repo): 399 Karten, 397 verschiedene, alle mit Bild und echtem Preis, 114,47 €.
- Aufgezeichnete Antworten der Kartendatenbank erneuert (`tests/muster/api`, neu: Set Expedition).
- TCGdex antwortet zeitweise mit „503 no available server“ ohne CORS-Freigabe. Der Browser meldet das als fehlende Verbindung; die App versucht es dreimal und nimmt sonst den Cache. Kein Fehler der App.
- Geklärt (offene Nacharbeit): Karten, die die Kartendatenbank nicht kennt, merken sich ihre eingetragenen Ausführungen als „verfügbar“, damit nicht endlos nachgefragt wird. Das bleibt so; seit 0.7.2 lässt sich trotzdem jede Ausführung wählen.
- Die Prüfung „Große Sammlung“ (3000 erfundene Karten) schickt auch im Live-Lauf keine Bild- und Kartenabrufe mehr an TCGdex. Vorher konnten beim Scrollen tausende Anfragen an das freie Gemeinschaftsprojekt gehen.
- `NICHT=Konto npm run pruefen` lässt Prüfungen aus (z. B. wenn die Grenze für neue Konten erreicht ist).
- Neue Tests: Umbuchen (auch gegen Fehlbuchungen, die Grenze von 999 Exemplaren und beim Abgleich zweier Geräte), Suche nach offizieller Kartenzahl, Serien. Browser-Prüfung „Veraltete Ausführungen“ spielt Maskeregen mit dem Stand nach, den 0.7.3 hinterlassen hat.
- Unabhängige Durchsicht: 1 ernster Mangel behoben (die erste Fassung der Umbuchung hätte bei Lukas' Sammlung nicht gegriffen, weil 0.7.3 die alten Angaben schon überschrieben hat), 1 mittlerer (eine allgemeine Regel hätte bei lückenhaften Antworten der Kartendatenbank bewusst gewähltes Normal umbuchen können; jetzt nur Delta-Herrschaft) und 2 kleine (Grenze von 999, Prüfung „Große Sammlung“).

## 0.7.3 – 3. Dezember 2026 – Ausführungen aus dem Datenarchiv

Wunsch von Lukas (Fall DLR 001).

- **Reverse Holo steht jetzt von selbst da,** wo es die Karte so gibt, auch wenn die Kartendatenbank nur „Normal“ meldet. Ursache: Die laufende Kartendatenbank von TCGdex liefert für Delta-Herrschaft noch die alten Angaben aus (DLR 001: nur Normal). Im öffentlichen Datenarchiv von TCGdex stehen die richtigen Angaben seit dem 15.11.2026. Die App bringt diese jetzt als feste Tabelle mit, für alle 5.144 Karten aus Karmesin & Purpur und Mega-Entwicklung (Stand 24.11.2026). Kein neuer Dienst, keine zusätzlichen Abfragen, klappt auch ohne Verbindung.
- Schnelles „+“ ohne Verbindung trägt ex- und Illustrationskarten gleich als „Holo“ ein. Das Menü beim langen Drücken zeigt ohne Verbindung die passenden Ausführungen.
- **Reverse-Preis:** Hat Cardmarket (über TCGdex) keinen eigenen Reverse-Preis, rechnet die App wie bisher mit dem normalen Preis und schreibt jetzt dazu: „wie Normal, kein Reverse-Preis bekannt“. Bei DLR 001 ist das im Moment so.
- „Andere Ausführung eintragen“ bleibt für alles, was auch die Tabelle nicht kennt.

**Unter der Haube**

- `js/logik/varianten.js` (Lesen des Archivs, Nachschlagen, Zusammenführen) mit `tests/varianten.test.mjs`. Die Tabelle stimmt mit allen aufgezeichneten Antworten der Kartendatenbank überein.
- `js/daten/varianten-tabelle.js` (43 KB), erzeugt mit `werkzeuge/varianten-holen.mjs` aus einem Klon von `tcgdex/cards-database`.
- Die Tabelle markiert nie eine Karte als nachgeladen (sonst käme kein Preis): Ohne Antwort der Kartendatenbank hilft sie nur bei der Anzeige.
- Neue Browser-Prüfung „Veraltete Ausführungen“ spielt die Antwort der Kartendatenbank zu DLR 001 nach.

## 0.7.2 – 2. Dezember 2026 – Jede Ausführung eintragbar

Fehler gemeldet von Lukas.

- **Behoben: Reverse Holo ließ sich bei DLR 001 (Skaraborn) nicht wählen,** obwohl es die Karte so gibt. Ursache: TCGdex hat die Ausführungen von Delta-Herrschaft erst am 15.11.2026 nachgetragen, vorher galt jede Karte dort als „nur Normal“. Diesen alten Stand hatte die App gespeichert, und solange TCGdex gestört ist, kann sie ihn nicht erneuern. Das Kartenblatt bot deshalb nur „Normal“ an.
- **Neu: „Andere Ausführung eintragen“** im Kartenblatt. Der Knopf zeigt alle Ausführungen (Normal, Holo, Reverse Holo, 1. Edition), auch die, die die Kartendatenbank nicht kennt. Das klappt auch ohne Verbindung. Was eingetragen ist, bleibt danach immer sichtbar. Sobald TCGdex wieder antwortet, werden die gespeicherten Angaben beim Öffnen der Karte und beim Aktualisieren der Preise erneuert.

**Unter der Haube**

- `weitereVarianten()` in `js/logik/sammlung.js` mit Tests (u. a. Fall DLR 001: Nachladen und Speichern lassen eine selbst gewählte Ausführung stehen). Browser-Prüfung „Ohne Verbindung“ spielt den Fall mit veraltet gespeicherten Ausführungen durch.

## 0.7.1 – 2. Dezember 2026 – Suche nach Set-Kürzel, Holo-Auswahl

Wünsche von Lukas.

- **Suche nach Set-Kürzel:** Karten lassen sich so suchen, wie sie unten links auf der Karte stehen: „DLR 024“, „dlr24“, „DLR 024/103“ oder mit Namen „Furnifraß DLR 24“ (DLR = Delta-Herrschaft). Das Kürzel funktioniert für alle 188 Sets, die eins haben. Liegt das Set schon im Cache, klappt das auch ohne Verbindung. Kurze Kürzel wie „SV“ oder „DP“ direkt vor der Zahl bleiben Kartennummern (Glitzer-Tresor, Promos), und „ex“ in „Glurak ex 6“ gehört weiter zum Namen.
- **Behoben: Holo ließ sich nicht wählen,** wenn die App nicht wusste, welche Ausführungen es von einer Karte gibt – z. B. bei Karten, die per „+“ eingetragen wurden, während die Kartendatenbank nicht erreichbar war (TCGdex ist seit dem 2.12. gestört). Das Kartenblatt bot dann nur „Normal“ an. Jetzt stehen in diesem Fall Normal, Holo und Reverse zur Wahl. Sobald die Kartendatenbank wieder antwortet, zeigt es nur noch die Ausführungen, die es wirklich gibt, und per „+“ als „Normal“ eingetragene Karten, die es gar nicht als Normal gibt (ex-, Illustrations- und Rare-Karten), wandern von selbst zu „Holo“ (wie schon bisher). Die Daten von TCGdex zu Delta-Herrschaft sind richtig (Holo bei allen Rare-, ex- und Illustrationskarten).

**Unter der Haube**
- 120 Logik-Tests; Browser-Prüfungen für die Kürzel-Suche (mit und ohne Verbindung) und die Ausführungen ohne Verbindung.
- Unabhängige Durchsicht: 3 mittlere Mängel behoben. „Mew 25“ zeigte zuerst Pikachu aus 151 (Kürzel MEW), jetzt stehen die Namenstreffer vorn. Bei „Mew ex 151“ wurde der Name zerrissen, was eine riesige Suche nach „ex“ auslöste: Ein Kürzel als eigenes Wort zählt jetzt nur direkt neben der Nummer. Kürzel- und Namenssuche laufen jetzt gleichzeitig. Dazu 3 kleine Mängel behoben: ein fehlendes Set gilt nicht mehr als Verbindungsfehler, und das Nachladen neuer Kürzel geschieht nur einmal je Start.
- Der Lauf gegen die echte Kartendatenbank (`LIVE=1`) war nicht möglich, weil das Zertifikat von `api.tcgdex.net` weiter abgelaufen ist. Geprüft wurde mit den aufgezeichneten Antworten.

## 0.7.0 – 2. Dezember 2026 – Feinschliff und Abnahme

0.6.0 (Wunschliste, Tauschliste) ist auf Wunsch von Lukas entfallen.

**Stabilität**
- **Große Sammlungen bleiben flott:** Die Sammlung zeichnet zuerst 120 Karten und den Rest beim Scrollen. Mit 3000 Karten öffnet sie sich in rund 0,3 s statt 3 s (gemessen mit vierfach gebremstem Prozessor). Mit Lukas' Größe (rund 400 Karten) brauchen alle Ansichten unter 0,25 s.
- **Voller Gerätespeicher:** Reicht der Platz nicht mehr, gibt die App jetzt notfalls auch die Kopie vom Tagesbeginn auf, damit die Sammlung selbst gespeichert wird. Erst wenn auch das nicht reicht, erscheint der Hinweis.
- **Behoben:** Eine eigene Karte, die die Kartendatenbank nicht (mehr) kennt, ließ sich im Kartenblatt weder zählen noch entfernen. Jetzt zeigt das Blatt die gespeicherten Daten mit einem Hinweis.

- **Behoben (Durchsicht):** Meldete sich ein Gerät zum ersten Mal am Konto an, nachdem auf einem anderen Gerät Karten gelöscht worden waren, konnten Karten dieses Geräts beim Hochladen oder Zusammenführen verschwinden. Jetzt bleibt beim ersten Mal jede Karte beider Seiten erhalten.
- **Behoben (Durchsicht):** „Lässt sich zurückholen“ wurde auch dann gemeldet, wenn der frühere Stand wegen vollen Speichers schon weichen musste. Ein ausgeblendeter „Rückgängig“-Knopf war für VoiceOver noch erreichbar und hätte später noch ein Exemplar entfernen können.
- Sicherungsdateien aus fremder Quelle: Bildadressen werden nur von TCGdex übernommen, unsinnige Preise verworfen (vorher konnte „NaN €“ erscheinen).
- In großen Sammlungen bleibt die Stelle in der Liste erhalten, wenn sich die Reihenfolge ändert (neue Preise, +/−).

**Barrierefreiheit**
- Auf iPhone und iPad folgt die Schrift der Einstellung „Textgröße“. Auch bei doppelter Größe steht nichts seitlich über; die Knöpfe zum Filtern brechen um, die Beschriftung der Reiter wächst nur so weit, wie fünf Reiter nebeneinander passen.
- Bessere Kontraste: Platzhalter fehlender Bilder und der Kartenname im Kartenblatt.
- Die Sammlung hat eine Hauptüberschrift (für VoiceOver).
- Ist das Kartenblatt offen, sind Seite und Reiter dahinter für Tastatur und VoiceOver gesperrt, wie bei einem Dialog.
- Die Meldung mit „Rückgängig“ bleibt stehen, solange Finger, Maus oder VoiceOver-Fokus darauf sind.

**Unter der Haube**
- 113 Logik-Tests und 24 Browser-Prüfungen. Neu: große Sammlung mit 3000 Karten (Tempo, schrittweises Zeichnen, voller Speicher in zwei Stufen), Barrierefreiheit hell und dunkel (Namen, Bildtexte, Überschriften, Kontrast, Tippflächen, große Schrift), Diagramm mit dem Finger (waagerecht ablesen, senkrecht scrollen).
- Einmalige Prüfung mit axe-core (WCAG 2.2 AA): nach den Korrekturen keine Mängel.
- Unabhängige Abnahme-Durchsicht des ganzen Codes: keine Sicherheitslücke; 10 Mängel (1 ernster beim ersten Abgleich, 4 mittlere, 5 kleine), alle behoben. Eingabefelder haben wieder mindestens 16 px (sonst vergrößert iOS beim Antippen).
- Konto-Prüfungen auch gegen den echten Konto-Server bestanden.
- Lukas' echter Arca-Export (397 Karten) lässt sich vollständig lesen (keine Zeile übersprungen).

**Bekannte Grenzen**
- Die Kartendatenbank TCGdex ist weiterhin gestört (abgelaufenes Zertifikat). Geprüft wurde mit aufgezeichneten Antworten; der Lauf gegen die echte Datenbank steht aus. Solange die Störung dauert, kann auch die App auf dem iPhone keine Preise und Bilder holen; die Sammlung bleibt mit gespeicherten Daten benutzbar.
- Die Anpassung an die iOS-Textgröße ließ sich nur nachgestellt prüfen (Chromium kennt die iOS-Schrift nicht).

## 0.5.0 – 2. Dezember 2026 – Wertentwicklung

**Neu**
- **Reiter „Wert“** mit allem rund um den Wert der Sammlung. Aus der Sammlung führt auch ein Tipp auf das kleine Diagramm dorthin.
- **Wertverlauf als Diagramm** mit Zeitraum (30 Tage, 90 Tage, 1 Jahr, alles), Beschriftung in Euro und Datum. Antippen oder Ziehen zeigt Tag, Wert, Kartenzahl und die Änderung zum Vortag. Die Werte gibt es auch als Tabelle.
- **Gewinner und Verlierer:** die Karten, deren Wert sich seit dem letzten Preisabruf oder über 30 Tage am stärksten verändert hat. Die App merkt sich dafür bei jedem Abruf die Preise deiner Karten.
- **Einsatz und Gewinn:** was du für deine Karten bezahlt hast (soweit Kaufpreise eingetragen sind) und was sie heute wert sind.
- **Wertvollste Karten** (die 10 wertvollsten) und **Wert je Set** mit Anteil am Gesamtwert.
- **Preisbasis wählbar:** Cardmarket-Trend (wie bisher) oder 30-Tage-Schnitt, der weniger schwankt. Gilt für die ganze App.

**Stabilität**
- **Bei Störungen der Kartendatenbank:** Die Bilder deiner eigenen Karten werden nach und nach auf dem Gerät abgelegt und dort nicht mehr verdrängt. Preise sind ohnehin gespeichert. So bleibt die Sammlung auch bei einer längeren Störung vollständig zu sehen. Im Kartenblatt springt bei fehlendem großem Bild das gespeicherte kleine ein.
- **Alte Preise sind erkennbar:** Sind die Preise älter als zwei Tage, steht deutlich da, von wann sie sind.
- **Behoben (seit 0.4.0):** Stieg der Wert der Sammlung, wurde die Zeile „+… € seit …“ falsch gezeichnet, und auf dem iPhone wurde die ganze Sammlungsseite leicht verkleinert dargestellt. Die Browser-Prüfung erkennt so etwas jetzt.
- Sind beim Preisabruf alle Anfragen gescheitert, meldet die App jetzt „nicht erreichbar“ statt „0 von 6 Preisen aktualisiert“.

**Unter der Haube**
- 110 Logik-Tests und 20 Browser-Prüfungen (neu: Wertentwicklung hell, dunkel und breit; Bilder bei Störung; Ansichtswechsel während des Preisabrufs).
- Unabhängige Durchsicht: kein Datenverlust, keine Sicherheitslücke; 11 Mängel (3 mittlere, 8 kleine), alle behoben. Darunter: Ins Preisgedächtnis kommen nur echte Abrufe (sonst wäre „Seit letztem Abruf“ nach einem Start ohne Netz leer gewesen); eine offene Ansicht wird nicht mehr von einer anderen überschrieben, wenn im Hintergrund ein Preisabruf endet; englische Ersatzbilder werden bei gestörter Kartendatenbank nicht mehr aus dem Gerätespeicher gelöscht.
- Eine ältere Browser-Prüfung („Start ohne Internet“) hat nicht wirklich gewartet, bis die App für den Offline-Start gespeichert war. Ist behoben.

**Bekannte Grenzen**
- Gewinner und Verlierer brauchen Preise von mindestens zwei Tagen. Das Preisgedächtnis beginnt mit dem ersten Abruf nach dem Update und liegt nur auf dem jeweiligen Gerät (nicht im Konto).
- Der Wertverlauf enthält auch neu eingetragene oder entfernte Karten, er misst also nicht nur Preisänderungen.
- Tage vor 0.5.0 kennen nur den Trend: Mit der Basis „30-Tage-Schnitt“ beginnt der Verlauf erst heute.
- Die Preisbasis gilt je Gerät.
- Die Kartendatenbank TCGdex war auch während dieser Version gestört. Geprüft wurde mit aufgezeichneten Antworten.

## 0.4.0 – 2. Dezember 2026 – Schneller eintragen und besser finden

**Neu**
- **Suche mit Nummer und Set:** „Glurak 006“, „Glurak 6/165“, „151 Glurak“ oder „Paradoxrift Morpeko“ grenzen die Treffer ein. „025/165“ findet die Karte auch ganz ohne Namen. Unter dem Suchfeld stehen die Sets der Treffer als Knöpfe zum Eingrenzen.
- **Ausführung beim Eintragen wählen:** Langes Drücken auf das Plus bietet an, was es von der Karte gibt (Normal, Holo, Reverse Holo). Ein kurzer Tipp trägt wie bisher sofort ein.
- **Sammlung filtern:** nach Set, Seltenheit, „Mehrfach“ (Tauschkarten), „Ohne Preis“ und „Mit Angaben“. Darüber steht, wie viele Karten die Auswahl umfasst, was sie wert ist und wie viele Exemplare doppelt sind.
- **Listenansicht** als Alternative zum Raster, mit Nummer, Ausführungen und Wert je Zeile. Neue Sortierung „Meiste Exemplare“.
- **Sets nach Serie gruppiert** (Mega-Entwicklung, Karmesin & Purpur, Schwert & Schild …). Angefangene Sets stehen oben, mit ihrem Wert, wahlweise „Fast vollständig zuerst“.
- **Wert je Set** in der Übersicht und im Set.
- **Angaben je Exemplar bearbeiten:** Zustand, Erwerb, Kaufpreis, Datum und Notiz im Kartenblatt anlegen, ändern und entfernen.
- **Englisches Bild als Ersatz**, wenn es von einer Karte kein deutsches gibt. Solche Bilder tragen das Kennzeichen „EN“.

**Geändert**
- Karten aus dem Handyspiel „Pokémon TCG Pocket“ erscheinen nicht mehr in Suche und Set-Liste. Es gibt sie nicht gedruckt.

**Unter der Haube**
- 91 Logik-Tests (Suche und Serien gegen aufgezeichnete echte Daten) und 15 Browser-Prüfungen.
- Unabhängige Durchsicht: kein Datenverlust, keine Sicherheitslücke; 11 Mängel (3 mittlere, 8 kleine), alle behoben. Darunter: Kartennamen, deren Wörter auch in Set-Namen stehen („Pikachu & Zekrom“), werden weiter gefunden; Nummern mit Kürzel („TG12/TG30“, „SWSH050“) werden erkannt; Eingaben im Angaben-Formular bleiben stehen, wenn sich die Sammlung im Hintergrund ändert.

**Bekannte Grenzen**
- Die Kartendatenbank TCGdex war während der Arbeit an dieser Version gestört (abgelaufenes Sicherheitszertifikat). Geprüft wurde deshalb mit aufgezeichneten Antworten; ein Lauf gegen die echte Datenbank steht aus.
- Die Suche fragt die Kartendatenbank nach dem Namen und grenzt dann selbst ein. Bei sehr häufigen Namen (über 120 Treffer) kann eine Karte fehlen; die App weist darauf hin.

## 0.3.0 – 2. Dezember 2026 – Konto, automatische Sicherung, Abgleich zwischen Geräten

**Neu**
- **Konto mit Nutzername und Passwort** unter „Mehr“, ohne E-Mail-Adresse. Ohne Konto funktioniert die App wie bisher.
- **Automatische Sicherung:** Jede Änderung wird wenige Sekunden später ins Konto geschrieben. Der Zustand steht unter „Mehr“ („Gesichert um 14:32 Uhr“, „Wartet auf Internet“).
- **Abgleich zwischen Geräten:** Handy und Rechner zeigen dieselbe Sammlung. Haben beide etwas geändert, wird Karte für Karte zusammengeführt: Es gilt je Karte die zuletzt geänderte Anzahl, Entferntes bleibt entfernt, nichts wird doppelt gezählt.
- **Ohne Internet weiterarbeiten:** Änderungen bleiben auf dem Gerät und werden nachgereicht, sobald wieder Netz da ist.
- **Frühere Stände:** Im Konto liegt der letzte Stand jedes Tages (bis zu 7 Tage) und lässt sich zurückholen.
- **Nichts wird ungefragt vermischt:** Meldet sich ein Gerät mit eigener Sammlung an einem Konto mit anderer Sammlung an, fragt die App, ob zusammengeführt oder die Sammlung aus dem Konto genommen werden soll.
- Passwort ändern, abmelden (die Sammlung bleibt auf dem Gerät), Konto samt gesicherter Sammlung löschen.

**Stabilität**
- Änderungszeiten laufen nie rückwärts: Auch wenn die Uhr eines Geräts falsch geht, gewinnt beim Abgleich die wirklich spätere Eingabe.
- Was vor dem Anmelden auf einem Gerät gelöscht wurde, löscht im Konto nichts. Nach dem Abmelden wird beim nächsten Anmelden neu geprüft und bei abweichender Sammlung gefragt.
- „Sammlung löschen“, „Sicherung einspielen“ und „Stand von davor zurückholen“ sagen bei angemeldetem Konto vorher, dass sie auch im Konto und auf anderen Geräten gelten.
- Ist die Kartendatenbank gestört, sagt die App das, statt „Prüfe dein Internet“. (Anlass: Am 2.12.2026 ist dort das Sicherheitszertifikat abgelaufen; Suche und Preisabruf fielen aus, die Sammlung selbst blieb benutzbar.)

**Gut zu wissen**
- Weil das Konto keine E-Mail-Adresse hat, lässt sich ein vergessenes Passwort nicht selbst zurücksetzen. Lukas kann es im Supabase-Dashboard neu setzen.
- Die Daten liegen in einem eigenen Supabase-Projekt „kartenmappe“ (kostenloser Tarif, Frankfurt), getrennt von Manna und Idle Church. Jedes Konto sieht nur die eigene Sammlung.
- Wird das Passwort oder das Konto auf einem Gerät geändert oder gelöscht, können andere Geräte noch bis zu einer Stunde angemeldet bleiben.

**Unter der Haube**
- Server-Einrichtung und Registrierungs-Funktion liegen in `supabase/`. Eine GitHub-Action hält das Projekt wach.
- 80 Logik-Tests (darunter eine Zufallsprobe mit drei Geräten) und 13 Browser-Prüfungen. Die Konto-Prüfungen liefen zusätzlich gegen den echten Server, mit Wegwerf-Konten, die danach gelöscht wurden.
- Unabhängige Sicherheits-Durchsicht des Konto-Teils: 2 schwere, 6 mittlere und 9 kleine Befunde. Behoben sind alle schweren, fünf der mittleren und acht der kleinen. Bewusst offen: Die Registrierung verrät, ob ein Nutzername vergeben ist (bauartbedingt), und ihre Begrenzung lässt sich nur insgesamt (10 Versuche je Stunde), nicht je Angreifer durchsetzen.
- Server gehärtet: Konten entstehen nur über die eigene Registrierung, die öffentliche von Supabase ist gesperrt.

**Bekannte Grenzen**
- Auf einem echten iPhone noch nicht ausprobiert (Anmeldung, Passwortmanager, Abgleich beim Wechsel zwischen Apps).
- Der letzte Lauf gegen die echte Kartendatenbank war wegen der Störung dort nicht möglich; geprüft wurde mit aufgezeichneten Antworten. Am Kartendaten-Teil hat sich seit 0.2.0 nur der Fehlertext geändert.
- Höchstens 50 Konten und rund 3000 verschiedene Karten je Konto.

## 0.2.0 – 2. Dezember 2026 – Sammlung übernehmen, Daten absichern

Schwerpunkt auf Wunsch von Lukas: Stabilität und Datensicherheit vor neuen Funktionen.

**Neu**
- **Sammlung aus Arca übernehmen:** CSV-Export auswählen, Vorschau prüfen (Anzahl, Sets, übersprungene Zeilen), übernehmen. Ausführung (Normal, Holo, Reverse), Zustand, Kaufdatum, Erwerbsart und das Datum des Hinzufügens bleiben erhalten. Bilder und aktuelle Preise werden danach von selbst geladen.
- **Rückgängig:** Nach jedem schnellen Eintragen gibt es „Rückgängig“. Nach Import, eingespielter Sicherung oder Löschen lässt sich unter „Mehr“ der Stand von davor zurückholen.
- **Angaben je Exemplar** (Zustand, Kauf) stehen im Kartenblatt. Bearbeiten kommt in einem späteren Update.
- **Preise aktualisieren sich von selbst**, wenn sie beim Öffnen älter als 20 Stunden sind.
- **Hinweis auf neue Version** mit Knopf „Jetzt laden“.
- **Diagnose** unter „Mehr“: Version, Speicherzustand und Fehler seit dem Öffnen, zum Kopieren für Rückmeldungen.

**Stabilität**
- Tägliche Sicherungskopie im Gerät. Ist der gespeicherte Stand beschädigt, wird die Kopie geladen und das deutlich gemeldet; der beschädigte Stand wird aufgehoben statt überschrieben.
- Speichern wird gegengeprüft. Ist der Speicher voll oder gesperrt (privater Modus), erscheint ein Hinweis, statt dass Änderungen still verloren gehen.
- Zwei offene Fenster überschreiben sich nicht mehr gegenseitig.
- Ohne Internet: Die App startet schon nach dem ersten Öffnen ohne Netz (alle App-Dateien werden vorab gespeichert), eigene Karten lassen sich ansehen und zählen, Eintragen geht weiter. Fehlende Preise und Bilder werden nachgeholt, sobald wieder Netz da ist.
- Anfragen an die Kartendatenbank haben ein Zeitlimit und werden bei Störungen wiederholt; Fehlermeldungen nennen den Grund und bieten „Noch einmal versuchen“.
- Ein fehlgeschlagener Preisabruf löscht keinen vorhandenen Preis mehr.
- Große Sammlungen: Zählen im Kartenblatt zeichnet die Liste nicht mehr neu (kein Flackern).
- Eine Datei, die nur wie eine Sicherung aussieht, kann die Sammlung nicht mehr leeren: Gezählt wird, was nach der Prüfung wirklich lesbar ist.
- Kartenbilder werden nur gemerkt, wenn sie wirklich geladen wurden; ein kurzer Serverfehler lässt kein Bild dauerhaft kaputt.
- Höchstens drei Preisanfragen gleichzeitig und längere Pausen zwischen Wiederholungen, um die freie Kartendatenbank zu schonen.
- Als Homebildschirm-App auf dem iPhone läuft „Sicherung speichern“ über „Teilen“ (dort „In Dateien sichern“), weil ein normaler Download dort unzuverlässig ist. Auf einem echten iPhone noch nicht ausprobiert.
- Karten, die während eines laufenden Preisabrufs dazukommen (Import, schnelles Plus), werden danach von selbst vervollständigt.

**Behoben**
- Der Preis in der Sammlung wurde bei langen Set-Namen abgeschnitten. Er steht jetzt vorn.
- Eine Karte, die es nur als Holo gibt, blieb nach schnellem Eintragen ohne Netz als „Normal“ stehen.

**Unter der Haube**
- 54 Logik-Tests und 11 Browser-Prüfungen (Rundgang hell, dunkel und breit, Import, Sicherung, beschädigter Speicher, ohne Verbindung, zwei Fenster, neue Version, Start ohne Internet, Import während eines Preisabrufs). Die Browser-Prüfung läuft auch bei jedem Push auf GitHub.
- Unabhängige Durchsicht des Codes: kein schwerer Fehler, 15 Befunde (5 mittlere, 10 kleine), alle behoben.
- Die Logik für den Abgleich zwischen Geräten (0.3.0) liegt getestet bereit, ist aber noch nicht eingebunden.
- Speicherformat 2: je Karte Änderungszeit und Vermerk über entfernte Karten, als Grundlage für den Abgleich zwischen Geräten. Stände aus 0.1.0 werden beim Öffnen übernommen.

**Bekannte Grenzen**
- Die Sammlung liegt weiterhin nur auf einem Gerät (Konto und Abgleich: 0.3.0).
- Der Gesamtwert liegt unter dem aus Arca, siehe README („Wie der Wert berechnet wird“).
- Für vier Karten aus „Delta-Herrschaft“ gibt es bei Cardmarket noch keinen Preis; dort gilt vorerst der Wert aus Arca.

## 0.1.0 – 2. Dezember 2026 – Grundgerüst

Erste benutzbare Version.

**Neu**
- Karten nach deutschem Namen suchen, mit Kartenbild, Set und Nummer.
- Karte mit einem Tipp auf das Plus eintragen, direkt aus der Suche oder aus einem Set.
- Kartenblatt mit großem Bild, Anzahl je Variante (Normal, Holo, Reverse Holo, 1. Edition) und Cardmarket-Preisen (Trend, 30-Tage-Schnitt, günstigstes Angebot).
- Sammlung mit Gesamtwert, Anzahl, Filter und Sortierung (neueste, Wert, Name, Set).
- Alle 157 deutschen Sets mit Fortschrittsbalken; im Set sind fehlende Karten ausgegraut, Filter „Vorhanden“ und „Fehlt“.
- „Preise aktualisieren“ holt für alle Karten den aktuellen Preis; der Gesamtwert wird einmal pro Tag festgehalten und ab dem zweiten Tag als Verlauf gezeigt.
- Sicherung als Datei speichern und wieder einspielen.
- Als App auf den Homebildschirm legbar, heller und dunkler Modus.

**Bekannte Grenzen**
- Die Sammlung liegt nur auf einem Gerät (kein Abgleich zwischen Handy und Rechner).
- Preise gelten je Karte über alle Sprachen und Zustände; für 1. Edition gibt es keinen eigenen Preis.
- Für manche ältere deutsche Karten gibt es kein Bild oder keinen Preis.
- Suche nur nach Name, noch nicht nach Nummer.
