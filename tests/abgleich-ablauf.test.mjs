import test from 'node:test';
import assert from 'node:assert/strict';
import { abgleichen, ersteBegegnung, fuersKonto, vorErsterBegegnung } from '../js/logik/abgleich-ablauf.js';
import { fingerabdruck } from '../js/logik/abgleich.js';
import { leererStand, setzeAnzahl, ergaenzen, etikettenSetzen, FORMAT } from '../js/logik/sammlung.js';

const T = 1_800_000_000_000;
const kopie = (s) => JSON.parse(JSON.stringify(s));

// Nachbau des Kontos: eine Zeile mit Daten und Fassung, wie die Datenbank.
function konto() {
  const k = {
    zeile: null, holungen: 0, schreibungen: 0, vorDemSchreiben: null,
    async holen() { k.holungen++; return k.zeile ? kopie(k.zeile) : null; },
    async anlegen(stand) {
      k.vorDemSchreiben?.();
      if (k.zeile) return null;
      k.schreibungen++;
      k.zeile = { daten: kopie(stand), fassung: 1 };
      return 1;
    },
    async aendern(stand, fassung) {
      k.vorDemSchreiben?.();
      if (!k.zeile || k.zeile.fassung !== fassung) return null;
      k.schreibungen++;
      k.zeile = { daten: kopie(stand), fassung: fassung + 1 };
      return k.zeile.fassung;
    },
  };
  return k;
}
function geraet(stand = leererStand()) {
  const g = { stand, uebernahmen: 0, lesen: () => g.stand, uebernehmen(s) { g.stand = ergaenzen(kopie(s)); g.uebernahmen++; } };
  return g;
}
const A = { id: 'a-1', name: 'A' };
const B = { id: 'b-1', name: 'B' };
const jetzt = () => T + 1000;

test('Erstes Gerät lädt hoch, zweites lädt herunter, danach ist Ruhe', async () => {
  const k = konto();
  const handy = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 2, T);
  assert.deepEqual(await abgleichen(handy, k, jetzt), { geraetGeaendert: false, kontoGeaendert: true, karten: 2 });
  const rechner = geraet();
  assert.deepEqual(await abgleichen(rechner, k, jetzt), { geraetGeaendert: true, kontoGeaendert: false, karten: 2 });
  assert.deepEqual(rechner.stand.karten['a-1'].varianten, { normal: 2 });
  const vorher = k.schreibungen;
  assert.deepEqual(await abgleichen(handy, k, jetzt), { geraetGeaendert: false, kontoGeaendert: false, karten: 2 });
  assert.deepEqual(await abgleichen(rechner, k, jetzt), { geraetGeaendert: false, kontoGeaendert: false, karten: 2 });
  assert.equal(k.schreibungen, vorher, 'ohne Änderung wird nichts geschrieben');
});

test('Beide Geräte ändern ohne Netz, dann gleichen beide ab: nichts geht verloren', async () => {
  const k = konto();
  const handy = geraet();
  const rechner = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  await abgleichen(handy, k, jetzt);
  await abgleichen(rechner, k, jetzt);
  setzeAnzahl(handy.stand, A, 'normal', 3, T + 10);
  setzeAnzahl(rechner.stand, B, 'holo', 1, T + 20);
  setzeAnzahl(rechner.stand, A, 'normal', 0, T + 5); // älter als die Änderung am Handy
  await abgleichen(handy, k, jetzt);
  await abgleichen(rechner, k, jetzt);
  await abgleichen(handy, k, jetzt);
  assert.equal(fingerabdruck(handy.stand), fingerabdruck(rechner.stand));
  assert.deepEqual(handy.stand.karten['a-1'].varianten, { normal: 3 });
  assert.deepEqual(handy.stand.karten['b-1'].varianten, { holo: 1 });
});

test('Ein anderes Gerät speichert genau dazwischen: der Durchgang beginnt neu und übernimmt dessen Änderung', async () => {
  const k = konto();
  const handy = geraet();
  const rechner = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  await abgleichen(handy, k, jetzt);
  await abgleichen(rechner, k, jetzt);
  setzeAnzahl(handy.stand, A, 'normal', 2, T + 10);
  setzeAnzahl(rechner.stand, B, 'normal', 1, T + 11);
  let einmal = true;
  k.vorDemSchreiben = () => {
    if (!einmal) return;
    einmal = false;
    k.vorDemSchreiben = null;
    // Der Rechner schiebt sich dazwischen (direkt in die „Datenbank“).
    k.zeile = { daten: fuersKonto(kopie(rechner.stand)), fassung: k.zeile.fassung + 1 };
  };
  const ergebnis = await abgleichen(handy, k, jetzt);
  assert.equal(ergebnis.kontoGeaendert, true);
  assert.equal(ergebnis.geraetGeaendert, true);
  assert.deepEqual(Object.keys(k.zeile.daten.karten).sort(), ['a-1', 'b-1']);
  assert.deepEqual(k.zeile.daten.karten['a-1'].varianten, { normal: 2 });
  assert.deepEqual(Object.keys(handy.stand.karten).sort(), ['a-1', 'b-1']);
});

test('Änderung am Gerät während des Holens ist im selben Durchgang dabei', async () => {
  const k = konto();
  const handy = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  await abgleichen(handy, k, jetzt);
  const original = k.holen;
  k.holen = async () => {
    const r = await original();
    setzeAnzahl(handy.stand, B, 'normal', 1, T + 50); // Nutzer tippt, während die Antwort unterwegs ist
    return r;
  };
  await abgleichen(handy, k, jetzt);
  assert.ok(k.zeile.daten.karten['b-1']);
});

test('Dauernd dazwischenfunkende Geräte: der Abgleich gibt mit klarer Meldung auf, statt endlos zu laufen', async () => {
  const k = konto();
  const handy = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  await abgleichen(handy, k, jetzt);
  setzeAnzahl(handy.stand, A, 'normal', 2, T + 1);
  k.aendern = async () => null;
  await assert.rejects(abgleichen(handy, k, jetzt), (e) => e.art === 'beschaeftigt');
  assert.ok(k.holungen <= 6);
});

test('Fehler des Kontos werden durchgereicht und lassen das Gerät unberührt', async () => {
  const handy = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  const vorher = kopie(handy.stand);
  const kaputt = { holen: async () => { throw Object.assign(new Error('offline'), { art: 'offline' }); } };
  await assert.rejects(abgleichen(handy, kaputt, jetzt), (e) => e.art === 'offline');
  assert.deepEqual(handy.stand, vorher);
  // Schreiben scheitert: das Gerät behält trotzdem das Zusammengeführte (nichts Halbes)
  const k = konto();
  k.zeile = { daten: { karten: { 'b-1': { varianten: { normal: 1 }, geaendert: T, seit: T } } }, fassung: 4 };
  k.aendern = async () => { throw Object.assign(new Error('server'), { art: 'server' }); };
  await assert.rejects(abgleichen(handy, k, jetzt), (e) => e.art === 'server');
  assert.deepEqual(Object.keys(handy.stand.karten).sort(), ['a-1', 'b-1']);
});

test('Unlesbare Daten im Konto zerstören die Sammlung des Geräts nicht', async () => {
  for (const muell of ['text', 42, [], { karten: 'x' }, { karten: { 'a-1': null } }, null]) {
    const k = konto();
    k.zeile = { daten: muell, fassung: 1 };
    const handy = geraet();
    setzeAnzahl(handy.stand, A, 'normal', 2, T);
    await abgleichen(handy, k, jetzt);
    assert.deepEqual(handy.stand.karten['a-1'].varianten, { normal: 2 });
    assert.deepEqual(k.zeile.daten.karten['a-1'].varianten, { normal: 2 }, 'das Konto wird mit dem guten Stand repariert');
  }
});

test('Nur neue Preise: das Konto wird höchstens alle paar Stunden nachgezogen', async () => {
  const k = konto();
  const handy = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  handy.stand.preiseStand = T;
  await abgleichen(handy, k, jetzt);
  handy.stand.preiseStand = T + 60 * 60 * 1000;
  assert.equal((await abgleichen(handy, k, jetzt)).kontoGeaendert, false);
  handy.stand.preiseStand = T + 7 * 60 * 60 * 1000;
  assert.equal((await abgleichen(handy, k, jetzt)).kontoGeaendert, true);
  handy.stand.verlauf.push({ datum: '2026-12-03', wert: 1, karten: 1 });
  assert.equal((await abgleichen(handy, k, jetzt)).kontoGeaendert, true, 'neuer Verlaufstag');
});

test('fuersKonto enthält die Sammlung, aber nichts Gerätebezogenes', () => {
  const s = leererStand();
  setzeAnzahl(s, A, 'normal', 1, T);
  s.irgendwas = 'nur lokal';
  assert.deepEqual(Object.keys(fuersKonto(s)).sort(), ['entfernt', 'karten', 'verlauf', 'version']);
});

test('Erste Begegnung von Gerät und Konto', () => {
  const leer = leererStand();
  const voll = leererStand();
  setzeAnzahl(voll, A, 'normal', 1, T);
  const anders = leererStand();
  setzeAnzahl(anders, B, 'normal', 1, T);
  const fern = (s) => ({ daten: fuersKonto(s), fassung: 1 });
  assert.equal(ersteBegegnung(leer, null, null, 'u1'), 'gleich');
  assert.equal(ersteBegegnung(voll, null, null, 'u1'), 'hochladen');
  assert.equal(ersteBegegnung(voll, fern(leer), null, 'u1'), 'hochladen');
  assert.equal(ersteBegegnung(leer, fern(voll), null, 'u1'), 'herunterladen');
  assert.equal(ersteBegegnung(voll, fern(voll), null, 'u1'), 'gleich');
  assert.equal(ersteBegegnung(voll, fern(anders), 'u1', 'u1'), 'gleich', 'Gerät gehörte schon zu diesem Konto');
  assert.equal(ersteBegegnung(voll, fern(anders), null, 'u1'), 'fragen', 'Gerät mit eigener Sammlung trifft auf Konto mit anderer');
  assert.equal(ersteBegegnung(voll, fern(anders), 'u2', 'u1'), 'fragen', 'Gerät gehörte zu einem anderen Konto');
  assert.equal(ersteBegegnung(voll, null, 'u2', 'u1'), 'fragen', 'fremde Sammlung nicht ungefragt in ein neues Konto laden');
  assert.equal(ersteBegegnung(voll, { daten: 'kaputt', fassung: 1 }, null, 'u1'), 'hochladen');
});

test('Verlaufstage, die nur im Konto liegen, kommen aufs Gerät und gehen im Konto nicht verloren', async () => {
  const k = konto();
  const handy = geraet();
  setzeAnzahl(handy.stand, A, 'normal', 1, T);
  await abgleichen(handy, k, jetzt);
  k.zeile.daten.verlauf = [{ datum: '2026-11-30', wert: 4, karten: 1 }];
  handy.stand.verlauf = [{ datum: '2026-12-02', wert: 5, karten: 1 }];
  await abgleichen(handy, k, jetzt);
  assert.deepEqual(handy.stand.verlauf.map((e) => e.datum), ['2026-11-30', '2026-12-02']);
  assert.deepEqual(k.zeile.daten.verlauf.map((e) => e.datum), ['2026-11-30', '2026-12-02']);
  const schreibungen = k.schreibungen;
  await abgleichen(handy, k, jetzt);
  assert.equal(k.schreibungen, schreibungen, 'danach ist wieder Ruhe');
});

test('Uhr eines Geräts geht eine Stunde vor: die spätere Eingabe auf dem anderen Gerät gewinnt trotzdem', async () => {
  const k = konto();
  const vor = geraet();
  const richtig = geraet();
  setzeAnzahl(vor.stand, A, 'normal', 3, T + 3_600_000);
  await abgleichen(vor, k, jetzt);
  await abgleichen(richtig, k, jetzt);
  setzeAnzahl(richtig.stand, A, 'normal', 5, T + 10); // später eingegeben, aber mit „kleinerer“ Uhrzeit
  await abgleichen(richtig, k, jetzt);
  await abgleichen(vor, k, jetzt);
  assert.deepEqual(vor.stand.karten['a-1'].varianten, { normal: 5 });
  assert.deepEqual(richtig.stand.karten['a-1'].varianten, { normal: 5 });
  setzeAnzahl(richtig.stand, A, 'normal', 0, T + 20);
  await abgleichen(richtig, k, jetzt);
  await abgleichen(vor, k, jetzt);
  assert.equal(vor.stand.karten['a-1'], undefined, 'auch das spätere Entfernen setzt sich durch');
});

test('Erste Begegnung: Löschvermerke im Konto löschen keine Karten des Geräts (Befund Abnahme 0.7.0)', async () => {
  // Konto: Sammlung wurde auf einem anderen Gerät gelöscht (Vermerke jünger als die Karten dieses Geräts)
  const k = konto();
  const fern = leererStand();
  setzeAnzahl(fern, { id: 'a-1', name: 'A' }, 'normal', 1, T);
  setzeAnzahl(fern, { id: 'a-2', name: 'B' }, 'normal', 1, T);
  setzeAnzahl(fern, { id: 'a-1', name: 'A' }, 'normal', 0, T + 5000);
  setzeAnzahl(fern, { id: 'a-2', name: 'B' }, 'normal', 0, T + 5000);
  k.zeile = { daten: kopie(fern), fassung: 3 };
  // Gerät: dieselben Karten, älter gestempelt, dazu ein eigener Löschvermerk
  let lokal = leererStand();
  setzeAnzahl(lokal, { id: 'a-1', name: 'A' }, 'normal', 2, T + 1000);
  setzeAnzahl(lokal, { id: 'a-2', name: 'B' }, 'normal', 1, T + 1000);
  setzeAnzahl(lokal, { id: 'b-9', name: 'C' }, 'normal', 1, T + 1000);
  setzeAnzahl(lokal, { id: 'b-9', name: 'C' }, 'normal', 0, T + 2000);
  assert.equal(ersteBegegnung(lokal, k.zeile, null, 'lukas'), 'hochladen', 'Konto hat keine Karten');
  const vorher = kopie(lokal);
  const neu = vorErsterBegegnung(lokal, k.zeile.daten, T + 9000);
  assert.deepEqual(lokal, vorher, 'Eingabe bleibt unverändert');
  assert.deepEqual(neu.entfernt, {}, 'eigene Vermerke vergessen');
  assert.equal(neu.karten['a-1'].geaendert, T + 9000);
  lokal = neu;
  const geraet = { lesen: () => lokal, uebernehmen: (s) => { lokal = s; } };
  await abgleichen(geraet, k, () => T + 10000);
  assert.deepEqual(Object.keys(lokal.karten).sort(), ['a-1', 'a-2'], 'alle Karten des Geräts bleiben');
  assert.equal(lokal.karten['a-1'].varianten.normal, 2);
  assert.deepEqual(Object.keys(ergaenzen(k.zeile.daten).karten).sort(), ['a-1', 'a-2'], 'und kommen ins Konto');
  // Nichts zu tun: null
  assert.equal(vorErsterBegegnung(lokal, k.zeile.daten, T + 11000), null);
  // Vermerk älter als die Karte: bleibt unangetastet
  const s = leererStand();
  setzeAnzahl(s, { id: 'x-1', name: 'X' }, 'normal', 1, T + 50);
  assert.equal(vorErsterBegegnung(s, { entfernt: { 'x-1': T } }, T + 99), null);
});

// ---- Schutz vor älteren App-Versionen (seit 0.9.0) ----

test('Im Konto liegt ein Stand aus einer neueren App-Version: nichts einlesen, nichts überschreiben, klare Meldung', async () => {
  const k = konto();
  const fremd = leererStand();
  setzeAnzahl(fremd, B, 'holo', 2, T);
  k.zeile = { daten: { ...kopie(fremd), version: FORMAT + 1, neuesFeld: { a: 1 } }, fassung: 7 };
  const g = geraet();
  setzeAnzahl(g.stand, A, 'normal', 1, T);
  const vorher = kopie(g.stand);
  await assert.rejects(abgleichen(g, k, jetzt), (e) => e.art === 'veraltet' && /neueren Version/.test(e.message));
  assert.equal(k.schreibungen, 0, 'das Konto bleibt, wie es ist');
  assert.equal(k.zeile.fassung, 7);
  assert.deepEqual(k.zeile.daten.neuesFeld, { a: 1 });
  assert.equal(g.uebernahmen, 0);
  assert.deepEqual(g.stand, vorher, 'das Gerät auch');
});

test('Was ins Konto geht, trägt das Format der App; Etiketten kommen auf dem zweiten Gerät an', async () => {
  const k = konto();
  const g1 = geraet();
  setzeAnzahl(g1.stand, A, 'normal', 1, T);
  etikettenSetzen(g1.stand, 'a-1', ['Tausch'], T + 5);
  await abgleichen(g1, k, jetzt);
  assert.equal(k.zeile.daten.version, FORMAT);
  assert.deepEqual(k.zeile.daten.karten['a-1'].etiketten, ['Tausch']);
  const g2 = geraet();
  await abgleichen(g2, k, jetzt);
  assert.deepEqual(g2.stand.karten['a-1'].etiketten, ['Tausch']);
  // Zweites Gerät nimmt das Etikett weg: Das kommt beim ersten an.
  etikettenSetzen(g2.stand, 'a-1', [], T + 50);
  await abgleichen(g2, k, jetzt);
  await abgleichen(g1, k, jetzt);
  assert.equal(g1.stand.karten['a-1'].etiketten, undefined);
  assert.equal(k.zeile.daten.karten['a-1'].etiketten, undefined);
  const ruhe = k.schreibungen;
  await abgleichen(g1, k, jetzt);
  await abgleichen(g2, k, jetzt);
  assert.equal(k.schreibungen, ruhe, 'danach ist Ruhe');
});

test('Ein Stand aus Format 2 im Konto (ältere Version hat zuletzt gespeichert): Etiketten des Geräts gehen wieder hoch', async () => {
  const k = konto();
  const g = geraet();
  setzeAnzahl(g.stand, A, 'normal', 1, T);
  etikettenSetzen(g.stand, 'a-1', ['Tausch'], T + 5);
  // Im Konto: dieselbe Karte, von der alten Version später geändert, ohne Etiketten-Feld.
  const alt = kopie(g.stand);
  delete alt.karten['a-1'].etiketten;
  delete alt.karten['a-1'].etikettenZeit;
  alt.version = 2;
  setzeAnzahl(alt, A, 'normal', 3, T + 60);
  k.zeile = { daten: alt, fassung: 1 };
  const e = await abgleichen(g, k, jetzt);
  assert.equal(e.kontoGeaendert, true);
  assert.equal(g.stand.karten['a-1'].varianten.normal, 3);
  assert.deepEqual(g.stand.karten['a-1'].etiketten, ['Tausch']);
  assert.deepEqual(k.zeile.daten.karten['a-1'].etiketten, ['Tausch']);
  assert.equal(k.zeile.daten.version, FORMAT);
});
