// Erzeugt js/daten/varianten-tabelle.js: welche Ausführungen es von jeder Karte gibt, für die neueren Serien.
// Quelle ist das öffentliche Datenarchiv von TCGdex (ein Git-Klon), keine Abfragen an die Kartendatenbank.
// Warum: Die laufende Kartendatenbank hinkt dem Archiv manchmal hinterher (siehe js/logik/varianten.js).
//
// Aufruf:
//   git clone --depth 1 --filter=blob:none --no-checkout https://github.com/tcgdex/cards-database.git /tmp/tcgdex
//   (viel schneller, wenn die Dateien vorab in einem Rutsch geholt werden – sonst lädt git jede einzeln nach:
//    git -C /tmp/tcgdex sparse-checkout set --no-cone '/data/Scarlet & Violet/' '/data/Mega Evolution/' '/data/*/*.ts' && git -C /tmp/tcgdex checkout -q HEAD)
//   node werkzeuge/varianten-holen.mjs /tmp/tcgdex
// Bei neuen Sets neu erzeugen (zusammen mit werkzeuge/kuerzel-holen.mjs).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { kuerzelAusSetDatei } from '../js/logik/suche.js';
import { variantenAusKartenDatei, kodieren, setVerdichten } from '../js/logik/varianten.js';

// Nur Serien, deren Daten im Archiv die genaue Variantenliste haben; ältere Serien liefert die Kartendatenbank vollständig.
const SERIEN = ['Scarlet & Violet', 'Mega Evolution'];

const klon = process.argv[2];
if (!klon) {
  console.error('Pfad zum Klon von tcgdex/cards-database fehlt.');
  process.exit(1);
}
const git = (args, eingabe) => execFileSync('git', ['-C', klon, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, input: eingabe });

// Viele Dateien auf einmal lesen (git cat-file --batch statt tausender Einzelaufrufe). Ausgabe als Bytes,
// weil die Längenangaben von git Bytes zählen (Umlaute in den Kartentexten).
function lesen(pfade) {
  const roh = execFileSync('git', ['-C', klon, 'cat-file', '--batch'], { maxBuffer: 256 * 1024 * 1024, input: pfade.map((p) => 'HEAD:' + p).join('\n') + '\n' });
  const texte = {};
  let pos = 0;
  for (const pfad of pfade) {
    const ende = roh.indexOf(10, pos);
    const kopf = roh.subarray(pos, ende).toString('utf8').split(' ');
    // Pfade enthalten Leerzeichen („Scarlet & Violet“): darum vom Ende her lesen.
    const laenge = Number(kopf.at(-1));
    if (kopf.at(-1) === 'missing' || !Number.isFinite(laenge)) throw new Error('Datei fehlt im Klon: ' + pfad);
    texte[pfad] = roh.subarray(ende + 1, ende + 1 + laenge).toString('utf8');
    pos = ende + 1 + laenge + 1;
  }
  return texte;
}

const alle = git(['ls-tree', '-r', '--name-only', 'HEAD', 'data']).split('\n').filter(Boolean);
const tabelle = {};
let karten = 0;
for (const serie of SERIEN) {
  const setDateien = alle.filter((d) => d.startsWith(`data/${serie}/`) && d.split('/').length === 3 && d.endsWith('.ts'));
  if (!setDateien.length) throw new Error('Serie nicht gefunden: ' + serie);
  const setTexte = lesen(setDateien);
  for (const setDatei of setDateien) {
    const id = kuerzelAusSetDatei(setTexte[setDatei])?.id || /^\s*id:\s*["']([^"']+)["']/m.exec(setTexte[setDatei])?.[1];
    if (!id) throw new Error('Keine Set-Kennung in ' + setDatei);
    const ordner = setDatei.slice(0, -3) + '/';
    const kartenDateien = alle.filter((d) => d.startsWith(ordner) && d.split('/').length === 4 && d.endsWith('.ts'));
    if (!kartenDateien.length) continue;
    const texte = lesen(kartenDateien);
    const jeNummer = {};
    for (const datei of kartenDateien) {
      const liste = variantenAusKartenDatei(texte[datei]);
      if (!liste) throw new Error('Varianten nicht lesbar: ' + datei);
      if (liste.length) jeNummer[datei.slice(ordner.length, -3)] = kodieren(liste);
    }
    const [standard, abweichend] = setVerdichten(jeNummer);
    tabelle[id] = [standard, abweichend, Object.keys(jeNummer).sort().join(' ')];
    karten += Object.keys(jeNummer).length;
  }
}
const zeilen = Object.keys(tabelle).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(tabelle[id])},`);
const stand = git(['log', '-1', '--format=%cs']).trim();
writeFileSync(new URL('../js/daten/varianten-tabelle.js', import.meta.url), `// Ausführungen je Karte (n = Normal, h = Holo, r = Reverse, e = 1. Edition) für ${SERIEN.join(' und ')}.
// Je Set: [häufigste Ausführungen, { Nummer: abweichende }, alle Nummern]. Siehe js/logik/varianten.js.
// Erzeugt mit werkzeuge/varianten-holen.mjs aus dem Datenarchiv von TCGdex (Stand ${stand}). Nicht von Hand pflegen.
export const VARIANTEN_TABELLE = {
${zeilen.join('\n')}
};
`);
console.log(`${karten} Karten in ${zeilen.length} Sets geschrieben (Stand ${stand}).`);
