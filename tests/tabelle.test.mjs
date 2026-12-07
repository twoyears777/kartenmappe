import test from 'node:test';
import assert from 'node:assert/strict';
import { alsCsv, tabellenZeilen, zelle, SPALTEN } from '../js/logik/tabelle.js';
import { leseCsv } from '../js/logik/import.js';
import { leererStand, setzeAnzahl, merkmalSetzen, ergaenzen } from '../js/logik/sammlung.js';
import { gesamtwert } from '../js/logik/preise.js';

const KUERZEL = { me06: 'DLR', sv04: 'PAR' };
const kuerzel = (id) => KUERZEL[id] || '';
const spalte = (name) => SPALTEN.indexOf(name);
const zahl = (t) => (t === '' ? null : Number(t.replace(',', '.')));

function beispiel() {
  const s = leererStand();
  const t = new Date(2026, 9, 20, 12).getTime(); // 20.10.2026, Ortszeit
  const skara = { id: 'me06-001', name: 'Skaraborn', nr: '001', setId: 'me06', setName: 'Delta-Herrschaft', selten: 'Häufig', verfuegbar: ['normal', 'reverse'], preis: { trend: 0.03, schnitt30: 0.04, trendFolie: 0.05 } };
  setzeAnzahl(s, skara, 'normal', 3, t);
  setzeAnzahl(s, skara, 'reverse', 1, t);
  merkmalSetzen(s, 'me06-001', null, { v: 'normal', zustand: 'NM', kaufpreis: 0.5, kaufdatum: '2026-10-19', erwerb: 'gezogen', aus: 'Booster', notiz: 'erste "Karte"; schön' }, t);
  const glurak = { id: 'sv04-010', name: 'Glurak', nr: '10', setId: 'sv04', setName: 'Paradoxrift', verfuegbar: ['holo'], preis: { trend: 12.345 } };
  setzeAnzahl(s, glurak, 'holo', 1, t);
  const ohne = { id: 'sv04-002', name: '=SUMME(A1)', nr: '2', setId: 'sv04', setName: 'Paradoxrift', verfuegbar: ['normal'] };
  setzeAnzahl(s, ohne, 'normal', 2, t);
  return s;
}

test('Zelle: Anführungszeichen und Schutz vor Formeln', () => {
  assert.equal(zelle('Glurak'), 'Glurak');
  assert.equal(zelle('a;b'), '"a;b"');
  assert.equal(zelle('sagt "hallo"'), '"sagt ""hallo"""');
  assert.equal(zelle('zwei\r\nZeilen'), '"zwei\nZeilen"');
  assert.equal(zelle('=1+1'), "'=1+1");
  assert.equal(zelle('+49'), "'+49");
  assert.equal(zelle('-x'), "'-x");
  assert.equal(zelle('@a'), "'@a");
  assert.equal(zelle(' Leerzeichen'), '" Leerzeichen"');
  assert.equal(zelle(' =1+1'), "' =1+1", 'Leerzeichen vor der Formel');
  assert.equal(zelle('\u00a0=1+1'), "'\u00a0=1+1", 'geschütztes Leerzeichen');
  assert.equal(zelle('\r\n=1+1'), `"'\n=1+1"`, 'Zeilenumbruch vor der Formel');
  assert.equal(zelle('\uFF1D1+1'), "'\uFF1D1+1", 'breites Gleichheitszeichen');
  assert.equal(zelle('\tx'), "'\tx");
  assert.equal(zelle('a=b'), 'a=b', 'Gleichheitszeichen mitten im Text ist harmlos');
  assert.equal(zelle(null), '');
  assert.equal(zelle(undefined), '');
  assert.equal(zelle(0), '0');
});

test('Tabelle: eine Zeile je Ausführung, Angaben je Exemplar in eigener Zeile', () => {
  const zeilen = tabellenZeilen(beispiel(), { kuerzel });
  // Sortierung: Set (alphabetisch), dann Nummer (numerisch)
  assert.deepEqual(zeilen.map((z) => [z[spalte('TCGdex-ID')], z[spalte('Ausführung')], z[spalte('Anzahl')]]), [
    ['me06-001', 'Normal', '1'],
    ['me06-001', 'Normal', '2'],
    ['me06-001', 'Reverse Holo', '1'],
    ['sv04-002', 'Normal', '2'],
    ['sv04-010', 'Holo', '1'],
  ]);
  const [mitAngabe, ohneAngabe, reverse, ohnePreis, glurak] = zeilen;
  assert.equal(mitAngabe[spalte('Kürzel')], 'DLR');
  assert.equal(mitAngabe[spalte('Nummer')], '001');
  assert.equal(mitAngabe[spalte('Kürzel + Nr.')], 'DLR 001', 'bleibt in Tabellenprogrammen Text (führende Nullen)');
  assert.equal(glurak[spalte('Kürzel + Nr.')], glurak[spalte('Kürzel')] ? glurak[spalte('Kürzel')] + ' 10' : 'sv04 10');
  assert.equal(mitAngabe[spalte('Seltenheit')], 'Häufig');
  assert.equal(mitAngabe[spalte('Zustand')], 'NM (Near Mint)');
  assert.equal(mitAngabe[spalte('Kaufpreis (€)')], '0,5');
  assert.equal(mitAngabe[spalte('Kaufdatum')], '19.10.2026');
  assert.equal(mitAngabe[spalte('Erwerb')], 'gezogen aus Booster');
  assert.equal(mitAngabe[spalte('Notiz')], 'erste "Karte"; schön');
  assert.equal(mitAngabe[spalte('Eingetragen am')], '20.10.2026');
  assert.equal(ohneAngabe[spalte('Zustand')], '');
  assert.equal(ohneAngabe[spalte('Kaufpreis (€)')], '');
  assert.equal(ohneAngabe[spalte('Wert (€)')], '0,06');
  assert.equal(reverse[spalte('Stückpreis (€)')], '0,05', 'Reverse mit dem Reverse-Preis');
  assert.equal(ohnePreis[spalte('Stückpreis (€)')], '', 'unbekannter Preis bleibt leer (nicht 0)');
  assert.equal(ohnePreis[spalte('Wert (€)')], '');
  assert.equal(glurak[spalte('Stückpreis (€)')], '12,35', 'auf Cent gerundet');
  // Preisbasis „Ø 30 Tage“
  const s30 = tabellenZeilen(beispiel(), { kuerzel, basis: 'schnitt30' });
  assert.equal(s30[1][spalte('Stückpreis (€)')], '0,04');
  assert.equal(s30[4][spalte('Stückpreis (€)')], '12,35', 'fehlt der 30-Tage-Wert, gilt der Trend');
});

test('Tabelle: Summen stimmen mit der App überein', () => {
  const s = beispiel();
  const zeilen = tabellenZeilen(s, { kuerzel });
  const karten = zeilen.reduce((n, z) => n + Number(z[spalte('Anzahl')]), 0);
  assert.equal(karten, 3 + 1 + 1 + 2);
  const wert = zeilen.reduce((n, z) => n + (zahl(z[spalte('Wert (€)')]) || 0), 0);
  assert.equal(Math.round(wert * 100) / 100, gesamtwert(s));
});

test('CSV: BOM, Semikolon, CRLF; lässt sich zurücklesen', () => {
  const text = alsCsv(beispiel(), { kuerzel });
  assert.ok(text.startsWith('﻿Name;Set;Kürzel;'));
  assert.ok(text.endsWith('\r\n'));
  const gelesen = leseCsv(text);
  assert.deepEqual(gelesen[0], SPALTEN);
  assert.equal(gelesen.length, 6);
  assert.ok(gelesen.every((z) => z.length === SPALTEN.length), 'jede Zeile hat alle Spalten');
  assert.equal(gelesen[1][spalte('Notiz')], 'erste "Karte"; schön', 'Sonderzeichen überstehen den Weg');
  assert.equal(gelesen[4][spalte('Name')], "'=SUMME(A1)", 'Formel wird nicht ausgeführt');
});

test('Tabelle: leere, alte und beschädigte Stände', () => {
  assert.deepEqual(tabellenZeilen(leererStand()), []);
  assert.deepEqual(tabellenZeilen(null), []);
  assert.equal(alsCsv(leererStand()), '﻿' + SPALTEN.join(';') + '\r\n');
  // Karte ohne Set-Namen, Nummer, Preis und Zeiten (z. B. aus einer alten Sicherung)
  const alt = ergaenzen({ karten: { 'xy1-5': { varianten: { holo: 2 }, merkmale: [{ v: 'holo', zustand: 'XX', notiz: 'nur Notiz' }, { v: 'holo', notiz: 'b' }, { v: 'holo', notiz: 'zu viel' }] } } });
  const zeilen = tabellenZeilen(alt);
  assert.equal(zeilen.length, 2, 'nie mehr Zeilen mit Angaben als Exemplare');
  assert.equal(zeilen.reduce((n, z) => n + Number(z[spalte('Anzahl')]), 0), 2);
  assert.equal(zeilen[0][spalte('Name')], 'xy1-5');
  assert.equal(zeilen[0][spalte('Set')], 'xy1');
  assert.equal(zeilen[0][spalte('Zustand')], '', 'unbekannter Zustand bleibt leer');
  assert.equal(zeilen[0][spalte('Eingetragen am')], '');
  // Unbekanntes Kürzel → leer; ohne Kürzel-Funktion ebenso
  assert.equal(tabellenZeilen(beispiel())[0][spalte('Kürzel')], '');
});

test('Etiketten stehen in jeder Zeile der Karte, durch Komma getrennt; als Formel getarnte werden entschärft', () => {
  const s = beispiel();
  s.karten['me06-001'].etiketten = ['Tausch', 'Mappe 1'];
  s.karten['sv04-010'].etiketten = ['=HYPERLINK("x")'];
  const zeilen = tabellenZeilen(s, { kuerzel });
  const von = (id) => zeilen.filter((z) => z[spalte('TCGdex-ID')] === id).map((z) => z[spalte('Etiketten')]);
  assert.deepEqual(von('me06-001'), ['Tausch, Mappe 1', 'Tausch, Mappe 1', 'Tausch, Mappe 1'], 'Angabe-Zeile, übrige Normal, Reverse');
  assert.deepEqual(von('sv04-002'), ['']);
  const csv = alsCsv(s, { kuerzel });
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`), 'Formel wird als Text ausgegeben');
  const gelesen = leseCsv(csv.replace(/^﻿/, ''));
  assert.ok(gelesen.every((z) => z.length === SPALTEN.length));
  assert.equal(SPALTEN.at(-1), 'TCGdex-ID', 'die Kennung bleibt die letzte Spalte');
});

test('Auch die breiten Formen von = + - @ werden als Formel-Anfang entschärft', () => {
  for (const z of ['＝1+1', '＋1', '－1', '＠SUM(A1)', ' ＋1']) assert.ok(zelle(z).replace(/^"/, '').startsWith("'"), z);
  assert.equal(zelle('Pikachu ＋ Evoli'), 'Pikachu ＋ Evoli', 'mitten im Text bleibt alles, wie es ist');
});
