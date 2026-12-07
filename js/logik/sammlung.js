// Sammlung: reine Logik ohne Browser-Abhängigkeiten (in tests/ geprüft).
//
// Aufbau des Stands (Format 3):
//   karten:   { [id]: Karte }           – nur Karten mit mindestens einem Exemplar
//   entfernt: { [id]: Zeitstempel }     – wann eine Karte ganz entfernt wurde (für den Abgleich zwischen Geräten)
//   verlauf:  [{ datum, wert, schnitt?, karten }] – ein Eintrag pro Tag (wert: Trend, schnitt: Ø 30 Tage, seit 0.5.0)
// Karte: { id, name, nr, setId, setName, bild, selten, verfuegbar[], varianten{variante: anzahl},
//          merkmale[], etiketten?[], etikettenZeit?, preis, seit, geaendert, geraten? }
// geraten: Variante, die ein schnelles „+“ ohne Kenntnis der Karte angenommen hat (wird beim Nachladen bestätigt).
// merkmale: Angaben zu einzelnen Exemplaren (Zustand, Kauf …). Höchstens so viele je Variante wie Exemplare;
//           Exemplare ohne Eintrag gelten als „keine Angabe“.
// etiketten: eigene Schlagworte zur Karte (seit Format 3); das Feld gibt es nur, wenn die Karte welche hat.
// etikettenZeit: wann die Etiketten zuletzt vom Nutzer gesetzt wurden (auch auf „keine“). Sie haben eine eigene Zeit,
//           weil sie beim Abgleich unabhängig von den Mengen gelten: Eine ältere App-Version kennt beide Felder nicht
//           und wirft sie weg – ändert sie danach die Menge, gewinnt ihre Karte, aber die Etiketten bleiben, denn
//           „Zeit fehlt“ (0) schlägt nie eine echte Angabe. Ohne Zeit hat noch nie jemand Etiketten gesetzt.
//
// Formate: 1 = vor dem Geräte-Abgleich, 2 = geaendert/entfernt, 3 = Etiketten. Ältere Formate liest ergaenzen().
// Wer ein neues Feld einführt, zählt FORMAT hoch: Daran erkennen ältere App-Versionen, dass sie einen Stand nicht
// vollständig verstehen, und fassen ihn nicht an (istNeuer; im Konto verweigert der Server den Rückschritt).

export const FORMAT = 3;
export const VARIANTEN = ['normal', 'holo', 'reverse', 'firstEdition'];

export const VARIANTEN_NAMEN = {
  normal: 'Normal',
  holo: 'Holo',
  reverse: 'Reverse Holo',
  firstEdition: '1. Edition',
};

// Zustände nach der Cardmarket-Skala, von gut nach schlecht.
export const ZUSTAENDE = {
  MT: 'Mint',
  NM: 'Near Mint',
  EX: 'Excellent',
  GD: 'Good',
  LP: 'Light Played',
  PL: 'Played',
  PO: 'Poor',
};

export function leererStand() {
  return { version: FORMAT, karten: {}, entfernt: {}, verlauf: [] };
}

// Halbe Zeichenpaare (z. B. ein beim Kürzen zerschnittenes Emoji) und das Zeichen U+0000 nimmt die Datenbank des
// Kontos nicht an – ein einziger solcher Text würde den Abgleich des ganzen Geräts blockieren. Darum fliegen sie raus.
// (Ohne „Lookbehind“ geschrieben: Ältere iPhones kennen das nicht und würden die ganze Datei ablehnen.)
export const ohneHalbeZeichen = (t) => t.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]|\u0000/g, (z) => (z.length === 2 ? z : ''));
// Text in gültige Form: höchstens max Zeichen (ein dabei zerschnittenes Zeichenpaar entfällt ganz).
const text = (x, max = 200) => (x === undefined || x === null ? '' : ohneHalbeZeichen(ohneHalbeZeichen(String(x)).slice(0, max)));
const zeit = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.floor(Number(x)) : 0);
const istDatum = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

// Bringt ein einzelnes Merkmal in gültige Form; null, wenn es nichts aussagt.
export function merkmalPruefen(m) {
  if (!m || typeof m !== 'object' || !VARIANTEN.includes(m.v)) return null;
  const out = { v: m.v };
  if (typeof m.zustand === 'string' && Object.hasOwn(ZUSTAENDE, m.zustand)) out.zustand = m.zustand;
  const preis = Number(m.kaufpreis);
  if (m.kaufpreis !== undefined && m.kaufpreis !== null && m.kaufpreis !== '' && Number.isFinite(preis) && preis >= 0) {
    out.kaufpreis = Math.round(preis * 100) / 100;
  }
  if (istDatum(m.kaufdatum)) out.kaufdatum = m.kaufdatum;
  if (text(m.erwerb)) out.erwerb = text(m.erwerb, 40);
  if (text(m.aus)) out.aus = text(m.aus, 80);
  if (text(m.notiz)) out.notiz = text(m.notiz, 500);
  return Object.keys(out).length > 1 ? out : null;
}

// Etiketten: kurze eigene Schlagworte. Komma und Semikolon trennen Listen (Eingabefeld, Tabelle) und kommen deshalb
// in einem Etikett nicht vor.
export const ETIKETT_LAENGE = 30;
export const ETIKETTEN_JE_KARTE = 12;
const etikettSchluessel = (t) => t.toLowerCase();

// Ein Etikett in gültige Form; '' wenn nichts übrig bleibt.
export function etikettPruefen(x) {
  if (typeof x !== 'string' && typeof x !== 'number') return '';
  // Steuerzeichen, unsichtbare Zeichen und Zeichen, die die Schreibrichtung umkehren, fliegen raus. Bewusst eine
  // feste Liste statt Unicode-Klassen: Jedes Gerät muss dasselbe Ergebnis liefern, sonst gleicht der Abgleich nie aus.
  const t = ohneHalbeZeichen(String(x).normalize('NFC')
    .replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF,;]/g, ' '))
    .replace(/\s+/gu, ' ').trim();
  return [...t].slice(0, ETIKETT_LAENGE).join('').trim();
}

// Eine Liste von Etiketten in gültige Form: jedes geprüft, keines doppelt (Groß-/Kleinschreibung egal, die erste
// Schreibweise bleibt), höchstens ETIKETTEN_JE_KARTE.
export function etikettenPruefen(liste) {
  if (!Array.isArray(liste)) return [];
  const aus = [];
  const gesehen = new Set();
  for (const x of liste) {
    const t = etikettPruefen(x);
    if (!t || gesehen.has(etikettSchluessel(t))) continue;
    gesehen.add(etikettSchluessel(t));
    aus.push(t);
    if (aus.length >= ETIKETTEN_JE_KARTE) break;
  }
  return aus;
}

// Kürzt die Merkmale so, dass es je Variante nie mehr gibt als Exemplare.
function merkmaleKuerzen(karte) {
  if (!karte.merkmale?.length) {
    karte.merkmale = [];
    return;
  }
  const frei = { ...karte.varianten };
  karte.merkmale = karte.merkmale.filter((m) => {
    if (!(frei[m.v] > 0)) return false;
    frei[m.v] -= 1;
    return true;
  });
}

// Bilder kommen nur von TCGdex. Eine Adresse aus einer fremden Sicherungsdatei würde sonst geladen und auf dem
// Gerät abgelegt (Bildlager).
const BILD_HERKUNFT = 'https://assets.tcgdex.net/';
function bildAdresse(x) {
  const t = text(x, 300);
  return t.startsWith(BILD_HERKUNFT) && !/[\s"'<>]/.test(t) ? t : null;
}

// Preis-Objekt in gültige Form: Zahlenfelder nur als positive Zahl (sonst stünde „NaN €“ im Gesamtwert).
const PREIS_ZAHLEN = ['trend', 'schnitt30', 'schnitt7', 'ab', 'trendFolie', 'schnitt30Folie'];
// Übernommen werden nur die bekannten Felder – eine fremde Sicherungsdatei könnte hier sonst beliebig viel Ballast
// unterbringen, der Gerätespeicher und Konto füllt.
function preisPruefen(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const aus = {};
  for (const f of PREIS_ZAHLEN) {
    if (!Object.hasOwn(p, f)) continue;
    const n = Number(p[f]);
    aus[f] = p[f] !== null && p[f] !== '' && typeof p[f] !== 'boolean' && Number.isFinite(n) && n > 0 ? n : null;
  }
  if (!PREIS_ZAHLEN.some((f) => aus[f])) return null;
  // produkt: Nummer des Artikels bei Cardmarket · stand: wann der Preis dort zuletzt erneuert wurde · quelle: 'import'
  if (Object.hasOwn(p, 'produkt')) aus.produkt = (typeof p.produkt === 'number' && Number.isFinite(p.produkt)) || typeof p.produkt === 'string' ? (typeof p.produkt === 'string' ? text(p.produkt, 40) || null : p.produkt) : null;
  if (Object.hasOwn(p, 'stand')) aus.stand = typeof p.stand === 'string' ? text(p.stand, 40) || null : null;
  if (p.quelle === 'import') aus.quelle = 'import';
  return aus;
}

// Karten-Kennungen sind Schlüssel in stand.karten. Abgelehnt wird nur, was dort Schaden anrichten würde: Namen, die
// jedes Objekt schon mitbringt („constructor“, „__proto__“ – eine solche „Karte“ würde beim Nachschlagen für
// vorhanden gehalten), und überlange Texte. Echte Kennungen („sv03.5-006“, „ex10-?“) sind kurz und nie so benannt;
// ein strengeres Muster könnte dagegen echte Karten aus einem gespeicherten Stand werfen.
export const ID_LAENGE = 80;
export const gueltigeId = (id) => typeof id === 'string' && id.length > 0 && id.length <= ID_LAENGE && !(id in Object.prototype);

// Macht aus beliebigen gespeicherten/importierten Daten einen gültigen Stand (auch aus älteren Formaten).
export function ergaenzen(roh) {
  const stand = leererStand();
  if (!roh || typeof roh !== 'object') return stand;
  const karten = roh.karten && typeof roh.karten === 'object' && !Array.isArray(roh.karten) ? roh.karten : {};
  for (const [id, k] of Object.entries(karten)) {
    if (!k || typeof k !== 'object' || !gueltigeId(id)) continue;
    const varianten = {};
    for (const v of VARIANTEN) {
      const n = Math.min(999, Math.floor(Number(k.varianten?.[v]) || 0));
      if (n > 0) varianten[v] = n;
    }
    if (Object.keys(varianten).length === 0) continue;
    const seit = zeit(k.seit);
    const karte = {
      id,
      name: text(k.name) || id,
      nr: text(k.nr, 20),
      setId: text(k.setId, 40) || setIdAusKartenId(id),
      setName: text(k.setName),
      bild: bildAdresse(k.bild),
      selten: text(k.selten, 60),
      verfuegbar: Array.isArray(k.verfuegbar) ? k.verfuegbar.filter((v) => VARIANTEN.includes(v)) : [],
      varianten,
      merkmale: Array.isArray(k.merkmale) ? k.merkmale.map(merkmalPruefen).filter(Boolean) : [],
      preis: preisPruefen(k.preis),
      seit,
      geaendert: zeit(k.geaendert) || seit,
    };
    if (VARIANTEN.includes(k.geraten) && varianten[k.geraten]) karte.geraten = k.geraten;
    const etiketten = etikettenPruefen(k.etiketten);
    if (etiketten.length) karte.etiketten = etiketten;
    // Etiketten ohne Zeit (von Hand bearbeitete Sicherung): Sie gelten ab der letzten Änderung der Karte.
    const etikettenZeit = zeit(k.etikettenZeit) || (etiketten.length ? karte.geaendert : 0);
    if (etikettenZeit) karte.etikettenZeit = etikettenZeit;
    merkmaleKuerzen(karte);
    stand.karten[id] = karte;
  }
  if (roh.entfernt && typeof roh.entfernt === 'object' && !Array.isArray(roh.entfernt)) {
    for (const [id, t] of Object.entries(roh.entfernt)) {
      if (gueltigeId(id) && zeit(t) && !stand.karten[id]) stand.entfernt[id] = zeit(t);
    }
  }
  if (Array.isArray(roh.verlauf)) {
    const jeTag = new Map();
    for (const e of roh.verlauf) {
      if (!e || !istDatum(e.datum) || !Number.isFinite(Number(e.wert))) continue;
      const eintrag = { datum: e.datum, wert: Number(e.wert), karten: Math.max(0, Math.floor(Number(e.karten) || 0)) };
      // schnitt: Wert nach 30-Tage-Schnitt (seit 0.5.0; ältere Einträge haben ihn nicht)
      if (e.schnitt !== undefined && e.schnitt !== null && Number.isFinite(Number(e.schnitt))) eintrag.schnitt = Number(e.schnitt);
      jeTag.set(e.datum, eintrag);
    }
    stand.verlauf = [...jeTag.values()].sort((a, b) => a.datum.localeCompare(b.datum));
  }
  if (zeit(roh.preiseStand)) stand.preiseStand = zeit(roh.preiseStand);
  return stand;
}

// Stammt der Stand aus einer neueren App-Version, als diese hier versteht? Dann darf er weder eingelesen noch
// überschrieben werden: ergaenzen() würde Felder wegwerfen, die diese Version nicht kennt.
export function istNeuer(roh) {
  const v = Number(roh && typeof roh === 'object' ? roh.version : 0);
  return Number.isFinite(v) && v > FORMAT;
}

// Kennt der (rohe, noch nicht ergänzte) Stand schon Etiketten? Sicherungen und frühere Stände von vor 0.9.0
// (Format 2 und älter) sagen über Etiketten nichts aus – siehe ohneEtiketten bei ersetzeStand.
export const kenntEtiketten = (roh) => Number(roh && typeof roh === 'object' ? roh.version : 0) >= 3;

export function setIdAusKartenId(id) {
  const i = String(id).lastIndexOf('-');
  return i > 0 ? String(id).slice(0, i) : '';
}

export function anzahl(karte) {
  if (!karte) return 0;
  return VARIANTEN.reduce((s, v) => s + (karte.varianten[v] || 0), 0);
}

// Welche Variante ein schnelles „+“ hinzufügt.
export function standardVariante(verfuegbar) {
  for (const v of VARIANTEN) {
    if (verfuegbar?.includes(v)) return v;
  }
  return 'normal';
}

// Varianten, die im Kartenblatt angeboten werden: was es von der Karte gibt plus alles, was man schon hat.
// Ist (noch) nicht bekannt, was es gibt (Kartendatenbank nicht erreichbar, Karte per schnellem „+“ oder aus einem
// Import eingetragen und noch nicht nachgeladen), werden Normal, Holo und Reverse angeboten – sonst ließe sich
// eine Holo-Karte nur als „Normal“ eintragen.
const UNBEKANNT = ['normal', 'holo', 'reverse'];
// Sets, für die die Kartendatenbank eine Zeit lang jede Karte als „nur Normal“ führte (siehe aktualisiereKarte).
const VERALTET_NUR_NORMAL = new Set(['me06']);
export function angeboteneVarianten(verfuegbar, karte) {
  const bekannt = Array.isArray(verfuegbar) && verfuegbar.length ? verfuegbar : UNBEKANNT;
  return VARIANTEN.filter((v) => bekannt.includes(v) || karte?.varianten[v] > 0);
}

// Die übrigen Varianten: laut Kartendatenbank gibt es sie nicht. Deren Angaben sind aber nicht vollständig
// (z. B. DLR 001 gibt es laut TCGdex nur als Normal und Reverse, Lukas hat sie auch als Holo). Darum lassen sie
// sich auf Wunsch trotzdem eintragen („Andere Ausführung“).
// Ausnahme Delta-Herrschaft: Kennen Kartendatenbank und Datenarchiv kein Normal, gibt es keins (siehe
// aktualisiereKarte, das ein solches Normal umbucht). Es anzubieten hieße, die Eingabe später still zu ändern.
export function weitereVarianten(verfuegbar, karte, setId = karte?.setId) {
  const angeboten = angeboteneVarianten(verfuegbar, karte);
  const ohneNormal = VERALTET_NUR_NORMAL.has(setId) && Array.isArray(verfuegbar) && verfuegbar.length > 0 && !verfuegbar.includes('normal');
  return VARIANTEN.filter((v) => !angeboten.includes(v) && !(ohneNormal && v === 'normal'));
}

function neueKarte(info, jetzt) {
  return {
    id: info.id,
    name: info.name || info.id,
    nr: info.nr || '',
    setId: info.setId || setIdAusKartenId(info.id),
    setName: info.setName || '',
    bild: info.bild || null,
    selten: info.selten || '',
    verfuegbar: info.verfuegbar || [],
    varianten: {},
    merkmale: [],
    preis: info.preis || null,
    seit: jetzt,
    geaendert: jetzt,
  };
}

// Zeitstempel für eine neue Handlung an einer Karte: nie kleiner als das, was zu dieser Karte schon bekannt ist.
// Geht die Uhr eines Geräts vor, hätte sonst eine spätere Änderung auf einem anderen Gerät den kleineren Stempel
// und würde beim Abgleich gegen die ältere verlieren. Auch die Zeit der Etiketten zählt: Ein Entfernen muss jünger
// sein als die letzte Handlung an der Karte, egal welche.
export function stempel(stand, id, jetzt) {
  return Math.max(jetzt, (stand.karten[id]?.geaendert || 0) + 1, (stand.karten[id]?.etikettenZeit || 0) + 1, (stand.entfernt[id] || 0) + 1);
}

// Setzt die Anzahl einer Variante. info: {id, name, nr, setId, setName, bild, selten, verfuegbar, preis}
export function setzeAnzahl(stand, info, variante, n, jetzt = Date.now()) {
  if (!VARIANTEN.includes(variante)) throw new Error('Unbekannte Variante: ' + variante);
  if (!gueltigeId(info?.id)) throw new Error('Karte ohne gültige Kennung');
  n = Math.max(0, Math.min(999, Math.floor(Number(n) || 0)));
  let karte = stand.karten[info.id];
  if (!karte && n === 0) return stand;
  if (karte && (karte.varianten[variante] || 0) === n) return stand;
  const zeit = stempel(stand, info.id, jetzt);
  if (!karte) {
    karte = stand.karten[info.id] = neueKarte(info, jetzt);
    // Die Karte war schon einmal da und wurde entfernt: Sie beginnt ohne Etiketten, und das gilt seit dem Entfernen –
    // sonst hängte der Abgleich ihr die alten wieder an, solange ein anderes Gerät die frühere Karte noch kennt.
    if (stand.entfernt[info.id]) karte.etikettenZeit = stand.entfernt[info.id];
    delete stand.entfernt[info.id];
  }
  if (n === 0) delete karte.varianten[variante];
  else karte.varianten[variante] = n;
  karte.geaendert = zeit;
  merkmaleKuerzen(karte);
  if (anzahl(karte) === 0) {
    delete stand.karten[info.id];
    stand.entfernt[info.id] = zeit;
  }
  return stand;
}

// Erinnerung an eine Sicherungsdatei: nur, wenn die Sammlung allein auf diesem Gerät liegt (nicht angemeldet), nicht
// leer ist und seit 30 Tagen keine Sicherungsdatei gespeichert wurde. Gezählt wird ab dem Tag, an dem dieses Gerät die
// Sammlung zum ersten Mal ohne Sicherung gesehen hat (beginn) – nicht ab dem Kaufdatum importierter Karten.
// Nach „Später“ (erinnert) ist eine Woche Ruhe. Zeiten in der Zukunft (verstellte Uhr) zählen nicht als Aufschub.
export const ERINNERUNG_TAGE = 30;
export const ERINNERUNG_PAUSE_TAGE = 7;
const TAG = 86400000;
export function sicherungFaellig({ stueck = 0, angemeldet = false, gesichert = 0, beginn = 0, erinnert = 0, jetzt = Date.now() } = {}) {
  if (angemeldet || !(stueck > 0)) return false;
  const frueher = (t) => (Number.isFinite(t) && t > 0 && t <= jetzt ? t : 0);
  const seit = Math.max(frueher(gesichert), frueher(beginn));
  if (!seit || jetzt - seit < ERINNERUNG_TAGE * TAG) return false;
  return !frueher(erinnert) || jetzt - frueher(erinnert) >= ERINNERUNG_PAUSE_TAGE * TAG;
}

// „Rückgängig“ nach einem „−“ oder dem Entfernen einer Angabe: stellt die Karte so wieder her, wie sie im
// Schnappschuss (einer Kopie von stand.karten[id] von vor dem Schritt) war – Mengen, Angaben zu einzelnen Exemplaren
// und, falls die Karte ganz entfernt war, auch ihre Etiketten. Das ist eine neue Handlung von jetzt (frische Stempel),
// damit sie sich beim Abgleich gegen das Entfernen durchsetzt. Rückgabe: true, wenn sich etwas geändert hat.
export function karteWiederherstellen(stand, schnappschuss, jetzt = Date.now()) {
  const id = schnappschuss?.id;
  if (!gueltigeId(id)) return false;
  const geprueft = ergaenzen({ karten: { [id]: schnappschuss } }).karten;
  if (!Object.hasOwn(geprueft, id)) return false;
  const alt = geprueft[id];
  const zeit = stempel(stand, id, jetzt);
  const jetzige = stand.karten[id];
  if (jetzige) {
    // Die Karte gibt es noch (ein Exemplar weniger, eine Angabe entfernt): nur Mengen und Angaben zurücksetzen.
    if (JSON.stringify([jetzige.varianten, jetzige.merkmale]) === JSON.stringify([alt.varianten, alt.merkmale])) return false;
    jetzige.varianten = alt.varianten;
    jetzige.merkmale = alt.merkmale;
    if (jetzige.geraten && !jetzige.varianten[jetzige.geraten]) delete jetzige.geraten;
    jetzige.geaendert = zeit;
    return true;
  }
  // Die Karte war ganz weg: mit allem zurück. Etiketten gelten wieder ab jetzt.
  stand.karten[id] = { ...alt, geaendert: zeit };
  if (alt.etiketten?.length || alt.etikettenZeit || stand.entfernt[id]) stand.karten[id].etikettenZeit = zeit;
  delete stand.entfernt[id];
  return true;
}

// Angaben zu einem einzelnen Exemplar setzen, ändern oder entfernen.
//   index: Stelle in karte.merkmale, oder null für eine neue Angabe.   daten: { v, zustand, kaufpreis, kaufdatum, erwerb, aus, notiz } oder null (entfernen)
// Es kann je Variante höchstens so viele Angaben geben wie Exemplare. Rückgabe: true, wenn sich etwas geändert hat.
export function merkmalSetzen(stand, id, index, daten, jetzt = Date.now()) {
  const karte = stand.karten[id];
  if (!karte) return false;
  const liste = karte.merkmale;
  const vorher = JSON.stringify(liste);
  if (daten === null) {
    if (index === null || !liste[index]) return false;
    liste.splice(index, 1);
  } else {
    const neu = merkmalPruefen(daten);
    if (index !== null && !liste[index]) return false;
    if (!neu) {
      // sagt nichts mehr aus: wie entfernen
      if (index === null) return false;
      liste.splice(index, 1);
    } else {
      const belegt = liste.filter((m, i) => m.v === neu.v && i !== index).length;
      if (belegt >= (karte.varianten[neu.v] || 0)) return false; // mehr Angaben als Exemplare dieser Variante
      if (index === null) liste.push(neu);
      else liste[index] = neu;
    }
  }
  if (JSON.stringify(liste) === vorher) return false;
  karte.geaendert = stempel(stand, id, jetzt);
  return true;
}

// Etiketten einer Karte setzen (die ganze Liste). Rückgabe: true, wenn sich etwas geändert hat.
export function etikettenSetzen(stand, id, liste, jetzt = Date.now()) {
  const karte = stand.karten[id];
  if (!karte) return false;
  const neu = etikettenPruefen(liste);
  if (JSON.stringify(neu) === JSON.stringify(karte.etiketten || [])) return false;
  if (neu.length) karte.etiketten = neu;
  else delete karte.etiketten;
  // Nur die Zeit der Etiketten rückt vor, nicht „geaendert“: Sonst überstimmte ein neues Etikett beim Abgleich eine
  // Mengenänderung, die ein anderes Gerät kurz vorher gemacht und noch nicht abgeglichen hat.
  karte.etikettenZeit = stempel(stand, id, jetzt);
  return true;
}

// Alle Etiketten der Sammlung mit der Zahl der Karten, die sie tragen: [{ name, karten }], häufigste zuerst.
// Verschiedene Schreibweisen („tausch“, „Tausch“) zählen zusammen; es gilt die häufigste, bei Gleichstand die
// alphabetisch erste.
export function alleEtiketten(stand) {
  const gruppen = new Map();
  for (const k of Object.values(stand?.karten || {})) {
    for (const t of k.etiketten || []) {
      const g = gruppen.get(etikettSchluessel(t)) || new Map();
      g.set(t, (g.get(t) || 0) + 1);
      gruppen.set(etikettSchluessel(t), g);
    }
  }
  return [...gruppen.values()]
    .map((g) => {
      const formen = [...g.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      return { name: formen[0][0], karten: formen.reduce((s, [, n]) => s + n, 0) };
    })
    .sort((a, b) => b.karten - a.karten || a.name.localeCompare(b.name, 'de'));
}

// Ein Etikett zu einer Karte hinzufügen. Gibt es das Etikett in der Sammlung schon in anderer Schreibweise, gilt die
// vorhandene (sonst entstünden „Tausch“ und „tausch“ nebeneinander).
// Rückgabe: 'ok' | 'leer' | 'vorhanden' | 'voll' | 'fehlt' (Karte nicht in der Sammlung)
export function etikettHinzu(stand, id, name, jetzt = Date.now()) {
  const karte = stand.karten[id];
  if (!karte) return 'fehlt';
  const t = etikettPruefen(name);
  if (!t) return 'leer';
  const bisher = karte.etiketten || [];
  if (bisher.some((e) => etikettSchluessel(e) === etikettSchluessel(t))) return 'vorhanden';
  if (bisher.length >= ETIKETTEN_JE_KARTE) return 'voll';
  const bekannt = alleEtiketten(stand).find((e) => etikettSchluessel(e.name) === etikettSchluessel(t));
  return etikettenSetzen(stand, id, [...bisher, bekannt ? bekannt.name : t], jetzt) ? 'ok' : 'vorhanden';
}

// Ein Etikett von einer Karte nehmen. Rückgabe: true, wenn es dort stand.
export function etikettWeg(stand, id, name, jetzt = Date.now()) {
  const karte = stand.karten[id];
  if (!karte) return false;
  const s = etikettSchluessel(etikettPruefen(name));
  return etikettenSetzen(stand, id, (karte.etiketten || []).filter((e) => etikettSchluessel(e) !== s), jetzt);
}

// Vorschläge fürs Eingabefeld: Etiketten der Sammlung, die die Karte noch nicht hat; mit „getippt“ nur passende
// (Anfang zuerst, dann „enthält“). Höchstens „hoechstens“ Stück.
export function etikettVorschlaege(stand, id, getippt = '', hoechstens = 8) {
  const hat = new Set((stand.karten[id]?.etiketten || []).map(etikettSchluessel));
  const g = etikettSchluessel(etikettPruefen(getippt));
  const frei = alleEtiketten(stand).filter((e) => !hat.has(etikettSchluessel(e.name)));
  const passend = g
    ? [...frei.filter((e) => etikettSchluessel(e.name).startsWith(g)), ...frei.filter((e) => !etikettSchluessel(e.name).startsWith(g) && etikettSchluessel(e.name).includes(g))]
    : frei;
  return passend.slice(0, hoechstens).map((e) => e.name);
}

// Varianten, für die noch eine Angabe frei ist (mehr Exemplare als Angaben).
export function freieVarianten(karte) {
  return VARIANTEN.filter((v) => (karte.varianten[v] || 0) > karte.merkmale.filter((m) => m.v === v).length);
}

// Ergänzt Stammdaten/Preis einer vorhandenen Karte (z. B. nach dem Nachladen).
// Leere Angaben überschreiben nichts; ein fehlender Preis löscht keinen vorhandenen.
// Zählt nicht als Änderung der Sammlung (geaendert bleibt) – außer es wird umgebucht (siehe unten): Das ist eine echte
// Korrektur der Sammlung und muss beim Geräte-Abgleich gewinnen.
export function aktualisiereKarte(stand, id, info, preis, jetzt = Date.now()) {
  const karte = stand.karten[id];
  if (!karte) return stand;
  if (info) {
    for (const feld of ['name', 'nr', 'setId', 'setName', 'bild', 'selten']) {
      if (info[feld] !== undefined && info[feld] !== null && info[feld] !== '') karte[feld] = info[feld];
    }
    const neu = Array.isArray(info.verfuegbar) ? info.verfuegbar.filter((v) => VARIANTEN.includes(v)) : [];
    if (neu.length) {
      karte.verfuegbar = neu;
      // Umbuchen auf die richtige Ausführung, wenn es die eingetragene von dieser Karte gar nicht gibt:
      // 1. Beim schnellen „+“ war die Variante nur geraten (z. B. Karte existiert nur als Holo).
      // 2. Delta-Herrschaft: TCGdex meldete das Set bis 15.11.2026 als „nur Normal“, auch die Holo-Karten; Arca hat
      //    dieselben Angaben. Was damals eingetragen oder übernommen wurde, steht bei „Normal“. Kennen jetzt weder die
      //    Kartendatenbank noch das Datenarchiv (beides steckt in info.verfuegbar) Normal, wird umgebucht. Bewusst nur
      //    für dieses Set: Woanders gab es den Fehler nicht, ein Normal dort ist gewollt (oder unbekannt), und eine
      //    lückenhafte Antwort der Kartendatenbank soll keine Sammlung verändern.
      const falsch = new Set();
      if (karte.geraten && !neu.includes(karte.geraten)) falsch.add(karte.geraten);
      if (VERALTET_NUR_NORMAL.has(karte.setId) && !neu.includes('normal')) falsch.add('normal');
      const richtig = standardVariante(neu);
      let umgebucht = false;
      for (const v of falsch) {
        if (v === richtig || !karte.varianten[v]) continue;
        const summe = (karte.varianten[richtig] || 0) + karte.varianten[v];
        if (summe > 999) continue; // lieber nicht umbuchen als Exemplare verlieren
        karte.varianten[richtig] = summe;
        delete karte.varianten[v];
        for (const m of karte.merkmale) if (m.v === v) m.v = richtig;
        umgebucht = true;
      }
      if (umgebucht) {
        merkmaleKuerzen(karte);
        karte.geaendert = stempel(stand, id, jetzt);
      }
      delete karte.geraten;
    }
  }
  if (preis) karte.preis = preis;
  return stand;
}

// Führt importierte Karten in den Stand ein. modus: 'ersetzen' (Sammlung wird ersetzt) oder 'hinzu' (Mengen addieren).
// Etiketten kennt ein Import nicht. Beim Ersetzen behalten Karten, die bleiben, ihre Etiketten: Sie sind eine eigene
// Angabe des Nutzers zur Karte und hängen nicht an den Mengen aus der anderen App.
export function einfuegen(stand, karten, modus, jetzt = Date.now()) {
  // Stempel vorab bestimmen, solange die bisherigen Zeiten noch bekannt sind.
  const zeiten = {};
  for (const id of new Set([...Object.keys(stand.karten), ...Object.keys(karten)])) zeiten[id] = stempel(stand, id, jetzt);
  const bisher = stand.karten;
  if (modus === 'ersetzen') {
    for (const id of Object.keys(stand.karten)) {
      if (!karten[id]) stand.entfernt[id] = zeiten[id];
    }
    stand.karten = {};
  }
  for (const [id, neu] of Object.entries(karten)) {
    const vorhanden = stand.karten[id];
    if (!vorhanden) {
      stand.karten[id] = { ...neueKarte(neu, neu.seit || jetzt), varianten: { ...neu.varianten }, merkmale: [...(neu.merkmale || [])], geaendert: zeiten[id] };
      if (bisher[id]?.etiketten?.length) stand.karten[id].etiketten = [...bisher[id].etiketten];
      if (bisher[id]?.etikettenZeit) stand.karten[id].etikettenZeit = bisher[id].etikettenZeit;
      else if (stand.entfernt[id]) stand.karten[id].etikettenZeit = stand.entfernt[id]; // früher entfernt: beginnt ohne Etiketten (siehe setzeAnzahl)
      delete stand.entfernt[id];
      continue;
    }
    for (const v of VARIANTEN) {
      if (neu.varianten[v]) vorhanden.varianten[v] = Math.min(999, (vorhanden.varianten[v] || 0) + neu.varianten[v]);
    }
    vorhanden.merkmale = [...vorhanden.merkmale, ...(neu.merkmale || [])];
    merkmaleKuerzen(vorhanden);
    if (neu.seit && (!vorhanden.seit || neu.seit < vorhanden.seit)) vorhanden.seit = neu.seit;
    if (!vorhanden.preis && neu.preis) vorhanden.preis = neu.preis;
    vorhanden.geaendert = zeiten[id];
  }
  return stand;
}

// Ersetzt die ganze Sammlung durch „neu“ (Sicherung eingespielt, früherer Stand zurückgeholt, gelöscht).
// Das ist eine bewusste Handlung von jetzt: Jede Karte bekommt einen frischen Stempel, und was es bisher gab und
// in „neu“ fehlt, gilt als entfernt – so setzt sich der Schritt beim Abgleich auch auf anderen Geräten durch.
// ohneEtiketten: „neu“ stammt aus einer App-Version, die noch keine Etiketten kannte (Sicherung oder früherer Stand
// von vor 0.9.0). Dann sagt es über Etiketten nichts aus, und Karten, die bleiben, behalten ihre (wie beim Import).
export function ersetzeStand(alt, neuRoh, jetzt = Date.now(), { ohneEtiketten = false } = {}) {
  const neu = ergaenzen(neuRoh);
  const kennt = { karten: { ...alt.karten, ...neu.karten }, entfernt: { ...neu.entfernt, ...alt.entfernt } };
  const zeit = (id) => Math.max(stempel(alt, id, jetzt), stempel(kennt, id, jetzt), (neu.karten[id]?.geaendert || 0) + 1, (neu.entfernt[id] || 0) + 1);
  for (const [id, k] of Object.entries(neu.karten)) {
    k.geaendert = zeit(id);
    if (ohneEtiketten) {
      const bisher = alt.karten[id];
      delete k.etiketten;
      delete k.etikettenZeit;
      if (bisher?.etiketten?.length) k.etiketten = [...bisher.etiketten];
      if (bisher?.etikettenZeit) k.etikettenZeit = bisher.etikettenZeit;
      else if (!bisher && alt.entfernt[id]) k.etikettenZeit = alt.entfernt[id]; // früher entfernt: beginnt ohne Etiketten (siehe setzeAnzahl)
      continue;
    }
    // Auch die Etiketten gelten ab jetzt so, wie sie in „neu“ stehen – auch „keine“. Die Zeit braucht es aber nur,
    // wenn irgendwo Etiketten im Spiel sind oder waren (sonst trüge jede Karte ein Feld ohne Aussage).
    if (k.etiketten?.length || k.etikettenZeit || alt.karten[id]?.etikettenZeit) k.etikettenZeit = Math.max(k.geaendert, (alt.karten[id]?.etikettenZeit || 0) + 1);
  }
  neu.entfernt = {};
  for (const id of new Set([...Object.keys(alt.karten), ...Object.keys(alt.entfernt)])) {
    if (!neu.karten[id]) neu.entfernt[id] = alt.karten[id] ? zeit(id) : alt.entfernt[id];
  }
  return neu;
}

// Der Inhalt einer Sammlung ohne Zeitstempel: Welche Karten, wie viele, mit welchen Angaben und Etiketten.
// Zum Vergleichen, ob ein aufgehobener Stand dasselbe enthält wie die jetzige Sammlung.
export function inhalt(stand) {
  return JSON.stringify(Object.keys(stand.karten).sort().map((id) => {
    const k = stand.karten[id];
    return [id, VARIANTEN.map((v) => k.varianten[v] || 0), k.merkmale || [], k.etiketten || []];
  }));
}

export function kennzahlen(stand) {
  let stueck = 0;
  let verschiedene = 0;
  for (const k of Object.values(stand.karten)) {
    verschiedene += 1;
    stueck += anzahl(k);
  }
  return { stueck, verschiedene };
}

// Karten, deren Stammdaten noch nie aus der Kartendatenbank bestätigt wurden (z. B. offline eingetragen).
// Delta-Herrschaft-Karten, die bei „Normal“ stehen, obwohl es sie laut mitgelieferter Tabelle nicht als Normal gibt
// (Altlast aus der Zeit, als TCGdex das Set als „nur Normal“ führte). Sie werden schon beim Start nachgeladen, damit
// aktualisiereKarte sie umbucht – nicht erst beim Öffnen oder beim nächsten Preisabruf. tabelle(id): Ausführungen
// laut Tabelle oder undefined. Kennt die Tabelle die Karte nicht, wird nichts vermutet.
export function veralteteNormale(stand, tabelle) {
  return Object.values(stand.karten)
    .filter((k) => VERALTET_NUR_NORMAL.has(k.setId) && k.varianten.normal > 0)
    .filter((k) => {
      const laut = tabelle(k.id);
      if (!Array.isArray(laut) || !laut.length || laut.includes('normal')) return false;
      // Schon nach der Tabelle nachgeladen (verfuegbar enthält alles aus der Tabelle) und die Kartendatenbank kennt
      // trotzdem Normal: Dann gibt es die Karte wohl als Normal – nicht bei jedem Start erneut fragen.
      return !(k.verfuegbar.includes('normal') && laut.every((v) => k.verfuegbar.includes(v)));
    })
    .map((k) => k.id);
}

export function unvollstaendige(stand) {
  return Object.values(stand.karten).filter((k) => !k.verfuegbar.length).map((k) => k.id);
}

// Anzahl verschiedener Karten je Set: { setId: n }
export function fortschrittJeSet(stand) {
  const out = {};
  for (const k of Object.values(stand.karten)) out[k.setId] = (out[k.setId] || 0) + 1;
  return out;
}
