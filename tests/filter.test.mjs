import test from 'node:test';
import assert from 'node:assert/strict';
import { filtern, filterAuswahl, auswertung, wertJeSet } from '../js/logik/filter.js';
import { leererStand, setzeAnzahl, merkmalSetzen, freieVarianten, ergaenzen } from '../js/logik/sammlung.js';

function sammlung() {
  const s = leererStand();
  const k = (id, name, setId, setName, selten, preis) => ({ id, name, nr: id.split('-')[1], setId, setName, selten, preis: preis ? { trend: preis, trendFolie: preis * 2 } : null });
  setzeAnzahl(s, k('sv04-001', 'Gehweiher', 'sv04', 'Paradoxrift', 'Häufig', 0.03), 'normal', 3, 1);
  setzeAnzahl(s, k('sv04-262', 'Donnersichel-ex', 'sv04', 'Paradoxrift', 'Hyper Selten', 4.65), 'holo', 1, 1);
  setzeAnzahl(s, k('sv03.5-006', 'Glurak-ex', 'sv03.5', '151', 'Doppelselten', 7.5), 'holo', 1, 1);
  setzeAnzahl(s, k('sv03.5-001', 'Bisasam', 'sv03.5', '151', 'Häufig', 0.2), 'normal', 1, 1);
  setzeAnzahl(s, k('sv03.5-001', 'Bisasam'), 'reverse', 1, 1);
  setzeAnzahl(s, k('me06-134', 'Nitro-Fire-Energie', 'me06', 'Delta-Herrschaft', 'Ultra Selten', 0), 'holo', 1, 1);
  return s;
}
const ids = (l) => l.map((k) => k.id).sort();

test('Filtern nach Text, Set, Seltenheit und Besonderheiten', () => {
  const karten = Object.values(sammlung().karten);
  assert.equal(filtern(karten).length, 5);
  assert.deepEqual(ids(filtern(karten, { setId: 'sv04' })), ['sv04-001', 'sv04-262']);
  assert.deepEqual(ids(filtern(karten, { selten: 'Häufig' })), ['sv03.5-001', 'sv04-001']);
  assert.deepEqual(ids(filtern(karten, { nur: 'mehrfach' })), ['sv03.5-001', 'sv04-001'], 'mehrfach = mindestens zwei Exemplare, auch über Varianten hinweg');
  assert.deepEqual(ids(filtern(karten, { nur: 'ohnePreis' })), ['me06-134']);
  assert.deepEqual(ids(filtern(karten, { text: 'glu' })), ['sv03.5-006']);
  assert.deepEqual(ids(filtern(karten, { text: '151' })), ['sv03.5-001', 'sv03.5-006'], 'Text trifft auch den Set-Namen');
  assert.deepEqual(ids(filtern(karten, { text: '262' })), ['sv04-262'], 'Text trifft die genaue Nummer');
  assert.deepEqual(ids(filtern(karten, { setId: 'sv04', selten: 'Häufig', nur: 'mehrfach', text: 'geh' })), ['sv04-001'], 'Filter wirken zusammen');
  assert.deepEqual(filtern(karten, { setId: 'gibtsnicht' }), []);
});

test('Auswahlmöglichkeiten und Auswertung', () => {
  const s = sammlung();
  const karten = Object.values(s.karten);
  const a = filterAuswahl(karten);
  assert.deepEqual(a.sets.map((x) => [x.name, x.zahl]), [['151', 2], ['Delta-Herrschaft', 1], ['Paradoxrift', 2]]);
  assert.deepEqual(a.selten[0], { name: 'Häufig', zahl: 2 });
  assert.deepEqual(auswertung(karten), { verschiedene: 5, stueck: 8, doppelte: 3, wert: 12.84 });
  assert.deepEqual(auswertung([]), { verschiedene: 0, stueck: 0, doppelte: 0, wert: 0 });
  assert.deepEqual(wertJeSet(s), { sv04: 4.74, 'sv03.5': 8.1, me06: 0 });
});

test('Angaben zu Exemplaren setzen, ändern, entfernen', () => {
  const s = sammlung();
  const id = 'sv04-001'; // 3× normal
  assert.deepEqual(freieVarianten(s.karten[id]), ['normal']);
  assert.equal(merkmalSetzen(s, id, null, { v: 'normal', zustand: 'PL', kaufpreis: '0,5x' }, 100), true);
  assert.deepEqual(s.karten[id].merkmale, [{ v: 'normal', zustand: 'PL' }], 'ungültiger Preis wird weggelassen');
  assert.equal(s.karten[id].geaendert, 100, 'zählt als Änderung der Sammlung (für den Abgleich)');
  assert.equal(merkmalSetzen(s, id, 0, { v: 'normal', zustand: 'PL', kaufpreis: 0.5, kaufdatum: '2026-12-01', notiz: 'Flohmarkt' }, 200), true);
  assert.deepEqual(s.karten[id].merkmale[0], { v: 'normal', zustand: 'PL', kaufpreis: 0.5, kaufdatum: '2026-12-01', notiz: 'Flohmarkt' });
  assert.equal(merkmalSetzen(s, id, 0, { v: 'normal', zustand: 'PL', kaufpreis: 0.5, kaufdatum: '2026-12-01', notiz: 'Flohmarkt' }, 300), false, 'nichts geändert');
  assert.equal(s.karten[id].geaendert, 200);
  merkmalSetzen(s, id, null, { v: 'normal', zustand: 'LP' }, 300);
  merkmalSetzen(s, id, null, { v: 'normal', zustand: 'PO' }, 300);
  assert.equal(merkmalSetzen(s, id, null, { v: 'normal', zustand: 'GD' }, 300), false, 'nicht mehr Angaben als Exemplare');
  assert.equal(merkmalSetzen(s, id, null, { v: 'holo', zustand: 'GD' }, 300), false, 'Variante, die man nicht hat');
  assert.deepEqual(freieVarianten(s.karten[id]), []);
  assert.equal(merkmalSetzen(s, id, 1, null, 400), true);
  assert.deepEqual(s.karten[id].merkmale.map((m) => m.zustand), ['PL', 'PO']);
  assert.equal(merkmalSetzen(s, id, 0, { v: 'normal' }, 500), true, 'Angabe ohne Inhalt = entfernen');
  assert.deepEqual(s.karten[id].merkmale.map((m) => m.zustand), ['PO']);
  assert.equal(merkmalSetzen(s, id, 7, { v: 'normal', zustand: 'PL' }, 600), false);
  assert.equal(merkmalSetzen(s, id, 7, null, 600), false);
  assert.equal(merkmalSetzen(s, 'gibt-es-nicht', null, { v: 'normal', zustand: 'PL' }, 600), false);
  assert.deepEqual(ergaenzen(JSON.parse(JSON.stringify(s))), s);
  // Variante einer Angabe wechseln (Bisasam: 1× normal, 1× reverse)
  merkmalSetzen(s, 'sv03.5-001', null, { v: 'normal', zustand: 'PL' }, 700);
  assert.equal(merkmalSetzen(s, 'sv03.5-001', 0, { v: 'reverse', zustand: 'PL' }, 800), true);
  assert.deepEqual(freieVarianten(s.karten['sv03.5-001']), ['normal']);
});
