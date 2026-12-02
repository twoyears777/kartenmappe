import test from 'node:test';
import assert from 'node:assert/strict';
import { leererStand, ergaenzen, setzeAnzahl, aktualisiereKarte, anzahl, kennzahlen, fortschrittJeSet, standardVariante, setIdAusKartenId } from '../js/logik/sammlung.js';

const glurak = { id: 'sv03.5-006', name: 'Glurak-ex', nr: '006', setId: 'sv03.5', setName: '151', verfuegbar: ['holo'] };
const bisasam = { id: 'sv03.5-001', name: 'Bisasam', nr: '001', setId: 'sv03.5', setName: '151', verfuegbar: ['normal', 'reverse'] };
const pikachu = { id: 'base1-58', name: 'Pikachu' };

test('Karte hinzufügen, erhöhen und wieder entfernen', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 1, 1000);
  assert.equal(s.karten[glurak.id].seit, 1000);
  setzeAnzahl(s, glurak, 'holo', 3, 2000);
  assert.equal(anzahl(s.karten[glurak.id]), 3);
  assert.equal(s.karten[glurak.id].seit, 1000, 'Hinzufüge-Zeitpunkt bleibt');
  setzeAnzahl(s, glurak, 'holo', 0);
  assert.equal(s.karten[glurak.id], undefined, 'Karte ohne Exemplare verschwindet');
});

test('Varianten werden getrennt gezählt', () => {
  const s = leererStand();
  setzeAnzahl(s, bisasam, 'normal', 2);
  setzeAnzahl(s, bisasam, 'reverse', 1);
  assert.deepEqual(s.karten[bisasam.id].varianten, { normal: 2, reverse: 1 });
  setzeAnzahl(s, bisasam, 'normal', 0);
  assert.deepEqual(s.karten[bisasam.id].varianten, { reverse: 1 });
});

test('Unsinnige Mengen werden begrenzt, unbekannte Variante abgelehnt', () => {
  const s = leererStand();
  setzeAnzahl(s, bisasam, 'normal', -5);
  assert.equal(s.karten[bisasam.id], undefined);
  setzeAnzahl(s, bisasam, 'normal', 5000);
  assert.equal(s.karten[bisasam.id].varianten.normal, 999);
  setzeAnzahl(s, bisasam, 'normal', 2.9);
  assert.equal(s.karten[bisasam.id].varianten.normal, 2);
  assert.throws(() => setzeAnzahl(s, bisasam, 'gold', 1));
});

test('Kennzahlen und Fortschritt je Set', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 2);
  setzeAnzahl(s, bisasam, 'normal', 1);
  setzeAnzahl(s, pikachu, 'normal', 4);
  assert.deepEqual(kennzahlen(s), { stueck: 7, verschiedene: 3 });
  assert.deepEqual(fortschrittJeSet(s), { 'sv03.5': 2, base1: 1 });
});

test('Set-Kennung wird aus der Karten-Kennung abgeleitet', () => {
  assert.equal(setIdAusKartenId('sv03.5-006'), 'sv03.5');
  assert.equal(setIdAusKartenId('30th-c-001'), '30th-c');
  assert.equal(setIdAusKartenId('ohne'), '');
});

test('Standardvariante: normal vor holo vor reverse', () => {
  assert.equal(standardVariante(['holo', 'reverse']), 'holo');
  assert.equal(standardVariante(['reverse', 'normal']), 'normal');
  assert.equal(standardVariante([]), 'normal');
  assert.equal(standardVariante(undefined), 'normal');
});

test('aktualisiereKarte überschreibt nicht mit leeren Werten', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 1);
  aktualisiereKarte(s, glurak.id, { name: '', selten: 'Doppelselten', bild: 'https://x/y' }, { trend: 7.5 });
  const k = s.karten[glurak.id];
  assert.equal(k.name, 'Glurak-ex');
  assert.equal(k.selten, 'Doppelselten');
  assert.equal(k.preis.trend, 7.5);
  aktualisiereKarte(s, 'gibt-es-nicht', { name: 'x' }, null); // darf nicht werfen
});

test('ergaenzen repariert kaputte und fremde Daten', () => {
  assert.deepEqual(ergaenzen(null), leererStand());
  assert.deepEqual(ergaenzen('quatsch'), leererStand());
  const s = ergaenzen({
    karten: {
      'base1-4': { name: 'Glurak', varianten: { holo: '2', gold: 9, normal: -1 } },
      'leer-1': { name: 'Leer', varianten: {} },
      'kaputt-1': null,
    },
    verlauf: [{ datum: '2026-12-02', wert: 5 }, { datum: '2026-12-01', wert: '3' }, { wert: 1 }, null],
    preiseStand: 123,
  });
  assert.deepEqual(Object.keys(s.karten), ['base1-4']);
  assert.deepEqual(s.karten['base1-4'].varianten, { holo: 2 });
  assert.equal(s.karten['base1-4'].setId, 'base1');
  assert.deepEqual(s.verlauf.map((e) => e.datum), ['2026-12-01', '2026-12-02']);
  assert.equal(s.preiseStand, 123);
});

test('Export und Wieder-Einlesen ergeben denselben Stand', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 2, 5);
  setzeAnzahl(s, bisasam, 'reverse', 1, 6);
  assert.deepEqual(ergaenzen(JSON.parse(JSON.stringify(s))), s);
});
