import test from 'node:test';
import assert from 'node:assert/strict';
import { stempel, merkmalSetzen, ersetzeStand, unvollstaendige, veralteteNormale, leererStand, ergaenzen, setzeAnzahl, aktualisiereKarte, einfuegen, anzahl, kennzahlen, fortschrittJeSet, standardVariante, angeboteneVarianten, weitereVarianten, merkmalPruefen, setIdAusKartenId,
  FORMAT, istNeuer, etikettPruefen, etikettenPruefen, etikettenSetzen, etikettHinzu, etikettWeg, alleEtiketten, etikettVorschlaege, ETIKETT_LAENGE, ETIKETTEN_JE_KARTE, gueltigeId, ID_LAENGE, inhalt, karteWiederherstellen, sicherungFaellig, ERINNERUNG_TAGE, ERINNERUNG_PAUSE_TAGE } from '../js/logik/sammlung.js';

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
  assert.equal(s.karten[glurak.id].geaendert, 2000, 'Änderungszeit wandert mit');
  setzeAnzahl(s, glurak, 'holo', 0, 3000);
  assert.equal(s.karten[glurak.id], undefined, 'Karte ohne Exemplare verschwindet');
  assert.equal(s.entfernt[glurak.id], 3000, 'Entfernen wird für den Geräte-Abgleich festgehalten');
  setzeAnzahl(s, glurak, 'holo', 1, 4000);
  assert.equal(s.entfernt[glurak.id], undefined, 'Wieder hinzugefügt: kein Entfernt-Vermerk mehr');
});

test('Gleiche Anzahl noch einmal setzen ändert nichts', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 2, 1000);
  setzeAnzahl(s, glurak, 'holo', 2, 9000);
  assert.equal(s.karten[glurak.id].geaendert, 1000);
  assert.throws(() => setzeAnzahl(s, {}, 'holo', 1), /Kennung/);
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
  aktualisiereKarte(s, glurak.id, { verfuegbar: [] }, null);
  assert.equal(k.preis.trend, 7.5, 'fehlender Preis löscht keinen vorhandenen');
  assert.deepEqual(k.verfuegbar, ['holo'], 'leere Variantenliste überschreibt nicht');
});

test('Angebotene Varianten: was es gibt plus was man hat', () => {
  const s = leererStand();
  setzeAnzahl(s, bisasam, 'holo', 1);
  assert.deepEqual(angeboteneVarianten(['normal', 'reverse'], s.karten[bisasam.id]), ['normal', 'holo', 'reverse']);
  assert.deepEqual(angeboteneVarianten(['holo'], undefined), ['holo'], 'bekannt: nur was es gibt');
  // Unbekannt (Kartendatenbank gestört, Karte nur per schnellem „+“ eingetragen): Holo muss wählbar sein.
  assert.deepEqual(angeboteneVarianten([], undefined), ['normal', 'holo', 'reverse']);
  assert.deepEqual(angeboteneVarianten(undefined, undefined), ['normal', 'holo', 'reverse']);
  const schnell = leererStand();
  setzeAnzahl(schnell, { id: 'me06-010', name: 'Testkarte', verfuegbar: [] }, 'normal', 1);
  assert.deepEqual(angeboteneVarianten(schnell.karten['me06-010'].verfuegbar, schnell.karten['me06-010']), ['normal', 'holo', 'reverse']);
  const alt = leererStand();
  setzeAnzahl(alt, { id: 'base1-4', name: 'Glurak', verfuegbar: [] }, 'firstEdition', 1);
  assert.deepEqual(angeboteneVarianten([], alt.karten['base1-4']), ['normal', 'holo', 'reverse', 'firstEdition'], 'Vorhandenes bleibt sichtbar');
});

test('Weitere Varianten: alles, was nicht angeboten wird (Kartendatenbank unvollständig)', () => {
  // DLR 001 (Skaraborn): laut TCGdex nur Normal und Reverse, es gibt sie aber auch als Holo.
  assert.deepEqual(weitereVarianten(['normal', 'reverse'], undefined), ['holo', 'firstEdition']);
  assert.deepEqual(weitereVarianten(['holo'], undefined), ['normal', 'reverse', 'firstEdition']);
  assert.deepEqual(weitereVarianten([], undefined), ['firstEdition'], 'unbekannt: nur 1. Edition fehlt');
  assert.deepEqual(weitereVarianten(undefined, undefined), ['firstEdition']);
  const s = leererStand();
  const dlr1 = { id: 'me06-001', name: 'Skaraborn', nr: '001', setId: 'me06', verfuegbar: ['normal', 'reverse'] };
  setzeAnzahl(s, dlr1, 'normal', 1);
  setzeAnzahl(s, dlr1, 'holo', 1);
  assert.deepEqual(s.karten['me06-001'].varianten, { normal: 1, holo: 1 }, 'Holo lässt sich eintragen, obwohl es laut Datenbank fehlt');
  assert.deepEqual(angeboteneVarianten(dlr1.verfuegbar, s.karten['me06-001']), ['normal', 'holo', 'reverse'], 'eingetragenes Holo bleibt sichtbar');
  assert.deepEqual(weitereVarianten(dlr1.verfuegbar, s.karten['me06-001']), ['firstEdition']);
  // Nachladen der Karte darf das selbst gewählte Holo nicht umbuchen oder löschen.
  aktualisiereKarte(s, 'me06-001', { verfuegbar: ['normal', 'reverse'] }, null);
  assert.deepEqual(s.karten['me06-001'].varianten, { normal: 1, holo: 1 });
  // Auch nach Speichern und Laden (ergaenzen) bleibt es erhalten.
  const neu = ergaenzen(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(neu.karten['me06-001'].varianten, { normal: 1, holo: 1 });
  // Alle Varianten zusammen ergeben immer die vollständige Liste.
  for (const v of [[], ['normal'], ['holo'], ['normal', 'reverse'], ['normal', 'holo', 'reverse', 'firstEdition']]) {
    assert.deepEqual([...angeboteneVarianten(v), ...weitereVarianten(v)].sort(), ['firstEdition', 'holo', 'normal', 'reverse']);
  }
});

test('Merkmale: nur gültige Angaben, nie mehr als Exemplare', () => {
  assert.equal(merkmalPruefen({ v: 'normal' }), null, 'ohne Aussage');
  assert.equal(merkmalPruefen({ v: 'gold', zustand: 'PL' }), null);
  assert.deepEqual(merkmalPruefen({ v: 'holo', zustand: 'PL', kaufpreis: '2.499', kaufdatum: '2026-13-99x', erwerb: 'gekauft', quatsch: 1 }),
    { v: 'holo', zustand: 'PL', kaufpreis: 2.5, erwerb: 'gekauft' });
  assert.deepEqual(merkmalPruefen({ v: 'holo', zustand: 'XX', kaufpreis: -1, kaufdatum: '2026-10-20' }), { v: 'holo', kaufdatum: '2026-10-20' });
  const s = ergaenzen({ karten: { 'a-1': { varianten: { reverse: 2 }, merkmale: [{ v: 'reverse', zustand: 'PL' }, { v: 'reverse', zustand: 'PO' }, { v: 'reverse', zustand: 'LP' }, { v: 'holo', zustand: 'PL' }, null] } } });
  assert.deepEqual(s.karten['a-1'].merkmale.map((m) => m.zustand), ['PL', 'PO']);
  setzeAnzahl(s, { id: 'a-1' }, 'reverse', 1);
  assert.deepEqual(s.karten['a-1'].merkmale.map((m) => m.zustand), ['PL'], 'weniger Exemplare: Merkmale werden gekürzt');
});

test('einfuegen: ersetzen und hinzufügen', () => {
  const neu = () => ({
    'a-1': { id: 'a-1', name: 'A', varianten: { normal: 2 }, merkmale: [{ v: 'normal', zustand: 'PL' }], seit: 500, preis: { trend: 1 } },
    'c-1': { id: 'c-1', name: 'C', varianten: { holo: 1 }, merkmale: [], seit: 0 },
  });
  const s = leererStand();
  setzeAnzahl(s, { id: 'a-1', name: 'A alt' }, 'normal', 1, 1000);
  setzeAnzahl(s, { id: 'b-1', name: 'B' }, 'normal', 1, 1000);
  einfuegen(s, neu(), 'hinzu', 2000);
  assert.deepEqual(s.karten['a-1'].varianten, { normal: 3 });
  assert.equal(s.karten['a-1'].name, 'A alt', 'vorhandene Stammdaten bleiben');
  assert.equal(s.karten['a-1'].seit, 500, 'früheres Hinzufüge-Datum gewinnt');
  assert.equal(s.karten['a-1'].preis.trend, 1);
  assert.equal(s.karten['a-1'].merkmale.length, 1);
  assert.equal(s.karten['c-1'].seit, 2000, 'ohne Datum zählt der Import-Zeitpunkt');
  assert.ok(s.karten['b-1']);

  const t = leererStand();
  setzeAnzahl(t, { id: 'a-1', name: 'A alt' }, 'normal', 7, 1000);
  setzeAnzahl(t, { id: 'b-1', name: 'B' }, 'normal', 1, 1000);
  const quelle = neu();
  einfuegen(t, quelle, 'ersetzen', 2000);
  assert.deepEqual(Object.keys(t.karten).sort(), ['a-1', 'c-1']);
  assert.deepEqual(t.karten['a-1'].varianten, { normal: 2 });
  assert.equal(t.entfernt['b-1'], 2000);
  t.karten['a-1'].varianten.normal = 99;
  assert.equal(quelle['a-1'].varianten.normal, 2, 'die Quelle wird nicht mitverändert');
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
  assert.equal(s.version, FORMAT);
  assert.deepEqual(ergaenzen({ karten: [1, 2], verlauf: 'x', entfernt: [1] }), leererStand());
  const doppelt = ergaenzen({ karten: {}, verlauf: [{ datum: '2026-12-01', wert: 1 }, { datum: '2026-12-01', wert: 2 }, { datum: 'gestern', wert: 3 }] });
  assert.deepEqual(doppelt.verlauf, [{ datum: '2026-12-01', wert: 2, karten: 0 }], 'ein Eintrag je Tag, der letzte gewinnt');
});

test('Stände aus Version 0.1.0 (ohne merkmale, geaendert, entfernt) bleiben lesbar', () => {
  const alt = { version: 1, karten: { 'sv03.5-006': { id: 'sv03.5-006', name: 'Glurak-ex', nr: '006', setId: 'sv03.5', setName: '151', bild: 'https://assets.tcgdex.net/de/sv/sv03.5/006', selten: 'Doppelselten', verfuegbar: ['holo'], varianten: { holo: 2 }, preis: { trend: 7.53 }, seit: 1764676800000 } }, verlauf: [{ datum: '2026-12-02', wert: 15.06, karten: 2 }], preiseStand: 1764676900000 };
  const s = ergaenzen(alt);
  const k = s.karten['sv03.5-006'];
  assert.deepEqual(k.varianten, { holo: 2 });
  assert.deepEqual(k.merkmale, []);
  assert.equal(k.geaendert, 1764676800000);
  assert.deepEqual(s.entfernt, {});
  assert.equal(s.verlauf.length, 1);
});

test('Export und Wieder-Einlesen ergeben denselben Stand', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 2, 5);
  setzeAnzahl(s, bisasam, 'reverse', 1, 6);
  assert.deepEqual(ergaenzen(JSON.parse(JSON.stringify(s))), s);
});

test('Geratene Variante wird beim Bestätigen umgebucht, wenn es sie von der Karte nicht gibt', () => {
  const s = leererStand();
  setzeAnzahl(s, { id: 'sv03.5-006', name: 'Glurak-ex' }, 'normal', 2);
  s.karten['sv03.5-006'].geraten = 'normal';
  assert.deepEqual(unvollstaendige(s), ['sv03.5-006']);
  aktualisiereKarte(s, 'sv03.5-006', { verfuegbar: ['holo'] }, { trend: 7.5 });
  assert.deepEqual(s.karten['sv03.5-006'].varianten, { holo: 2 });
  assert.equal(s.karten['sv03.5-006'].geraten, undefined);
  assert.deepEqual(unvollstaendige(s), []);
  // Seltene Karte (Holo und Reverse, kein Normal, z. B. Delta-Herrschaft „Rare“): wird zu Holo
  setzeAnzahl(s, { id: 'me06-020', name: 'Rare' }, 'normal', 1);
  s.karten['me06-020'].geraten = 'normal';
  aktualisiereKarte(s, 'me06-020', { verfuegbar: ['holo', 'reverse'] });
  assert.deepEqual(s.karten['me06-020'].varianten, { holo: 1 });

  // Variante gibt es: nichts umbuchen. Bewusst gewählte Varianten (ohne „geraten“) bleiben immer unangetastet.
  setzeAnzahl(s, { id: 'a-1', name: 'A' }, 'normal', 1);
  s.karten['a-1'].geraten = 'normal';
  aktualisiereKarte(s, 'a-1', { verfuegbar: ['normal', 'reverse'] });
  assert.deepEqual(s.karten['a-1'].varianten, { normal: 1 });
  setzeAnzahl(s, { id: 'b-1', name: 'B' }, 'normal', 1);
  aktualisiereKarte(s, 'b-1', { verfuegbar: ['holo'] });
  assert.deepEqual(s.karten['b-1'].varianten, { normal: 1 }, 'aus dem Import übernommene Angabe bleibt');
  assert.equal(ergaenzen(JSON.parse(JSON.stringify({ karten: { 'c-1': { varianten: { normal: 1 }, geraten: 'normal' } } }))).karten['c-1'].geraten, 'normal');
});

test('Änderungszeiten laufen nie rückwärts, auch wenn die Uhr eines anderen Geräts vorging', () => {
  const s = leererStand();
  const ZUKUNFT = 9_000_000;
  setzeAnzahl(s, { id: 'a-1', name: 'A' }, 'normal', 3, ZUKUNFT); // kam von einem Gerät, dessen Uhr vorgeht
  setzeAnzahl(s, { id: 'a-1' }, 'normal', 5, 1000); // spätere Änderung auf diesem Gerät mit richtiger Uhr
  assert.equal(s.karten['a-1'].geaendert, ZUKUNFT + 1);
  setzeAnzahl(s, { id: 'a-1' }, 'normal', 0, 1000);
  assert.equal(s.entfernt['a-1'], ZUKUNFT + 2, 'Entfernen ist jünger als die letzte Änderung');
  setzeAnzahl(s, { id: 'a-1', name: 'A' }, 'normal', 1, 1000);
  assert.equal(s.karten['a-1'].geaendert, ZUKUNFT + 3, 'Wieder-Hinzufügen ist jünger als das Entfernen');
  assert.equal(stempel(s, 'neu-1', 1000), 1000);
  // einfuegen
  const t = leererStand();
  setzeAnzahl(t, { id: 'a-1', name: 'A' }, 'normal', 1, ZUKUNFT);
  setzeAnzahl(t, { id: 'b-1', name: 'B' }, 'normal', 1, ZUKUNFT);
  einfuegen(t, { 'a-1': { id: 'a-1', varianten: { normal: 1 }, merkmale: [] } }, 'ersetzen', 1000);
  assert.equal(t.karten['a-1'].geaendert, ZUKUNFT + 1);
  assert.equal(t.entfernt['b-1'], ZUKUNFT + 1);
});

test('ersetzeStand: der neue Stand gilt als Handlung von jetzt und setzt sich beim Abgleich durch', () => {
  const alt = leererStand();
  setzeAnzahl(alt, { id: 'a-1', name: 'A' }, 'normal', 5, 9000);
  setzeAnzahl(alt, { id: 'b-1', name: 'B' }, 'normal', 1, 9000);
  alt.entfernt['c-1'] = 4000;
  const sicherung = { karten: { 'a-1': { name: 'A', varianten: { normal: 2 }, geaendert: 100, seit: 50 }, 'd-1': { name: 'D', varianten: { holo: 1 }, geaendert: 100 } }, entfernt: { 'x-1': 5 }, verlauf: [{ datum: '2026-12-01', wert: 3, karten: 3 }] };
  const neu = ersetzeStand(alt, sicherung, 1000);
  assert.deepEqual(neu.karten['a-1'].varianten, { normal: 2 });
  assert.equal(neu.karten['a-1'].geaendert, 9001, 'jünger als der bisherige Stand der Karte');
  assert.equal(neu.karten['a-1'].seit, 50);
  assert.equal(neu.karten['d-1'].geaendert, 1000);
  assert.equal(neu.entfernt['b-1'], 9001, 'was es gab und nun fehlt, gilt als entfernt');
  assert.equal(neu.entfernt['c-1'], 4000, 'frühere Vermerke bleiben');
  assert.equal(neu.entfernt['x-1'], undefined, 'Vermerke aus der Datei werden nicht übernommen');
  assert.equal(neu.verlauf.length, 1);
  assert.equal(alt.karten['a-1'].varianten.normal, 5, 'der alte Stand bleibt unverändert');
  assert.deepEqual(ersetzeStand(alt, leererStand(), 1000).karten, {});
  assert.deepEqual(Object.keys(ersetzeStand(alt, null, 1000).entfernt).sort(), ['a-1', 'b-1', 'c-1']);
});

test('Fremde Sicherungsdatei: Bildadressen nur von TCGdex, unsinnige Preise werden verworfen (Abnahme 0.7.0)', () => {
  const s = ergaenzen({ karten: {
    'a-1': { name: 'A', varianten: { normal: 1 }, bild: 'https://boese.example/x', preis: { trend: 'abc', schnitt30: 2 } },
    'a-2': { name: 'B', varianten: { normal: 1 }, bild: 'https://assets.tcgdex.net/de/sv/sv04/001', preis: { trend: -3, schnitt30: true } },
    'a-3': { name: 'C', varianten: { normal: 1 }, bild: 'https://assets.tcgdex.net/de/" onerror="x', preis: { trend: '1.5', quelle: 'import' } },
  } });
  assert.equal(s.karten['a-1'].bild, null);
  assert.deepEqual(s.karten['a-1'].preis, { trend: null, schnitt30: 2 });
  assert.equal(s.karten['a-2'].bild, 'https://assets.tcgdex.net/de/sv/sv04/001');
  assert.equal(s.karten['a-2'].preis, null, 'kein brauchbarer Preis');
  assert.equal(s.karten['a-3'].bild, null);
  assert.deepEqual(s.karten['a-3'].preis, { trend: 1.5, quelle: 'import' });
});

test('Delta-Herrschaft: veraltetes „Normal“ wird umgebucht (TCGdex meldete das Set bis 15.11.2026 als „nur Normal“)', () => {
  const s = leererStand();
  // Maskeregen DLR 104 gibt es nur als Holo. Wie es auf Lukas' iPhone steht: 0.7.3 hat verfuegbar schon erneuert.
  const maske = { id: 'me06-104', name: 'Maskeregen', setId: 'me06', verfuegbar: ['holo'] };
  setzeAnzahl(s, maske, 'normal', 2, 1000);
  merkmalSetzen(s, 'me06-104', null, { v: 'normal', zustand: 'NM', notiz: 'Booster' }, 1001);
  const vorher = s.karten['me06-104'].geaendert;
  aktualisiereKarte(s, 'me06-104', { verfuegbar: ['holo'] }, { trend: 1.27 }, 5000);
  assert.deepEqual(s.karten['me06-104'].varianten, { holo: 2 });
  assert.equal(s.karten['me06-104'].merkmale[0].v, 'holo', 'Angaben zum Exemplar wandern mit');
  assert.ok(s.karten['me06-104'].geaendert > vorher, 'Umbuchen zählt als Änderung (gewinnt beim Abgleich)');
  assert.equal(s.karten['me06-104'].geaendert, 5000);
  // Ein zweites Nachladen ändert nichts mehr
  aktualisiereKarte(s, 'me06-104', { verfuegbar: ['holo'] }, null, 9000);
  assert.deepEqual(s.karten['me06-104'].varianten, { holo: 2 });
  assert.equal(s.karten['me06-104'].geaendert, 5000, 'ohne Umbuchen bleibt geaendert');
  // Auch mit dem alten Stand „nur Normal“ (vor 0.7.3) und aus dem Arca-Import (verfuegbar leer)
  setzeAnzahl(s, { id: 'me06-125', name: 'A', setId: 'me06', verfuegbar: ['normal'] }, 'normal', 1, 1000);
  aktualisiereKarte(s, 'me06-125', { verfuegbar: ['holo'] }, null, 5000);
  assert.deepEqual(s.karten['me06-125'].varianten, { holo: 1 });
  setzeAnzahl(s, { id: 'me06-011', name: 'B', setId: 'me06' }, 'normal', 1, 1000);
  aktualisiereKarte(s, 'me06-011', { verfuegbar: ['holo'] }, null, 5000);
  assert.deepEqual(s.karten['me06-011'].varianten, { holo: 1 });
  // Seltene Karte mit Holo und Reverse, schon Holo dazu eingetragen: Normal kommt zu Holo dazu, Reverse bleibt
  setzeAnzahl(s, { id: 'me06-020', name: 'Rare', setId: 'me06', verfuegbar: ['holo', 'reverse'] }, 'normal', 1, 1000);
  setzeAnzahl(s, s.karten['me06-020'], 'holo', 1, 1001);
  setzeAnzahl(s, s.karten['me06-020'], 'reverse', 1, 1002);
  aktualisiereKarte(s, 'me06-020', { verfuegbar: ['holo', 'reverse'] }, null, 6000);
  assert.deepEqual(s.karten['me06-020'].varianten, { holo: 2, reverse: 1 });
  // Nie mehr als 999: dann lieber nicht umbuchen
  setzeAnzahl(s, { id: 'me06-030', name: 'Viel', setId: 'me06' }, 'normal', 500, 1000);
  setzeAnzahl(s, s.karten['me06-030'], 'holo', 600, 1000);
  aktualisiereKarte(s, 'me06-030', { verfuegbar: ['holo'] }, null, 6000);
  assert.deepEqual(s.karten['me06-030'].varianten, { normal: 500, holo: 600 });
  assert.deepEqual(ergaenzen(JSON.parse(JSON.stringify(s))), s, 'bleibt speicherbar');
});

test('Umbuchen lässt alles andere in Ruhe', () => {
  const s = leererStand();
  // Delta-Herrschaft-Karte, die es als Normal gibt: nichts umbuchen
  setzeAnzahl(s, { id: 'me06-001', name: 'Skaraborn', setId: 'me06', verfuegbar: ['normal'] }, 'normal', 1, 1000);
  aktualisiereKarte(s, 'me06-001', { verfuegbar: ['normal', 'reverse'] }, null, 5000);
  assert.deepEqual(s.karten['me06-001'].varianten, { normal: 1 });
  assert.equal(s.karten['me06-001'].geaendert, 1000);
  // Andere Sets: ein Normal bleibt, auch wenn die Datenbank (vielleicht lückenhaft) keins kennt
  setzeAnzahl(s, { id: 'sv04-200', name: 'X', setId: 'sv04', verfuegbar: ['normal'] }, 'normal', 1, 1000);
  aktualisiereKarte(s, 'sv04-200', { verfuegbar: ['holo'] }, null, 5000);
  assert.deepEqual(s.karten['sv04-200'].varianten, { normal: 1 });
  // Reverse und Holo werden nie umgebucht
  setzeAnzahl(s, { id: 'me06-002', name: 'Y', setId: 'me06', verfuegbar: ['normal', 'reverse'] }, 'reverse', 1, 1000);
  aktualisiereKarte(s, 'me06-002', { verfuegbar: ['normal'] }, null, 5000);
  assert.deepEqual(s.karten['me06-002'].varianten, { reverse: 1 });
  setzeAnzahl(s, { id: 'me06-003', name: 'Z', setId: 'me06', verfuegbar: ['holo'] }, 'holo', 1, 1000);
  aktualisiereKarte(s, 'me06-003', { verfuegbar: ['normal'] }, null, 5000);
  assert.deepEqual(s.karten['me06-003'].varianten, { holo: 1 });
  // Karte, die die Kartendatenbank nicht kennt (404): Ersatz sind die eigenen Ausführungen, also bleibt Normal
  setzeAnzahl(s, { id: 'me06-999', name: 'Neu', setId: 'me06' }, 'normal', 1, 1000);
  aktualisiereKarte(s, 'me06-999', { verfuegbar: Object.keys(s.karten['me06-999'].varianten) }, null, 5000);
  assert.deepEqual(s.karten['me06-999'].varianten, { normal: 1 });
  // Leere oder unsinnige Angaben ändern nichts
  aktualisiereKarte(s, 'me06-001', { verfuegbar: ['quatsch'] }, null, 5000);
  assert.deepEqual(s.karten['me06-001'].verfuegbar, ['normal', 'reverse']);
  aktualisiereKarte(s, 'me06-003', { verfuegbar: [] }, null, 5000);
  assert.deepEqual(s.karten['me06-003'].varianten, { holo: 1 });
});

test('Delta-Herrschaft: Normal wird nicht angeboten, wo es keins gibt', () => {
  assert.deepEqual(weitereVarianten(['holo'], undefined, 'me06'), ['reverse', 'firstEdition']);
  assert.deepEqual(weitereVarianten(['holo', 'reverse'], undefined, 'me06'), ['firstEdition']);
  assert.deepEqual(weitereVarianten(['normal', 'reverse'], undefined, 'me06'), ['holo', 'firstEdition'], 'DLR 001: Holo bleibt wählbar');
  assert.deepEqual(weitereVarianten([], undefined, 'me06'), ['firstEdition'], 'unbekannt: alles wie sonst');
  assert.deepEqual(weitereVarianten(['holo'], undefined, 'sv04'), ['normal', 'reverse', 'firstEdition'], 'andere Sets wie bisher');
  // Steht noch ein (veraltetes) Normal in der Sammlung, bleibt es sichtbar und lässt sich herunterzählen
  const s = leererStand();
  setzeAnzahl(s, { id: 'me06-104', name: 'Maskeregen', setId: 'me06', verfuegbar: ['holo'] }, 'normal', 1, 1000);
  assert.deepEqual(angeboteneVarianten(['holo'], s.karten['me06-104']), ['normal', 'holo']);
  assert.deepEqual(weitereVarianten(['holo'], s.karten['me06-104']), ['reverse', 'firstEdition'], 'Set kommt aus der Karte');
});

test('veralteteNormale: nur Delta-Herrschaft-Karten mit Normal, die es laut Tabelle nicht als Normal gibt', () => {
  const stand = leererStand();
  const tab = { 'me06-011': ['holo', 'reverse'], 'me06-001': ['normal', 'reverse'], 'sv04-001': ['holo'] };
  const tabelle = (id) => tab[id];
  setzeAnzahl(stand, { id: 'me06-011', setId: 'me06', verfuegbar: ['normal'] }, 'normal', 2); // Altlast: umbuchen
  setzeAnzahl(stand, { id: 'me06-001', setId: 'me06', verfuegbar: ['normal'] }, 'normal', 1); // Normal gibt es
  setzeAnzahl(stand, { id: 'me06-050', setId: 'me06', verfuegbar: ['normal'] }, 'normal', 1); // Tabelle kennt sie nicht
  setzeAnzahl(stand, { id: 'me06-012', setId: 'me06', verfuegbar: ['holo'] }, 'holo', 1); // kein Normal eingetragen
  setzeAnzahl(stand, { id: 'sv04-001', setId: 'sv04', verfuegbar: ['normal'] }, 'normal', 1); // anderes Set: nie
  assert.deepEqual(veralteteNormale(stand, tabelle), ['me06-011']);
  // Leere Antwort der Tabelle zählt wie unbekannt
  assert.deepEqual(veralteteNormale(stand, () => []), []);
  // Nach dem Umbuchen (Kartendatenbank + Tabelle ohne Normal) ist die Karte keine Altlast mehr
  aktualisiereKarte(stand, 'me06-011', { verfuegbar: ['holo', 'reverse'] }, null);
  assert.equal(stand.karten['me06-011'].varianten.holo, 2);
  assert.deepEqual(veralteteNormale(stand, tabelle), []);
  // Kartendatenbank bestätigt Normal (verfuegbar = Datenbank + Tabelle): nicht bei jedem Start erneut fragen
  setzeAnzahl(stand, { id: 'me06-011', setId: 'me06', verfuegbar: ['normal'] }, 'normal', 1);
  assert.deepEqual(veralteteNormale(stand, tabelle), ['me06-011'], 'Altlast: verfuegbar nur „normal“');
  aktualisiereKarte(stand, 'me06-011', { verfuegbar: ['normal', 'holo', 'reverse'] }, null);
  assert.equal(stand.karten['me06-011'].varianten.normal, 1, 'Normal bleibt, die Datenbank kennt es');
  assert.deepEqual(veralteteNormale(stand, tabelle), []);
});

// ---- Etiketten (seit 0.9.0, Format 3) ----

test('Etikett prüfen: Leerraum, Trennzeichen, unsichtbare Zeichen und Überlänge', () => {
  assert.equal(etikettPruefen('  Tausch   mit\tTom \n'), 'Tausch mit Tom');
  assert.equal(etikettPruefen('a;b,c'), 'a b c', 'Komma und Semikolon trennen Listen');
  assert.equal(etikettPruefen('ab​c‮d\u0000e﻿'), 'ab c d e', 'unsichtbare und umkehrende Zeichen');
  assert.equal(etikettPruefen('<b>fett</b> & "so"'), '<b>fett</b> & "so"', 'Sonderzeichen bleiben Text (die Ansicht maskiert sie)');
  assert.equal(etikettPruefen(151), '151');
  for (const nichts of ['', '   ', ';;,', null, undefined, {}, [], true, '​']) assert.equal(etikettPruefen(nichts), '', JSON.stringify(nichts));
  assert.equal([...etikettPruefen('ä'.repeat(80))].length, ETIKETT_LAENGE);
  assert.equal([...etikettPruefen('😀'.repeat(80))].length, ETIKETT_LAENGE, 'gezählt werden Zeichen, kein Emoji wird zerschnitten');
  assert.equal(etikettPruefen('ä'), 'ä', 'gleiche Zeichen, gleiche Form');
  // Zweimal prüfen ändert nichts mehr (sonst liefe der Abgleich zwischen Geräten nie aus).
  for (const x of ['  a  b ', 'x'.repeat(29) + '  y', '😀'.repeat(31), 'a'.repeat(29) + ' b', 'Ä;;b', '​x​']) {
    assert.equal(etikettPruefen(etikettPruefen(x)), etikettPruefen(x), JSON.stringify(x));
  }
});

test('Etiketten-Liste: keine Doppelten (Groß-/Kleinschreibung egal), begrenzt, Unsinn fällt weg', () => {
  assert.deepEqual(etikettenPruefen(['Tausch', 'tausch', ' TAUSCH ', 'Mappe 1', '', null, 7]), ['Tausch', 'Mappe 1', '7']);
  assert.deepEqual(etikettenPruefen('Tausch'), []);
  assert.deepEqual(etikettenPruefen(null), []);
  assert.deepEqual(etikettenPruefen({ 0: 'a', length: 1 }), []);
  assert.equal(etikettenPruefen(Array.from({ length: 50 }, (_, i) => 'e' + i)).length, ETIKETTEN_JE_KARTE);
});

test('Etiketten setzen, hinzufügen, wegnehmen: eigene Zeit (die der Mengen bleibt stehen), gleiche Schreibweise wie schon vorhanden', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 1, 1000);
  setzeAnzahl(s, bisasam, 'normal', 1, 1000);
  assert.equal(etikettHinzu(s, glurak.id, ' Tausch ', 2000), 'ok');
  assert.deepEqual(s.karten[glurak.id].etiketten, ['Tausch']);
  assert.equal(s.karten[glurak.id].geaendert, 1000, 'die Zeit der Mengen bleibt stehen');
  assert.equal(s.karten[glurak.id].etikettenZeit, 2000);
  assert.equal(etikettHinzu(s, glurak.id, 'TAUSCH', 3000), 'vorhanden');
  assert.equal(s.karten[glurak.id].etikettenZeit, 2000, 'nichts geändert, kein neuer Stempel');
  assert.equal(etikettHinzu(s, glurak.id, ' ; ', 3000), 'leer');
  assert.equal(etikettHinzu(s, 'gibt-es-nicht', 'x', 3000), 'fehlt');
  // Auf der zweiten Karte klein getippt: Es gilt die Schreibweise, die es in der Sammlung schon gibt.
  assert.equal(etikettHinzu(s, bisasam.id, 'tausch', 3000), 'ok');
  assert.deepEqual(s.karten[bisasam.id].etiketten, ['Tausch']);
  assert.equal(etikettHinzu(s, bisasam.id, 'Mappe 1', 3500), 'ok');
  // Wegnehmen
  assert.equal(etikettWeg(s, bisasam.id, 'TAUSCH', 4000), true);
  assert.deepEqual(s.karten[bisasam.id].etiketten, ['Mappe 1']);
  assert.equal(s.karten[bisasam.id].etikettenZeit, 4000);
  assert.equal(etikettWeg(s, bisasam.id, 'gibt es nicht', 5000), false);
  assert.equal(etikettWeg(s, bisasam.id, 'Mappe 1', 5000), true);
  assert.equal(s.karten[bisasam.id].etiketten, undefined, 'ohne Etiketten kein Feld');
  assert.equal(s.karten[bisasam.id].etikettenZeit, 5000, 'aber gemerkt, wann sie entfernt wurden');
  // Voll
  for (let i = 0; i < 20; i++) etikettHinzu(s, glurak.id, 'Nr ' + i, 6000 + i);
  assert.equal(s.karten[glurak.id].etiketten.length, ETIKETTEN_JE_KARTE);
  assert.equal(etikettHinzu(s, glurak.id, 'noch eins', 7000), 'voll');
  // Geht die Uhr zurück, bleibt die Reihenfolge der Änderungen trotzdem erhalten.
  const vorher = s.karten[glurak.id].etikettenZeit;
  assert.equal(etikettenSetzen(s, glurak.id, ['neu'], 10), true);
  assert.ok(s.karten[glurak.id].etikettenZeit > vorher);
  assert.equal(s.karten[glurak.id].geaendert, 1000);
  // Die nächste Handlung an der Karte (Menge ändern, entfernen) ist jünger als das letzte Etikett – auch wenn die Uhr nachgeht.
  assert.ok(stempel(s, glurak.id, 10) > s.karten[glurak.id].etikettenZeit);
  assert.equal(etikettenSetzen(s, glurak.id, ['NEU'], 8000), true, 'andere Schreibweise ist eine Änderung');
  assert.equal(etikettenSetzen(s, glurak.id, ['NEU'], 9000), false);
});

test('Etiketten der Sammlung und Vorschläge', () => {
  const s = leererStand();
  for (const [i, k] of [glurak, bisasam, pikachu].entries()) setzeAnzahl(s, k, 'normal', 1, 1000 + i);
  etikettenSetzen(s, glurak.id, ['Tausch', 'Lieblinge'], 2000);
  etikettenSetzen(s, bisasam.id, ['Tausch', 'Mappe 1'], 2000);
  assert.deepEqual(alleEtiketten(s), [{ name: 'Tausch', karten: 2 }, { name: 'Lieblinge', karten: 1 }, { name: 'Mappe 1', karten: 1 }]);
  assert.deepEqual(alleEtiketten(leererStand()), []);
  assert.deepEqual(alleEtiketten(null), []);
  // Verschiedene Schreibweisen (z. B. von einem anderen Gerät) zählen zusammen; die häufigere gilt.
  s.karten[pikachu.id].etiketten = ['tausch'];
  assert.deepEqual(alleEtiketten(s)[0], { name: 'Tausch', karten: 3 });
  s.karten[pikachu.id].etiketten = [];
  // Vorschläge: was die Karte noch nicht hat, häufigste zuerst; getippt: Anfang vor „enthält“.
  assert.deepEqual(etikettVorschlaege(s, pikachu.id), ['Tausch', 'Lieblinge', 'Mappe 1']);
  assert.deepEqual(etikettVorschlaege(s, glurak.id), ['Mappe 1']);
  assert.deepEqual(etikettVorschlaege(s, pikachu.id, 'ma'), ['Mappe 1']);
  assert.deepEqual(etikettVorschlaege(s, pikachu.id, 'e'), ['Lieblinge', 'Mappe 1'], '„enthält“ zählt auch');
  assert.deepEqual(etikettVorschlaege(s, pikachu.id, 'L'), ['Lieblinge']);
  assert.deepEqual(etikettVorschlaege(s, pikachu.id, 'zzz'), []);
  assert.deepEqual(etikettVorschlaege(s, pikachu.id, '', 2), ['Tausch', 'Lieblinge']);
  assert.deepEqual(etikettVorschlaege(s, 'gibt-es-nicht'), ['Tausch', 'Lieblinge', 'Mappe 1']);
});

test('Etiketten überstehen Speichern und Laden; fremde und kaputte Angaben werden bereinigt; alte Stände bleiben lesbar', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 1, 1000);
  etikettenSetzen(s, glurak.id, ['Tausch', 'Mappe 1'], 2000);
  const wieder = ergaenzen(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(wieder, s);
  const k = (etiketten, mehr = {}) => ergaenzen({ karten: { 'a-1': { id: 'a-1', varianten: { normal: 1 }, seit: 5, geaendert: 9, etiketten, ...mehr } } }).karten['a-1'];
  assert.deepEqual(k(['<img src=x onerror=alert(1)>', 'a;b', 'A B', 'a  b', 42, null, { x: 1 }]).etiketten, ['<img src=x onerror=alert(1)>', 'a b', '42']);
  assert.equal(k('Tausch').etiketten, undefined);
  assert.equal(k({ 0: 'x' }).etiketten, undefined);
  assert.equal(k([]).etiketten, undefined);
  assert.equal(k([]).etikettenZeit, undefined);
  assert.equal(k([], { etikettenZeit: 7 }).etikettenZeit, 7, '„bewusst keine“ behält seine Zeit');
  assert.equal(k(['x']).etikettenZeit, 9, 'Etiketten ohne Zeit gelten ab der letzten Änderung der Karte');
  assert.equal(k(['x'], { etikettenZeit: 'unsinn' }).etikettenZeit, 9);
  assert.equal(k(['x'], { etikettenZeit: -4 }).etikettenZeit, 9);
  // Ein Stand aus 0.8.2 (Format 2, ohne Etiketten) ist unverändert lesbar und bekommt keine leeren Felder.
  const alt = ergaenzen({ version: 2, karten: { 'a-1': { id: 'a-1', name: 'A', varianten: { normal: 2 }, merkmale: [], seit: 5, geaendert: 9 } }, entfernt: {}, verlauf: [] });
  assert.equal(alt.version, FORMAT);
  assert.equal('etiketten' in alt.karten['a-1'], false);
  assert.equal('etikettenZeit' in alt.karten['a-1'], false);
});

test('Etiketten: Menge ändern lässt sie stehen; mit dem letzten Exemplar gehen sie; Import behält sie; Sicherung ersetzt sie', () => {
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 1, 1000);
  setzeAnzahl(s, bisasam, 'normal', 1, 1000);
  etikettenSetzen(s, glurak.id, ['Tausch'], 2000);
  etikettenSetzen(s, bisasam.id, ['Mappe 1'], 2000);
  setzeAnzahl(s, glurak, 'holo', 3, 3000);
  assert.deepEqual(s.karten[glurak.id].etiketten, ['Tausch']);
  assert.equal(s.karten[glurak.id].etikettenZeit, 2000, 'die Zeit der Etiketten ändert sich durch die Menge nicht');
  // Import „hinzu“ und „ersetzen“ (aus einer anderen App, kennt keine Etiketten): bleibende Karten behalten sie.
  einfuegen(s, { [glurak.id]: { ...glurak, varianten: { holo: 1 }, merkmale: [] } }, 'hinzu', 4000);
  assert.deepEqual(s.karten[glurak.id].etiketten, ['Tausch']);
  einfuegen(s, { [glurak.id]: { ...glurak, varianten: { holo: 2 }, merkmale: [] }, [pikachu.id]: { ...pikachu, varianten: { normal: 1 }, merkmale: [] } }, 'ersetzen', 5000);
  assert.deepEqual(s.karten[glurak.id].etiketten, ['Tausch']);
  assert.equal(s.karten[glurak.id].etikettenZeit, 2000);
  assert.equal(s.karten[bisasam.id], undefined);
  assert.equal(s.karten[pikachu.id].etiketten, undefined);
  // Sicherung einspielen: Es gilt, was in der Sicherung steht – auch „keine Etiketten“, und zwar ab jetzt.
  const sicherung = JSON.parse(JSON.stringify(s));
  sicherung.karten[glurak.id].etiketten = ['aus der Sicherung'];
  etikettenSetzen(s, glurak.id, ['Tausch', 'später'], 6000);
  etikettenSetzen(s, pikachu.id, ['später'], 6000);
  const neu = ersetzeStand(s, sicherung, 7000);
  assert.deepEqual(neu.karten[glurak.id].etiketten, ['aus der Sicherung']);
  assert.ok(neu.karten[glurak.id].etikettenZeit > 6000);
  assert.equal(neu.karten[pikachu.id].etiketten, undefined);
  assert.ok(neu.karten[pikachu.id].etikettenZeit > 6000, '„keine“ gilt ab jetzt und setzt sich beim Abgleich durch');
  // Letztes Exemplar weg: die Karte ist weg, ihre Etiketten auch; neu eingetragen beginnt sie ohne.
  setzeAnzahl(neu, glurak, 'holo', 0, 8000);
  setzeAnzahl(neu, glurak, 'holo', 1, 9000);
  assert.equal(neu.karten[glurak.id].etiketten, undefined);
  // Eine Sammlung ganz ohne Etiketten bekommt beim Einspielen keine zusätzlichen Felder.
  const schlicht = leererStand();
  setzeAnzahl(schlicht, glurak, 'holo', 1, 1000);
  assert.equal('etikettenZeit' in ersetzeStand(schlicht, JSON.parse(JSON.stringify(schlicht)), 2000).karten[glurak.id], false);
});

test('istNeuer: erkennt Stände aus einer neueren App-Version', () => {
  assert.equal(istNeuer({ version: FORMAT + 1 }), true);
  assert.equal(istNeuer({ version: String(FORMAT + 1) }), true);
  for (const x of [{ version: FORMAT }, { version: 1 }, {}, null, undefined, 'x', { version: 'neu' }, { version: null }, { version: Infinity }]) assert.equal(istNeuer(x), false, JSON.stringify(x));
});

test('Fremde Dateien: Kennungen, die jedes Objekt schon mitbringt, überlange Kennungen und Ballast im Preis werden nicht übernommen', () => {
  assert.equal(gueltigeId('sv03.5-006'), true);
  assert.equal(gueltigeId('ex10-?'), true);
  for (const id of ['', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'x'.repeat(ID_LAENGE + 1), 5, null]) assert.equal(gueltigeId(id), false, String(id).slice(0, 20));
  // JSON.parse legt „__proto__“ als eigenen Schlüssel an – genau so käme es aus einer Datei.
  const roh = JSON.parse(`{"version":3,"karten":{
    "__proto__":{"name":"Böse","varianten":{"normal":1}},
    "constructor":{"name":"Böse","varianten":{"normal":1}},
    "toString":{"name":"Böse","varianten":{"normal":1}},
    "${'x'.repeat(5000)}":{"name":"Lang","varianten":{"normal":1}},
    "sv03.5-006":{"name":"Glurak-ex","varianten":{"holo":1},"merkmale":[{"v":"holo","zustand":"constructor"}],
      "preis":{"trend":12.5,"stand":"2026-12-01","produkt":733,"quelle":"import","ballast":"${'y'.repeat(2000)}","__proto__":{"trend":99}}}
  },"entfernt":{"constructor":5,"__proto__":5,"sv04-001":7}}`);
  const s = ergaenzen(roh);
  assert.deepEqual(Object.keys(s.karten), ['sv03.5-006']);
  assert.equal(Object.getPrototypeOf(s.karten), Object.prototype, 'der Prototyp der Kartenliste bleibt unberührt');
  assert.deepEqual(Object.keys(s.entfernt), ['sv04-001']);
  assert.deepEqual(s.karten['sv03.5-006'].preis, { trend: 12.5, produkt: 733, stand: '2026-12-01', quelle: 'import' });
  assert.deepEqual(s.karten['sv03.5-006'].merkmale, [], 'ein „Zustand“ namens constructor sagt nichts aus');
  assert.equal(merkmalPruefen({ v: 'holo', zustand: 'toString' }), null);
  assert.deepEqual(merkmalPruefen({ v: 'holo', zustand: 'NM' }), { v: 'holo', zustand: 'NM' });
  // Der Preis, wie ihn die App selbst speichert, bleibt vollständig erhalten.
  const eigener = { trend: 1.2, schnitt30: 1.1, schnitt7: 1.3, ab: 0.5, trendFolie: 2, schnitt30Folie: 2.1, produkt: 5, stand: '2026-12-06T01:00:00.000Z' };
  assert.deepEqual(ergaenzen({ karten: { 'a-1': { varianten: { normal: 1 }, preis: eigener } } }).karten['a-1'].preis, eigener);
  assert.deepEqual(ergaenzen({ karten: { 'a-1': { varianten: { normal: 1 }, preis: { trend: 3, produkt: null, stand: null } } } }).karten['a-1'].preis, { trend: 3, produkt: null, stand: null });
  // Auch beim Eintragen: Eine solche Kennung (z. B. aus einer verfälschten Kartendatenbank) wird abgelehnt.
  assert.throws(() => setzeAnzahl(leererStand(), { id: 'constructor', name: 'x' }, 'normal', 1), /Kennung/);
});

test('Texte: Ein beim Kürzen zerschnittenes Emoji und das Zeichen U+0000 bleiben nicht im Stand (das Konto nähme ihn sonst nicht an)', () => {
  const halb = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|\u0000/;
  const roh = { karten: { 'a-1': {
    name: 'x'.repeat(199) + '😀', setName: 'Set\u0000Name', selten: '\uD83D allein', varianten: { normal: 2 },
    merkmale: [{ v: 'normal', notiz: 'n'.repeat(499) + '😀', aus: 'a'.repeat(79) + '😀', erwerb: 'e'.repeat(39) + '😀' }, { v: 'normal', notiz: 'Schön 😀 erhalten' }],
    etiketten: ['Tau\uD83Dsch', 'ok 😀', '\uDE00'],
  } } };
  const s = ergaenzen(roh);
  const k = s.karten['a-1'];
  assert.doesNotMatch(JSON.stringify(s), /\\ud[89a-f][0-9a-f]{2}|\\u0000/i, 'JSON.stringify müsste einsame Hälften als \\ud83d schreiben');
  assert.ok(!halb.test(k.name + k.setName + k.selten + k.merkmale.map((m) => m.notiz + (m.aus || '') + (m.erwerb || '')).join('') + (k.etiketten || []).join('')));
  assert.equal(k.name, 'x'.repeat(199), 'das zerschnittene Emoji entfällt ganz');
  assert.equal(k.setName, 'SetName');
  assert.equal(k.selten, ' allein');
  assert.equal(k.merkmale[0].notiz, 'n'.repeat(499));
  assert.equal(k.merkmale[1].notiz, 'Schön 😀 erhalten', 'ganze Emojis bleiben');
  assert.deepEqual(k.etiketten, ['Tausch', 'ok 😀']);
  assert.deepEqual(ergaenzen(JSON.parse(JSON.stringify(s))), s, 'ein zweiter Durchgang ändert nichts mehr');
  assert.equal(etikettPruefen('a\u0000b'), 'a b', 'im Etikett wird U+0000 wie bisher zum Leerzeichen');
});

test('Sicherung oder früherer Stand von vor 0.9.0: Karten, die bleiben, behalten ihre Etiketten', () => {
  const jetzt = leererStand();
  setzeAnzahl(jetzt, glurak, 'holo', 2, 1000);
  setzeAnzahl(jetzt, bisasam, 'normal', 1, 1000);
  etikettenSetzen(jetzt, glurak.id, ['Tausch'], 2000);
  const alt = { version: 2, karten: { [glurak.id]: { name: 'Glurak-ex', varianten: { holo: 1 }, geaendert: 500 }, [pikachu.id]: { name: 'Pikachu', varianten: { normal: 1 }, geaendert: 500 } } };
  const mit = ersetzeStand(JSON.parse(JSON.stringify(jetzt)), alt, 5000, { ohneEtiketten: true });
  assert.deepEqual(mit.karten[glurak.id].varianten, { holo: 1 }, 'die Mengen kommen aus der Sicherung');
  assert.deepEqual(mit.karten[glurak.id].etiketten, ['Tausch']);
  assert.equal(mit.karten[glurak.id].etikettenZeit, 2000);
  assert.equal(mit.karten[pikachu.id].etiketten, undefined);
  assert.ok(mit.entfernt[bisasam.id] >= 5000);
  // Eine Sicherung aus 0.9.0 sagt dagegen auch über Etiketten etwas aus – auch „keine“.
  const ohne = ersetzeStand(JSON.parse(JSON.stringify(jetzt)), { ...alt, version: 3 }, 5000);
  assert.equal(ohne.karten[glurak.id].etiketten, undefined);
  assert.ok(ohne.karten[glurak.id].etikettenZeit > 2000);
});

test('inhalt: gleicher Inhalt trotz anderer Zeitstempel und Reihenfolge; jede echte Abweichung zählt', () => {
  const a = leererStand();
  setzeAnzahl(a, glurak, 'holo', 2, 1000);
  setzeAnzahl(a, bisasam, 'normal', 1, 1000);
  const b = leererStand();
  setzeAnzahl(b, bisasam, 'normal', 1, 7000);
  setzeAnzahl(b, glurak, 'holo', 2, 9000);
  assert.equal(inhalt(a), inhalt(b));
  assert.equal(inhalt(ersetzeStand(a, b, 50000)), inhalt(a));
  const c = JSON.parse(JSON.stringify(a));
  etikettenSetzen(c, glurak.id, ['Tausch'], 2000);
  assert.notEqual(inhalt(c), inhalt(a));
  const d = JSON.parse(JSON.stringify(a));
  setzeAnzahl(d, glurak, 'holo', 3, 2000);
  assert.notEqual(inhalt(d), inhalt(a));
  const e = JSON.parse(JSON.stringify(a));
  merkmalSetzen(e, glurak.id, null, { v: 'holo', zustand: 'NM' }, 2000);
  assert.notEqual(inhalt(e), inhalt(a));
});

test('Rückgängig: Ein „−“ nimmt Angaben und (beim letzten Exemplar) Etiketten mit – der Schnappschuss bringt alles zurück', () => {
  const kopie = (x) => JSON.parse(JSON.stringify(x));
  const s = leererStand();
  setzeAnzahl(s, glurak, 'holo', 2, 1000);
  merkmalSetzen(s, glurak.id, null, { v: 'holo', zustand: 'NM', kaufpreis: 12.5, notiz: 'vom Flohmarkt' }, 1100);
  merkmalSetzen(s, glurak.id, null, { v: 'holo', zustand: 'LP' }, 1200);
  etikettenSetzen(s, glurak.id, ['Tausch'], 1300);
  // 1) Ein Exemplar weniger: Die Angabe des zweiten Exemplars ist weg – und kommt wieder.
  let vorher = kopie(s.karten[glurak.id]);
  setzeAnzahl(s, glurak, 'holo', 1, 2000);
  assert.equal(s.karten[glurak.id].merkmale.length, 1);
  assert.equal(karteWiederherstellen(s, vorher, 2001), true);
  assert.deepEqual(s.karten[glurak.id].varianten, { holo: 2 });
  assert.deepEqual(s.karten[glurak.id].merkmale, vorher.merkmale);
  assert.ok(s.karten[glurak.id].geaendert > 2000, 'gilt als neue Handlung');
  assert.equal(s.karten[glurak.id].etikettenZeit, vorher.etikettenZeit, 'Etiketten waren nicht betroffen');
  assert.equal(karteWiederherstellen(s, vorher, 2002), false, 'ein zweites Mal ändert nichts');
  // 2) Eine Angabe entfernt.
  vorher = kopie(s.karten[glurak.id]);
  merkmalSetzen(s, glurak.id, 0, null, 3000);
  assert.equal(s.karten[glurak.id].merkmale.length, 1);
  assert.equal(karteWiederherstellen(s, vorher, 3001), true);
  assert.equal(s.karten[glurak.id].merkmale[0].notiz, 'vom Flohmarkt');
  // 3) Das letzte Exemplar: Karte, Angaben und Etiketten sind weg – und kommen wieder, ohne Löschvermerk.
  setzeAnzahl(s, glurak, 'holo', 1, 4000);
  vorher = kopie(s.karten[glurak.id]);
  setzeAnzahl(s, glurak, 'holo', 0, 5000);
  assert.equal(s.karten[glurak.id], undefined);
  assert.equal(karteWiederherstellen(s, vorher, 5001), true);
  const k = s.karten[glurak.id];
  assert.deepEqual(k.varianten, { holo: 1 });
  assert.deepEqual(k.etiketten, ['Tausch']);
  assert.equal(k.merkmale.length, 1);
  assert.equal(k.seit, 1000, 'der Hinzufüge-Zeitpunkt bleibt der alte');
  assert.equal(s.entfernt[glurak.id], undefined);
  assert.ok(k.geaendert > 5000 && k.etikettenZeit > 5000);
  // Die Uhr des Geräts geht nach: Die Wiederherstellung liegt trotzdem nach dem Entfernen.
  setzeAnzahl(s, glurak, 'holo', 0, 9000);
  assert.equal(karteWiederherstellen(s, vorher, 10), true);
  assert.ok(s.karten[glurak.id].geaendert > 9000);
});

test('Rückgängig: Unsinn als Schnappschuss ändert nichts; eine inzwischen neu eingetragene Karte verliert nichts außer der Menge', () => {
  const s = leererStand();
  setzeAnzahl(s, bisasam, 'normal', 1, 1000);
  const davor = JSON.stringify(s);
  for (const unsinn of [null, undefined, 7, 'x', {}, { id: 'constructor', varianten: { normal: 1 } }, { id: bisasam.id, varianten: {} }]) {
    assert.equal(karteWiederherstellen(s, unsinn, 2000), false);
  }
  assert.equal(JSON.stringify(s), davor);
  // Schnappschuss mit fremden Feldern und unbekannter Ausführung: nur Geprüftes kommt in den Stand.
  setzeAnzahl(s, bisasam, 'normal', 0, 3000);
  assert.equal(karteWiederherstellen(s, { id: bisasam.id, name: 'Bisasam', varianten: { normal: 1, gold: 5 }, fremd: '<b>' }, 3001), true);
  assert.deepEqual(s.karten[bisasam.id].varianten, { normal: 1 });
  assert.equal(s.karten[bisasam.id].fremd, undefined);
});

test('Erinnerung an eine Sicherungsdatei: nur ohne Konto, mit Karten, nach 30 Tagen – und nach „Später“ erst eine Woche danach wieder', () => {
  const TAG = 86400000;
  const J = 1_800_000_000_000;
  const f = (x) => sicherungFaellig({ stueck: 5, jetzt: J, ...x });
  assert.equal(ERINNERUNG_TAGE, 30);
  assert.equal(ERINNERUNG_PAUSE_TAGE, 7);
  assert.equal(f({ beginn: J - 31 * TAG }), true, 'nie gesichert, Sammlung seit 31 Tagen auf dem Gerät');
  assert.equal(f({ beginn: J - 29 * TAG }), false, 'noch keine 30 Tage');
  assert.equal(f({ beginn: J - 30 * TAG }), true, 'genau 30 Tage');
  assert.equal(f({ beginn: J - 400 * TAG, gesichert: J - 3 * TAG }), false, 'vor drei Tagen gesichert');
  assert.equal(f({ beginn: J - 400 * TAG, gesichert: J - 45 * TAG }), true, 'Sicherung ist alt');
  assert.equal(f({ beginn: J - 400 * TAG, angemeldet: true }), false, 'mit Konto nie');
  assert.equal(sicherungFaellig({ stueck: 0, beginn: J - 400 * TAG, jetzt: J }), false, 'leere Sammlung nie');
  assert.equal(f({ beginn: 0 }), false, 'Frist läuft noch nicht');
  assert.equal(f({ beginn: J - 40 * TAG, erinnert: J - 2 * TAG }), false, '„Später“ vor zwei Tagen');
  assert.equal(f({ beginn: J - 40 * TAG, erinnert: J - 7 * TAG }), true, 'eine Woche nach „Später“ wieder');
  // Verstellte Uhr: Zeiten in der Zukunft schieben nichts auf (sonst käme die Erinnerung nie wieder) …
  assert.equal(f({ beginn: J - 40 * TAG, erinnert: J + 900 * TAG }), true);
  assert.equal(f({ beginn: J - 40 * TAG, gesichert: J + 900 * TAG }), true);
  // … und Unsinn in den Merkzetteln lässt nichts abstürzen.
  assert.equal(f({ beginn: NaN, gesichert: -5, erinnert: Infinity }), false);
  assert.equal(sicherungFaellig(), false);
});
