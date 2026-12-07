// Erzeugt js/daten/kuerzel.js: offizielle Set-Kürzel („DLR“, „PAR“ …) je Set-Kennung.
// Die Kürzel stehen nicht in der Set-Liste der Kartendatenbank, nur im einzelnen Set. Statt ~200 Abfragen an
// TCGdex zu schicken, liest dieses Werkzeug sie aus dem öffentlichen Datenarchiv von TCGdex (ein Git-Klon).
//
// Aufruf:
//   git clone --depth 1 --filter=blob:none --no-checkout https://github.com/tcgdex/cards-database.git /tmp/tcgdex
//   (viel schneller, wenn die Dateien vorab in einem Rutsch geholt werden – sonst lädt git jede einzeln nach:
//    git -C /tmp/tcgdex sparse-checkout set --no-cone '/data/Scarlet & Violet/' '/data/Mega Evolution/' '/data/*/*.ts' && git -C /tmp/tcgdex checkout -q HEAD)
//   node werkzeuge/kuerzel-holen.mjs /tmp/tcgdex
// Neue Sets, die hier noch fehlen, holt die App beim Öffnen des Sets selbst nach (js/daten/api.js).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { kuerzelAusSetDatei } from '../js/logik/suche.js';

const klon = process.argv[2];
if (!klon) {
  console.error('Pfad zum Klon von tcgdex/cards-database fehlt.');
  process.exit(1);
}
const git = (...a) => execFileSync('git', ['-C', klon, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
// Set-Dateien liegen genau zwei Ebenen unter data/: data/<Serie>/<Set>.ts
const dateien = git('ls-tree', '-r', '--name-only', 'HEAD', 'data').split('\n').filter((d) => d.split('/').length === 3 && d.endsWith('.ts'));
const tabelle = {};
for (const datei of dateien) {
  const treffer = kuerzelAusSetDatei(git('show', 'HEAD:' + datei));
  if (treffer) tabelle[treffer.id] = treffer.kuerzel;
}
const zeilen = Object.keys(tabelle).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(tabelle[id])},`);
const stand = git('log', '-1', '--format=%cs').trim();
writeFileSync(new URL('../js/daten/kuerzel.js', import.meta.url), `// Offizielle Set-Kürzel (wie unten links auf der Karte, z. B. „DLR 024/103“), je Set-Kennung der Kartendatenbank.
// Erzeugt mit werkzeuge/kuerzel-holen.mjs aus dem Datenarchiv von TCGdex (Stand ${stand}). Nicht von Hand pflegen.
export const SET_KUERZEL = {
${zeilen.join('\n')}
};
`);
console.log(`${zeilen.length} Kürzel aus ${dateien.length} Set-Dateien geschrieben.`);
