// Suche: Eingabe zerlegen (Name, Nummer, Set) und Treffer eingrenzen. Reine Logik, in tests/ geprüft.

const norm = (t) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
// Nummern vergleichen ohne führende Nullen und ohne Groß-/Kleinschreibung: „006“ = „6“, „gg01“ = „GG01“.
export const nummerGleich = (a, b) => nummerKern(a) === nummerKern(b);
const nummerKern = (n) => norm(n).replace(/^([a-z]*)0+(?=\d)/, '$1');

// Zerlegt die Eingabe. sets: [{id, name}] (für die Erkennung von Set-Wörtern).
// Rückgabe: { name, nummer, gesamt, setWoerter[] }
//   „Glurak 006“      → name „Glurak“, nummer „006“
//   „006/165“         → nummer „006“, gesamt 165
//   „Paradoxrift Morpeko“ → name „Morpeko“, setWoerter [„paradoxrift“]
//   „151 Glurak“      → name „Glurak“, nummer „151“ (passt später auf Kartennummer ODER Set-Namen)
export function anfrageZerlegen(text, sets = []) {
  const teile = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const aus = { name: '', nummer: '', gesamt: 0, setWoerter: [] };
  const setWorte = new Set();
  for (const s of sets) for (const w of norm(s.name).split(/[^a-z0-9]+/)) if (w.length >= 3) setWorte.add(w);
  const namensteile = [];
  const kandidaten = []; // Wörter, die ein Set meinen könnten
  for (const teil of teile) {
    const bruch = /^([A-Za-z]{0,3}\d+[A-Za-z]?)\/(\d+)$/.exec(teil);
    if (bruch) {
      aus.nummer = bruch[1];
      aus.gesamt = Number(bruch[2]);
    } else if (/^\d+$/.test(teil) || /^[A-Za-z]{1,3}\d+$/.test(teil)) {
      // reine Zahl oder Kürzel+Zahl (GG01, TG12, SV001): eine Kartennummer – die letzte gewinnt
      if (aus.nummer && !aus.gesamt) namensteile.push(aus.nummer);
      if (!aus.gesamt) aus.nummer = teil;
      else namensteile.push(teil);
    } else if (norm(teil).length >= 4 && [...setWorte].some((w) => w.startsWith(norm(teil)))) {
      kandidaten.push(teil);
    } else namensteile.push(teil);
  }
  // Set-Wörter grenzen nur ein, wenn daneben ein Name zum Suchen übrig bleibt. Manche Pokémon-Namen stehen auch in
  // Set-Namen: Bleibt kein anderes Wort als Name, gilt das erste dieser Wörter als Name und nur die übrigen als Set.
  const hatName = namensteile.some((t) => /[^\d]/.test(t));
  if (!hatName && kandidaten.length) namensteile.unshift(kandidaten.shift());
  aus.setWoerter = kandidaten.map(norm);
  aus.name = namensteile.join(' ');
  return aus;
}

// Grenzt Treffer der Namenssuche ein. setVon(id) → { name, offiziell } oder undefined.
export function trefferEingrenzen(liste, anfrage, setIdVon, setVon) {
  return liste.filter((k) => {
    const set = setVon(setIdVon(k.id)) || {};
    const setName = norm(set.name);
    if (anfrage.setWoerter.length && !anfrage.setWoerter.every((w) => setName.split(/[^a-z0-9]+/).some((x) => x.startsWith(w)))) return false;
    if (anfrage.nummer) {
      const passtNummer = nummerGleich(k.localId, anfrage.nummer);
      if (anfrage.gesamt) return passtNummer && (!set.offiziell || set.offiziell === anfrage.gesamt);
      // Zahl ohne „/Gesamt“: Kartennummer oder Teil des Set-Namens („151“)
      return passtNummer || setName.split(/[^a-z0-9]+/).includes(norm(anfrage.nummer));
    }
    return true;
  });
}

// Sets, die zur Angabe „Nummer/Gesamt“ passen (für die Suche ganz ohne Namen): Ids der Sets mit dieser Kartenzahl.
export function setsMitGesamt(sets, gesamt) {
  return sets.filter((s) => s.cardCount?.official === gesamt || s.cardCount?.total === gesamt).map((s) => s.id);
}

// ---------- Serien ----------
// Bekannte Serien (Kennung → deutscher Name), neueste zuerst. Unbekannte landen unter „Weitere“.
export const SERIEN = [
  ['me', 'Mega-Entwicklung'], ['sv', 'Karmesin & Purpur'], ['swsh', 'Schwert & Schild'], ['sm', 'Sonne & Mond'], ['xy', 'XY'],
  ['bw', 'Schwarz & Weiß'], ['col', 'Ruf der Legenden'], ['hgss', 'HeartGold & SoulSilver'], ['pl', 'Platin'], ['dp', 'Diamant & Perl'],
  ['ex', 'EX'], ['ecard', 'e-Card'], ['neo', 'Neo'], ['base', 'Grundserie'],
];
// Pokémon TCG Pocket ist ein Handyspiel: Diese Karten gibt es nicht gedruckt, sie gehören nicht in eine Sammelmappe.
const POCKET = /^(tcgp$|P-A$|[AB]\d+[a-z]?$)/;

// Serie eines Sets: aus der Bild-Adresse (…/sv/sv04/…), sonst aus dem Anfang der Set-Kennung.
export function serieVonSet(set) {
  const ausBild = /tcgdex\.net\/[a-z]+\/([^/]+)\//.exec(set.symbol || set.logo || '')?.[1];
  if (ausBild) return ausBild;
  if (POCKET.test(set.id)) return 'tcgp';
  const id = String(set.id).toLowerCase();
  // längste bekannte Kennung, mit der die Set-Kennung beginnt (swsh vor sm vor sv … „ex“ erst nach „ecard“)
  const treffer = SERIEN.map(([k]) => k).filter((k) => id.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  return treffer || 'weitere';
}
export const istPocket = (set) => serieVonSet(set) === 'tcgp';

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
