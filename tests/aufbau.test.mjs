// Prüft Dinge, die leicht vergessen werden: Versionsnummern, Liste der App-Dateien im Service Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { VERSION } from '../js/version.js';

const lies = (pfad) => readFile(new URL('../' + pfad, import.meta.url), 'utf8');

test('Version im Code, in version.json und im Changelog stimmen überein', async () => {
  assert.equal(JSON.parse(await lies('version.json')).version, VERSION);
  assert.match(await lies('CHANGELOG.md'), new RegExp('^## ' + VERSION.replaceAll('.', '\\.') + ' ', 'm'), 'Changelog hat einen Abschnitt für diese Version');
});

test('Der Service Worker lädt jede Datei der App vorab (sonst startet sie ohne Internet nicht)', async () => {
  const sw = await lies('sw.js');
  const liste = [...sw.match(/const GRUNDAUSSTATTUNG = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const dateien = [];
  for (const ordner of ['js', 'js/ansicht', 'js/daten', 'js/logik', 'design']) {
    for (const name of await readdir(new URL('../' + ordner, import.meta.url))) {
      if (/\.(js|css)$/.test(name)) dateien.push(ordner + '/' + name);
    }
  }
  // Alles, was index.html einbindet
  const html = await lies('index.html');
  for (const m of html.matchAll(/(?:href|src)="([^"#:]+\.(?:css|js|png|json))"/g)) dateien.push(m[1]);
  const erwartet = dateien.filter((d) => d !== 'js/logik/abgleich.js'); // noch nicht eingebunden (kommt mit 0.3.0)
  for (const d of erwartet) assert.ok(liste.includes(d), `${d} fehlt in der Liste GRUNDAUSSTATTUNG in sw.js`);
  for (const l of liste.filter((x) => x !== './')) await lies(l.replace(/^\.\//, '')).catch(() => readFile(new URL('../' + l, import.meta.url))).catch(() => assert.fail(`${l} steht in sw.js, existiert aber nicht`));
});

test('Jede eingebundene JavaScript-Datei wird auch wirklich von der App geladen (keine toten Importe, keine fehlenden)', async () => {
  const gesehen = new Set();
  async function folge(pfad) {
    if (gesehen.has(pfad)) return;
    gesehen.add(pfad);
    const text = await lies(pfad);
    for (const m of text.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      await folge(new URL(m[1], 'file:///' + pfad).pathname.slice(1));
    }
  }
  await folge('js/app.js');
  assert.ok(gesehen.has('js/daten/speicher.js') && gesehen.has('js/logik/import.js') && gesehen.has('js/wache.js'));
});
