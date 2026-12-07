import test from 'node:test';
import assert from 'node:assert/strict';
import { leererStand, setzeAnzahl, merkmalSetzen } from '../js/logik/sammlung.js';
import { verlaufEintragen } from '../js/logik/preise.js';
import {
  tagNr, tagDatum, werteAusPreis, preisAusPunkt, punktePruefen, punktEintragen, ausduennen, punktAm,
  veraenderungen, preisentwicklung, aufteilung, gewinnerVerlierer, einsatzUndGewinn, wertvollste, setsNachWert, verlaufImZeitraum, achse, preisAlterTage,
} from '../js/logik/wertentwicklung.js';
import { bildPlan } from '../js/logik/bildplan.js';

const T = tagNr('2026-12-02');

test('Tagesnummern: hin und zurück, auch über Schaltjahr und Zeitumstellung', () => {
  assert.equal(tagDatum(tagNr('2024-02-29')), '2024-02-29');
  assert.equal(tagNr('2026-03-30') - tagNr('2026-03-29'), 1);
  assert.equal(tagNr('2026-10-26') - tagNr('2026-10-25'), 1);
  assert.equal(tagNr('kaputt'), null);
});

test('werteAusPreis: Cent-Werte, nichts bei fehlendem Preis oder Wert aus anderer App', () => {
  assert.deepEqual(werteAusPreis({ trend: 7.53, trendFolie: null, schnitt30: 7.94, schnitt30Folie: 12.1 }), [753, 0, 794, 1210]);
  assert.equal(werteAusPreis(null), null);
  assert.equal(werteAusPreis({ trend: 4, quelle: 'import' }), null);
  assert.equal(werteAusPreis({ trend: null, schnitt30: 0 }), null);
  assert.deepEqual(preisAusPunkt([T, 753, 0, 794, 0]), { trend: 7.53, trendFolie: null, schnitt30: 7.94, schnitt30Folie: null });
});

test('punktEintragen: gleiche Preise bilden eine Strecke aus erstem und letztem Tag', () => {
  let p = [];
  p = punktEintragen(p, T, [100, 0, 100, 0]);
  p = punktEintragen(p, T + 1, [100, 0, 100, 0]);
  assert.equal(p.length, 2);
  p = punktEintragen(p, T + 2, [100, 0, 100, 0]);
  p = punktEintragen(p, T + 5, [100, 0, 100, 0]);
  assert.deepEqual(p.map((x) => x[0]), [T, T + 5], 'Strecke wird verlängert, nicht verlängert gespeichert');
  p = punktEintragen(p, T + 6, [120, 0, 105, 0]);
  assert.deepEqual(p.map((x) => x[0]), [T, T + 5, T + 6]);
  // Zweiter Abruf am selben Tag ersetzt den Punkt
  p = punktEintragen(p, T + 6, [130, 0, 106, 0]);
  assert.equal(p.length, 3);
  assert.equal(p[2][1], 130);
  // Uhr zurückgestellt: nichts ändern
  const vorher = p;
  assert.equal(punktEintragen(p, T + 3, [1, 1, 1, 1]), vorher);
  // ohne Werte: nichts ändern
  assert.equal(punktEintragen(p, T + 7, null), vorher);
});

test('punktEintragen verändert die übergebene Liste nicht', () => {
  const alt = [[T, 100, 0, 0, 0], [T + 1, 100, 0, 0, 0]];
  const kopie = JSON.stringify(alt);
  punktEintragen(alt, T + 2, [100, 0, 0, 0]);
  assert.equal(JSON.stringify(alt), kopie);
});

test('ausduennen: täglich für 90 Tage, danach ein Punkt je Woche, nach zwei Jahren weg', () => {
  const punkte = [];
  for (let t = T - 800; t <= T; t++) punkte.push([t, 100 + (t % 50), 0, 0, 0]);
  const aus = ausduennen(punkte, T);
  assert.ok(aus.every((p) => p[0] >= T - 730), 'nichts älter als zwei Jahre');
  const juenger = aus.filter((p) => p[0] >= T - 90);
  assert.equal(juenger.length, 91, 'die letzten 90 Tage bleiben täglich');
  const aelter = aus.filter((p) => p[0] < T - 90);
  const wochen = new Set(aelter.map((p) => Math.floor(p[0] / 7)));
  assert.equal(aelter.length, wochen.size, 'davor ein Punkt je Woche');
  assert.ok(aus.length < 200, 'bleibt klein: ' + aus.length);
  // Zwei Jahre täglich abgerufen, über punktEintragen
  let p = [];
  for (let t = T - 800; t <= T; t++) p = punktEintragen(p, t, [100 + (t % 50), 0, 0, 0]);
  assert.ok(p.length < 200);
});

test('punktePruefen verwirft Unbrauchbares und sortiert', () => {
  assert.deepEqual(punktePruefen('x'), []);
  assert.deepEqual(punktePruefen([[T + 1, 2, 0, 0, 0], [T, 1, 0, 0, 0], [T, 9, 0, 0, 0], [T, 0, 0, 0, 0], ['a', 1, 1, 1, 1], [T, -1, 0, 0, 0], [T, 1.5, 0, 0, 0], null]),
    [[T, 1, 0, 0, 0], [T + 1, 2, 0, 0, 0]]);
});

test('punktAm findet den Punkt, der an einem Tag galt', () => {
  const p = [[T, 1, 0, 0, 0], [T + 10, 2, 0, 0, 0]];
  assert.equal(punktAm(p, T - 1), null);
  assert.equal(punktAm(p, T + 5)[1], 1);
  assert.equal(punktAm(p, T + 10)[1], 2);
});

function beispiel() {
  const s = leererStand();
  setzeAnzahl(s, { id: 'a-1', name: 'Glurak', setId: 'a', setName: 'Set A', preis: { trend: 50, schnitt30: 40 } }, 'normal', 2);
  setzeAnzahl(s, { id: 'b-1', name: 'Evoli', setId: 'b', setName: 'Set B', preis: { trend: 2, trendFolie: 6 } }, 'reverse', 1);
  setzeAnzahl(s, { id: 'c-1', name: 'Pikachu', setId: 'a', setName: 'Set A', preis: { trend: 10 } }, 'normal', 1);
  setzeAnzahl(s, { id: 'd-1', name: 'Ohne', setId: 'b', setName: 'Set B' }, 'normal', 3);
  return s;
}

test('veraenderungen: seit dem letzten Abruf und über 30 Tage, mit heutiger Anzahl und Reverse-Preis', () => {
  const s = beispiel();
  const g = new Map([
    ['a-1', [[T - 40, 4000, 0, 3500, 0], [T - 1, 4500, 0, 3800, 0], [T, 5000, 0, 4000, 0]]],
    ['b-1', [[T - 1, 200, 800, 0, 0], [T, 200, 600, 0, 0]]],
    ['c-1', [[T, 1000, 0, 0, 0]]], // nur ein Punkt: kein Vergleich
    ['x-1', [[T - 1, 1, 0, 0, 0], [T, 2, 0, 0, 0]]], // nicht in der Sammlung
  ]);
  const abruf = veraenderungen(s, g, { zeitraum: 'abruf', heute: T });
  const a = abruf.find((e) => e.id === 'a-1');
  assert.equal(a.differenz, 10); // 2 × (50 − 45)
  assert.equal(a.prozent, 11.11);
  assert.equal(abruf.find((e) => e.id === 'b-1').differenz, -2); // Reverse: 8 → 6
  assert.equal(abruf.length, 2);
  const monat = veraenderungen(s, g, { zeitraum: 30, heute: T });
  assert.equal(monat.find((e) => e.id === 'a-1').differenz, 20, 'Vergleich mit dem Punkt, der vor 30 Tagen galt');
  assert.equal(monat.find((e) => e.id === 'b-1'), undefined, 'kein Punkt vor 30 Tagen: kein Vergleich');
  // Basis 30-Tage-Schnitt
  assert.equal(veraenderungen(s, g, { zeitraum: 'abruf', heute: T, basis: 'schnitt30' }).find((e) => e.id === 'a-1').differenz, 4);
  // Gedächtnis als einfaches Objekt und leer
  assert.equal(veraenderungen(s, Object.fromEntries(g), { heute: T }).length, 2);
  assert.deepEqual(veraenderungen(s, new Map(), { heute: T }), []);
  assert.deepEqual(veraenderungen(s, null, { heute: T }), []);
});

test('gewinnerVerlierer sortiert und begrenzt', () => {
  const l = [{ id: 'a', differenz: 1 }, { id: 'b', differenz: -5 }, { id: 'c', differenz: 3 }, { id: 'd', differenz: -1 }, { id: 'e', differenz: 2 }];
  const { gewinner, verlierer } = gewinnerVerlierer(l, 2);
  assert.deepEqual(gewinner.map((e) => e.id), ['c', 'e']);
  assert.deepEqual(verlierer.map((e) => e.id), ['b', 'd']);
  assert.deepEqual(gewinnerVerlierer([]), { gewinner: [], verlierer: [] });
});

test('einsatzUndGewinn rechnet nur Exemplare mit Kaufpreis', () => {
  const s = beispiel();
  assert.deepEqual(einsatzUndGewinn(s), { einsatz: 0, wert: 0, gewinn: 0, prozent: null, exemplare: 0, ohneWert: 0, exemplareGesamt: 7 });
  merkmalSetzen(s, 'a-1', null, { v: 'normal', kaufpreis: 30 });
  merkmalSetzen(s, 'b-1', null, { v: 'reverse', kaufpreis: 1.5 });
  merkmalSetzen(s, 'd-1', null, { v: 'normal', kaufpreis: 4 });
  merkmalSetzen(s, 'c-1', null, { v: 'normal', zustand: 'NM' }); // ohne Kaufpreis
  const e = einsatzUndGewinn(s);
  assert.equal(e.einsatz, 35.5);
  assert.equal(e.wert, 56); // 50 + 6 (Reverse), „Ohne“ hat keinen Preis
  assert.equal(e.gewinn, 20.5);
  assert.equal(e.prozent, 57.75);
  assert.equal(e.exemplare, 3);
  assert.equal(e.ohneWert, 1);
  assert.equal(einsatzUndGewinn(s, 'schnitt30').wert, 46);
  // Kaufpreis 0 (geschenkt) zählt als Einsatz 0 – Prozent nicht berechenbar
  const s2 = beispiel();
  merkmalSetzen(s2, 'c-1', null, { v: 'normal', kaufpreis: 0 });
  assert.equal(einsatzUndGewinn(s2).prozent, null);
  assert.equal(einsatzUndGewinn(s2).gewinn, 10);
});

test('wertvollste und Wert je Set', () => {
  const s = beispiel();
  assert.deepEqual(wertvollste(s).map((e) => [e.karte.id, e.wert]), [['a-1', 100], ['c-1', 10], ['b-1', 6]]);
  assert.equal(wertvollste(s, 'trend', 1).length, 1);
  const sets = setsNachWert(s);
  assert.deepEqual(sets.map((x) => [x.setId, x.wert, x.karten]), [['a', 110, 2], ['b', 6, 2]]);
  assert.ok(Math.abs(sets[0].anteil + sets[1].anteil - 1) < 1e-9);
  assert.deepEqual(setsNachWert(leererStand()), []);
});

test('verlaufImZeitraum: Zeitraum und Basis; alte Einträge ohne Schnitt fehlen bei Basis Ø 30 Tage', () => {
  const v = [
    { datum: '2025-11-01', wert: 5, karten: 1 },
    { datum: '2026-11-01', wert: 10, karten: 2 },
    { datum: '2026-11-25', wert: 12, schnitt: 11, karten: 2 },
    { datum: '2026-12-02', wert: 14, schnitt: 12, karten: 3 },
  ];
  assert.equal(verlaufImZeitraum(v, 'alles', '2026-12-02').length, 4);
  assert.deepEqual(verlaufImZeitraum(v, 30, '2026-12-02').map((e) => e.datum), ['2026-11-25', '2026-12-02']);
  assert.deepEqual(verlaufImZeitraum(v, 31, '2026-12-02').map((e) => e.datum), ['2026-11-01', '2026-11-25', '2026-12-02']);
  assert.deepEqual(verlaufImZeitraum(v, 365, '2026-12-02', 'schnitt30').map((e) => e.wert), [11, 12]);
  assert.deepEqual(verlaufImZeitraum([], 30, '2026-12-02'), []);
});

test('verlaufEintragen hält beide Basen fest, ergaenzen behält sie', async () => {
  const { ergaenzen } = await import('../js/logik/sammlung.js');
  const s = beispiel();
  verlaufEintragen(s, '2026-12-02');
  assert.deepEqual(s.verlauf[0], { datum: '2026-12-02', wert: 116, schnitt: 96, karten: 7 });
  const roh = { karten: {}, verlauf: [{ datum: '2026-12-01', wert: 3, karten: 1 }, { datum: '2026-12-02', wert: 4, schnitt: 'x', karten: 1 }, { datum: '2026-12-03', wert: 4, schnitt: 2, karten: 1 }] };
  assert.deepEqual(ergaenzen(roh).verlauf, [{ datum: '2026-12-01', wert: 3, karten: 1 }, { datum: '2026-12-02', wert: 4, karten: 1 }, { datum: '2026-12-03', wert: 4, schnitt: 2, karten: 1 }]);
});

test('achse: runde Teilstriche, auch bei gleichen Werten und nie unter null', () => {
  assert.deepEqual(achse(103, 187, 4), { von: 100, bis: 200, schritte: [100, 125, 150, 175, 200] });
  const g = achse(50, 50);
  assert.ok(g.von < 50 && g.bis > 50);
  const n = achse(0.4, 3);
  assert.ok(n.von >= 0);
  assert.ok(achse(0, 0).von >= 0);
  assert.deepEqual(achse(NaN, 4), { von: 0, bis: 1, schritte: [0, 1] });
  const k = achse(1234.56, 1240.1);
  assert.ok(k.schritte.length >= 2 && k.schritte.length <= 8);
});

test('preisAlterTage', () => {
  const jetzt = Date.UTC(2026, 11, 5, 12);
  assert.equal(preisAlterTage(0, jetzt), null);
  assert.equal(preisAlterTage(jetzt - 3.5 * 864e5, jetzt), 3);
  assert.equal(preisAlterTage(jetzt + 1000, jetzt), 0, 'Zeit in der Zukunft: 0');
});

test('bildPlan: vorhandene behalten, fehlende laden (mit Ausweichbild), fremde entfernen, Grenze je Lauf', () => {
  const kandidaten = [['de/a', 'en/a'], ['de/b', 'en/b'], [null, 'en/c'], ['de/d', null], []];
  const vorhanden = new Set(['en/a', 'de/alt']);
  const plan = bildPlan(kandidaten, vorhanden, new Set(['de/b']), 40);
  assert.deepEqual(plan.laden, [['en/b'], ['en/c'], ['de/d']]);
  assert.deepEqual(plan.weg, ['de/alt']);
  assert.equal(bildPlan(kandidaten, new Set(), new Set(), 2).laden.length, 2);
  assert.deepEqual(bildPlan([['x']], new Set(), new Set(['x'])).laden, [], 'Fehlgeschlagenes nicht erneut');
});

test('achse: nie feiner als ein Cent, keine doppelten Teilstriche', () => {
  const a = achse(100, 100.01, 3);
  assert.equal(new Set(a.schritte).size, a.schritte.length, a.schritte.join(', '));
  assert.ok(a.bis >= 100.01 && a.von <= 100);
});

test('preisAlterTage zählt Kalendertage, nicht 24-Stunden-Blöcke', () => {
  const gestern23 = new Date(2026, 11, 1, 23, 0).getTime();
  const heute8 = new Date(2026, 11, 2, 8, 0).getTime();
  assert.equal(preisAlterTage(gestern23, heute8), 1);
  assert.equal(preisAlterTage(new Date(2026, 11, 2, 0, 5).getTime(), new Date(2026, 11, 2, 23, 55).getTime()), 0);
});

// ---------- Bereinigte Wertentwicklung (nur Preise, ohne neue Karten) ----------
const mittag = (tag) => new Date(tagDatum(tag) + 'T12:00:00').getTime(); // seit als Zeitstempel in Ortszeit
const karteMit = (id, varianten, seit) => ({ id, name: id, varianten, merkmale: [], preis: null, seit });
const p = (tag, trend, folie = 0) => [tag, trend, folie, 0, 0];

test('preisentwicklung: neue Karten zählen erst ab dem Tag, an dem sie dazukamen', () => {
  const stand = { karten: {
    alt: karteMit('alt', { normal: 2 }, mittag(T - 100)),
    neu: karteMit('neu', { normal: 1 }, mittag(T - 5)),
  } };
  const g = new Map([
    ['alt', [p(T - 30, 100), p(T - 10, 150), p(T, 120)]],
    // Die neue Karte kostete vor dem Eintragen 1 €, beim Eintragen 5 €, heute 6 €: zählt nur +1 €
    ['neu', [p(T - 30, 100), p(T - 5, 500), p(T, 600)]],
  ]);
  const e = preisentwicklung(stand, g, { vonTag: T - 30, heute: T });
  assert.equal(e.ab, T - 30);
  // alt: 2 × (1,20 − 1,00) = +0,40; neu: 6,00 − 5,00 = +1,00
  assert.equal(e.differenz, 1.4);
  assert.equal(e.vorher, 7);
  assert.equal(e.jetzt, 8.4);
  assert.equal(e.prozent, 20);
  assert.equal(e.karten, 2);
  assert.deepEqual(e.verlauf, [{ tag: T - 30, wert: 0 }, { tag: T - 10, wert: 1 }, { tag: T, wert: 1.4 }],
    'Sprung der neuen Karte vor dem Eintragen fehlt; am Tag T − 10 nur alt: 2 × 0,50');
});

test('preisentwicklung: Zeitraum, Beginn des Gedächtnisses, fehlende Zeit, späterer erster Preis', () => {
  const stand = { karten: {
    a: karteMit('a', { normal: 1 }, 0), // ohne Zeit: gilt als schon immer da
    b: karteMit('b', { holo: 1 }, mittag(T - 50)),
    c: karteMit('c', { normal: 1 }, mittag(T - 50)), // hat erst seit T − 3 einen Preis: kein Sprung von 0
    d: karteMit('d', { normal: 1 }, mittag(T - 50)), // ohne Gedächtnis: zählt nicht
  } };
  const g = { a: [p(T - 20, 100), p(T - 8, 300)], b: [p(T - 20, 200), p(T - 12, 250), p(T - 2, 220)], c: [p(T - 3, 400), p(T, 410)] };
  // Gesamter Zeitraum: beginnt am ersten gemerkten Tag
  const alles = preisentwicklung(stand, g, { vonTag: null, heute: T });
  assert.equal(alles.ab, T - 20);
  assert.equal(alles.differenz, runden2(2 + 0.2 + 0.1));
  assert.equal(alles.karten, 3);
  // Zeitraum kürzer als das Gedächtnis: Ausgangspreis ist der am Beginn gültige
  const kurz = preisentwicklung(stand, g, { vonTag: T - 10, heute: T });
  assert.equal(kurz.ab, T - 10);
  assert.equal(kurz.vorher, runden2(1 + 2.5 + 4));
  assert.equal(kurz.differenz, runden2(2 - 0.3 + 0.1));
  // Zeitraum länger als das Gedächtnis: beginnt trotzdem erst am ersten gemerkten Tag
  assert.equal(preisentwicklung(stand, g, { vonTag: T - 90, heute: T }).ab, T - 20);
  // Punkte nach heute (Uhr verstellt) zählen nicht
  const zukunft = preisentwicklung({ karten: { a: stand.karten.a } }, { a: [p(T - 1, 100), p(T + 3, 900)] }, { vonTag: null, heute: T });
  assert.equal(zukunft.differenz, 0);
});

test('preisentwicklung: Preisbasis, Folienpreis, nichts zu vergleichen', () => {
  const stand = { karten: { r: karteMit('r', { reverse: 1, normal: 1 }, 0) } };
  const g = { r: [[T - 5, 100, 400, 110, 420], [T, 100, 500, 120, 460]] };
  assert.equal(preisentwicklung(stand, g, { heute: T }).differenz, 1, 'Reverse zählt mit dem Folienpreis');
  assert.equal(preisentwicklung(stand, g, { heute: T, basis: 'schnitt30' }).differenz, 0.5);
  assert.equal(preisentwicklung(stand, new Map(), { heute: T }), null);
  assert.equal(preisentwicklung({ karten: {} }, g, { heute: T }), null);
  // Nur ein einziger Punkt: Vergleich mit sich selbst
  const eins = preisentwicklung(stand, { r: [[T, 100, 500, 0, 0]] }, { heute: T });
  assert.equal(eins.differenz, 0);
  assert.deepEqual(eins.verlauf, [{ tag: T, wert: 0 }]);
  assert.equal(eins.prozent, 0);
});

test('aufteilung: Gesamtänderung in Preise und Zu-/Abgänge, Vergleich mit dem Eintrag am oder vor dem Beginn', () => {
  const verlauf = [
    { datum: tagDatum(T - 40), wert: 50, karten: 3 },
    { datum: tagDatum(T - 12), wert: 80, schnitt: 78, karten: 5 },
    { datum: tagDatum(T - 9), wert: 90, karten: 6 },
  ];
  assert.deepEqual(aufteilung(verlauf, T - 10, 130, 12.5, 'trend', T - 12), { seit: tagDatum(T - 12), gesamt: 50, preise: 12.5, bestand: 37.5 });
  assert.deepEqual(aufteilung(verlauf, T - 10, 100, 3, 'schnitt30', T - 12), { seit: tagDatum(T - 12), gesamt: 22, preise: 3, bestand: 19 });
  assert.equal(aufteilung(verlauf, T - 50, 130, 1), null, 'kein Eintrag vor dem Beginn');
  assert.deepEqual(aufteilung(verlauf, T, 85, -2, 'trend', T - 9), { seit: tagDatum(T - 9), gesamt: -5, preise: -2, bestand: -3 });
  assert.equal(aufteilung(verlauf, T - 10, 130, 12.5), null, 'Eintrag liegt vor dem Stichtag (ohne Angabe: Tag ab)');
});

const runden2 = (x) => Math.round(x * 100) / 100;

test('preisentwicklung: wieder eingetragene Karte – Preise aus der früheren Besitzzeit zählen nicht', () => {
  const stand = { karten: { w: karteMit('w', { normal: 1 }, mittag(T - 5)) } };
  const g = { w: [p(T - 61, 100), p(T - 2, 500), p(T, 600)] };
  const e = preisentwicklung(stand, g, { vonTag: null, heute: T });
  assert.equal(e.differenz, 1, 'nur 5 € → 6 €, nicht 1 € → 6 €');
  assert.equal(e.vorher, 5);
  // Noch kein Abruf seit dem Wieder-Eintragen: zählt nicht (statt mit altem Preis)
  assert.equal(preisentwicklung(stand, { w: [p(T - 61, 100)] }, { vonTag: null, heute: T }), null);
});

test('preisentwicklung: Tage ohne Änderung bleiben in Linie und Tabelle', () => {
  const stand = { karten: { a: karteMit('a', { normal: 1 }, 0) } };
  const e = preisentwicklung(stand, { a: [p(T - 30, 100), p(T - 11, 100), p(T - 10, 300)] }, { vonTag: null, heute: T });
  assert.deepEqual(e.verlauf, [{ tag: T - 30, wert: 0 }, { tag: T - 11, wert: 0 }, { tag: T - 10, wert: 2 }, { tag: T, wert: 2 }]);
});

test('preisentwicklung + aufteilung: keine Aufteilung über verschiedene Zeiträume (Lücke im Verlauf)', () => {
  const stand = { karten: { a: karteMit('a', { normal: 1 }, 0) } };
  // Zeitraum ab T − 30; der am Tag T − 30 gültige Preis stammt vom Abruf T − 31
  const g = { a: [p(T - 40, 100), p(T - 31, 200), p(T - 2, 500)] };
  const e = preisentwicklung(stand, g, { vonTag: T - 30, heute: T });
  assert.equal(e.ab, T - 30);
  assert.equal(e.stichtag, T - 31);
  assert.equal(e.differenz, 3);
  // Verlaufseintrag vom Tag T − 31: gleiche Preise wie am Beginn → Aufteilung passt
  assert.deepEqual(aufteilung([{ datum: tagDatum(T - 31), wert: 2, karten: 1 }], e.ab, 5, e.differenz, 'trend', e.stichtag),
    { seit: tagDatum(T - 31), gesamt: 3, preise: 3, bestand: 0 });
  // Letzter Eintrag schon vom Tag T − 35 (App war zwischendurch zu): Preise dazwischen unbekannt → keine Aufteilung
  assert.equal(aufteilung([{ datum: tagDatum(T - 35), wert: 1, karten: 1 }], e.ab, 5, e.differenz, 'trend', e.stichtag), null);
});
