import test from 'node:test';
import assert from 'node:assert/strict';
import { leseCsv, kopfReparieren, varianteAusFinish, datumLesen, zahlLesen, arcaLesen, istArcaExport } from '../js/logik/import.js';
import { ergaenzen, leererStand, einfuegen, kennzahlen } from '../js/logik/sammlung.js';
import { gesamtwert } from '../js/logik/preise.js';

// Kopfzeile genau wie im echten Arca-Export: mit BOM und einer überzähligen leeren Spalte vor „TCGdex-ID“.
const KOPF = '﻿Menge;Name;Kategorie;Set;Nummer;Sprache;Seltenheit;Finish;Illustrator;Typ;Sealed-Produktart;Inhalt (Sealed);Zustand;Graded;Grader;Grade;Kaufpreis;Marktwert;Basiswert (Beim Hinzufügen);Währung;Letzter Preis-Check;Kaufdatum;Erwerbsart;Gezogen aus;Booster-Anzahl;Produkt-Gesamtpreis;Gebühren;;TCGdex-ID;TCGdex-Variant-ID;Cardmarket-ID;Pokédex-IDs;Hinzugefügt am;Notizen';
const zeile = (o = {}) => {
  const z = { menge: '1', name: 'Gehweiher', set: 'Paradoxrift', nr: 'PAR 001', finish: 'Normal', typ: 'card', zustand: 'NM', graded: 'Nein', kaufpreis: '', markt: '0,03', kaufdatum: '', erwerb: 'Gezogen', aus: 'Booster', id: 'sv04-001', am: '20.10.2026', notiz: '', ...o };
  return [z.menge, z.name, 'Pokémon', z.set, z.nr, 'DE', 'Common', z.finish, 'Jemand', z.typ, '', '', z.zustand, z.graded, '', '', z.kaufpreis, z.markt, '0,02', 'EUR', '02.12.2026', z.kaufdatum, z.erwerb, z.aus, '1', '', '0,00', z.id, '', '740477', '283', z.am, z.notiz].join(';');
};
const datei = (...zeilen) => [KOPF, ...zeilen].join('\r\n') + '\r\n';

test('leseCsv: Trenner, Anführungszeichen, Zeilenumbrüche, BOM', () => {
  assert.deepEqual(leseCsv('﻿a;b\r\n1;2\r\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(leseCsv('a,b\n"x, y","sagt ""hallo"""\n'), [['a', 'b'], ['x, y', 'sagt "hallo"']]);
  assert.deepEqual(leseCsv('a;b\n"zwei\nZeilen";2'), [['a', 'b'], ['zwei\nZeilen', '2']]);
  assert.deepEqual(leseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(leseCsv('a;b\n\n;\n1;'), [['a', 'b'], ['1', '']], 'leere Zeilen fallen weg');
  assert.deepEqual(leseCsv(''), []);
  assert.deepEqual(leseCsv(null), []);
});

test('kopfReparieren entfernt die überzählige leere Kopfspalte nur, wenn die Daten dazu passen', () => {
  assert.deepEqual(kopfReparieren(['a', '', 'b'], [['1', '2'], ['3', '4']]), ['a', 'b']);
  assert.deepEqual(kopfReparieren(['a', '', 'b'], [['1', '', '2']]), ['a', '', 'b']);
  assert.deepEqual(kopfReparieren(['a', 'b'], [['1', '2']]), ['a', 'b']);
  assert.deepEqual(kopfReparieren(['a', ''], []), ['a', '']);
});

test('Ausführung, Datum und Zahl lesen', () => {
  assert.equal(varianteAusFinish('Normal'), 'normal');
  assert.equal(varianteAusFinish('Holo​'), 'holo', 'unsichtbare Zeichen aus Arca stören nicht');
  assert.equal(varianteAusFinish('Reverse'), 'reverse');
  assert.equal(varianteAusFinish('Reverse Holo'), 'reverse');
  assert.equal(varianteAusFinish('1st Edition'), 'firstEdition');
  assert.equal(varianteAusFinish(''), 'normal');
  assert.equal(varianteAusFinish('Glitzer'), null);
  assert.equal(datumLesen('20.10.2026'), '2026-10-20');
  assert.equal(datumLesen('1.2.2026'), '2026-02-01');
  assert.equal(datumLesen('2026-10-20T10:00:00Z'), '2026-10-20');
  assert.equal(datumLesen('31.02.2026'), null);
  assert.equal(datumLesen(''), null);
  assert.equal(zahlLesen('0,03'), 0.03);
  assert.equal(zahlLesen('1.234,56 €'), 1234.56);
  assert.equal(zahlLesen('5.00'), 5);
  assert.equal(zahlLesen(''), null);
  assert.equal(zahlLesen('abc'), null);
  assert.equal(zahlLesen('-3'), null);
});

test('Arca-Export: Spalten trotz verschobener Kopfzeile richtig zugeordnet', () => {
  const { karten, bericht } = arcaLesen(datei(zeile()));
  const k = karten['sv04-001'];
  assert.equal(k.name, 'Gehweiher');
  assert.equal(k.setId, 'sv04');
  assert.equal(k.setName, 'Paradoxrift');
  assert.equal(k.nr, '001');
  assert.deepEqual(k.varianten, { normal: 1 });
  assert.deepEqual(k.merkmale, [], '„gezogen aus Booster“ allein ist der Normalfall');
  assert.deepEqual(k.preis, { trend: 0.03, quelle: 'import', stand: '2026-12-02' });
  assert.equal(new Date(k.seit).getFullYear(), 2026);
  assert.equal(new Date(k.seit).getMonth(), 9);
  assert.equal(new Date(k.seit).getDate(), 20);
  assert.deepEqual(bericht, { zeilen: 1, exemplare: 1, verschiedene: 1, sets: [{ id: 'sv04', name: 'Paradoxrift', karten: 1 }], uebersprungen: [], hinweise: [] });
});

test('Arca-Export: gleiche Karte in mehreren Zeilen, Varianten und Angaben je Exemplar', () => {
  const { karten, bericht } = arcaLesen(datei(
    zeile({ id: 'sv04-018', name: 'Chongjian', finish: 'Reverse', am: '24.10.2026' }),
    zeile({ id: 'sv04-018', name: 'Chongjian', finish: 'Holo​', kaufdatum: '24.10.2026', am: '23.10.2026' }),
    zeile({ id: 'sv04-030', name: 'Seeper', finish: 'Reverse', menge: '2', zustand: 'PL' }),
    zeile({ id: 'sv04-002', name: 'Maskeregen', erwerb: 'Gekauft', aus: '', kaufpreis: '1,50', notiz: 'vom Flohmarkt' }),
  ));
  assert.deepEqual(karten['sv04-018'].varianten, { reverse: 1, holo: 1 });
  assert.deepEqual(karten['sv04-018'].merkmale, [{ v: 'holo', kaufdatum: '2026-10-24', erwerb: 'gezogen', aus: 'Booster' }]);
  assert.equal(new Date(karten['sv04-018'].seit).getDate(), 23, 'frühestes Hinzufüge-Datum');
  assert.deepEqual(karten['sv04-030'].varianten, { reverse: 2 });
  assert.equal(karten['sv04-030'].merkmale.length, 2);
  assert.equal(karten['sv04-030'].merkmale[0].zustand, 'PL');
  assert.deepEqual(karten['sv04-002'].merkmale, [{ v: 'normal', kaufpreis: 1.5, erwerb: 'gekauft', notiz: 'vom Flohmarkt' }]);
  assert.equal(bericht.exemplare, 5);
  assert.equal(bericht.verschiedene, 3);
});

test('Arca-Export: unbrauchbare Zeilen werden übersprungen und genannt, nichts wird erfunden', () => {
  const { karten, bericht } = arcaLesen(datei(
    zeile(),
    zeile({ id: '', name: 'Ohne Kennung' }),
    zeile({ id: 'sv04-005', name: 'Display', typ: 'sealed' }),
    zeile({ id: 'sv04-006', name: 'Null', menge: '0' }),
    zeile({ id: 'sv04-007', name: 'Unsinn', menge: 'viele' }),
    zeile({ id: '<script>', name: 'Böse' }),
    zeile({ id: 'sv04-008', name: 'Glitzerding', finish: 'Glitzer' }),
  ));
  assert.deepEqual(Object.keys(karten).sort(), ['sv04-001', 'sv04-008']);
  assert.deepEqual(bericht.uebersprungen.map((u) => u.zeile), [3, 4, 5, 6, 7]);
  assert.match(bericht.uebersprungen[0].grund, /Kennung/);
  assert.equal(bericht.hinweise.length, 1);
  assert.deepEqual(karten['sv04-008'].varianten, { normal: 1 });
});

test('Arca-Export: Karten-Kennungen mit Sonderzeichen werden angenommen, gefährliche nicht', () => {
  const { karten, bericht } = arcaLesen(datei(
    zeile({ id: 'ex10-?', name: 'Icognito ?' }),
    zeile({ id: 'ex10-!', name: 'Icognito !' }),
    zeile({ id: '30th-c-001', name: 'Glurak' }),
    zeile({ id: 'sv03.5-006', name: 'Glurak-ex' }),
    zeile({ id: 'swsh12.5-GG01', name: 'Galerie' }),
    zeile({ id: 'a-"x', name: 'Anführung' }),
    zeile({ id: 'a-b c', name: 'Leerzeichen' }),
    zeile({ id: 'ohnestrich', name: 'Ohne Strich' }),
    zeile({ id: 'a-' + 'x'.repeat(60), name: 'Zu lang' }),
  ));
  assert.deepEqual(Object.keys(karten).sort(), ['30th-c-001', 'ex10-!', 'ex10-?', 'sv03.5-006', 'swsh12.5-GG01']);
  assert.equal(karten['ex10-?'].setId, 'ex10');
  assert.equal(bericht.uebersprungen.length, 4);
});

test('Arca-Export: falsche Dateien werden mit verständlichem Grund abgelehnt', () => {
  assert.throws(() => arcaLesen(''), /keine Karten/);
  assert.throws(() => arcaLesen(KOPF + '\r\n'), /keine Karten/);
  assert.throws(() => arcaLesen('Name;Preis\nGlurak;5'), /kenne ich noch nicht/);
  assert.throws(() => arcaLesen('{"karten":{}}\n{}'), /kenne ich noch nicht/);
  assert.throws(() => arcaLesen(datei(zeile({ id: '' }))), /keine übernehmbare Karte/);
  assert.equal(istArcaExport(['Menge', 'Name', 'TCGdex-ID']), true);
  assert.equal(istArcaExport(['Menge', 'Name']), false);
});

test('Importierte Karten ergeben nach dem Einfügen einen gültigen, speicherbaren Stand', () => {
  const { karten } = arcaLesen(datei(zeile(), zeile({ id: 'sv04-030', name: 'Seeper', finish: 'Reverse', menge: '2', zustand: 'PO', markt: '0,10' })));
  const s = einfuegen(leererStand(), karten, 'ersetzen', 1000);
  assert.deepEqual(kennzahlen(s), { stueck: 3, verschiedene: 2 });
  assert.equal(gesamtwert(s), 0.23, 'bis zum ersten Preisabruf gilt der Wert aus der alten App');
  assert.deepEqual(ergaenzen(JSON.parse(JSON.stringify(s))), s, 'übersteht Speichern und Laden unverändert');
});
