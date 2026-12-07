import test from 'node:test';
import assert from 'node:assert/strict';
import { neigung, istTipp, lichtreflex, folienArt, startVariante, NEIGUNG_MAX, TIPP_WEG, TIPP_ZEIT } from '../js/logik/karte3d.js';

test('neigung: folgt dem Finger und bleibt in Grenzen', () => {
  assert.deepEqual(neigung(0, 0, 300, 420), { x: 0, y: 0 });
  // halbe Kartenbreite nach rechts → volle Neigung um die senkrechte Achse
  assert.deepEqual(neigung(150, 0, 300, 420), { x: 0, y: NEIGUNG_MAX });
  assert.deepEqual(neigung(-75, 0, 300, 420), { x: 0, y: -NEIGUNG_MAX / 2 });
  // nach unten ziehen dreht die Vorderseite nach unten (x negativ)
  assert.deepEqual(neigung(0, 210, 300, 420), { x: -NEIGUNG_MAX, y: 0 });
  assert.deepEqual(neigung(0, -105, 300, 420), { x: NEIGUNG_MAX / 2, y: 0 });
  // weit über den Rand hinaus: nicht mehr als die Grenze
  assert.deepEqual(neigung(5000, -5000, 300, 420), { x: NEIGUNG_MAX, y: NEIGUNG_MAX });
});

test('neigung: unbrauchbare Eingaben ergeben keine kaputten Werte', () => {
  for (const [dx, dy, b, h] of [[NaN, 5, 300, 420], [10, undefined, 0, 0], ['x', null, -5, NaN], [Infinity, 1, 300, 420]]) {
    const n = neigung(dx, dy, b, h);
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), JSON.stringify(n));
    assert.ok(Math.abs(n.x) <= NEIGUNG_MAX && Math.abs(n.y) <= NEIGUNG_MAX);
  }
});

test('istTipp: kurz und fast ohne Weg', () => {
  assert.equal(istTipp(0, 0, 80), true);
  assert.equal(istTipp(6, -6, 200), true);
  assert.equal(istTipp(TIPP_WEG + 1, 0, 100), false, 'gezogen');
  assert.equal(istTipp(0, 0, TIPP_ZEIT + 1), false, 'lange gehalten');
  assert.equal(istTipp(0, 0, -5), false);
  assert.equal(istTipp(NaN, undefined, undefined), true, 'ohne Angaben: kein Weg, keine Zeit');
});

test('lichtreflex: liegt flach in der Mitte und wandert der Neigung entgegen', () => {
  assert.deepEqual(lichtreflex({ x: 0, y: 0 }), { x: 50, y: 50, staerke: 0.12 });
  const rechts = lichtreflex({ x: 0, y: NEIGUNG_MAX });
  assert.ok(rechts.x < 50 && rechts.y === 50);
  const oben = lichtreflex({ x: NEIGUNG_MAX, y: 0 });
  assert.ok(oben.y > 50 && oben.x === 50);
  assert.ok(rechts.staerke > 0.5 && rechts.staerke <= 1, 'geneigt deutlich stärker');
  // Werte außerhalb der Grenzen und Unsinn bleiben im Bild
  for (const n of [{ x: 999, y: -999 }, { x: NaN, y: 'a' }, null, undefined]) {
    const l = lichtreflex(n);
    assert.ok(l.x >= 0 && l.x <= 100 && l.y >= 0 && l.y <= 100 && l.staerke >= 0 && l.staerke <= 1, JSON.stringify(l));
  }
});

test('folienArt: Normal ohne, Reverse um das Bild, Holo je nach Seltenheit', () => {
  assert.equal(folienArt('normal', 'Häufig'), 'keine');
  assert.equal(folienArt('firstEdition', 'Selten'), 'keine');
  assert.equal(folienArt('reverse', 'Häufig'), 'umBild');
  assert.equal(folienArt('reverse', 'Doppelselten'), 'umBild');
  assert.equal(folienArt('holo', 'Selten'), 'bild');
  assert.equal(folienArt('holo', ' holografisch selten '), 'bild');
  assert.equal(folienArt('holo', 'Doppelselten'), 'flaeche');
  assert.equal(folienArt('holo', ''), 'flaeche', 'unbekannte Seltenheit: lieber die ganze Fläche');
  assert.equal(folienArt('holo', undefined), 'flaeche');
  assert.equal(folienArt(undefined, 'Selten'), 'keine');
});

test('startVariante: erst was man besitzt (glitzernd zuerst), sonst die übliche', () => {
  assert.equal(startVariante(['normal', 'reverse'], { normal: 2 }), 'normal');
  assert.equal(startVariante(['normal', 'reverse'], { normal: 2, reverse: 1 }), 'reverse');
  assert.equal(startVariante(['normal', 'holo', 'reverse'], { reverse: 1, holo: 1 }), 'holo');
  assert.equal(startVariante(['normal', 'reverse'], undefined), 'normal');
  assert.equal(startVariante(['holo', 'reverse'], {}), 'holo');
  assert.equal(startVariante(['normal', 'reverse'], { holo: 3 }), 'normal', 'Besitz, der nicht zur Wahl steht, zählt nicht');
  assert.equal(startVariante([], null), 'normal');
  assert.equal(startVariante(undefined, { reverse: 0 }), 'normal');
});
