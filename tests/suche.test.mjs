import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { anfrageZerlegen, trefferEingrenzen, nummerGleich, setsMitGesamt, setsMitKuerzel, kartenMitNummer, kuerzelAusSetDatei, serieVonSet, nachSerien, istPocket, ersatzBild } from '../js/logik/suche.js';
import { SET_KUERZEL } from '../js/daten/kuerzel.js';
import { setIdAusKartenId } from '../js/logik/sammlung.js';

// Echte (aufgezeichnete) Daten der Kartendatenbank
const sets = JSON.parse(await readFile(new URL('./muster/api/sets.json', import.meta.url), 'utf8'));
const glurak = JSON.parse(await readFile(new URL('./muster/api/cards_name_Glurak_pagination_page_1_pagination_itemsPerPage_120.json', import.meta.url), 'utf8'));
const setVon = (id) => { const s = sets.find((x) => x.id === id); return s && { name: s.name, offiziell: s.cardCount?.official }; };
const eingrenzen = (text) => trefferEingrenzen(glurak, anfrageZerlegen(text, sets), setIdAusKartenId, setVon).map((k) => k.id);

const z = (text) => anfrageZerlegen(text, sets);
test('Eingabe zerlegen: Name, Nummer, Nummer/Gesamt, Set-Wörter', () => {
  assert.deepEqual(z('Glurak'), { name: 'Glurak', ganzerName: 'Glurak', nummer: '', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z('  Glurak   006 '), { name: 'Glurak', ganzerName: 'Glurak', nummer: '006', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z('006/165'), { name: '', ganzerName: '', nummer: '006', gesamt: 165, setWoerter: [] });
  assert.deepEqual(z('Glurak 6/165'), { name: 'Glurak', ganzerName: 'Glurak', nummer: '6', gesamt: 165, setWoerter: [] });
  assert.deepEqual(z('151 Glurak'), { name: 'Glurak', ganzerName: 'Glurak', nummer: '151', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z('Paradoxrift Morpeko'), { name: 'Morpeko', ganzerName: 'Paradoxrift Morpeko', nummer: '', gesamt: 0, setWoerter: ['paradoxrift'] });
  assert.deepEqual(z('Morpeko paradox').setWoerter, ['paradox'], 'Wortanfang genügt');
  assert.equal(z('Glurak ex').name, 'Glurak ex', 'kurze Wörter gehören zum Namen');
  assert.deepEqual(z('Paradoxrift'), { name: 'Paradoxrift', ganzerName: 'Paradoxrift', nummer: '', gesamt: 0, setWoerter: [] }, 'ein Set-Wort allein wird als Name gesucht');
  assert.deepEqual(z('Pikachu 25 100'), { name: 'Pikachu 25', ganzerName: 'Pikachu 25', nummer: '100', gesamt: 0, setWoerter: [] }, 'die letzte Zahl ist die Nummer');
  assert.deepEqual(z('Pikachu Paradoxrift'), { name: 'Pikachu', ganzerName: 'Pikachu Paradoxrift', nummer: '', gesamt: 0, setWoerter: ['paradoxrift'] });
  assert.deepEqual(z('Paradoxrift 262'), { name: 'Paradoxrift', ganzerName: 'Paradoxrift', nummer: '262', gesamt: 0, setWoerter: [] });
  assert.deepEqual(z(''), { name: '', ganzerName: '', nummer: '', gesamt: 0, setWoerter: [] });
  assert.deepEqual(anfrageZerlegen(null), { name: '', ganzerName: '', nummer: '', gesamt: 0, setWoerter: [] });
});

test('Kartennamen, deren Wörter auch in Set-Namen stehen: der ganze Name bleibt suchbar', () => {
  // „Pikachu“ steht im Set „Meisterdetektiv Pikachu“, die Karte selbst liegt in einem anderen Set.
  const a = z('Pikachu & Zekrom');
  assert.equal(a.ganzerName, 'Pikachu & Zekrom', 'in der getippten Reihenfolge');
  assert.equal(z('Team Rockets Mewtu').ganzerName, 'Team Rockets Mewtu');
  assert.equal(z('Arceus & Dialga 156').ganzerName, 'Arceus & Dialga');
});

test('Nummern mit Kürzel, wie sie auf der Karte stehen', () => {
  assert.deepEqual([z('Glurak TG12/TG30').name, z('Glurak TG12/TG30').nummer, z('Glurak TG12/TG30').gesamt], ['Glurak', 'TG12', 0]);
  assert.deepEqual([z('GG01/GG70').nummer, z('GG01/GG70').gesamt], ['GG01', 0]);
  assert.deepEqual([z('Glurak SWSH050').name, z('Glurak SWSH050').nummer], ['Glurak', 'SWSH050']);
  assert.equal(z('Glurak HGSS01').nummer, 'HGSS01');
  assert.equal(z('Glurak 12a').nummer, '12a');
  assert.equal(z('Glurak RC1/RC32').nummer, 'RC1');
  assert.equal(z('Glurak GG01').nummer, 'GG01');
  assert.equal(z('Porygon2').name, 'Porygon2', 'Pokémon-Namen mit Ziffer bleiben Namen');
  assert.equal(z('Porygon2').nummer, '');
  // mit echten Daten: SWSH-Promos von Glurak
  const promo = trefferEingrenzen(glurak, z('Glurak SWSH050'), setIdAusKartenId, setVon);
  assert.ok(promo.length >= 1 && promo.every((k) => nummerGleich(k.localId, 'SWSH050')));
});

test('Nummern: führende Nullen und Groß-/Kleinschreibung sind egal', () => {
  assert.ok(nummerGleich('006', '6'));
  assert.ok(nummerGleich('GG01', 'gg1'));
  assert.ok(nummerGleich('10', '010'));
  assert.ok(!nummerGleich('100', '10'));
  assert.ok(!nummerGleich('60', '6'));
  assert.ok(nummerGleich('0', '000'));
});

test('Treffer eingrenzen mit echten Daten', () => {
  assert.equal(eingrenzen('Glurak').length, glurak.length, 'ohne Zusatz bleibt alles');
  assert.deepEqual(eingrenzen('Glurak 006'), glurak.filter((k) => nummerGleich(k.localId, '6')).map((k) => k.id));
  assert.ok(eingrenzen('Glurak 006').includes('sv03.5-006'));
  // Zwei Sets haben 165 Karten (151 und Expedition): beide Glurak Nr. 6 sind richtige Treffer, sonst keiner.
  assert.deepEqual(eingrenzen('Glurak 006/165').sort(), ['ecard1-6', 'sv03.5-006']);
  assert.deepEqual(eingrenzen('Glurak 6/165').sort(), ['ecard1-6', 'sv03.5-006']);
  assert.ok(eingrenzen('151 Glurak').includes('sv03.5-006'), '„151“ passt auf den Set-Namen');
  assert.ok(eingrenzen('151 Glurak').every((id) => id.startsWith('sv03.5-') || nummerGleich(glurak.find((k) => k.id === id).localId, '151')));
  const basis = eingrenzen('Glurak Grundset');
  assert.ok(basis.length >= 1 && basis.every((id) => setVon(setIdAusKartenId(id)).name.includes('Grundset')));
  assert.deepEqual(eingrenzen('Glurak 999/999'), []);
});

test('Sets zu „Nummer/Gesamt“ finden', () => {
  assert.ok(setsMitGesamt(sets, 165).includes('sv03.5'));
  assert.deepEqual(setsMitGesamt(sets, 99999), []);
  // Die aufgedruckte Zahl ist die offizielle (ohne Geheimkarten): TURBOstart (162 offiziell, 165 insgesamt) passt nicht zu „…/165“
  const beispiel = [
    { id: 'xy8', cardCount: { official: 162, total: 165 } },
    { id: 'ecard1', cardCount: { official: 165, total: 165 } },
    { id: 'sv03.5', cardCount: { official: 165, total: 207 } },
    { id: 'ohne', cardCount: { total: 165 } },
    { id: 'null', cardCount: { official: 0, total: 165 } },
    { id: 'leer' },
  ];
  assert.deepEqual(setsMitGesamt(beispiel, 165), ['ecard1', 'sv03.5', 'ohne', 'null'], 'Gesamtzahl nur ohne offizielle Zahl');
  assert.deepEqual(setsMitGesamt(beispiel, 162), ['xy8']);
  assert.deepEqual(setsMitGesamt(beispiel, 207), [], 'die Gesamtzahl mit Geheimkarten steht nicht auf der Karte');
});

test('Serien: aus Bild-Adresse oder Kennung; Pocket-Karten bleiben draußen', () => {
  const s = (id) => sets.find((x) => x.id === id);
  assert.equal(serieVonSet(s('sv04')), 'sv');
  assert.equal(serieVonSet(s('base1')), 'base', 'ohne Bild: aus der Kennung');
  assert.equal(serieVonSet(s('me06')), 'me');
  assert.equal(serieVonSet(s('swsh12.5gg')), 'swsh');
  assert.equal(serieVonSet(s('exu')), 'ex');
  assert.equal(serieVonSet(s('sm3.5')), 'sm');
  assert.equal(serieVonSet(s('svp')), 'sv');
  assert.equal(serieVonSet({ id: 'ecard2' }), 'ecard', '„ecard“ wird nicht mit „ex“ verwechselt');
  assert.equal(serieVonSet({ id: 'ganzneu1' }), 'weitere');
  assert.equal(serieVonSet(s('cel25cc')), 'swsh');
  assert.equal(serieVonSet(s('30th')), 'me', '„30 Jahre“ gehört zu Mega-Entwicklung');
  assert.equal(serieVonSet(s('30th-c')), 'me');
  assert.equal(serieVonSet(s('2023sv')), 'mc', 'McDonald’s-Kollektion');
  assert.equal(serieVonSet(s('2011bw')), 'mc');
  assert.equal(serieVonSet({ id: 'mcd' }), 'mc');
  for (const id of ['P-A', 'A1a', 'A2', 'A3', 'B1a', 'B2a']) assert.ok(istPocket(s(id)), id);
  assert.ok(!istPocket(s('sv04')));
  const gruppen = nachSerien(sets);
  assert.equal(gruppen[0].id, 'me');
  assert.equal(gruppen[1].name, 'Karmesin & Purpur');
  assert.ok(!gruppen.some((g) => g.id === 'tcgp'));
  assert.ok(gruppen.every((g) => g.sets.length > 0));
  const gezeigt = gruppen.reduce((n, g) => n + g.sets.length, 0);
  assert.equal(gezeigt, sets.filter((x) => !istPocket(x)).length, 'jedes gedruckte Set steht in genau einer Gruppe');
  assert.ok((gruppen.find((g) => g.id === 'weitere')?.sets.length || 0) <= 6, 'nur wenige Sets bleiben unzugeordnet');
  assert.equal(gruppen.find((g) => g.id === 'mc').name, 'McDonald’s Kollektion');
});

test('Ersatzbild (englisch)', () => {
  assert.equal(ersatzBild('base', 'base1', '4'), 'https://assets.tcgdex.net/en/base/base1/4');
  assert.equal(ersatzBild('weitere', 'x', '1'), null);
  assert.equal(ersatzBild('sv', '', '1'), null);
  assert.equal(ersatzBild(undefined, 'sv04', '1'), null);
});

// ---------- Set-Kürzel („DLR 024“) ----------
// So sieht das Verzeichnis in der App aus (js/daten/api.js): Set-Liste plus Kürzel aus der Tabelle.
const mitKuerzel = sets.map((x) => ({ id: x.id, name: x.name, offiziell: x.cardCount?.official, kuerzel: SET_KUERZEL[x.id] || '', pocket: istPocket(x) }));
const zk = (text) => anfrageZerlegen(text, mitKuerzel);
const setVonK = (id) => mitKuerzel.find((x) => x.id === id);
const eingrenzenK = (text, liste = glurak) => trefferEingrenzen(liste, zk(text), setIdAusKartenId, setVonK).map((k) => k.id);

test('Kürzel-Tabelle: neue Sets und bekannte Kürzel', () => {
  assert.equal(SET_KUERZEL.me06, 'DLR', 'Delta-Herrschaft');
  assert.equal(SET_KUERZEL.sv04, 'PAR');
  assert.equal(SET_KUERZEL['sv03.5'], 'MEW');
  assert.ok(Object.values(SET_KUERZEL).every((k) => typeof k === 'string' && k.trim() === k && k.length >= 2));
  // Jedes gedruckte Set der Mega-Entwicklung und von Karmesin & Purpur hat ein Kürzel
  const ohne = sets.filter((x) => /^(me|sv)\d/.test(x.id) && !SET_KUERZEL[x.id]).map((x) => x.id);
  assert.deepEqual(ohne, []);
});

test('Kürzel direkt vor der Nummer: „dlr24“, „DLR024/103“', () => {
  assert.deepEqual(zk('dlr24'), { name: '', ganzerName: '', nummer: '24', gesamt: 0, setWoerter: [], nummerGanz: 'dlr24', kuerzel: 'dlr', kuerzelSuche: 'dlr' });
  const a = zk('DLR024/103');
  assert.deepEqual([a.nummer, a.gesamt, a.kuerzel, a.kuerzelSuche], ['024', 103, 'dlr', 'dlr']);
  const b = zk('Furnifraß dlr24');
  assert.deepEqual([b.name, b.nummer, b.kuerzel, b.setWoerter], ['Furnifraß', '24', 'dlr', []]);
  assert.equal(zk('Glurak  PAR054 ').kuerzel, 'par', 'Groß-/Kleinschreibung und Leerzeichen egal');
});

test('Kürzel als eigenes Wort: „DLR 24“, „Furnifraß DLR 24“', () => {
  const a = zk('DLR 24');
  assert.deepEqual([a.name, a.nummer, a.kuerzelSuche, a.kuerzel], ['DLR', '24', 'dlr', undefined], 'ohne anderen Namen bleibt es auch Name');
  const b = zk('Furnifraß DLR 24');
  assert.deepEqual([b.name, b.ganzerName, b.nummer, b.setWoerter, b.kuerzelSuche], ['Furnifraß', 'Furnifraß DLR', '24', ['dlr'], 'dlr']);
  const c = zk('24/103 dlr Furnifraß');
  assert.deepEqual([c.name, c.nummer, c.gesamt, c.setWoerter], ['Furnifraß', '24', 103, ['dlr']]);
});

test('Kürzel stören keine Namen und keine Kartennummern', () => {
  // ohne Nummer ist ein Kürzel kein Set: „Mew“ ist ein Pokémon
  assert.deepEqual(zk('Mew'), z('Mew'));
  assert.deepEqual(zk('Mew ex'), z('Mew ex'));
  // „ex“ ist das Kürzel von Expedition, gehört hier aber zum Namen
  assert.deepEqual(zk('Glurak ex 6'), z('Glurak ex 6'));
  assert.deepEqual(zk('Glurak ex 006/165'), z('Glurak ex 006/165'));
  // Zwei Buchstaben vor der Zahl sind Kartennummern (Glitzer-Tresor „SV49“, Promos „DP01“, „XY01“)
  for (const t of ['Glurak SV49', 'Glurak DP01', 'Glurak XY121', 'Glurak TG12/TG30', 'GG01/GG70', 'Glurak SWSH050', 'Glurak HGSS01', 'Glurak RC1/RC32']) {
    assert.deepEqual(zk(t), z(t), t);
  }
  assert.deepEqual(zk('Porygon2'), z('Porygon2'));
  assert.deepEqual(zk('Paradoxrift Morpeko'), z('Paradoxrift Morpeko'));
  // Kürzel, das nicht direkt neben der Nummer steht, ist Teil des Namens („Mew ex 151“ bleibt ganz)
  for (const t of ['Mew ex 151', 'Mew VMAX 114', 'Mew ex 053/165']) assert.deepEqual(zk(t), z(t), t);
  // „Mew 151“: Nummer 151 – und „Mew“ könnte das Set 151 (Kürzel MEW) meinen; beides wird gesucht
  const m = zk('Mew 151');
  assert.deepEqual([m.name, m.nummer, m.kuerzelSuche, m.setWoerter], ['Mew', '151', 'mew', []]);
  // Pocket-Sets (Handyspiel) zählen nicht
  assert.equal(anfrageZerlegen('abc12', [{ id: 'A9', name: 'Test', kuerzel: 'ABC', pocket: true }]).kuerzel, undefined);
});

test('Treffer eingrenzen mit Kürzel (echte Daten)', () => {
  assert.deepEqual(eingrenzenK('Glurak obf125'), ['sv03-125'], 'Obsidianflammen 125');
  assert.deepEqual(eingrenzenK('Glurak MEW6'), ['sv03.5-006']);
  // Kürzel als eigenes Wort ist nur eine Vermutung: Die erste Suche (ganzer Name) grenzt ohne Set-Wörter ein …
  assert.deepEqual(trefferEingrenzen(glurak, { ...zk('Glurak mew 006'), setWoerter: [] }, setIdAusKartenId, setVonK).map((k) => k.id), eingrenzenK('Glurak 006'));
  // … die zweite (nur der Name, „Kürzel meint das Set“) nur auf Karten aus 151
  const vermutet = trefferEingrenzen(glurak, zk('Glurak mew 6'), setIdAusKartenId, setVonK);
  assert.deepEqual(vermutet.map((k) => k.id), ['sv03.5-006']);
  assert.deepEqual(eingrenzenK('Glurak OBF125/197'), ['sv03-125'], 'mit passender Gesamtzahl');
  assert.deepEqual(eingrenzenK('Glurak OBF125/165'), [], 'falsche Gesamtzahl');
  assert.deepEqual(eingrenzenK('Glurak par125'), [], 'falsches Set');
  // Ohne Kürzel im Verzeichnis (Set-Liste noch nicht geladen) bleibt „obf125“ eine Kartennummer: kein Absturz, kein Treffer
  assert.deepEqual(trefferEingrenzen(glurak, z('Glurak obf125'), setIdAusKartenId, setVon), []);
});

test('Karten über Kürzel und Nummer aus einem Set holen', async () => {
  const sv04 = JSON.parse(await readFile(new URL('./muster/api/sets_sv04.json', import.meta.url), 'utf8'));
  assert.deepEqual(setsMitKuerzel(mitKuerzel, 'par'), ['sv04']);
  assert.deepEqual(setsMitKuerzel(mitKuerzel, 'PAR'), ['sv04']);
  assert.deepEqual(setsMitKuerzel(mitKuerzel, 'dlr'), ['me06']);
  assert.deepEqual(setsMitKuerzel(mitKuerzel, ''), []);
  assert.deepEqual(setsMitKuerzel(mitKuerzel, 'xyz'), []);
  assert.deepEqual(setsMitKuerzel([{ id: 'A1', kuerzel: 'PAR', pocket: true }], 'par'), [], 'ohne Pocket');
  assert.deepEqual(kartenMitNummer(sv04, '1').map((k) => k.id), ['sv04-001']);
  assert.deepEqual(kartenMitNummer(sv04, '001', 182).map((k) => k.id), ['sv04-001']);
  assert.deepEqual(kartenMitNummer(sv04, '001', 165), [], 'falsche Gesamtzahl');
  assert.deepEqual(kartenMitNummer(sv04, '9999'), []);
  assert.deepEqual(kartenMitNummer(null, '1'), []);
  assert.deepEqual(kartenMitNummer({}, '1'), []);
  assert.deepEqual(kartenMitNummer(sv04, ''), []);
});

test('Kürzel aus einer Set-Datei des TCGdex-Archivs lesen', () => {
  const datei = `const set: Set = {\n\tid: "me06",\n\tname: { en: "Delta Reign", de: 'Delta-Herrschaft' },\n\tserie: serie,\n\tabbreviations: {\n\t\tofficial: "DLR"\n\t},\n\tthirdParty: { cardmarket: 6704 }\n}`;
  assert.deepEqual(kuerzelAusSetDatei(datei), { id: 'me06', kuerzel: 'DLR' });
  assert.deepEqual(kuerzelAusSetDatei(`\tid: 'xyp',\n\tabbreviations: { official: 'XYP', fr: "XYP" }`), { id: 'xyp', kuerzel: 'XYP' });
  assert.deepEqual(kuerzelAusSetDatei(`\tid: "base1",\n\tabbreviations: {\n\t\tfr: "BAS"\n\t},`), null, 'nur französisches Kürzel');
  assert.equal(kuerzelAusSetDatei(`\tid: "pop1",\n\tname: {}`), null);
  assert.equal(kuerzelAusSetDatei(''), null);
});

test('Set-Abzeichen: Logo, sonst Symbol, sonst Kürzel; Kürzel immer als Ersatz dabei', async () => {
  const { setAbzeichen } = await import('../js/logik/suche.js');
  const finde = (id) => sets.find((s) => s.id === id);
  assert.deepEqual(setAbzeichen(finde('sv04'), SET_KUERZEL.sv04), { bild: 'https://assets.tcgdex.net/de/sv/sv04/logo', art: 'logo', text: 'PAR' });
  // Delta-Herrschaft und Promos haben bei der Kartendatenbank weder Logo noch Symbol
  assert.deepEqual(setAbzeichen(finde('me06'), SET_KUERZEL.me06), { bild: '', art: '', text: 'DLR' });
  assert.deepEqual(setAbzeichen(finde('svp'), SET_KUERZEL.svp), { bild: '', art: '', text: 'SVP' });
  assert.equal(setAbzeichen(finde('base2'), SET_KUERZEL.base2).art, 'symbol');
  // Ohne Kürzel: Set-Kennung, gekürzt und ohne Sonderzeichen; kaputte Eingaben werfen nicht
  assert.equal(setAbzeichen({ id: 'neu12.5x' }).text, 'NEU12');
  assert.equal(setAbzeichen({ id: 'mee' }, '  ').text, 'MEE');
  assert.deepEqual(setAbzeichen(undefined), { bild: '', art: '', text: '' });
  assert.equal(setAbzeichen({ id: 'x', logo: null, symbol: '' }).bild, '');
});
