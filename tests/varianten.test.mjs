import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { variantenAusKartenDatei, kodieren, dekodieren, setVerdichten, variantenLautTabelle, variantenZusammen } from '../js/logik/varianten.js';
import { VARIANTEN_TABELLE } from '../js/daten/varianten-tabelle.js';
import { infoAusApi, variantenErgaenzt, tabellenVarianten } from '../js/daten/api.js';
import { preisWieNormal, stueckpreis, kartenwert } from '../js/logik/preise.js';
import { leererStand, setzeAnzahl, aktualisiereKarte, unvollstaendige, standardVariante } from '../js/logik/sammlung.js';

// Ausschnitt aus data/Mega Evolution/Delta Reign/001.ts (Stand 24.11.2026), gekürzt.
const DLR001 = `const card: Card = {
	set: Set,
	name: { en: "Heracross", de: "Skaraborn" },
	rarity: "Common",
	abilities: [{ type: "Ability", name: { en: "x" } }],
	attacks: [{ name: { en: "Spike Draw" }, cost: ["Grass"] }],
	variants: [
		{
			type: "normal",
			thirdParty: { tcgplayer: 727563, cardmarket: 918810 }
		},
		{
			type: "reverse",
			thirdParty: { tcgplayer: 727563, cardmarket: 918810 }
		}
	],
}`;

test('Kartendatei lesen: neue Liste, alte Form, ohne Angabe, Sonderfälle', () => {
  assert.deepEqual(variantenAusKartenDatei(DLR001), ['normal', 'reverse'], 'Fähigkeit „type: Ability“ zählt nicht');
  assert.deepEqual(variantenAusKartenDatei(`variants: [{ type: 'holo', foil: "cosmos" }, { type: "holo", stamp: ["set-logo"] }]`), ['holo']);
  assert.deepEqual(variantenAusKartenDatei(`variants: [{ type: "normal", stamp: ["1st-edition"] }, { type: "holo" }]`), ['normal', 'holo', 'firstEdition']);
  assert.deepEqual(variantenAusKartenDatei(`variants: [{ type: "metal" }, { type: "blue-border" }]`), [], 'unbekannte Typen: nichts');
  assert.deepEqual(variantenAusKartenDatei(`variants: {\n normal: false,\n holo: true\n}`), ['holo'], 'alte Form');
  assert.deepEqual(variantenAusKartenDatei(`variants: { reverse: true }`), ['normal', 'reverse'], 'alte Form: normal ist ohne Angabe wahr');
  assert.deepEqual(variantenAusKartenDatei(`variants: { "normal": false, 'holo': true }`), ['holo'], 'alte Form mit Anführungszeichen');
  assert.deepEqual(variantenAusKartenDatei(`name: { en: "x" }`), ['normal'], 'ohne Angabe: nur Normal (wie der Server)');
  assert.equal(variantenAusKartenDatei(`variants: [{ type: "normal" }`), null, 'abgeschnittene Datei');
});

test('Kodieren und Verdichten', () => {
  assert.equal(kodieren(['reverse', 'normal']), 'nr');
  assert.deepEqual(dekodieren('rn'), ['normal', 'reverse']);
  assert.deepEqual(dekodieren(''), []);
  assert.deepEqual(dekodieren(undefined), []);
  assert.deepEqual(setVerdichten({ '001': 'nr', '002': 'nr', '104': 'h' }), ['nr', { 104: 'h' }]);
  assert.deepEqual(setVerdichten({}), ['n', {}]);
});

test('Nachschlagen in der Tabelle', () => {
  const t = { me06: ['nr', { 104: 'h' }, '001 002 104'], alt: ['nr', {}] };
  assert.deepEqual(variantenLautTabelle(t, 'me06-001'), ['normal', 'reverse']);
  assert.deepEqual(variantenLautTabelle(t, 'me06-104'), ['holo']);
  assert.equal(variantenLautTabelle(t, 'me06-999'), undefined, 'unbekannte Nummer bekommt nicht die Standard-Ausführungen');
  assert.equal(variantenLautTabelle(t, 'sv01-001'), undefined, 'unbekanntes Set');
  assert.equal(variantenLautTabelle(t, 'quatsch'), undefined);
  assert.equal(variantenLautTabelle(undefined, 'me06-001'), undefined);
  assert.deepEqual(variantenLautTabelle(t, 'alt-5'), ['normal', 'reverse'], 'ohne Nummernliste gilt der Standard');
  // Set-Kennungen mit Punkt und Bindestrich in der Nummer
  assert.deepEqual(variantenLautTabelle({ 'sv03.5': ['nr', {}, '001'] }, 'sv03.5-001'), ['normal', 'reverse']);
});

test('Zusammenführen: Kartendatenbank oder Tabelle, nie aus dem Nichts', () => {
  assert.deepEqual(variantenZusammen(['normal'], ['normal', 'reverse']), ['normal', 'reverse'], 'Fall DLR 001');
  assert.deepEqual(variantenZusammen(['holo', 'normal'], ['reverse']), ['normal', 'holo', 'reverse'], 'feste Reihenfolge');
  assert.deepEqual(variantenZusammen(['normal'], undefined), ['normal']);
  assert.equal(variantenZusammen(undefined, ['normal', 'reverse']), undefined, 'Kurzform ohne Varianten bleibt unbestätigt');
  assert.deepEqual(variantenZusammen([], ['normal', 'reverse']), [], 'leer bleibt leer (sonst kein Nachladen, kein Preis)');
});

test('Mitgelieferte Tabelle: DLR 001 und die aufgezeichneten Antworten der Kartendatenbank', async () => {
  assert.deepEqual(variantenLautTabelle(VARIANTEN_TABELLE, 'me06-001'), ['normal', 'reverse']);
  assert.deepEqual(variantenLautTabelle(VARIANTEN_TABELLE, 'me06-104'), ['holo'], 'Illustrationskarte');
  // Die Tabelle muss mit allen aufgezeichneten Antworten übereinstimmen (bei älteren Sets ist die Kartendatenbank aktuell).
  for (const id of ['sv03.5-001', 'sv03.5-004', 'sv03.5-006', 'sv03.5-007', 'sv03.5-025', 'sv04-001']) {
    const k = JSON.parse(await readFile(new URL(`muster/api/cards_${id}.json`, import.meta.url), 'utf8'));
    const lautApi = ['normal', 'holo', 'reverse', 'firstEdition'].filter((v) => k.variants[v]);
    assert.deepEqual(variantenLautTabelle(VARIANTEN_TABELLE, id), lautApi, id);
  }
  // Grober Umfang: Karmesin & Purpur und Mega-Entwicklung, jedes Set mit Nummernliste.
  const sets = Object.keys(VARIANTEN_TABELLE);
  assert.ok(sets.includes('sv01') && sets.includes('me06'), 'beide Serien enthalten');
  for (const id of sets) assert.ok(VARIANTEN_TABELLE[id][2].length > 0, `${id} hat Nummern`);
});

test('Kartendatenbank meldet DLR 001 nur als Normal: die App ergänzt Reverse', () => {
  const vonApi = { id: 'me06-001', localId: '001', name: 'Skaraborn', variants: { normal: true, reverse: false, holo: false, firstEdition: false } };
  assert.deepEqual(infoAusApi(vonApi).verfuegbar, ['normal', 'reverse']);
  assert.equal(infoAusApi({ id: 'me06-001', name: 'Skaraborn' }).verfuegbar, undefined, 'Kurzform (Set-Liste) bleibt unbestätigt');
  assert.deepEqual(infoAusApi({ id: 'base1-4', variants: { holo: true } }).verfuegbar, ['holo'], 'Karte außerhalb der Tabelle unverändert');
  assert.deepEqual(variantenErgaenzt('me06-001', ['normal']), ['normal', 'reverse']);
  assert.deepEqual(tabellenVarianten('me06-104'), ['holo']);
  // Gespeicherte Karte mit veraltetem „nur Normal“: Nachladen ergänzt Reverse, Exemplare bleiben, wie sie sind.
  const s = leererStand();
  setzeAnzahl(s, { id: 'me06-001', name: 'Skaraborn', verfuegbar: ['normal'] }, 'normal', 1);
  aktualisiereKarte(s, 'me06-001', infoAusApi(vonApi), null);
  assert.deepEqual(s.karten['me06-001'].verfuegbar, ['normal', 'reverse']);
  assert.deepEqual(s.karten['me06-001'].varianten, { normal: 1 });
  // Schnelles „+“ ohne Netz: Die Tabelle wählt bei einer Illustrationskarte gleich Holo, die Karte bleibt aber unbestätigt.
  assert.equal(standardVariante(tabellenVarianten('me06-104')), 'holo');
  const offline = leererStand();
  setzeAnzahl(offline, infoAusApi({ id: 'me06-104', name: 'Testkarte' }), 'holo', 1);
  assert.deepEqual(unvollstaendige(offline), ['me06-104'], 'wird später nachgeladen (Preis)');
});

test('Reverse ohne eigenen Preis: gekennzeichnet, gerechnet wird mit dem normalen', () => {
  const ohneFolie = { trend: 0.03, schnitt30: 0.03 };
  assert.equal(stueckpreis(ohneFolie, 'reverse'), 0.03);
  assert.equal(preisWieNormal(ohneFolie, 'reverse'), true);
  assert.equal(preisWieNormal(ohneFolie, 'reverse', 'schnitt30'), true);
  assert.equal(preisWieNormal(ohneFolie, 'normal'), false);
  assert.equal(preisWieNormal({ trend: 0.03, trendFolie: 0.2 }, 'reverse'), false);
  assert.equal(preisWieNormal({ trend: 0.03, schnitt30Folie: 0.2 }, 'reverse'), false, 'eine Folien-Spalte reicht');
  assert.equal(preisWieNormal(null, 'reverse'), false);
  assert.equal(preisWieNormal({}, 'reverse'), false, 'ganz ohne Preis: nichts zu kennzeichnen');
  assert.equal(kartenwert({ varianten: { normal: 1, reverse: 1 }, preis: ohneFolie }), 0.06);
});
