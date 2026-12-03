// Holt einmalig echte Antworten der Kartendatenbank als Muster für die Browser-Prüfung
// (nacheinander und mit Pause, um TCGdex nicht zu belasten): node werkzeuge/muster-holen.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const PFADE = [
  '/sets', '/sets/sv03.5', '/sets/sv04', '/sets/ecard1',
  '/cards?name=Glurak&pagination:page=1&pagination:itemsPerPage=120',
  '/cards?name=Evoli&pagination:page=1&pagination:itemsPerPage=120',
  ...['sv03.5-001', 'sv03.5-004', 'sv03.5-006', 'sv03.5-007', 'sv03.5-025', 'sv04-001'].map((id) => '/cards/' + id),
];
export const dateiname = (pfad) => pfad.replace(/^\//, '').replace(/[^A-Za-z0-9.-]+/g, '_') + '.json';

await mkdir('tests/muster/api', { recursive: true });
for (const pfad of PFADE) {
  // curl statt fetch: funktioniert auch hinter einem Proxy ohne Zusatzeinstellungen.
  const text = execFileSync('curl', ['-sf', '-m', '30', 'https://api.tcgdex.net/v2/de' + pfad], { encoding: 'utf8', maxBuffer: 1e8 });
  JSON.parse(text);
  await writeFile('tests/muster/api/' + dateiname(pfad), text);
  console.log(pfad, text.length);
  await new Promise((r) => setTimeout(r, 400));
}
