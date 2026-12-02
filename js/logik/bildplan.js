// Welche Kartenbilder für die eigene Sammlung auf dem Gerät liegen sollen. Reine Logik (in tests/ geprüft).
// Damit bleiben die eigenen Karten auch zu sehen, wenn die Kartendatenbank länger gestört ist.

// kandidaten: je Karte die möglichen Bild-Adressen in Reihenfolge (deutsch, dann englischer Ersatz).
// vorhanden: Set der Adressen, die schon auf dem Gerät liegen.  fehlgeschlagen: Set von Adressen, die nicht luden.
// Rückgabe: { laden: [[adresse, …Ausweichadressen]], weg: [adresse] } – laden höchstens max Karten.
export function bildPlan(kandidaten, vorhanden, fehlgeschlagen = new Set(), max = 40) {
  const behalten = new Set();
  const laden = [];
  for (const liste of kandidaten) {
    const gueltig = liste.filter(Boolean);
    const da = gueltig.find((u) => vorhanden.has(u));
    if (da) {
      behalten.add(da);
      continue;
    }
    const offen = gueltig.filter((u) => !fehlgeschlagen.has(u));
    if (offen.length && laden.length < max) laden.push(offen);
  }
  const weg = [...vorhanden].filter((u) => !behalten.has(u));
  return { laden, weg };
}
