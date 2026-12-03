import test from 'node:test';
import assert from 'node:assert/strict';
import { zusammenfuehren, fingerabdruck } from '../js/logik/abgleich.js';
import { leererStand, setzeAnzahl, ergaenzen, aktualisiereKarte } from '../js/logik/sammlung.js';

const T = 1_800_000_000_000; // fester Zeitpunkt „jetzt“
const kopie = (s) => JSON.parse(JSON.stringify(s));
const A = { id: 'a-1', name: 'A' };
const B = { id: 'b-1', name: 'B' };
const C = { id: 'c-1', name: 'C' };
const gleich = (x, y) => assert.equal(fingerabdruck(x), fingerabdruck(y));

test('Zwei Geräte tragen verschiedene Karten ein: beide bleiben erhalten', () => {
  const handy = leererStand();
  const rechner = leererStand();
  setzeAnzahl(handy, A, 'normal', 1, T + 1);
  setzeAnzahl(rechner, B, 'holo', 2, T + 2);
  const m = zusammenfuehren(handy, rechner, T + 10);
  assert.deepEqual(Object.keys(m.karten).sort(), ['a-1', 'b-1']);
  assert.deepEqual(m.karten['b-1'].varianten, { holo: 2 });
});

test('Dieselbe Karte auf beiden Geräten geändert: die jüngere Änderung gilt', () => {
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 1, T);
  const handy = kopie(basis);
  const rechner = kopie(basis);
  setzeAnzahl(handy, A, 'normal', 3, T + 5);
  setzeAnzahl(rechner, A, 'normal', 2, T + 9);
  assert.deepEqual(zusammenfuehren(handy, rechner, T + 10).karten['a-1'].varianten, { normal: 2 });
  assert.deepEqual(zusammenfuehren(rechner, handy, T + 10).karten['a-1'].varianten, { normal: 2 });
});

test('Entfernen auf einem Gerät löscht die Karte auch auf dem anderen – aber nur, wenn es jünger ist', () => {
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 1, T);
  setzeAnzahl(basis, B, 'normal', 1, T);
  const handy = kopie(basis);
  const rechner = kopie(basis);
  setzeAnzahl(handy, A, 'normal', 0, T + 5); // entfernt A
  setzeAnzahl(handy, B, 'normal', 0, T + 5); // entfernt B …
  setzeAnzahl(rechner, B, 'normal', 4, T + 8); // … aber am Rechner wurde B danach noch geändert
  const m = zusammenfuehren(handy, rechner, T + 10);
  assert.equal(m.karten['a-1'], undefined);
  assert.equal(m.entfernt['a-1'], T + 5);
  assert.deepEqual(m.karten['b-1'].varianten, { normal: 4 }, 'jüngere Änderung schlägt älteres Entfernen');
  assert.equal(m.entfernt['b-1'], undefined);
  gleich(m, zusammenfuehren(rechner, handy, T + 10));
});

test('Entfernte Karte später neu eingetragen: sie ist wieder da', () => {
  const handy = leererStand();
  setzeAnzahl(handy, A, 'normal', 1, T);
  setzeAnzahl(handy, A, 'normal', 0, T + 1);
  const rechner = leererStand();
  setzeAnzahl(rechner, A, 'reverse', 1, T + 2);
  const m = zusammenfuehren(handy, rechner, T + 10);
  assert.deepEqual(m.karten['a-1'].varianten, { reverse: 1 });
});

test('Reihenfolge egal, Wiederholen ändert nichts, drei Geräte in beliebiger Folge', () => {
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 1, T);
  const g1 = kopie(basis);
  const g2 = kopie(basis);
  const g3 = kopie(basis);
  setzeAnzahl(g1, A, 'normal', 2, T + 3);
  setzeAnzahl(g1, B, 'normal', 1, T + 4);
  setzeAnzahl(g2, A, 'normal', 0, T + 6);
  setzeAnzahl(g2, C, 'holo', 1, T + 7);
  setzeAnzahl(g3, B, 'reverse', 5, T + 8);
  const z = (x, y) => zusammenfuehren(x, y, T + 10);
  gleich(z(g1, g2), z(g2, g1));
  gleich(z(z(g1, g2), g3), z(g1, z(g2, g3)));
  gleich(z(z(g3, g1), g2), z(z(g2, g3), g1));
  const alle = z(z(g1, g2), g3);
  gleich(z(alle, alle), alle);
  gleich(z(alle, g1), alle);
  assert.deepEqual(Object.keys(alle.karten).sort(), ['b-1', 'c-1']);
  assert.deepEqual(alle.karten['b-1'].varianten, { reverse: 5 });
});

test('Gleiche Änderungszeit, verschiedener Inhalt: eindeutig und von der Reihenfolge unabhängig, nichts geht verloren', () => {
  const x = leererStand();
  const y = leererStand();
  setzeAnzahl(x, A, 'normal', 1, T);
  setzeAnzahl(y, A, 'normal', 3, T);
  assert.deepEqual(zusammenfuehren(x, y, T + 1).karten['a-1'].varianten, { normal: 3 });
  assert.deepEqual(zusammenfuehren(y, x, T + 1).karten['a-1'].varianten, { normal: 3 });
  // Entfernen und Ändern im selben Augenblick: die Karte bleibt (lieber eine zu viel als eine verloren)
  const z = leererStand();
  z.entfernt['a-1'] = T;
  assert.ok(zusammenfuehren(x, z, T + 1).karten['a-1']);
  assert.ok(zusammenfuehren(z, x, T + 1).karten['a-1']);
});

test('Preise und Stammdaten kommen von der Seite mit den frischeren Angaben, ohne die Mengen anzutasten', () => {
  const handy = leererStand();
  setzeAnzahl(handy, A, 'normal', 2, T + 5);
  const rechner = kopie(handy);
  rechner.karten['a-1'].geaendert = T + 1; // älterer Stand der Mengen …
  rechner.karten['a-1'].varianten = { normal: 1 };
  aktualisiereKarte(rechner, 'a-1', { bild: 'https://assets.tcgdex.net/de/x/a', selten: 'Selten', verfuegbar: ['normal'] }, { trend: 4, stand: '2026-12-02T10:00:00Z' }); // … aber frischer Preis
  handy.karten['a-1'].preis = { trend: 9, quelle: 'import', stand: '2026-12-01' };
  const m = zusammenfuehren(handy, rechner, T + 10);
  assert.deepEqual(m.karten['a-1'].varianten, { normal: 2 });
  assert.equal(m.karten['a-1'].preis.trend, 4, 'echter Preis schlägt den aus dem Import');
  assert.equal(m.karten['a-1'].bild, 'https://assets.tcgdex.net/de/x/a');
  assert.deepEqual(m.karten['a-1'].verfuegbar, ['normal']);
  assert.equal(handy.karten['a-1'].preis.trend, 9, 'die Eingaben bleiben unverändert');
});

test('Verlauf und Preisstand werden vereinigt; leere und kaputte Gegenseite schadet nicht', () => {
  const handy = leererStand();
  setzeAnzahl(handy, A, 'normal', 1, T);
  handy.verlauf = [{ datum: '2026-12-01', wert: 5, karten: 1 }, { datum: '2026-12-02', wert: 6, karten: 1 }];
  handy.preiseStand = 50;
  const konto = { karten: {}, verlauf: [{ datum: '2026-11-30', wert: 3, karten: 1 }, { datum: '2026-12-02', wert: 9, karten: 2 }], preiseStand: 70 };
  const m = zusammenfuehren(handy, konto, T + 10);
  assert.deepEqual(m.verlauf.map((e) => [e.datum, e.wert]), [['2026-11-30', 3], ['2026-12-01', 5], ['2026-12-02', 9]]);
  assert.equal(m.preiseStand, 70);
  gleich(zusammenfuehren(handy, null, T + 10), handy);
  gleich(zusammenfuehren(undefined, handy, T + 10), handy);
  gleich(zusammenfuehren(handy, 'quatsch', T + 10), handy);
  assert.deepEqual(ergaenzen(kopie(m)), m, 'Ergebnis ist ein gültiger, speicherbarer Stand');
});

test('Sehr alte Entfernt-Vermerke werden fallen gelassen', () => {
  const s = leererStand();
  s.entfernt['a-1'] = T - 400 * 24 * 60 * 60 * 1000;
  s.entfernt['b-1'] = T - 5;
  assert.deepEqual(Object.keys(zusammenfuehren(s, leererStand(), T).entfernt), ['b-1']);
});

test('Zufallsprobe: 300 Abläufe mit drei Geräten enden immer gleich, egal in welcher Reihenfolge abgeglichen wird', () => {
  let saat = 42;
  const zufall = (n) => (saat = (saat * 1103515245 + 12345) % 2147483648) % n;
  for (let lauf = 0; lauf < 300; lauf++) {
    const geraete = [leererStand(), leererStand(), leererStand()];
    for (let schritt = 0; schritt < 12; schritt++) {
      const g = geraete[zufall(3)];
      setzeAnzahl(g, { id: 'k-' + zufall(4), name: 'K' }, ['normal', 'holo', 'reverse'][zufall(3)], zufall(4), T + zufall(6));
    }
    const z = (x, y) => zusammenfuehren(x, y, T + 100);
    const [a, b, c] = geraete;
    const eins = z(z(a, b), c);
    gleich(eins, z(a, z(b, c)));
    gleich(eins, z(z(c, a), b));
    gleich(eins, z(eins, b));
    assert.deepEqual(ergaenzen(kopie(eins)), eins);
  }
});

test('Verlauf: der 30-Tage-Wert geht beim Abgleich mit einem Gerät älterer Version nicht verloren', async () => {
  const { zusammenfuehren } = await import('../js/logik/abgleich.js');
  const neu = { karten: {}, verlauf: [{ datum: '2026-12-01', wert: 10, schnitt: 9, karten: 2 }, { datum: '2026-12-02', wert: 11, schnitt: 10, karten: 2 }] };
  const alt = { karten: {}, verlauf: [{ datum: '2026-12-01', wert: 10, karten: 2 }, { datum: '2026-12-02', wert: 12, karten: 3 }] };
  for (const [a, b] of [[neu, alt], [alt, neu]]) {
    const v = zusammenfuehren(a, b).verlauf;
    assert.deepEqual(v[0], { datum: '2026-12-01', wert: 10, schnitt: 9, karten: 2 }, 'gleicher Eintrag: Schnitt bleibt');
    assert.deepEqual(v[1], { datum: '2026-12-02', wert: 12, karten: 3 }, 'anderer Eintrag gewinnt: kein fremder Schnitt dazu');
  }
});

test('Umgebuchtes veraltetes „Normal“ setzt sich beim Abgleich durch', () => {
  // Beide Geräte haben Maskeregen als „Normal“ (Datenbank meldete früher nur Normal; 0.7.3 hat verfuegbar schon erneuert).
  // Das Handy (0.7.4) lädt neu und bucht um, der Rechner noch nicht.
  const rechner = leererStand();
  setzeAnzahl(rechner, { id: 'me06-104', name: 'Maskeregen', setId: 'me06', verfuegbar: ['holo'] }, 'normal', 1, T - 1000);
  const handy = kopie(rechner);
  aktualisiereKarte(handy, 'me06-104', { verfuegbar: ['holo'] }, null, T);
  assert.deepEqual(handy.karten['me06-104'].varianten, { holo: 1 });
  for (const [x, y] of [[handy, rechner], [rechner, handy]]) {
    const z = zusammenfuehren(x, y, T);
    assert.deepEqual(z.karten['me06-104'].varianten, { holo: 1 }, 'keine Rückkehr zu Normal');
    assert.deepEqual(z.karten['me06-104'].verfuegbar, ['holo']);
  }
  gleich(zusammenfuehren(handy, rechner, T), zusammenfuehren(rechner, handy, T));
});
