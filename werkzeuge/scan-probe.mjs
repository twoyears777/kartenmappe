// Probiert den Foto-Scan gegen den echten Konto-Server aus: legt ein Wegwerf-Konto an („pruef-…“), schickt die
// genannten JPEG-Dateien an die Edge-Funktion karte-erkennen, zeigt, was abgelesen wurde, und löscht das Konto wieder.
// Aufruf: node werkzeuge/scan-probe.mjs foto1.jpg foto2.jpg …
// Jedes Foto kostet einen Bruchteil eines Cents aus dem API-Guthaben. Nur mit wenigen Bildern benutzen.
// Die Registrierung erlaubt 5 Versuche je Stunde (siehe CLAUDE.md).
import { readFile } from 'node:fs/promises';
import { erstelleKonto } from '../js/daten/konto.js';

const dateien = process.argv.slice(2);
if (!dateien.length) {
  console.error('Aufruf: node werkzeuge/scan-probe.mjs foto1.jpg foto2.jpg …');
  process.exit(2);
}
const lager = new Map();
const konto = erstelleKonto({ speicher: { getItem: (k) => lager.get(k) ?? null, setItem: (k, v) => lager.set(k, v), removeItem: (k) => lager.delete(k) } });
const name = 'pruef-' + Math.random().toString(36).slice(2, 10);
await konto.registrieren(name, 'Probe-' + Math.random().toString(36).slice(2, 14));
console.log('Wegwerf-Konto', name);
try {
  for (const datei of dateien) {
    const bild = (await readFile(datei)).toString('base64');
    const start = Date.now();
    const { status, daten } = await konto.mitZugang('/functions/v1/karte-erkennen', { koerper: { bild }, zeitlimit: 60000 });
    console.log(`${datei.split('/').pop()} → ${status} in ${((Date.now() - start) / 1000).toFixed(1)} s`, JSON.stringify(daten));
  }
} finally {
  await konto.loeschen().then(() => console.log('Wegwerf-Konto gelöscht'), (f) => console.error('Konto NICHT gelöscht:', name, f.message));
}
