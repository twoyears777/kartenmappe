import test from 'node:test';
import assert from 'node:assert/strict';
import { erkanntPruefen, suchbar, suchwort, nameAehnlich, kandidatenOrdnen, zielGroesse, gelesenText, suchtext, HOECHSTENS } from '../js/logik/scan.js';
import { erstelleScan, kandidatenFinden, ScanFehler } from '../js/daten/scan.js';
import { KontoFehler } from '../js/daten/konto.js';

const gut = { istKarte: true, name: 'Glurak ex', setKuerzel: 'MEW', nummer: '006', gesamt: '165', sprache: 'de', sicher: 'hoch', problem: 'keins' };

test('erkanntPruefen: übernimmt eine saubere Antwort', () => {
  assert.deepEqual(erkanntPruefen(gut), { istKarte: true, name: 'Glurak ex', kuerzel: 'MEW', nummer: '006', gesamt: 165, sprache: 'de', sicher: 'hoch', problem: 'keins' });
});

test('erkanntPruefen: räumt auf, was ein Sprachmodell daneben schreiben kann', () => {
  const e = erkanntPruefen({ ...gut, name: '  Glurak \n ex ', setKuerzel: 'par de', nummer: ' 024/182 ', gesamt: '', sprache: 'klingonisch', sicher: 'ganz sicher', problem: 'x' });
  assert.equal(e.name, 'Glurak ex');
  assert.equal(e.kuerzel, 'PAR', 'Sprachkürzel fällt weg');
  assert.equal(e.nummer, '024');
  assert.equal(e.gesamt, 182, 'Gesamtzahl aus dem Bruch in der Nummer');
  assert.equal(e.sprache, 'unklar');
  assert.equal(e.sicher, 'niedrig');
  assert.equal(e.problem, 'keins');
});

test('erkanntPruefen: Nummern mit Buchstaben bleiben, eine Gesamtzahl mit Buchstaben zählt nicht', () => {
  const e = erkanntPruefen({ ...gut, nummer: 'TG12', gesamt: 'TG30', setKuerzel: '' });
  assert.equal(e.nummer, 'TG12');
  assert.equal(e.gesamt, 0);
  assert.equal(e.kuerzel, '');
});

test('erkanntPruefen: fremde Typen, überlange Texte und Unsinn werden leer', () => {
  const e = erkanntPruefen({ istKarte: 'ja', name: { a: 1 }, setKuerzel: 'ABCDEFGHIJ', nummer: 'keine', gesamt: 99999, sprache: null });
  assert.equal(e.istKarte, false);
  assert.equal(e.name, '');
  assert.equal(e.kuerzel, '');
  assert.equal(e.nummer, '');
  assert.equal(e.gesamt, 0);
  assert.equal(erkanntPruefen({ ...gut, name: 'x'.repeat(500) }).name.length, 80);
  assert.equal(erkanntPruefen({ ...gut, nummer: '<img src=x onerror=alert(1)>' }).nummer, '', 'keine Zeichen außer Buchstaben und Ziffern, höchstens 10');
  assert.equal(erkanntPruefen(null), null);
  assert.equal(erkanntPruefen('Glurak'), null);
  assert.equal(erkanntPruefen([gut]), null);
});

test('erkanntPruefen: keine Karte → alle Textfelder leer, auch wenn das Modell etwas hineinschreibt', () => {
  const e = erkanntPruefen({ ...gut, istKarte: false });
  assert.deepEqual([e.name, e.kuerzel, e.nummer, e.gesamt], ['', '', '', 0]);
  assert.equal(suchbar(e), false);
});

test('suchbar: braucht Name oder Nummer', () => {
  assert.equal(suchbar(erkanntPruefen(gut)), true);
  assert.equal(suchbar(erkanntPruefen({ ...gut, name: '' })), true);
  assert.equal(suchbar(erkanntPruefen({ ...gut, name: 'X', nummer: '' })), false);
  assert.equal(suchbar(null), false);
});

test('suchwort: das längste Wort des Namens', () => {
  assert.equal(suchwort('Glurak ex'), 'Glurak');
  assert.equal(suchwort('Mega-Glurak X ex'), 'Glurak');
  assert.equal(suchwort('Professor Antiquas Vitalität'), 'Professor', 'bei gleicher Länge das erste');
  assert.equal(suchwort('Team Rockets Mewtu ex'), 'Rockets');
  assert.equal(suchwort('N'), '');
  assert.equal(suchwort(''), '');
});

test('nameAehnlich: gleich, fast gleich, enthalten, verschieden', () => {
  assert.equal(nameAehnlich('Glurak ex', 'Glurak-ex'), 3);
  assert.equal(nameAehnlich('POKÉMON-FÄNGER', 'Pokémon-Fänger'), 3);
  assert.equal(nameAehnlich('Flegmon', 'Flegmon'), 3);
  assert.equal(nameAehnlich('Konterfänger', 'Konterfanger'), 3, 'Umlaute und Akzente zählen nicht');
  assert.equal(nameAehnlich('Skaraborm', 'Skaraborn'), 2, 'ein Buchstabe verlesen');
  assert.equal(nameAehnlich('Glurak', 'Glurak-ex'), 1, 'verwandt, aber eine andere Karte');
  assert.equal(nameAehnlich('Glurak', 'Glumanda'), 0);
  assert.equal(nameAehnlich('Mew', 'Mewtu'), 0, 'kurze Namen: „enthalten“ zählt erst ab vier Zeichen');
  assert.equal(nameAehnlich('', 'Glurak'), 0);
});

test('zielGroesse: verkleinert auf die längste Kante, vergrößert nie', () => {
  assert.deepEqual(zielGroesse(4032, 3024), { breite: 1792, hoehe: 1344 });
  assert.deepEqual(zielGroesse(3024, 4032), { breite: 1344, hoehe: 1792 });
  assert.deepEqual(zielGroesse(800, 600), { breite: 800, hoehe: 600 });
  assert.deepEqual(zielGroesse(10000, 10), { breite: 1792, hoehe: 2 });
  assert.equal(zielGroesse(0, 100), null);
  assert.equal(zielGroesse(NaN, 100), null);
});

test('gelesenText und suchtext', () => {
  const e = erkanntPruefen(gut);
  assert.equal(gelesenText(e), 'Glurak ex · MEW 006/165');
  assert.equal(gelesenText({ ...e, kuerzel: '', gesamt: 0 }), 'Glurak ex · 006');
  assert.equal(gelesenText({ ...e, name: '', kuerzel: '', nummer: '', gesamt: 0 }), '');
  assert.equal(suchtext(e), 'Glurak 006');
  assert.equal(suchtext({ ...e, name: 'N', nummer: '' }), 'N');
  assert.equal(suchtext(null), '');
});

// ---------- Kandidaten ordnen ----------
const SETS = {
  'sv03.5': { id: 'sv03.5', kuerzel: 'MEW', offiziell: 165 },
  sv04: { id: 'sv04', kuerzel: 'PAR', offiziell: 182 },
  swsh9: { id: 'swsh9', kuerzel: 'BRS', offiziell: 172 },
  swsh10: { id: 'swsh10', kuerzel: 'ASR', offiziell: 189 },
  A1: { id: 'A1', kuerzel: 'MEW', offiziell: 165, pocket: true },
};
const setVon = (id) => SETS[id];
const karte = (id, name, bild = 'https://assets.tcgdex.net/de/x/' + id) => ({ id, localId: id.slice(id.lastIndexOf('-') + 1), name, image: bild });

test('kandidatenOrdnen: Kürzel, Nummer und Name passen → eindeutig', () => {
  const e = erkanntPruefen(gut);
  const { liste, eindeutig } = kandidatenOrdnen(e, [karte('sv03.5-006', 'Glurak-ex'), karte('sv04-006', 'Hornliu')], setVon);
  assert.equal(eindeutig, true);
  assert.equal(liste[0].karte.id, 'sv03.5-006');
  assert.equal(liste[0].punkte, 12);
  assert.equal(liste.length, 1, 'die Karte aus dem anderen Set passt nur in der Nummer und fällt weg');
});

test('kandidatenOrdnen: deutsche Karte, Nummer verlesen → nicht eindeutig, beide zur Auswahl', () => {
  // gelesen „PAR 026“, es ist aber 024: Unter 026 steht ein anderer Name.
  const e = erkanntPruefen({ ...gut, name: 'Lokroko', setKuerzel: 'PAR', nummer: '026', gesamt: '182' });
  const { liste, eindeutig } = kandidatenOrdnen(e, [karte('sv04-026', 'Ignivor'), karte('sv04-024', 'Lokroko')], setVon);
  assert.equal(eindeutig, false);
  assert.deepEqual(liste.map((k) => k.karte.id), ['sv04-026', 'sv04-024']);
});

test('kandidatenOrdnen: englische Karte → der Name muss nicht passen', () => {
  const e = erkanntPruefen({ ...gut, name: 'Counter Catcher', setKuerzel: 'PAR', nummer: '160', gesamt: '182', sprache: 'en' });
  const { liste, eindeutig } = kandidatenOrdnen(e, [karte('sv04-160', 'Konterfänger')], setVon);
  assert.equal(eindeutig, true);
  assert.equal(liste[0].name, 0);
});

test('kandidatenOrdnen: ältere Karte ohne Kürzel – Nummer, Gesamtzahl und Name entscheiden', () => {
  const e = erkanntPruefen({ ...gut, name: 'Glurak VSTAR', setKuerzel: '', nummer: '018', gesamt: '172' });
  const { liste, eindeutig } = kandidatenOrdnen(e, [karte('swsh10-018', 'Bisaflor V'), karte('swsh9-018', 'Glurak VSTAR')], setVon);
  assert.equal(eindeutig, true);
  assert.equal(liste[0].karte.id, 'swsh9-018');
  assert.equal(liste.length, 1);
});

test('kandidatenOrdnen: nur der Name ist lesbar → alle Karten dieses Namens, nichts ist eindeutig', () => {
  const e = erkanntPruefen({ ...gut, setKuerzel: '', nummer: '', gesamt: '' });
  const karten = [karte('sv03.5-006', 'Glurak-ex'), karte('sv04-125', 'Glurak-ex'), karte('swsh9-017', 'Glurak V'), karte('sv04-004', 'Glurak')];
  const { liste, eindeutig } = kandidatenOrdnen(e, karten, setVon);
  assert.equal(eindeutig, false);
  assert.deepEqual(liste.map((k) => k.karte.id), ['sv03.5-006', 'sv04-125']);
});

test('kandidatenOrdnen: zwei gleich gute Treffer → nicht eindeutig; doppelte und Pocket-Karten fallen weg', () => {
  const e = erkanntPruefen({ ...gut, setKuerzel: '', gesamt: '' });
  const karten = [karte('sv03.5-006', 'Glurak-ex'), karte('sv03.5-006', 'Glurak-ex'), karte('sv04-006', 'Glurak-ex'), karte('A1-006', 'Glurak-ex')];
  const { liste, eindeutig } = kandidatenOrdnen(e, karten, setVon);
  assert.equal(eindeutig, false);
  assert.deepEqual(liste.map((k) => k.karte.id), ['sv03.5-006', 'sv04-006']);
});

test('kandidatenOrdnen: Karten mit Bild zuerst, höchstens sechs, leere Eingaben', () => {
  const e = erkanntPruefen({ ...gut, setKuerzel: '', nummer: '', gesamt: '' });
  const viele = Array.from({ length: 9 }, (_, i) => karte('sv04-10' + i, 'Glurak-ex', i === 8 ? 'bild' : null));
  const { liste } = kandidatenOrdnen(e, viele, setVon);
  assert.equal(liste.length, HOECHSTENS);
  assert.equal(liste[0].karte.id, 'sv04-108');
  assert.deepEqual(kandidatenOrdnen(e, [], setVon), { liste: [], eindeutig: false });
  assert.deepEqual(kandidatenOrdnen(e, null, setVon), { liste: [], eindeutig: false });
  assert.deepEqual(kandidatenOrdnen(e, [null, {}, { id: '' }], setVon), { liste: [], eindeutig: false });
});

// ---------- Kandidaten finden (mit nachgebauter Kartendatenbank) ----------
function datenbank({ aus = false } = {}) {
  const rufe = [];
  const setDaten = {
    'sv03.5': { id: 'sv03.5', cardCount: { official: 165, total: 207 }, cards: [karte('sv03.5-006', 'Glurak-ex'), karte('sv03.5-007', 'Schiggy')] },
    sv04: { id: 'sv04', cardCount: { official: 182, total: 266 }, cards: [karte('sv04-024', 'Lokroko'), karte('sv04-026', 'Ignivor'), karte('sv04-160', 'Konterfänger')] },
    swsh9: { id: 'swsh9', cardCount: { official: 172, total: 186 }, cards: [karte('swsh9-018', 'Glurak VSTAR')] },
    swsh10: { id: 'swsh10', cardCount: { official: 189, total: 216 }, cards: [karte('swsh10-018', 'Bisaflor V')] },
  };
  const weg = () => { throw Object.assign(new Error('offline'), { art: 'offline' }); };
  return {
    rufe,
    sets: async () => { rufe.push('sets'); if (aus) weg(); return Object.values(setDaten).map((s) => ({ id: s.id, cardCount: s.cardCount })); },
    setVerzeichnis: async () => { if (aus) weg(); return SETS; },
    kuerzelNachladen: async () => { rufe.push('kuerzel'); return false; },
    holeVerzeichnis: () => (aus ? {} : SETS),
    set: async (id) => { rufe.push('set ' + id); if (aus) weg(); return setDaten[id] || null; },
    suche: async (wort) => { rufe.push('suche ' + wort); if (aus) weg(); return Object.values(setDaten).flatMap((s) => s.cards).filter((k) => k.name.toLowerCase().includes(wort.toLowerCase())); },
  };
}

test('kandidatenFinden: Kürzel und Nummer führen direkt zur Karte – ohne Namenssuche', async () => {
  const db = datenbank();
  const ergebnis = await kandidatenFinden(erkanntPruefen(gut), db);
  assert.equal(ergebnis.eindeutig, true);
  assert.equal(ergebnis.liste[0].karte.id, 'sv03.5-006');
  assert.deepEqual(db.rufe, ['sets', 'kuerzel', 'set sv03.5']);
});

test('kandidatenFinden: ohne Kürzel über Nummer und Gesamtzahl', async () => {
  const db = datenbank();
  const ergebnis = await kandidatenFinden(erkanntPruefen({ ...gut, name: 'Glurak VSTAR', setKuerzel: '', nummer: '018', gesamt: '172' }), db);
  assert.equal(ergebnis.eindeutig, true);
  assert.equal(ergebnis.liste[0].karte.id, 'swsh9-018');
  assert.deepEqual(db.rufe, ['sets', 'set swsh9']);
});

test('kandidatenFinden: verlesene Nummer → die Namenssuche bringt die richtige Karte dazu', async () => {
  const db = datenbank();
  const ergebnis = await kandidatenFinden(erkanntPruefen({ ...gut, name: 'Lokroko', setKuerzel: 'PAR', nummer: '026', gesamt: '182' }), db);
  assert.equal(ergebnis.eindeutig, false);
  assert.deepEqual(ergebnis.liste.map((k) => k.karte.id).sort(), ['sv04-024', 'sv04-026']);
  assert.ok(db.rufe.includes('suche Lokroko'));
});

test('kandidatenFinden: unbekanntes Kürzel und nur ein Name → Namenssuche', async () => {
  const db = datenbank();
  const ergebnis = await kandidatenFinden(erkanntPruefen({ ...gut, setKuerzel: 'XXX', nummer: '', gesamt: '' }), db);
  assert.equal(ergebnis.eindeutig, false);
  assert.deepEqual(ergebnis.liste.map((k) => k.karte.id), ['sv03.5-006']);
  assert.ok(db.rufe.includes('suche Glurak'));
});

test('kandidatenFinden: sehr häufiges Wort (abgeschnittene Liste) → zusätzlich mit dem ganzen Namen suchen', async () => {
  const db = datenbank();
  const fuell = Array.from({ length: 120 }, (_, i) => karte('sv04-9' + i, 'Professor Nummer ' + i));
  db.SUCH_GRENZE = 120;
  db.suche = async (wort) => { db.rufe.push('suche ' + wort); return wort === 'Professor' ? fuell : [karte('swsh9-150', 'Professor Antiquas Vitalität')]; };
  const ergebnis = await kandidatenFinden(erkanntPruefen({ ...gut, name: 'Professor Antiquas Vitalität', setKuerzel: '', nummer: '', gesamt: '' }), db);
  assert.deepEqual(ergebnis.liste.map((k) => k.karte.id), ['swsh9-150']);
  assert.deepEqual(db.rufe.filter((r) => r.startsWith('suche')), ['suche Professor', 'suche Professor Antiquas Vitalität']);
});

test('kandidatenFinden: nichts passt → leere Liste, kein Fehler', async () => {
  const ergebnis = await kandidatenFinden(erkanntPruefen({ ...gut, name: 'Zzzzz', setKuerzel: '', nummer: '999', gesamt: '' }), datenbank());
  assert.deepEqual(ergebnis, { liste: [], eindeutig: false });
});

test('kandidatenFinden: Kartendatenbank nicht erreichbar → deren Fehler', async () => {
  await assert.rejects(kandidatenFinden(erkanntPruefen(gut), datenbank({ aus: true })), (f) => f.art === 'offline');
});

// ---------- Aufruf des Konto-Servers ----------
function konto(antworten) {
  const rufe = [];
  return {
    rufe,
    async mitZugang(pfad, optionen) {
      rufe.push([pfad, optionen]);
      const a = antworten.shift();
      if (a instanceof Error) throw a;
      return a;
    },
  };
}

test('erkennen: schickt das Foto an karte-erkennen und prüft die Antwort', async () => {
  const k = konto([{ status: 200, daten: { ok: true, rest: 199, erkannt: gut } }]);
  const ergebnis = await erstelleScan(k).erkennen('QUJD');
  assert.equal(k.rufe[0][0], '/functions/v1/karte-erkennen');
  assert.deepEqual(k.rufe[0][1].koerper, { bild: 'QUJD' });
  assert.ok(k.rufe[0][1].zeitlimit >= 30000, 'längeres Zeitlimit als gewöhnliche Anfragen');
  assert.equal(ergebnis.rest, 199);
  assert.equal(ergebnis.erkannt.kuerzel, 'MEW');
});

test('erkennen: nichts abgelesen → erkannt null; fehlender Rest → null', async () => {
  const k = konto([{ status: 200, daten: { ok: true, erkannt: null, grund: 'abgelehnt' } }]);
  assert.deepEqual(await erstelleScan(k).erkennen('QUJD'), { erkannt: null, rest: null });
});

test('erkennen: Fehler des Servers werden zu verständlichen Fehlerarten', async () => {
  const faelle = [
    [{ status: 429, daten: { fehler: 'grenze_konto' } }, 'grenze_konto'],
    [{ status: 429, daten: { fehler: 'grenze_gesamt' } }, 'grenze_gesamt'],
    [{ status: 503, daten: { fehler: 'guthaben' } }, 'guthaben'],
    [{ status: 503, daten: { fehler: 'einrichtung' } }, 'einrichtung'],
    [{ status: 503, daten: { fehler: 'ueberlastet' } }, 'ueberlastet'],
    [{ status: 413, daten: { fehler: 'zu_gross' } }, 'foto'],
    [{ status: 413, daten: null }, 'foto'],
    [{ status: 400, daten: { fehler: 'eingabe' } }, 'foto'],
    [{ status: 500, daten: { fehler: 'server' } }, 'server'],
    [{ status: 502, daten: null }, 'server'],
    [{ status: 200, daten: { ok: false } }, 'server'],
    [{ status: 200, daten: null }, 'server'],
    [{ status: 404, daten: { fehler: 'etwas ganz Neues' } }, 'server'],
    [new KontoFehler('offline', 'x'), 'offline'],
    [new KontoFehler('abgelaufen', 'x'), 'abgelaufen'],
    [new KontoFehler('server', 'x'), 'server'],
    [new TypeError('kaputt'), 'server'],
  ];
  for (const [antwort, art] of faelle) {
    await assert.rejects(erstelleScan(konto([antwort])).erkennen('QUJD'), (f) => f instanceof ScanFehler && f.art === art && f.message.length > 10, `${JSON.stringify(antwort)} → ${art}`);
  }
});
