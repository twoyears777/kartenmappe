# Nächstes Update: 0.3.0 – Konto, automatische Sicherung, Abgleich zwischen Geräten

Status: **Logik wird vorbereitet; der Server-Teil wartet auf zwei Entscheidungen von Lukas** (siehe unten)

## Ziel

Die Sammlung ist nicht mehr an ein einzelnes Gerät gebunden. Wer angemeldet ist, verliert nichts, wenn das Handy kaputtgeht oder der Browser seine Daten löscht, und sieht auf Handy und Rechner denselben Stand.

## Umfang

1. **Konto.** Anmelden unter „Mehr“. Ohne Konto funktioniert die App weiter wie bisher (nur auf dem Gerät).
2. **Automatische Sicherung.** Jede Änderung wird wenige Sekunden später ins Konto geschrieben; beim Öffnen wird der Stand aus dem Konto geholt.
3. **Abgleich ohne Verluste.** Zwei Geräte, die beide etwas geändert haben, werden Karte für Karte zusammengeführt: Es gilt je Karte die jüngere Änderung, entfernte Karten bleiben entfernt. Grundlage sind die Felder `geaendert` und `entfernt` aus Speicherformat 2.
4. **Ohne Internet weiterarbeiten.** Änderungen werden gemerkt und beim nächsten Kontakt abgeglichen.
5. **Frühere Stände.** Im Konto bleiben die Stände der letzten Tage erhalten und lassen sich zurückholen.
6. **Anzeige des Zustands:** „Gesichert um 14:32“, „Wartet auf Internet“, „Abgleich fehlgeschlagen“ mit Grund.
7. **Abmelden** und **Konto-Daten löschen**.

## Bewusst nicht in 0.3.0

- Teilen der Sammlung mit anderen.
- Mehrere Sammlungen in einem Konto.

## Entscheidungen, die Lukas treffen muss

1. **Wo liegen die Konten?** Manna und Idle Church nutzen dasselbe Supabase-Projekt „manna“ (kostenloser Tarif).
   - Vorschlag Claude: dasselbe Projekt mitbenutzen, mit einer eigenen, abgeschotteten Tabelle für die Kartenmappe. Vorteil: ein Konto für alle deine Apps, der E-Mail-Versand und das „Wachhalten“ sind schon eingerichtet, der zweite kostenlose Projektplatz bleibt frei. Nachteil: Die Kartenmappe hängt an derselben Datenbank wie die beiden öffentlichen Apps.
   - Alternative: eigenes Supabase-Projekt „kartenmappe“ (belegt den zweiten und letzten kostenlosen Platz, E-Mail-Versand und Wachhalten müssen neu eingerichtet werden).
2. **Wie meldet man sich an?**
   - Vorschlag Claude: E-Mail und Passwort wie bei Manna (dieselben Konten). Der Code per E-Mail wird dann nur einmal bei der Registrierung gebraucht.
   - Alternative: nur E-Mail und jedes Mal ein Code per E-Mail wie bei Idle Church.

## Wünsche

(noch keine)
