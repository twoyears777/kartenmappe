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

const z = (text) => anfrageZerlegen(text, sets);
test('Eingabe zerlegen: Name, Nummer, Nummer/Gesamt, Set-Wörter', () => {
  assert.deepEqual(z('Glurak'), { name: 'Glurak', ganzerName: 'Glurak', nummer: '', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z('  Glurak   006 '), { name: 'Glurak', ganzerName: 'Glurak', nummer: '006', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z('006/165'), { name: '', ganzerName: '', nummer: '006', gesamt: 165, setWoerter: [] });
  assert.deepEqual(z('Glurak 6/165'), { name: 'Glurak', ganzerName: 'Glurak', nummer: '6', gesamt: 165, setWoerter: [] });
  assert.deepEqual(z('151 Glurak'), { name: 'Glurak', ganzerName: 'Glurak', nummer: '151', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z('Paradoxrift Morpeko'), { name: 'Morpeko', ganzerName: 'Paradoxrift Morpeko', nummer: '', gesamt: 0, setWoerter: ['paradoxrift'] });
  assert.deepEqual(z('Morpeko paradox').setWoerter, ['paradox'], 'Wortanfang genügt');
  assert.equal(z('Glurak ex').name, 'Glurak ex', 'kurze Wörter gehören zum Namen');
  assert.deepEqual(z('Paradoxrift'), { name: 'Paradoxrift', ganzerName: 'Paradoxrift', nummer: '', gesamt: 0, setWoerter: [] }, 'ein Set-Wort allein wird als Name gesucht');
  assert.deepEqual(z('Pikachu 25 100'), { name: 'Pikachu 25', ganzerName: 'Pikachu 25', nummer: '100', gesamt: 0, setWoerter: [] }, 'die letzte Zahl ist die Nummer');
  assert.deepEqual(z('Pikachu Paradoxrift'), { name: 'Pikachu', ganzerName: 'Pikachu Paradoxrift', nummer: '', gesamt: 0, setWoerter: ['paradoxrift'] });
  assert.deepEqual(z('Paradoxrift 262'), { name: 'Paradoxrift', ganzerName: 'Paradoxrift', nummer: '262', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z(''), { name: '', ganzerName: '', nummer: '', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen(null), { name: '', ganzerName: '', nummer: '', gesamt: 0, setWoerter: [] });
});

test('Kartennamen, deren Wörter auch in Set-Namen stehen: der ganze Name bleibt suchbar', () => {
  // „Pikachu“ steht im Set „Meisterdetektiv Pikachu“, die Karte selbst liegt in einem anderen Set.
  const a = z('Pikachu & Zekrom');
  assert.equal(a.ganzerName, 'Pikachu & Zekrom', 'in der getippten Reihenfolge');
  assert.equal(z('Team Rockets Mewtu').ganzerName, 'Team Rockets Mewtu');
  assert.equal(z('Arceus & Dialga 156').ganzerName, 'Arceus & Dialga');
});

test('Nummern mit Kürzel, wie sie auf der Karte stehen', () => {
  assert.deepEqual([z('Glurak TG12/TG30').name, z('Glurak TG12/TG30').nummer, z('Glurak TG12/TG30').gesamt], ['Glurak', 'TG12', 0]);
  assert.deepEqual([z('GG01/GG70').nummer, z('GG01/GG70').gesamt], ['GG01', 0]);
  assert.deepEqual([z('Glurak SWSH050').name, z('Glurak SWSH050').nummer], ['Glurak', 'SWSH050']);
  assert.equal(z('Glurak HGSS01').nummer, 'HGSS01');
  assert.equal(z('Glurak 12a').nummer, '12a');
  assert.equal(z('Glurak RC1/RC32').nummer, 'RC1');
  assert.equal(z('Glurak GG01').nummer, 'GG01');
  assert.equal(z('Porygon2').name, 'Porygon2', 'Pokémon-Namen mit Ziffer bleiben Namen');
  assert.equal(z('Porygon2').nummer, '');
  // mit echten Daten: SWSH-Promos von Glurak
  const promo = trefferEingrenzen(glurak, z('Glurak SWSH050'), setIdAusKartenId, setVon);
  assert.ok(promo.length >= 1 && promo.every((k) => nummerGleich(k.localId, 'SWSH050')));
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
  assert.equal(serieVonSet(s('cel25cc')), 'swsh');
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
