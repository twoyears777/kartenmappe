// Suche: Eingabe zerlegen (Name, Nummer, Set) und Treffer eingrenzen. Reine Logik, in tests/ geprüft.

const norm = (t) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
// Nummern vergleichen ohne führende Nullen und ohne Groß-/Kleinschreibung: „006“ = „6“, „gg01“ = „GG01“.
export const nummerGleich = (a, b) => nummerKern(a) === nummerKern(b);
const nummerKern = (n) => norm(n).replace(/^([a-z]*)0+(?=\d)/, '$1');

// Zerlegt die Eingabe. sets: [{id, name}] (für die Erkennung von Set-Wörtern).
// Rückgabe: { name, ganzerName, nummer, gesamt, setWoerter[] }
//   „Glurak 006“          → name „Glurak“, nummer „006“
//   „006/165“             → nummer „006“, gesamt 165
//   „Glurak TG12/TG30“    → name „Glurak“, nummer „TG12“ (Nummern mit Kürzel, wie sie auf der Karte stehen)
//   „Paradoxrift Morpeko“ → name „Morpeko“, setWoerter [„paradoxrift“], ganzerName „Paradoxrift Morpeko“
//   „151 Glurak“          → name „Glurak“, nummer „151“ (passt später auf Kartennummer ODER Set-Namen)
// ganzerName enthält alle Wörter außer der Nummer in der getippten Reihenfolge: Die Aufteilung in Name und Set ist
// nur eine Vermutung („Pikachu & Zekrom“ ist ein Kartenname, obwohl „Pikachu“ auch in einem Set-Namen steht).
// Wer sucht, sollte deshalb immer auch mit ganzerName suchen.
//
// Set-Kürzel (sets[].kuerzel, z. B. „DLR“ für Delta-Herrschaft), wie sie unten links auf der Karte stehen:
//   „dlr24“, „DLR024/103“ → nummer „24“ bzw. „024“, kuerzel „dlr“, nummerGanz „dlr24“ (falls es doch eine Kartennummer
//                           mit Buchstaben ist), kuerzelSuche „dlr“
//   „DLR 24“, „Furnifraß DLR 24“ → wie ein Set-Wort (setWoerter [„dlr“]), dazu kuerzelSuche „dlr“; nur direkt neben
//                           der Nummer. Bleibt sonst kein Name („DLR 24“, „Mew 25“), ist es zugleich der Name.
// Kürzel zählen nur zusammen mit einer Nummer (auf der Karte stehen sie immer zusammen), sonst wäre „Mew“ ein Set,
// und nur ab drei Zeichen, sonst wäre „ex“ in „Glurak ex 6“ das Set Expedition.
// Direkt vor der Zahl nur Kürzel aus drei oder mehr Buchstaben: „SV49“ oder „DP01“ sind Kartennummern.
// kuerzel, nummerGanz und kuerzelSuche gibt es nur, wenn ein Kürzel erkannt wurde.
const kuerzelVon = (sets) => new Set(sets.filter((s) => s.kuerzel && !s.pocket).map((s) => norm(s.kuerzel)));
const KUERZEL_NUMMER = /^([a-z]{3,5})(\d+[a-z]?)$/;
const NUMMER = /^(?:\d+[A-Za-z]?|[A-Za-z]{1,5}\d+[A-Za-z]?)$/;
const BRUCH = /^(\d+[A-Za-z]?|[A-Za-z]{1,5}\d+[A-Za-z]?)\/([A-Za-z]{0,5})(\d+)$/;
export function anfrageZerlegen(text, sets = []) {
  const teile = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const aus = { name: '', ganzerName: '', nummer: '', gesamt: 0, setWoerter: [] };
  const setWorte = new Set();
  for (const s of sets) for (const w of norm(s.name).split(/[^a-z0-9]+/)) if (w.length >= 3) setWorte.add(w);
  const kuerzel = kuerzelVon(sets);
  // Welche Teile sind die Nummer? Ein Bruch („006/165“) gewinnt, sonst die letzte Nummer.
  let nummerStelle = teile.findIndex((t) => BRUCH.test(t));
  if (nummerStelle < 0) nummerStelle = teile.findLastIndex((t) => NUMMER.test(t));
  const namensteile = [];
  const alleWorte = [];
  const kandidaten = []; // Wörter, die ein Set meinen könnten
  teile.forEach((teil, i) => {
    if (i === nummerStelle) {
      const bruch = BRUCH.exec(teil);
      aus.nummer = bruch ? bruch[1] : teil;
      // Gesamtzahl nur bei reiner Zahl vergleichbar („165“); bei „TG30“ sagt sie nichts über die Größe des Sets.
      aus.gesamt = bruch && !bruch[2] ? Number(bruch[3]) : 0;
      const mitKuerzel = KUERZEL_NUMMER.exec(norm(aus.nummer));
      if (mitKuerzel && kuerzel.has(mitKuerzel[1])) {
        aus.nummerGanz = aus.nummer;
        aus.nummer = aus.nummer.slice(mitKuerzel[1].length);
        aus.kuerzel = aus.kuerzelSuche = mitKuerzel[1];
      }
      return;
    }
    alleWorte.push(teil);
    const n = norm(teil);
    // Kürzel als eigenes Wort nur direkt neben der Nummer („Furnifraß DLR 24“, „24 DLR“), sonst wäre „Mew“ in
    // „Mew ex 151“ das Set 151 und der Name zerrissen.
    if (nummerStelle >= 0 && Math.abs(i - nummerStelle) === 1 && n.length >= 3 && kuerzel.has(n) && !aus.kuerzelSuche) {
      aus.kuerzelSuche = n;
      kandidaten.push(teil);
    } else if (n.length >= 4 && [...setWorte].some((w) => w.startsWith(n))) kandidaten.push(teil);
    else namensteile.push(teil);
  });
  // Set-Wörter grenzen nur ein, wenn daneben ein Name zum Suchen übrig bleibt. Bleibt kein anderes Wort als Name,
  // gilt das erste dieser Wörter als Name und nur die übrigen als Set.
  const hatName = namensteile.some((t) => /[^\d]/.test(t));
  if (!hatName && kandidaten.length) namensteile.unshift(kandidaten.shift());
  aus.setWoerter = kandidaten.map(norm);
  aus.name = namensteile.join(' ');
  aus.ganzerName = alleWorte.join(' ');
  return aus;
}

// Liest Kennung und offizielles Kürzel aus einer Set-Datei des TCGdex-Datenarchivs (für werkzeuge/kuerzel-holen.mjs).
// Rückgabe: { id, kuerzel } oder null, wenn die Datei kein Kürzel nennt.
export function kuerzelAusSetDatei(text) {
  const id = /^\s*id:\s*["']([^"']+)["']/m.exec(text)?.[1];
  const block = /abbreviations:\s*\{([^}]*)\}/.exec(text)?.[1] || '';
  const kuerzel = /official:\s*["']([^"']+)["']/.exec(block)?.[1]?.trim();
  return id && kuerzel ? { id, kuerzel } : null;
}
// Grenzt Treffer der Namenssuche ein. setVon(id) → { name, offiziell, kuerzel } oder undefined.
export function trefferEingrenzen(liste, anfrage, setIdVon, setVon) {
  return liste.filter((k) => {
    const set = setVon(setIdVon(k.id)) || {};
    const setName = norm(set.name);
    const setKuerzel = norm(set.kuerzel);
    // Ein Set-Wort passt auf den Anfang eines Worts im Set-Namen oder genau auf das Kürzel des Sets.
    const passtWort = (w) => w === setKuerzel || setName.split(/[^a-z0-9]+/).some((x) => x.startsWith(w));
    if (anfrage.setWoerter.length && !anfrage.setWoerter.every(passtWort)) return false;
    if (anfrage.nummer) {
      // „DLR24“: Nummer 24 in einem Set mit Kürzel DLR – oder doch eine Kartennummer „DLR24“.
      const passtNummer = anfrage.kuerzel
        ? (setKuerzel === anfrage.kuerzel && nummerGleich(k.localId, anfrage.nummer)) || nummerGleich(k.localId, anfrage.nummerGanz)
        : nummerGleich(k.localId, anfrage.nummer);
      if (anfrage.gesamt) return passtNummer && (!set.offiziell || set.offiziell === anfrage.gesamt);
      // Zahl ohne „/Gesamt“: Kartennummer oder Teil des Set-Namens („151“)
      return passtNummer || setName.split(/[^a-z0-9]+/).includes(norm(anfrage.nummer));
    }
    return true;
  });
}

// Sets mit einem Kürzel („dlr“, ohne Pocket). sets: [{id, kuerzel, pocket}]. Rückgabe: Ids.
export function setsMitKuerzel(sets, kuerzel) {
  const k = norm(kuerzel);
  return k ? sets.filter((s) => !s.pocket && norm(s.kuerzel) === k).map((s) => s.id) : [];
}

// Karten eines Sets, die zu Nummer und ggf. Gesamtzahl passen. set: {cards[], cardCount}.
export function kartenMitNummer(set, nummer, gesamt = 0) {
  if (!set || !nummer) return [];
  const offiziell = set.cardCount?.official;
  if (gesamt && offiziell && offiziell !== gesamt) return [];
  return (set.cards || []).filter((k) => nummerGleich(k.localId, nummer));
}

// Sets, die zur Angabe „Nummer/Gesamt“ passen (für die Suche ganz ohne Namen): Ids der Sets mit dieser Kartenzahl.
// Auf der Karte steht die offizielle Zahl (ohne Geheimkarten): TURBOstart hat 162 offizielle und 165 Karten insgesamt,
// „025/165“ meint es also nicht. Die Gesamtzahl hilft nur, wenn ein Set keine offizielle Zahl hat.
export function setsMitGesamt(sets, gesamt) {
  return sets.filter((s) => (s.cardCount?.official ? s.cardCount.official === gesamt : s.cardCount?.total === gesamt)).map((s) => s.id);
}

// ---------- Serien ----------
// Bekannte Serien (Kennung → deutscher Name), neueste zuerst. Unbekannte landen unter „Weitere“.
export const SERIEN = [
  ['me', 'Mega-Entwicklung'], ['sv', 'Karmesin & Purpur'], ['swsh', 'Schwert & Schild'], ['sm', 'Sonne & Mond'], ['xy', 'XY'],
  ['bw', 'Schwarz & Weiß'], ['col', 'Ruf der Legenden'], ['hgss', 'HeartGold & SoulSilver'], ['pl', 'Platin'], ['dp', 'Diamant & Perl'],
  ['ex', 'EX'], ['ecard', 'e-Card'], ['neo', 'Neo'], ['base', 'Grundserie'], ['mc', 'McDonald’s Kollektion'],
];
// Pokémon TCG Pocket ist ein Handyspiel: Diese Karten gibt es nicht gedruckt, sie gehören nicht in eine Sammelmappe.
const POCKET = /^(tcgp$|P-A$|[AB]\d+[a-z]?$)/;

// Serie eines Sets: aus der Bild-Adresse (…/sv/sv04/…), sonst aus dem Anfang der Set-Kennung.
export function serieVonSet(set) {
  const ausBild = /tcgdex\.net\/[a-z]+\/([^/]+)\//.exec(set.symbol || set.logo || '')?.[1];
  if (ausBild) return ausBild;
  if (POCKET.test(set.id)) return 'tcgp';
  const id = String(set.id).toLowerCase();
  if (id.startsWith('cel25')) return 'swsh'; // „Celebrations“ erschien in der Zeit von Schwert & Schild
  if (id.startsWith('30th')) return 'me'; // „30 Jahre“ (Sept. 2026) gehört laut Kartendatenbank zu Mega-Entwicklung
  if (/^\d{4}[a-z]+$/.test(id)) return 'mc'; // McDonald’s-Kollektionen: Jahr und Serie („2023sv“)
  // längste bekannte Kennung, mit der die Set-Kennung beginnt (swsh vor sm vor sv … „ex“ erst nach „ecard“)
  const treffer = SERIEN.map(([k]) => k).filter((k) => id.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  return treffer || 'weitere';
}
export const istPocket = (set) => serieVonSet(set) === 'tcgp';

// Was in der Set-Liste links neben dem Namen steht. Manche Sets haben bei der Kartendatenbank weder Logo noch Symbol
// (Delta-Herrschaft, Promos, „30 Jahre“, Dez. 2026), dann – und wenn das Bild nicht lädt – das Set-Kürzel („DLR“).
// Ohne Kürzel die Set-Kennung (höchstens 5 Zeichen). Rückgabe: { bild: Adresse ohne .webp oder '', art: 'logo'|'symbol'|'', text }
export function setAbzeichen(set, kuerzel = '') {
  const text = String(kuerzel || '').trim() || String(set?.id || '').replace(/[^0-9a-z]/gi, '').toUpperCase().slice(0, 5);
  if (set?.logo) return { bild: String(set.logo), art: 'logo', text };
  if (set?.symbol) return { bild: String(set.symbol), art: 'symbol', text };
  return { bild: '', art: '', text };
}

// Gruppiert Sets nach Serie, Serien in der Reihenfolge von SERIEN, „Weitere“ am Ende.
// Rückgabe: [{ id, name, sets[] }]
export function nachSerien(sets) {
  const gruppen = new Map();
  for (const s of sets) {
    const id = serieVonSet(s);
    if (id === 'tcgp') continue;
    if (!gruppen.has(id)) gruppen.set(id, []);
    gruppen.get(id).push(s);
  }
  const namen = Object.fromEntries(SERIEN);
  const reihenfolge = [...SERIEN.map(([k]) => k), 'weitere'];
  return [...gruppen.entries()]
    .sort((a, b) => (reihenfolge.indexOf(a[0]) + 1 || 99) - (reihenfolge.indexOf(b[0]) + 1 || 99))
    .map(([id, liste]) => ({ id, name: namen[id] || 'Weitere', sets: liste }));
}

// Adresse des englischen Kartenbilds als Ersatz, wenn es kein deutsches gibt.
export function ersatzBild(serie, setId, nummer) {
  if (!serie || serie === 'weitere' || serie === 'tcgp' || !setId || !nummer) return null;
  return `https://assets.tcgdex.net/en/${encodeURIComponent(serie)}/${encodeURIComponent(setId)}/${encodeURIComponent(nummer)}`;
}
