// Erfahrungen mit der Ausführung (Normal, Holo, Reverse) auswerten – reine Funktionen ohne Server.
// Eine Zeile der Tabelle scan_erfahrungen: { verfuegbar: "nr", gesehen: "unj", vorschlag: "normal", richtig: "reverse" }
//   verfuegbar: was zur Wahl stand (n/h/r/e) · gesehen: Einschätzung des Modells (n/h/r/u), Glanz im Bild, Glanz um das Bild (j/n/u)
// Läuft in der Edge-Funktion (Deno) und in den Tests (Node), darum schlichtes JavaScript ohne Importe.
//
// Die Erfahrungen gehen bewusst NICHT als Hinweis an das Modell (ausprobiert am 7.12.2026): Die Antwort dauerte damit
// doppelt so lange, und das Modell wich auf „unklar“ aus – wodurch das, was die App gelernt hatte, nicht mehr passte.
// Gelernt wird deshalb nur an einer Stelle: in der App (ausfuehrungVorschlag in js/logik/scan.js).

const AUSFUEHRUNGEN = ["normal", "holo", "reverse", "firstEdition"];

// Nur Zeilen in genau der erwarteten Form zählen (die Datenbank prüft dasselbe).
const gueltig = (z) =>
  Boolean(z) && typeof z === "object" && /^[nhre]{2,4}$/.test(z.verfuegbar) && /^[nhru][jnu][jnu]$/.test(z.gesehen) &&
  AUSFUEHRUNGEN.includes(z.vorschlag) && AUSFUEHRUNGEN.includes(z.richtig);

// Fasst die Zeilen eines Kontos für die App zusammen (Gegenstück: erfahrungPruefen in js/logik/scan.js).
// Rückgabe: { gruppen: [{ v, g, r, n }], faelle, treffer } – treffer: Vorschlag war gleich die eingetragene Ausführung.
export function zusammenfassen(zeilen) {
  const zaehler = new Map();
  let faelle = 0;
  let treffer = 0;
  for (const z of Array.isArray(zeilen) ? zeilen : []) {
    if (!gueltig(z)) continue;
    faelle += 1;
    if (z.vorschlag === z.richtig) treffer += 1;
    const k = `${z.verfuegbar} ${z.gesehen} ${z.richtig}`;
    zaehler.set(k, (zaehler.get(k) ?? 0) + 1);
  }
  const gruppen = [...zaehler].map(([k, n]) => {
    const [v, g, r] = k.split(" ");
    return { v, g, r, n };
  });
  return { gruppen, faelle, treffer };
}
