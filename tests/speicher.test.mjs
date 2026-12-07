import test from 'node:test';
import assert from 'node:assert/strict';
import { lesen, schreiben, vorherMerken, vorherLesen, vorherVergessen, vorherListe, tagLesen, SCHLUESSEL, belegung } from '../js/daten/speicher.js';
import { leererStand, setzeAnzahl, FORMAT } from '../js/logik/sammlung.js';

// Nachbau von localStorage; grenze = höchste Gesamtzahl Zeichen, danach wirft setItem wie ein voller Speicher.
function lager(grenze = Infinity) {
  const daten = new Map();
  return {
    daten,
    getItem: (k) => (daten.has(k) ? daten.get(k) : null),
    setItem(k, v) {
      const groesse = [...daten.entries()].reduce((s, [a, b]) => s + (a === k ? 0 : b.length), 0) + String(v).length;
      if (groesse > grenze) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      daten.set(k, String(v));
    },
    removeItem: (k) => daten.delete(k),
  };
}
const mit = (n) => {
  const s = leererStand();
  for (let i = 1; i <= n; i++) setzeAnzahl(s, { id: 'a-' + i, name: 'Karte ' + i }, 'normal', 1, 1000);
  return s;
};

test('Neu: leerer Speicher ergibt einen leeren Stand', () => {
  assert.deepEqual(lesen(lager()), { stand: leererStand(), zustand: 'neu' });
});

test('Schreiben und Lesen ergeben denselben Stand', () => {
  const l = lager();
  const s = mit(3);
  assert.deepEqual(schreiben(l, s, '2026-12-02'), { ok: true });
  assert.deepEqual(lesen(l), { stand: s, zustand: 'ok' });
  assert.ok(belegung(l) > 0);
});

test('Tagessicherung: einmal täglich wird der Stand vom Tagesbeginn aufgehoben', () => {
  const l = lager();
  schreiben(l, mit(1), '2026-12-01');
  assert.equal(l.getItem(SCHLUESSEL.tag), null, 'beim allerersten Schreiben gibt es noch nichts zu sichern');
  schreiben(l, mit(2), '2026-12-01');
  assert.equal(l.getItem(SCHLUESSEL.tag), null, 'am selben Tag bleibt die Sicherung unberührt');
  schreiben(l, mit(3), '2026-12-02');
  assert.equal(Object.keys(JSON.parse(l.getItem(SCHLUESSEL.tag)).karten).length, 2, 'Stand von gestern Abend');
  schreiben(l, mit(4), '2026-12-02');
  assert.equal(Object.keys(JSON.parse(l.getItem(SCHLUESSEL.tag)).karten).length, 2, 'wird am selben Tag nicht überschrieben');
});

test('Beschädigter Stand: Rohtext wird aufgehoben und die Tagessicherung geladen', () => {
  const l = lager();
  schreiben(l, mit(2), '2026-12-01');
  schreiben(l, mit(3), '2026-12-02');
  l.setItem(SCHLUESSEL.stand, '{"karten":{"a-1":{"varian');
  const ergebnis = lesen(l);
  assert.equal(ergebnis.zustand, 'wiederhergestellt');
  assert.equal(Object.keys(ergebnis.stand.karten).length, 2);
  assert.equal(l.getItem(SCHLUESSEL.defekt), '{"karten":{"a-1":{"varian');
});

test('Beschädigter Stand ohne Sicherung: leer starten, aber den Rohtext nicht wegwerfen', () => {
  for (const kaputt of ['kein json', '[]', '"text"', '{"andere":"app"}', 'null']) {
    const l = lager();
    l.setItem(SCHLUESSEL.stand, kaputt);
    const ergebnis = lesen(l);
    assert.equal(ergebnis.zustand, 'defekt', kaputt);
    assert.deepEqual(ergebnis.stand, leererStand());
    assert.equal(l.getItem(SCHLUESSEL.defekt), kaputt);
  }
});

test('Voller Speicher: Fehler wird gemeldet, der bisherige Stand bleibt erhalten', () => {
  const l = lager(700);
  assert.deepEqual(schreiben(l, mit(1), '2026-12-02'), { ok: true });
  const vorher = l.getItem(SCHLUESSEL.stand);
  assert.deepEqual(schreiben(l, mit(40), '2026-12-02'), { ok: false, grund: 'voll' });
  assert.equal(l.getItem(SCHLUESSEL.stand), vorher, 'kein halb geschriebener Stand');
  assert.equal(lesen(l).zustand, 'ok');
});

test('Voller Speicher: Hilfskopien werden geopfert, damit die Sammlung selbst gespeichert werden kann', () => {
  const l = lager(2000);
  schreiben(l, mit(4), '2026-12-01');
  vorherMerken(l, 'Test', 5);
  assert.ok(l.getItem(SCHLUESSEL.vorher));
  const ergebnis = schreiben(l, mit(7), '2026-12-01');
  assert.deepEqual(ergebnis, { ok: true, geopfert: [SCHLUESSEL.vorher] }, 'meldet, dass der Vorher-Stand weichen musste');
  assert.equal(l.getItem(SCHLUESSEL.vorher), null);
  assert.equal(Object.keys(lesen(l).stand.karten).length, 7);
});

test('Voller Speicher: notfalls weicht auch die Tagessicherung, die Sammlung selbst geht vor', () => {
  const l = lager(2100);
  schreiben(l, mit(5), '2026-12-01');
  schreiben(l, mit(5), '2026-12-02'); // legt die Tagessicherung an
  assert.ok(l.getItem(SCHLUESSEL.tag));
  assert.deepEqual(schreiben(l, mit(8), '2026-12-02'), { ok: true, geopfert: [SCHLUESSEL.tag] });
  assert.equal(l.getItem(SCHLUESSEL.tag), null);
  assert.equal(l.getItem(SCHLUESSEL.tagDatum), '2026-12-02', 'Datum bleibt: der geänderte Stand wird nicht zur „Tagessicherung“');
  assert.equal(Object.keys(lesen(l).stand.karten).length, 8);
  // Reicht auch das nicht, bleibt der bisherige Stand unangetastet
  const vorher = l.getItem(SCHLUESSEL.stand);
  assert.deepEqual(schreiben(l, mit(40), '2026-12-02'), { ok: false, grund: 'voll' });
  assert.equal(l.getItem(SCHLUESSEL.stand), vorher);
});

test('Speicher, der gar nicht schreiben lässt, wird als gesperrt gemeldet', () => {
  const l = { getItem: () => null, setItem: () => { throw new Error('SecurityError'); }, removeItem: () => {} };
  assert.deepEqual(schreiben(l, mit(1), '2026-12-02'), { ok: false, grund: 'gesperrt' });
  const stumm = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  assert.deepEqual(schreiben(stumm, mit(1), '2026-12-02'), { ok: false, grund: 'gesperrt' }, 'Gegenprobe erkennt stilles Verwerfen');
  const wirft = { getItem: () => { throw new Error('zu'); }, setItem: () => { throw new Error('zu'); }, removeItem: () => { throw new Error('zu'); } };
  assert.equal(lesen(wirft).zustand, 'neu');
  assert.equal(schreiben(wirft, mit(1), '2026-12-02').ok, false);
});

test('Vorher-Stand: merken, lesen, vergessen', () => {
  const l = lager();
  assert.equal(vorherMerken(l, 'Import', 5), 'nichts', 'ohne gespeicherten Stand gibt es nichts zu merken');
  assert.equal(vorherLesen(l), null);
  schreiben(l, mit(2), '2026-12-02');
  assert.equal(vorherMerken(l, 'Import', 5), 'ok');
  schreiben(l, mit(9), '2026-12-02');
  const v = vorherLesen(l);
  assert.equal(v.grund, 'Import');
  assert.equal(v.zeit, 5);
  assert.equal(Object.keys(v.stand.karten).length, 2);
  vorherVergessen(l);
  assert.equal(vorherLesen(l), null);
  l.setItem(SCHLUESSEL.vorher, 'kaputt');
  assert.equal(vorherLesen(l), null);
});

test('Vorher-Stand lässt sich nicht aufheben (kein Platz): Fehler wird gemeldet, der ältere bleibt mit seinem eigenen Grund und Datum stehen', () => {
  const l = lager(1900);
  schreiben(l, mit(2), '2026-12-02');
  assert.equal(vorherMerken(l, 'alt', 1), 'ok');
  schreiben(l, mit(5), '2026-12-02');
  assert.equal(vorherMerken(l, 'neu', 2), 'fehler');
  assert.deepEqual(vorherListe(l).map((v) => [v.nr, v.grund, v.zeit]), [[1, 'alt', 1]], 'nichts Neues behauptet, nichts Altes verloren');
  assert.equal(Object.keys(lesen(l).stand.karten).length, 5, 'die Sammlung selbst ist unberührt');
});

test('Leere Sammlung: nichts aufzuheben, frühere Stände bleiben', () => {
  const l = lager();
  schreiben(l, mit(2), '2026-12-02');
  vorherMerken(l, 'alt', 1);
  schreiben(l, leererStand(), '2026-12-02');
  assert.equal(vorherMerken(l, 'Import', 2), 'nichts');
  assert.equal(vorherLesen(l).grund, 'alt');
});

test('Drei Vorher-Stände: der jüngste zuerst, der vierte verdrängt den ältesten; einzeln entfernen lässt die übrigen aufrücken', () => {
  const l = lager();
  for (const [i, n] of [2, 3, 4, 5].entries()) {
    schreiben(l, mit(n), '2026-12-02');
    assert.equal(vorherMerken(l, 'Schritt ' + (i + 1), 10 + i), 'ok');
  }
  const karten = () => vorherListe(l).map((v) => [v.nr, v.grund, Object.keys(v.stand.karten).length]);
  assert.deepEqual(karten(), [[1, 'Schritt 4', 5], [2, 'Schritt 3', 4], [3, 'Schritt 2', 3]]);
  assert.equal(vorherLesen(l).grund, 'Schritt 4');
  vorherVergessen(l, 2);
  assert.deepEqual(karten(), [[1, 'Schritt 4', 5], [2, 'Schritt 2', 3]]);
  vorherVergessen(l);
  assert.deepEqual(karten(), [[1, 'Schritt 2', 3]]);
  vorherVergessen(l, 3);
  assert.deepEqual(karten(), [[1, 'Schritt 2', 3]], 'ein leerer Platz ändert nichts');
  // Ein unlesbarer Platz in der Mitte wird übersprungen
  schreiben(l, mit(6), '2026-12-02');
  vorherMerken(l, 'Schritt 5', 20);
  l.setItem(SCHLUESSEL.vorher2, 'kaputt');
  assert.deepEqual(karten(), [[1, 'Schritt 5', 6]]);
});

test('Wenig Platz: Für den neuen Vorher-Stand weichen die ältesten zuerst; reicht es für die Sammlung nicht, erst die älteren Kopien', () => {
  const eins = JSON.stringify(mit(3)).length;
  const l = lager(eins * 4 + 400); // Sammlung, Tagessicherung und zwei Vorher-Stände passen, ein dritter nicht
  schreiben(l, mit(3), '2026-12-01');
  for (const z of [1, 2, 3]) {
    schreiben(l, mit(3), '2026-12-02');
    assert.equal(vorherMerken(l, 'Schritt ' + z, z), 'ok');
  }
  assert.deepEqual(vorherListe(l).map((v) => v.grund), ['Schritt 3', 'Schritt 2'], 'der älteste ist gewichen');
  // Die Sammlung wächst: Erst die älteren Vorher-Stände gehen, der jüngste zuletzt, die Tagessicherung ganz zuletzt.
  const ergebnis = schreiben(l, mit(6), '2026-12-02');
  assert.equal(ergebnis.ok, true);
  assert.ok(ergebnis.geopfert.includes(SCHLUESSEL.vorher2) && !ergebnis.geopfert.includes(SCHLUESSEL.vorher), ergebnis.geopfert.join());
  assert.deepEqual(vorherListe(l).map((v) => v.grund), ['Schritt 3']);
  assert.ok(tagLesen(l));
});

test('Tagessicherung lesen: Stand vor der ersten Änderung des Tages, mit Datum', () => {
  const l = lager();
  assert.equal(tagLesen(l), null);
  schreiben(l, mit(2), '2026-12-01');
  assert.equal(tagLesen(l), null, 'am ersten Tag gab es vorher nichts');
  schreiben(l, mit(5), '2026-12-02');
  schreiben(l, mit(7), '2026-12-02');
  const t = tagLesen(l);
  assert.equal(t.datum, '2026-12-02');
  assert.equal(Object.keys(t.stand.karten).length, 2);
  assert.equal(t.ohneEtiketten, false);
  // Eine Tagessicherung von vor 0.9.0 sagt über Etiketten nichts aus
  l.setItem(SCHLUESSEL.tag, JSON.stringify({ ...mit(2), version: 2 }));
  assert.equal(tagLesen(l).ohneEtiketten, true);
  l.setItem(SCHLUESSEL.vorher, JSON.stringify({ grund: 'alt', zeit: 1, stand: { ...mit(2), version: 2 } }));
  assert.equal(vorherLesen(l).ohneEtiketten, true);
});

test('Stand aus einer neueren App-Version im Speicher: Vorher-Stände werden nicht angefasst; ein neuerer Vorher-Stand wird nicht angeboten', () => {
  const l = lager();
  schreiben(l, mit(2), '2026-12-02');
  vorherMerken(l, 'alt', 1);
  l.setItem(SCHLUESSEL.stand, JSON.stringify({ ...mit(4), version: FORMAT + 1 }));
  assert.equal(vorherMerken(l, 'neu', 2), 'fehler');
  assert.deepEqual(vorherListe(l).map((v) => v.grund), ['alt']);
  l.setItem(SCHLUESSEL.vorher2, JSON.stringify({ grund: 'aus der Zukunft', zeit: 3, stand: { ...mit(4), version: FORMAT + 1 } }));
  assert.deepEqual(vorherListe(l).map((v) => v.grund), ['alt']);
});

test('Beschädigter Stand ohne Tagessicherung: der Vorher-Stand rettet die Sammlung', () => {
  const l = lager();
  schreiben(l, mit(3), '2026-12-02');
  vorherMerken(l, 'Import', 5);
  l.setItem(SCHLUESSEL.stand, 'kaputt');
  const ergebnis = lesen(l);
  assert.equal(ergebnis.zustand, 'wiederhergestellt');
  assert.equal(Object.keys(ergebnis.stand.karten).length, 3);
});

// ---- Stand aus einer neueren App-Version (seit 0.9.0) ----

test('Stand aus einer neueren App-Version: lesbar zum Ansehen, wird aber nie überschrieben', () => {
  const l = lager();
  const neuer = JSON.stringify({ version: FORMAT + 1, karten: mit(2).karten, entfernt: {}, verlauf: [], zukunft: { x: 1 } });
  l.setItem(SCHLUESSEL.stand, neuer);
  const gelesen = lesen(l);
  assert.equal(gelesen.zustand, 'neuer');
  assert.equal(Object.keys(gelesen.stand.karten).length, 2, 'was diese Version versteht, wird gezeigt');
  assert.equal(l.getItem(SCHLUESSEL.defekt), null, 'gilt nicht als beschädigt');
  assert.deepEqual(schreiben(l, gelesen.stand, '2026-12-07'), { ok: false, grund: 'neuer' });
  assert.equal(l.getItem(SCHLUESSEL.stand), neuer, 'unverändert');
  assert.equal(l.getItem(SCHLUESSEL.tag), null, 'auch keine (unvollständige) Tagessicherung');
});

test('Neuere Version wird auch erkannt, wenn „version“ nicht vorn steht; gleiche und ältere Formate werden normal geschrieben', () => {
  const l = lager();
  l.setItem(SCHLUESSEL.stand, JSON.stringify({ karten: mit(1).karten, version: FORMAT + 5 }));
  assert.equal(lesen(l).zustand, 'neuer');
  assert.equal(schreiben(l, mit(1), '2026-12-07').grund, 'neuer');
  for (const version of [FORMAT, 2, 1, undefined, 'x']) {
    const m = lager();
    m.setItem(SCHLUESSEL.stand, JSON.stringify({ version, karten: mit(1).karten }));
    assert.equal(lesen(m).zustand, 'ok', String(version));
    assert.deepEqual(schreiben(m, mit(3), '2026-12-07'), { ok: true }, String(version));
    assert.equal(lesen(m).stand.version, FORMAT);
  }
});

test('Beschädigter Stand: eine Tagessicherung aus einer neueren Version wird nicht (unvollständig) zurückgeholt', () => {
  const l = lager();
  l.setItem(SCHLUESSEL.stand, '{kaputt');
  l.setItem(SCHLUESSEL.tag, JSON.stringify({ version: FORMAT + 1, karten: mit(2).karten }));
  assert.equal(lesen(l).zustand, 'defekt');
});

test('vonAeltererVersion: erkennt, wenn eine ältere App-Version zuletzt gespeichert hat', async () => {
  const { vonAeltererVersion } = await import('../js/daten/speicher.js');
  const l = lager();
  assert.equal(vonAeltererVersion(l), false, 'nichts gespeichert');
  schreiben(l, mit(2), '2026-12-02');
  assert.equal(vonAeltererVersion(l), false);
  l.setItem(SCHLUESSEL.stand, JSON.stringify({ ...mit(2), version: FORMAT - 1 }));
  assert.equal(vonAeltererVersion(l), true);
  l.setItem(SCHLUESSEL.stand, JSON.stringify({ karten: mit(2).karten }));
  assert.equal(vonAeltererVersion(l), true, 'ganz ohne Versionsangabe: sehr alt');
  l.setItem(SCHLUESSEL.stand, JSON.stringify({ ...mit(2), version: FORMAT + 1 }));
  assert.equal(vonAeltererVersion(l), false);
  l.setItem(SCHLUESSEL.stand, 'kaputt');
  assert.equal(vonAeltererVersion(l), false);
});
