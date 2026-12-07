import test from 'node:test';
import assert from 'node:assert/strict';
import { zusammenfuehren, fingerabdruck } from '../js/logik/abgleich.js';
import { leererStand, setzeAnzahl, ergaenzen, aktualisiereKarte, etikettenSetzen, karteWiederherstellen } from '../js/logik/sammlung.js';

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

// ---- Etiketten (seit 0.9.0, Format 3) ----

// So sieht ein Stand aus, nachdem eine ältere App-Version (0.8.2) ihn eingelesen hat: Die Etiketten-Felder sind weg.
const wieAlteVersion = (stand) => {
  const s = kopie(stand);
  for (const k of Object.values(s.karten)) {
    delete k.etiketten;
    delete k.etikettenZeit;
  }
  s.version = 2;
  return s;
};
const etiketten = (stand, id = 'a-1') => stand.karten[id].etiketten || [];

test('Etiketten: die jüngere Änderung gilt, auch das Entfernen', () => {
  const a = leererStand();
  setzeAnzahl(a, A, 'normal', 1, T);
  const b = kopie(a);
  etikettenSetzen(a, 'a-1', ['Tausch'], T + 10);
  let z = zusammenfuehren(a, b, T + 100);
  assert.deepEqual(etiketten(z), ['Tausch']);
  gleich(z, zusammenfuehren(b, a, T + 100));
  // Gerät B nimmt das Etikett später weg: Das gilt, auch gegen den älteren Stand mit Etikett.
  const b2 = kopie(z);
  etikettenSetzen(b2, 'a-1', [], T + 20);
  z = zusammenfuehren(a, b2, T + 100);
  assert.deepEqual(etiketten(z), []);
  assert.equal(z.karten['a-1'].etiketten, undefined, 'ohne Etiketten gibt es das Feld nicht');
  assert.ok(z.karten['a-1'].etikettenZeit > a.karten['a-1'].etikettenZeit, 'aber die Zeit des Entfernens bleibt');
  gleich(z, zusammenfuehren(b2, a, T + 100));
  assert.notEqual(fingerabdruck(a), fingerabdruck(b2));
});

test('Etiketten und Mengen gelten unabhängig: Menge von einem Gerät, Etiketten vom anderen', () => {
  const a = leererStand();
  setzeAnzahl(a, A, 'normal', 1, T);
  const b = kopie(a);
  etikettenSetzen(a, 'a-1', ['Tausch'], T + 10); // Gerät A: Etikett
  setzeAnzahl(b, A, 'normal', 4, T + 30);        // Gerät B: später die Menge
  for (const z of [zusammenfuehren(a, b, T + 100), zusammenfuehren(b, a, T + 100)]) {
    assert.equal(z.karten['a-1'].varianten.normal, 4);
    assert.deepEqual(etiketten(z), ['Tausch']);
    assert.equal(z.karten['a-1'].etikettenZeit, a.karten['a-1'].etikettenZeit);
  }
});

test('Etiketten: ein Gerät mit älterer App-Version löscht sie nicht – auch wenn es die Karte danach ändert', () => {
  const neu = leererStand();
  setzeAnzahl(neu, A, 'normal', 1, T);
  etikettenSetzen(neu, 'a-1', ['Tausch', 'Lieblinge'], T + 10);
  // Das alte Gerät liest den Stand (Etiketten fallen weg) und trägt später ein zweites Exemplar ein.
  const alt = ergaenzen(wieAlteVersion(neu));
  assert.equal(alt.karten['a-1'].etiketten, undefined);
  setzeAnzahl(alt, A, 'normal', 2, T + 50);
  for (const z of [zusammenfuehren(neu, alt, T + 100), zusammenfuehren(alt, neu, T + 100)]) {
    assert.equal(z.karten['a-1'].varianten.normal, 2, 'die jüngere Menge gilt');
    assert.deepEqual(etiketten(z), ['Tausch', 'Lieblinge'], 'die Etiketten bleiben');
  }
  // Ohne eigene Änderung (gleiche Änderungszeit): ebenfalls kein Verlust, in beiden Richtungen.
  const nurGelesen = ergaenzen(wieAlteVersion(neu));
  assert.deepEqual(etiketten(zusammenfuehren(nurGelesen, neu, T + 100)), ['Tausch', 'Lieblinge']);
  assert.deepEqual(etiketten(zusammenfuehren(neu, nurGelesen, T + 100)), ['Tausch', 'Lieblinge']);
  // … und der Abgleich merkt, dass das Konto (Stand der alten Version) die Etiketten wieder braucht.
  assert.notEqual(fingerabdruck(zusammenfuehren(nurGelesen, neu, T + 100)), fingerabdruck(nurGelesen));
});

test('Etiketten: bewusst entfernt bleibt entfernt – auch wenn danach eine ältere App-Version die Karte ändert', () => {
  const a = leererStand();
  setzeAnzahl(a, A, 'normal', 1, T);
  etikettenSetzen(a, 'a-1', ['Tausch'], T + 10);
  const veraltet = kopie(a);                      // ein drittes Gerät, das den Stand mit Etikett noch hat
  etikettenSetzen(a, 'a-1', [], T + 20);          // entfernt
  const alt = ergaenzen(wieAlteVersion(a));
  setzeAnzahl(alt, A, 'normal', 2, T + 50);       // alte Version ändert die Menge
  const z = (x, y) => zusammenfuehren(x, y, T + 100);
  for (const ergebnis of [z(z(a, alt), veraltet), z(a, z(alt, veraltet)), z(z(veraltet, alt), a)]) {
    assert.equal(ergebnis.karten['a-1'].varianten.normal, 2);
    assert.deepEqual(etiketten(ergebnis), [], 'das alte Etikett kommt nicht zurück');
  }
});

test('Etiketten: gleiche Zeit, verschiedener Inhalt – eindeutig, von der Reihenfolge unabhängig, lieber mehr als weniger', () => {
  const a = leererStand();
  setzeAnzahl(a, A, 'normal', 1, T);
  const b = kopie(a);
  Object.assign(a.karten['a-1'], { etiketten: ['Tausch'], etikettenZeit: T + 5 });
  Object.assign(b.karten['a-1'], { etiketten: ['Mappe 1', 'Lieblinge'], etikettenZeit: T + 5 });
  const ab = zusammenfuehren(a, b, T + 100);
  gleich(ab, zusammenfuehren(b, a, T + 100));
  assert.deepEqual(etiketten(ab), ['Mappe 1', 'Lieblinge']);
  // Das Ergebnis ist eine eigene Kopie, keine geteilte Liste.
  ab.karten['a-1'].etiketten.push('x');
  assert.deepEqual(b.karten['a-1'].etiketten, ['Mappe 1', 'Lieblinge']);
});

// Zufällige Abläufe mit Etiketten; Gerät 3 läuft mit einer älteren App-Version (kennt keine Etiketten).
function zufallsGeraete(saatStart, mitEntfernen, pruefe) {
  let saat = saatStart;
  const zufall = (n) => (saat = (saat * 1103515245 + 12345) % 2147483648) % n;
  const NAMEN = ['Tausch', 'Mappe 1', 'Lieblinge', 'doppelt'];
  for (let lauf = 0; lauf < 300; lauf++) {
    const geraete = [leererStand(), leererStand(), leererStand()];
    for (let schritt = 0; schritt < 14; schritt++) {
      const nr = zufall(3);
      const id = 'k-' + zufall(3);
      const t = T + zufall(8);
      if (zufall(3) === 0 && nr !== 2) {
        if (geraete[nr].karten[id]) etikettenSetzen(geraete[nr], id, zufall(4) === 0 ? [] : [NAMEN[zufall(4)], NAMEN[zufall(4)]], t);
      } else setzeAnzahl(geraete[nr], { id, name: 'K' }, ['normal', 'holo'][zufall(2)], mitEntfernen ? zufall(3) : 1 + zufall(3), t);
    }
    pruefe(geraete[0], geraete[1], ergaenzen(wieAlteVersion(geraete[2])), zufall);
  }
}

test('Zufallsprobe mit Etiketten und einem Gerät alter Version: Reihenfolge egal, Wiederholen ändert nichts', () => {
  const z = (x, y) => zusammenfuehren(x, y, T + 100);
  zufallsGeraete(7, false, (a, b, c) => {
    const eins = z(z(a, b), c);
    gleich(eins, z(a, z(b, c)));
    gleich(eins, z(z(c, a), b));
    gleich(eins, z(eins, b));
    gleich(eins, z(c, eins));
    assert.deepEqual(ergaenzen(kopie(eins)), eins);
    // Kein Etikett verschwindet, ohne dass es jemand entfernt hätte: Für jede Karte gelten die zuletzt gesetzten.
    for (const [id, k] of Object.entries(eins.karten)) {
      const quelle = [a, b].map((g) => g.karten[id]).filter((x) => x?.etikettenZeit).sort((x, y) => y.etikettenZeit - x.etikettenZeit)[0];
      if (quelle && (quelle.etiketten || []).length) assert.ok((k.etiketten || []).length > 0, id);
    }
  });
});

test('Zufallsprobe mit Etiketten und entfernten Karten: zwei Stände ergeben in jeder Richtung dasselbe, und über das Konto kommen alle Geräte zur Ruhe', () => {
  const z = (x, y) => zusammenfuehren(x, y, T + 100);
  zufallsGeraete(11, true, (a, b, c, zufall) => {
    gleich(z(a, b), z(b, a));
    gleich(z(a, c), z(c, a));
    gleich(z(z(a, b), b), z(a, b));
    // Wie im Betrieb: Jedes Gerät gleicht nur mit dem Konto ab, in zufälliger Folge. Am Ende haben alle dasselbe.
    const geraete = [a, b, c];
    let kontoStand = null;
    const abgleich = (i) => {
      const gemeinsam = z(geraete[i], kontoStand);
      geraete[i] = gemeinsam;
      kontoStand = kopie(gemeinsam);
    };
    for (let i = 0; i < 6; i++) abgleich(zufall(3));
    for (const i of [0, 1, 2, 0, 1, 2]) abgleich(i);
    gleich(geraete[0], geraete[1]);
    gleich(geraete[1], geraete[2]);
    gleich(geraete[2], kontoStand);
  });
});

test('Ein neues Etikett überstimmt keine Mengenänderung, die ein anderes Gerät kurz vorher gemacht hat', () => {
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 1, T);
  const handy = kopie(basis);
  const rechner = kopie(basis);
  setzeAnzahl(rechner, A, 'normal', 3, T + 2000); // ohne Netz drei Stück eingetragen
  etikettenSetzen(handy, 'a-1', ['Tausch'], T + 3000); // danach am Handy nur ein Etikett vergeben
  for (const m of [zusammenfuehren(handy, rechner, T + 5000), zusammenfuehren(rechner, handy, T + 5000)]) {
    assert.deepEqual(m.karten['a-1'].varianten, { normal: 3 }, 'die drei Stück bleiben');
    assert.deepEqual(m.karten['a-1'].etiketten, ['Tausch']);
    assert.equal(m.karten['a-1'].geaendert, T + 2000);
    assert.equal(m.karten['a-1'].etikettenZeit, T + 3000);
  }
  // Der Unterschied ist trotzdem einer: Beide Seiten müssen den zusammengeführten Stand bekommen.
  const m = zusammenfuehren(handy, rechner, T + 5000);
  assert.notEqual(fingerabdruck(m), fingerabdruck(handy));
  assert.notEqual(fingerabdruck(m), fingerabdruck(rechner));
});

test('Etikett und Entfernen: Die jüngere Handlung gilt – ein Etikett nach dem Entfernen holt die Karte zurück, eins davor nicht', () => {
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 2, T);
  // Rechner entfernt die Karte, das Handy vergibt danach (ohne es zu wissen) ein Etikett
  let handy = kopie(basis);
  let rechner = kopie(basis);
  setzeAnzahl(rechner, A, 'normal', 0, T + 2000);
  etikettenSetzen(handy, 'a-1', ['Tausch'], T + 3000);
  for (const m of [zusammenfuehren(handy, rechner, T + 5000), zusammenfuehren(rechner, handy, T + 5000)]) {
    assert.deepEqual(m.karten['a-1']?.varianten, { normal: 2 });
    assert.deepEqual(m.karten['a-1'].etiketten, ['Tausch']);
    assert.equal(m.entfernt['a-1'], undefined);
  }
  // Umgekehrt: erst das Etikett, dann das Entfernen
  handy = kopie(basis);
  rechner = kopie(basis);
  etikettenSetzen(handy, 'a-1', ['Tausch'], T + 2000);
  setzeAnzahl(rechner, A, 'normal', 0, T + 3000);
  for (const m of [zusammenfuehren(handy, rechner, T + 5000), zusammenfuehren(rechner, handy, T + 5000)]) {
    assert.equal(m.karten['a-1'], undefined);
    assert.equal(m.entfernt['a-1'], T + 3000);
  }
  // Auf demselben Gerät, dessen Uhr nachgeht: Entfernen nach einem Etikett aus der „Zukunft“ ist trotzdem jünger.
  const eins = kopie(basis);
  etikettenSetzen(eins, 'a-1', ['Tausch'], T + 90000);
  const zwei = kopie(eins);
  setzeAnzahl(zwei, A, 'normal', 0, T + 10);
  assert.ok(zwei.entfernt['a-1'] > T + 90000);
  assert.equal(zusammenfuehren(eins, zwei, T + 99999).karten['a-1'], undefined);
});

test('Karte entfernt und neu eingetragen: Die alten Etiketten kommen nicht zurück, auch wenn ein anderes Gerät die frühere Karte noch hat', () => {
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 1, T);
  etikettenSetzen(basis, 'a-1', ['Tausch'], T + 500);
  const handy = kopie(basis);
  const rechner = kopie(basis); // kennt weder das Entfernen noch das Neueintragen
  setzeAnzahl(handy, A, 'normal', 0, T + 2000);
  setzeAnzahl(handy, A, 'holo', 1, T + 3000);
  assert.equal(handy.karten['a-1'].etiketten, undefined);
  assert.equal(handy.karten['a-1'].etikettenZeit, T + 2000, '„keine Etiketten“ gilt seit dem Entfernen');
  for (const m of [zusammenfuehren(handy, rechner, T + 5000), zusammenfuehren(rechner, handy, T + 5000)]) {
    assert.deepEqual(m.karten['a-1'].varianten, { holo: 1 });
    assert.equal(m.karten['a-1'].etiketten, undefined);
  }
  // Hat der Rechner inzwischen (nach dem Entfernen am Handy) selbst ein Etikett vergeben, ist das die jüngste Angabe.
  etikettenSetzen(rechner, 'a-1', ['Mappe 2'], T + 2500);
  assert.deepEqual(zusammenfuehren(handy, rechner, T + 5000).karten['a-1'].etiketten, ['Mappe 2']);
  // Drei Stände in jeder Reihenfolge: alte Karte mit Etikett, Löschvermerk, neu eingetragene Karte
  const alt = kopie(basis);
  const weg = kopie(basis);
  setzeAnzahl(weg, A, 'normal', 0, T + 2000);
  const neu = kopie(weg);
  setzeAnzahl(neu, A, 'holo', 1, T + 3000);
  const z = (x, y) => zusammenfuehren(x, y, T + 5000);
  const ergebnisse = [z(z(alt, weg), neu), z(alt, z(weg, neu)), z(z(alt, neu), weg), z(z(neu, alt), weg), z(neu, z(alt, weg))].map((s) => fingerabdruck(s));
  assert.equal(new Set(ergebnisse).size, 1);
});

test('Löschvermerke kurz vor dem Verfall: Geräte mit leicht verschiedenen Uhren schreiben das Konto nicht im Wechsel', async () => {
  const { abgleichen } = await import('../js/logik/abgleich-ablauf.js');
  const JAHR = 365 * 24 * 60 * 60 * 1000;
  const basis = leererStand();
  setzeAnzahl(basis, A, 'normal', 1, T);
  setzeAnzahl(basis, B, 'normal', 1, T);
  setzeAnzahl(basis, B, 'normal', 0, T + 1000); // Löschvermerk für B
  const konto = { daten: kopie(basis), fassung: 1, geschrieben: 0 };
  const wolke = {
    holen: async () => ({ daten: kopie(konto.daten), fassung: konto.fassung }),
    anlegen: async () => { throw new Error('gibt es schon'); },
    aendern: async (stand, fassung) => {
      if (fassung !== konto.fassung) return null;
      konto.daten = kopie(stand);
      konto.geschrieben += 1;
      return ++konto.fassung;
    },
  };
  const geraet = (stand) => ({ stand, lesen() { return this.stand; }, uebernehmen(s) { this.stand = kopie(s); } });
  const vor = geraet(kopie(basis)); // Uhr geht zwei Stunden vor: Für dieses Gerät ist der Vermerk schon verfallen
  const nach = geraet(kopie(basis));
  const spaet = T + 1000 + JAHR - 60 * 60 * 1000; // eine Stunde vor dem Verfall
  for (let runde = 0; runde < 6; runde++) {
    await abgleichen(vor, wolke, () => spaet + 2 * 60 * 60 * 1000);
    await abgleichen(nach, wolke, () => spaet);
  }
  assert.equal(konto.geschrieben, 0, 'kein Schreiben im Wechsel');
  assert.deepEqual(Object.keys(nach.stand.karten), ['a-1']);
  assert.deepEqual(Object.keys(vor.stand.karten), ['a-1']);
  // Ein frischer Löschvermerk wird weiterhin sofort weitergegeben.
  setzeAnzahl(nach.stand, A, 'normal', 0, spaet + 10);
  await abgleichen(nach, wolke, () => spaet + 20);
  assert.equal(konto.geschrieben, 1);
  await abgleichen(vor, wolke, () => spaet + 2 * 60 * 60 * 1000);
  assert.deepEqual(Object.keys(vor.stand.karten), []);
});

test('Rückgängig nach dem Entfernen: Die Karte bleibt mit Etiketten, auch wenn das Entfernen schon im Konto steht', () => {
  const handy = leererStand();
  setzeAnzahl(handy, A, 'holo', 1, T);
  etikettenSetzen(handy, 'a-1', ['Tausch'], T + 1);
  const rechner = kopie(handy);
  const vorher = kopie(handy.karten['a-1']);
  setzeAnzahl(handy, A, 'holo', 0, T + 10);
  const konto = zusammenfuehren(rechner, handy, T + 11); // das Entfernen ist schon unterwegs
  assert.equal(konto.karten['a-1'], undefined);
  karteWiederherstellen(handy, vorher, T + 12);
  for (const m of [zusammenfuehren(handy, konto, T + 20), zusammenfuehren(konto, handy, T + 20), zusammenfuehren(rechner, zusammenfuehren(konto, handy, T + 20), T + 21)]) {
    assert.deepEqual(m.karten['a-1'].varianten, { holo: 1 });
    assert.deepEqual(m.karten['a-1'].etiketten, ['Tausch']);
    assert.equal(m.entfernt['a-1'], undefined);
  }
});
