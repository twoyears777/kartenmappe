# Änderungen

Neueste Version oben. Versionen: `0.X.0` = geplantes Update, `0.X.Y` = Fehlerbehebung dazwischen.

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
- Ohne Internet: Die App startet, eigene Karten lassen sich ansehen und zählen, Eintragen geht weiter. Fehlende Preise und Bilder werden nachgeholt, sobald wieder Netz da ist.
- Anfragen an die Kartendatenbank haben ein Zeitlimit und werden bei Störungen wiederholt; Fehlermeldungen nennen den Grund und bieten „Noch einmal versuchen“.
- Ein fehlgeschlagener Preisabruf löscht keinen vorhandenen Preis mehr.
- Große Sammlungen: Zählen im Kartenblatt zeichnet die Liste nicht mehr neu (kein Flackern).

**Behoben**
- Der Preis in der Sammlung wurde bei langen Set-Namen abgeschnitten. Er steht jetzt vorn.
- Eine Karte, die es nur als Holo gibt, blieb nach schnellem Eintragen ohne Netz als „Normal“ stehen.

**Unter der Haube**
- 37 Logik-Tests und 10 Browser-Prüfungen (Rundgang hell, dunkel und breit, Import, Sicherung, beschädigter Speicher, ohne Verbindung, zwei Fenster, neue Version, Start ohne Internet).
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
