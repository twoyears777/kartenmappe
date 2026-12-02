import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { anfrageZerlegen, trefferEingrenzen, nummerGleich, setsMitGesamt, serieVonSet, nachSerien, istPocket, ersatzBild } from '../js/logik/suche.js';
import { setIdAusKartenId } from '../js/logik/sammlung.js';

// Echte (aufgezeichnete) Daten der Kartendatenbank
const sets = JSON.parse(await readFile(new URL('./muster/api/sets.json', import.meta.url), 'utf8'));
const glurak = JSON.parse(await readFile(new URL('./muster/api/cards_name_Glurak_pagination_page_1_pagination_itemsPerPage_120.json', import.meta.url), 'utf8'));
const setVon = (id) => { const s = sets.find((x) => x.id === id); return s && { name: s.name, offiziell: s.cardCount?.official }; };
const eingrenzen = (text) => trefferEingrenzen(glurak, anfrageZerlegen(text, sets), setIdAusKartenId, setVon).map((k) => k.id);

test('Eingabe zerlegen: Name, Nummer, Nummer/Gesamt, Set-Wörter', () => {
  assert.deepEqual(anfrageZerlegen('Glurak', sets), { name: 'Glurak', nummer: '', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('  Glurak   006 ', sets), { name: 'Glurak', nummer: '006', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('006/165', sets), { name: '', nummer: '006', gesamt: 165, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('Glurak 6/165', sets), { name: 'Glurak', nummer: '6', gesamt: 165, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('151 Glurak', sets), { name: 'Glurak', nummer: '151', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('Glurak GG01', sets), { name: 'Glurak', nummer: 'GG01', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('Paradoxrift Morpeko', sets), { name: 'Morpeko', nummer: '', gesamt: 0, setWoerter: ['paradoxrift'] });
  assert.deepEqual(anfrageZerlegen('Morpeko paradox', sets).setWoerter, ['paradox'], 'Wortanfang genügt');
  assert.deepEqual(anfrageZerlegen('Glurak ex', sets).name, 'Glurak ex', 'kurze Wörter gehören zum Namen');
  assert.deepEqual(anfrageZerlegen('Paradoxrift', sets), { name: 'Paradoxrift', nummer: '', gesamt: 0, setWoerter: [] }, 'ein Set-Wort allein wird als Name gesucht');
  assert.deepEqual(anfrageZerlegen('Pikachu 25 100', sets), { name: 'Pikachu 25', nummer: '100', gesamt: 0, setWoerter: [] }, 'Pokémon-Name, der auch in einem Set-Namen steht, bleibt der Name');
  assert.deepEqual(anfrageZerlegen('Pikachu Paradoxrift', sets), { name: 'Pikachu', nummer: '', gesamt: 0, setWoerter: ['paradoxrift'] });
  assert.deepEqual(anfrageZerlegen('Paradoxrift 262', sets), { name: 'Paradoxrift', nummer: '262', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen('', sets), { name: '', nummer: '', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen(null), { name: '', nummer: '', gesamt: 0, setWoerter: [] });
});

test('Nummern: führende Nullen und Groß-/Kleinschreibung sind egal', () => {
  assert.ok(nummerGleich('006', '6'));
  assert.ok(nummerGleich('GG01', 'gg1'));
  assert.ok(nummerGleich('10', '010'));
  assert.ok(!nummerGleich('100', '10'));
  assert.ok(!nummerGleich('60', '6'));
  assert.ok(nummerGleich('0', '000'));
});

test('Treffer eingrenzen mit echten Daten', () => {
  assert.equal(eingrenzen('Glurak').length, glurak.length, 'ohne Zusatz bleibt alles');
  assert.deepEqual(eingrenzen('Glurak 006'), glurak.filter((k) => nummerGleich(k.localId, '6')).map((k) => k.id));
  assert.ok(eingrenzen('Glurak 006').includes('sv03.5-006'));
  // Zwei Sets haben 165 Karten (151 und Expedition): beide Glurak Nr. 6 sind richtige Treffer, sonst keiner.
  assert.deepEqual(eingrenzen('Glurak 006/165').sort(), ['ecard1-6', 'sv03.5-006']);
  assert.deepEqual(eingrenzen('Glurak 6/165').sort(), ['ecard1-6', 'sv03.5-006']);
  assert.ok(eingrenzen('151 Glurak').includes('sv03.5-006'), '„151“ passt auf den Set-Namen');
  assert.ok(eingrenzen('151 Glurak').every((id) => id.startsWith('sv03.5-') || nummerGleich(glurak.find((k) => k.id === id).localId, '151')));
  const basis = eingrenzen('Glurak Grundset');
  assert.ok(basis.length >= 1 && basis.every((id) => setVon(setIdAusKartenId(id)).name.includes('Grundset')));
  assert.deepEqual(eingrenzen('Glurak 999/999'), []);
});

test('Sets zu „Nummer/Gesamt“ finden', () => {
  assert.ok(setsMitGesamt(sets, 165).includes('sv03.5'));
  assert.deepEqual(setsMitGesamt(sets, 99999), []);
});

test('Serien: aus Bild-Adresse oder Kennung; Pocket-Karten bleiben draußen', () => {
  const s = (id) => sets.find((x) => x.id === id);
  assert.equal(serieVonSet(s('sv04')), 'sv');
  assert.equal(serieVonSet(s('base1')), 'base', 'ohne Bild: aus der Kennung');
  assert.equal(serieVonSet(s('me06')), 'me');
  assert.equal(serieVonSet(s('swsh12.5gg')), 'swsh');
  assert.equal(serieVonSet(s('exu')), 'ex');
  assert.equal(serieVonSet(s('sm3.5')), 'sm');
  assert.equal(serieVonSet(s('svp')), 'sv');
  assert.equal(serieVonSet({ id: 'ecard2' }), 'ecard', '„ecard“ wird nicht mit „ex“ verwechselt');
  assert.equal(serieVonSet({ id: 'ganzneu1' }), 'weitere');
  for (const id of ['P-A', 'A1a', 'A2', 'A3', 'B1a', 'B2a']) assert.ok(istPocket(s(id)), id);
  assert.ok(!istPocket(s('sv04')));
  const gruppen = nachSerien(sets);
  assert.equal(gruppen[0].id, 'me');
  assert.equal(gruppen[1].name, 'Karmesin & Purpur');
  assert.ok(!gruppen.some((g) => g.id === 'tcgp'));
  assert.ok(gruppen.every((g) => g.sets.length > 0));
  const gezeigt = gruppen.reduce((n, g) => n + g.sets.length, 0);
  assert.equal(gezeigt, sets.filter((x) => !istPocket(x)).length, 'jedes gedruckte Set steht in genau einer Gruppe');
  assert.ok(gruppen.find((g) => g.id === 'weitere').sets.length <= 6, 'nur wenige Sets bleiben unzugeordnet');
});

test('Ersatzbild (englisch)', () => {
  assert.equal(ersatzBild('base', 'base1', '4'), 'https://assets.tcgdex.net/en/base/base1/4');
  assert.equal(ersatzBild('weitere', 'x', '1'), null);
  assert.equal(ersatzBild('sv', '', '1'), null);
  assert.equal(ersatzBild(undefined, 'sv04', '1'), null);
});
