import test from 'node:test';
import assert from 'node:assert/strict';
import { leererStand, setzeAnzahl } from '../js/logik/sammlung.js';
import { preisAusApi, stueckpreis, kartenwert, gesamtwert, ohnePreis, verlaufEintragen, veraenderung, datumHeute } from '../js/logik/preise.js';

// Echte Antwortform von TCGdex (gekürzt)
const api = { cardmarket: { updated: '2026-12-01T16:33:31.859Z', unit: 'EUR', idProduct: 733601, avg: 8.13, low: 3.44, trend: 7.53, avg1: 6.74, avg7: 7.07, avg30: 7.94, 'avg-holo': null, 'trend-holo': 0, 'avg30-holo': null } };

test('preisAusApi liest Cardmarket-Werte, 0 und null gelten als unbekannt', () => {
  const p = preisAusApi(api);
  assert.equal(p.trend, 7.53);
  assert.equal(p.schnitt30, 7.94);
  assert.equal(p.ab, 3.44);
  assert.equal(p.trendFolie, null);
  assert.equal(p.produkt, 733601);
  assert.equal(preisAusApi(undefined), null);
  assert.equal(preisAusApi({ tcgplayer: {} }), null);
  assert.equal(preisAusApi({ cardmarket: { trend: 0, avg30: null } }), null);
});

test('stueckpreis: Reverse nutzt den Folienpreis, sonst Trend mit Ausweichwerten', () => {
  assert.equal(stueckpreis({ trend: 2, trendFolie: 5 }, 'normal'), 2);
  assert.equal(stueckpreis({ trend: 2, trendFolie: 5 }, 'reverse'), 5);
  assert.equal(stueckpreis({ trend: 2, trendFolie: null }, 'reverse'), 2);
  assert.equal(stueckpreis({ trend: null, schnitt30: 3 }, 'holo'), 3);
  assert.equal(stueckpreis({ trend: null, trendFolie: 4 }, 'normal'), 4);
  assert.equal(stueckpreis(null, 'normal'), null);
});

test('Kartenwert und Gesamtwert rechnen je Variante und runden auf Cent', () => {
  const s = leererStand();
  setzeAnzahl(s, { id: 'a-1', name: 'A', preis: { trend: 0.1, trendFolie: 1.25 } }, 'normal', 3);
  setzeAnzahl(s, { id: 'a-1', name: 'A' }, 'reverse', 2);
  setzeAnzahl(s, { id: 'b-1', name: 'B' }, 'normal', 5);
  assert.equal(kartenwert(s.karten['a-1']), 2.8);
  assert.equal(gesamtwert(s), 2.8);
  assert.equal(ohnePreis(s), 1);
});

test('Verlauf: ein Eintrag pro Tag, gleicher Tag wird überschrieben', () => {
  const s = leererStand();
  setzeAnzahl(s, { id: 'a-1', name: 'A', preis: { trend: 10 } }, 'normal', 1);
  verlaufEintragen(s, '2026-12-01');
  assert.equal(veraenderung(s), null);
  setzeAnzahl(s, { id: 'a-1' }, 'normal', 2);
  verlaufEintragen(s, '2026-12-01');
  assert.deepEqual(s.verlauf, [{ datum: '2026-12-01', wert: 20, schnitt: 20, karten: 2 }]); // ohne 30-Tage-Schnitt gilt der Trend
  s.karten['a-1'].preis.trend = 12.5;
  verlaufEintragen(s, '2026-12-02');
  assert.equal(s.verlauf.length, 2);
  assert.deepEqual(veraenderung(s), { differenz: 5, datum: '2026-12-01' });
  verlaufEintragen(s, '2026-11-30'); // Uhr zurückgestellt: nichts kaputt machen
  assert.equal(s.verlauf.length, 2);
});

test('datumHeute nutzt das lokale Datum', () => {
  assert.equal(datumHeute(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
