// Wertentwicklung: Preisgedächtnis je Karte, Gewinner und Verlierer, Einsatz und Gewinn, Diagramm-Hilfen.
// Reine Logik ohne Browser (in tests/ geprüft).
//
// Preisgedächtnis: je Karte eine Liste von Punkten [tag, trend, trendFolie, schnitt30, schnitt30Folie].
//   tag: Tage seit 1.1.1970 (Kalendertag, keine Uhrzeit)   Preise: in Cent, 0 = unbekannt
// Gleichbleibende Preise werden nicht täglich wiederholt: Eine Strecke gleicher Preise besteht nur aus ihrem ersten
// und letzten Tag. Älter als 90 Tage bleibt je Woche ein Punkt, älter als zwei Jahre wird vergessen.
// So bleibt das Gedächtnis auch bei tausend Karten klein.
import { anzahl } from './sammlung.js';
import { stueckpreis, kartenwert, runden, verlaufsWert, datumHeute } from './preise.js';

const TAG_MS = 24 * 60 * 60 * 1000;
export const TAEGLICH = 90;
export const HOECHSTENS = 730;

export function tagNr(datum) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(datum));
  if (!m) return null;
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / TAG_MS);
}

export function tagDatum(nr) {
  return new Date(nr * TAG_MS).toISOString().slice(0, 10);
}

const cent = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x * 100) : 0);
const euroAus = (c) => (c > 0 ? c / 100 : null);

// Die vier Werte eines Preises, die das Gedächtnis aufhebt; null, wenn es nichts aufzuheben gibt
// (kein Preis oder nur ein Wert aus einer anderen App).
export function werteAusPreis(preis) {
  if (!preis || typeof preis !== 'object' || preis.quelle === 'import') return null;
  const w = [cent(preis.trend), cent(preis.trendFolie), cent(preis.schnitt30), cent(preis.schnitt30Folie)];
  return w.some((x) => x > 0) ? w : null;
}

export function preisAusPunkt(p) {
  return { trend: euroAus(p[1]), trendFolie: euroAus(p[2]), schnitt30: euroAus(p[3]), schnitt30Folie: euroAus(p[4]) };
}

const gleich = (p, w) => p[1] === w[0] && p[2] === w[1] && p[3] === w[2] && p[4] === w[3];
export const gleicheWerte = gleich;

// Ist das eine gültige Punktliste? Unbrauchbares (aus einem beschädigten Speicher) wird verworfen.
export function punktePruefen(roh) {
  if (!Array.isArray(roh)) return [];
  const aus = roh.filter((p) => Array.isArray(p) && p.length === 5 && p.every((x) => Number.isInteger(x) && x >= 0) && p.slice(1).some((x) => x > 0));
  aus.sort((a, b) => a[0] - b[0]);
  return aus.filter((p, i) => i === 0 || p[0] !== aus[i - 1][0]);
}

// Trägt die Preise eines Tages ein. Gibt eine neue Liste zurück (die alte bleibt unverändert).
// Ein Tag, der vor dem letzten Punkt liegt (Uhr zurückgestellt), ändert nichts.
export function punktEintragen(punkte, tag, werte) {
  if (!werte || !Number.isInteger(tag)) return punkte;
  const liste = punkte.map((p) => [...p]);
  const letzter = liste[liste.length - 1];
  if (letzter && tag < letzter[0]) return punkte;
  if (letzter && letzter[0] === tag) {
    liste[liste.length - 1] = [tag, ...werte];
    // Wird der heutige Punkt dadurch gleich dem davor, sind die beiden eine Strecke.
    const davor = liste[liste.length - 2];
    const vorDavor = liste[liste.length - 3];
    if (davor && vorDavor && gleich(davor, werte) && gleich(vorDavor, werte)) liste.splice(liste.length - 2, 1);
  } else if (letzter && gleich(letzter, werte) && liste.length >= 2 && gleich(liste[liste.length - 2], werte)) {
    letzter[0] = tag; // Strecke gleicher Preise verlängern
  } else {
    liste.push([tag, ...werte]);
  }
  return ausduennen(liste, tag);
}

// Älter als 90 Tage: je Kalenderwoche nur der letzte Punkt. Älter als zwei Jahre: weg.
export function ausduennen(punkte, heute) {
  const grenze = heute - TAEGLICH;
  const aus = [];
  for (let i = 0; i < punkte.length; i++) {
    const p = punkte[i];
    if (p[0] < heute - HOECHSTENS) continue;
    if (p[0] < grenze) {
      const naechster = punkte[i + 1];
      if (naechster && naechster[0] < grenze && Math.floor(naechster[0] / 7) === Math.floor(p[0] / 7)) continue;
    }
    aus.push(p);
  }
  return aus.length === punkte.length ? punkte : aus;
}

// Der Punkt, der an einem Tag galt (letzter Punkt an oder vor dem Tag), sonst null.
export function punktAm(punkte, tag) {
  let treffer = null;
  for (const p of punkte) {
    if (p[0] > tag) break;
    treffer = p;
  }
  return treffer;
}

// Wert der eigenen Exemplare einer Karte mit den Preisen eines Punkts (Anzahl wie heute).
const wertMit = (karte, punkt, basis) => kartenwert({ varianten: karte.varianten, preis: preisAusPunkt(punkt) }, basis);

// Wertänderung je Karte. zeitraum: 'abruf' (letzter gegen vorletzten Preisabruf) oder eine Zahl von Tagen.
// gedaechtnis: Map oder Objekt { id: punkte }. Rückgabe: [{ id, karte, vorher, jetzt, differenz, prozent, seit }]
// Karten ohne Vergleichswert fehlen; Änderungen unter einem Cent zählen nicht.
export function veraenderungen(stand, gedaechtnis, { zeitraum = 'abruf', heute, basis = 'trend' } = {}) {
  const holen = (id) => (gedaechtnis instanceof Map ? gedaechtnis.get(id) : gedaechtnis?.[id]) || [];
  const aus = [];
  for (const karte of Object.values(stand.karten)) {
    const punkte = holen(karte.id);
    if (punkte.length < 2) continue;
    const letzter = punkte[punkte.length - 1];
    let frueher;
    if (zeitraum === 'abruf') frueher = punkte[punkte.length - 2];
    else frueher = punktAm(punkte, heute - zeitraum);
    if (!frueher || frueher === letzter) continue;
    const vorher = wertMit(karte, frueher, basis);
    const jetzt = wertMit(karte, letzter, basis);
    const differenz = runden(jetzt - vorher);
    if (Math.abs(differenz) < 0.01) continue;
    aus.push({ id: karte.id, karte, vorher, jetzt, differenz, prozent: vorher > 0 ? runden((differenz / vorher) * 100) : null, seit: tagDatum(frueher[0]) });
  }
  return aus;
}

// Bereinigte Wertentwicklung: Wie hat sich der Wert der Karten verändert, die du schon hattest – ohne den Zuwachs durch
// neu eingetragene Karten? Je Karte zählt die Preisänderung erst ab dem Tag, an dem sie in die Mappe kam (Feld seit),
// frühestens ab vonTag. Gerechnet mit der heutigen Anzahl; entfernte Karten zählen nicht mit (sie sind nicht mehr im
// Stand). Grundlage ist das Preisgedächtnis dieses Geräts: Es beginnt mit dem ersten Abruf auf dem Gerät, darum beginnt
// die Rechnung frühestens am ersten gemerkten Tag (ab).
// vonTag: Tagesnummer oder null (= alles). Rückgabe: null, wenn es nichts zu vergleichen gibt, sonst
//   { ab, stichtag, vorher, jetzt, differenz, prozent, karten, verlauf: [{ tag, wert }] }
//   stichtag: Tag des jüngsten Preisabrufs, dessen Preise am Tag ab galten
//   vorher/jetzt: Wert der berücksichtigten Karten zu Beginn (je Karte ab ihrem Beginn) und heute
//   verlauf: aufsummierte Preisänderung je Tag (beginnt bei 0 am Tag ab), für das Diagramm
export function preisentwicklung(stand, gedaechtnis, { vonTag = null, heute, basis = 'trend' } = {}) {
  const holen = (id) => (gedaechtnis instanceof Map ? gedaechtnis.get(id) : gedaechtnis?.[id]) || [];
  const karten = Object.values(stand.karten).map((karte) => ({ karte, punkte: holen(karte.id).filter((p) => p[0] <= heute) })).filter((e) => e.punkte.length);
  if (!karten.length) return null;
  const erster = Math.min(...karten.map((e) => e.punkte[0][0]));
  const ab = vonTag === null ? erster : Math.max(vonTag, erster);
  const schritte = new Map(); // tag → Summe der Preisänderungen an diesem Tag
  let vorher = 0;
  let jetzt = 0;
  let gezaehlt = 0;
  let stichtag = -Infinity; // jüngster Preisstand, der am Tag ab galt (für die Aufteilung)
  for (const { karte, punkte } of karten) {
    const seitTag = karte.seit > 0 ? tagNr(datumHeute(new Date(karte.seit))) : null;
    const beginn = seitTag === null ? ab : Math.max(ab, seitTag);
    // Ausgangspreis: der am Beginn gültige, sonst der erste danach (die Karte bekam erst später einen Preis).
    // Ein Punkt vor dem Eintragen stammt aus einer früheren Besitzzeit (entfernt und wieder eingetragen): Er zählt nicht.
    let basisPunkt = punktAm(punkte, beginn);
    if (!basisPunkt || (seitTag !== null && basisPunkt[0] < seitTag)) basisPunkt = punkte.find((p) => p[0] >= beginn);
    if (!basisPunkt) continue;
    if (beginn === ab && basisPunkt[0] <= ab) stichtag = Math.max(stichtag, basisPunkt[0]);
    let davor = wertMit(karte, basisPunkt, basis);
    vorher += davor;
    gezaehlt += 1;
    for (const p of punkte) {
      if (p[0] <= basisPunkt[0]) continue;
      const w = wertMit(karte, p, basis);
      schritte.set(p[0], (schritte.get(p[0]) || 0) + (w - davor)); // auch Tage ohne Änderung: Linie und Tabelle zeigen sie
      davor = w;
    }
    jetzt += davor;
  }
  if (!gezaehlt) return null;
  const verlauf = [{ tag: ab, wert: 0 }];
  let summe = 0;
  for (const tag of [...schritte.keys()].sort((a, b) => a - b)) {
    summe += schritte.get(tag);
    verlauf.push({ tag, wert: runden(summe) });
  }
  if (verlauf[verlauf.length - 1].tag < heute) verlauf.push({ tag: heute, wert: runden(summe) });
  vorher = runden(vorher);
  jetzt = runden(jetzt);
  const differenz = runden(jetzt - vorher);
  return { ab, stichtag: Number.isFinite(stichtag) ? stichtag : ab, vorher, jetzt, differenz, prozent: vorher > 0 ? runden((differenz / vorher) * 100) : null, karten: gezaehlt, verlauf };
}

// Teilt die Veränderung des Gesamtwerts seit dem Tag ab in „durch Preise“ und „durch Zu- und Abgänge“ (neue, entfernte
// Karten, geänderte Anzahl – und was das Preisgedächtnis nicht kennt). Vergleichswert ist der letzte Verlaufseintrag an
// oder vor dem Tag ab. Liegt er vor dem stichtag (dem Preisstand, ab dem die Preisrechnung zählt), deckten beide Zahlen
// verschiedene Zeiträume ab: dann null. Rückgabe: { seit, gesamt, preise, bestand } oder null.
export function aufteilung(verlauf, ab, jetztGesamt, preise, basis = 'trend', stichtag = ab) {
  let treffer = null;
  for (const e of verlauf) {
    const t = tagNr(e.datum);
    if (t === null || t > ab) continue;
    if (verlaufsWert(e, basis) !== null && (!treffer || t >= tagNr(treffer.datum))) treffer = e;
  }
  if (!treffer || tagNr(treffer.datum) < stichtag) return null;
  const gesamt = runden(jetztGesamt - verlaufsWert(treffer, basis));
  return { seit: treffer.datum, gesamt, preise: runden(preise), bestand: runden(gesamt - preise) };
}

// Größte Gewinner (absteigend) und Verlierer (stärkster Verlust zuerst), je höchstens n.
export function gewinnerVerlierer(liste, n = 5) {
  const nachGewinn = [...liste].sort((a, b) => b.differenz - a.differenz || a.id.localeCompare(b.id));
  return {
    gewinner: nachGewinn.filter((e) => e.differenz > 0).slice(0, n),
    verlierer: nachGewinn.filter((e) => e.differenz < 0).reverse().slice(0, n),
  };
}

// Einsatz und Gewinn: nur Exemplare mit eingetragenem Kaufpreis.
// Rückgabe: { einsatz, wert, gewinn, prozent, exemplare, ohneWert, exemplareGesamt }
//   ohneWert: Exemplare mit Kaufpreis, für die es heute keinen Preis gibt (zählen beim Wert mit 0)
export function einsatzUndGewinn(stand, basis = 'trend') {
  let einsatz = 0;
  let wert = 0;
  let exemplare = 0;
  let ohneWert = 0;
  let exemplareGesamt = 0;
  for (const karte of Object.values(stand.karten)) {
    exemplareGesamt += anzahl(karte);
    for (const m of karte.merkmale) {
      if (m.kaufpreis === undefined) continue;
      exemplare += 1;
      einsatz += m.kaufpreis;
      const p = stueckpreis(karte.preis, m.v, basis);
      if (p === null) ohneWert += 1;
      else wert += p;
    }
  }
  einsatz = runden(einsatz);
  wert = runden(wert);
  const gewinn = runden(wert - einsatz);
  return { einsatz, wert, gewinn, prozent: einsatz > 0 ? runden((gewinn / einsatz) * 100) : null, exemplare, ohneWert, exemplareGesamt };
}

// Die wertvollsten Karten (nach dem Wert aller eigenen Exemplare).
export function wertvollste(stand, basis = 'trend', n = 10) {
  return Object.values(stand.karten)
    .map((karte) => ({ karte, wert: kartenwert(karte, basis) }))
    .filter((e) => e.wert > 0)
    .sort((a, b) => b.wert - a.wert || a.karte.name.localeCompare(b.karte.name, 'de'))
    .slice(0, n);
}

// Wert je Set, absteigend: [{ setId, setName, wert, karten, anteil }] (anteil am Gesamtwert, 0–1).
export function setsNachWert(stand, basis = 'trend') {
  const sets = new Map();
  let gesamt = 0;
  for (const k of Object.values(stand.karten)) {
    const s = sets.get(k.setId) || { setId: k.setId, setName: '', wert: 0, karten: 0 };
    if (!s.setName && k.setName) s.setName = k.setName;
    const w = kartenwert(k, basis);
    s.wert += w;
    s.karten += 1;
    gesamt += w;
    sets.set(k.setId, s);
  }
  return [...sets.values()]
    .map((s) => ({ ...s, setName: s.setName || s.setId, wert: runden(s.wert), anteil: gesamt > 0 ? s.wert / gesamt : 0 }))
    .sort((a, b) => b.wert - a.wert || a.setName.localeCompare(b.setName, 'de'));
}

// Punkte des Wertverlaufs für einen Zeitraum (tage: Zahl oder 'alles'): [{ datum, wert, karten }]
export function verlaufImZeitraum(verlauf, tage, heuteDatum, basis = 'trend') {
  const heute = tagNr(heuteDatum);
  return verlauf
    .filter((e) => tage === 'alles' || tagNr(e.datum) >= heute - tage)
    .map((e) => ({ datum: e.datum, wert: verlaufsWert(e, basis), karten: e.karten }))
    .filter((e) => e.wert !== null);
}

// Gut lesbare Teilstriche für eine Achse von min bis max (etwa n Stück). Rückgabe: { von, bis, schritte[] }
export function achse(min, max, n = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { von: 0, bis: 1, schritte: [0, 1] };
  if (max < min) [min, max] = [max, min];
  const positiv = min >= 0;
  if (max === min) {
    const rand = Math.max(1, Math.abs(max) * 0.1);
    min -= rand;
    max += rand;
  }
  const roh = Math.max(0.01, (max - min) / Math.max(1, n)); // feiner als ein Cent hat keinen Sinn
  const stufe = 10 ** Math.floor(Math.log10(roh));
  const schritt = Math.max(0.01, [1, 2, 2.5, 5, 10].map((f) => f * stufe).find((s) => s >= roh) || 10 * stufe);
  const von = Math.floor(min / schritt) * schritt;
  const bis = Math.ceil(max / schritt) * schritt;
  const schritte = [];
  for (let x = von; x <= bis + schritt / 2; x += schritt) schritte.push(runden(x));
  // Werte bleiben positiv: kein Teilstrich unter 0, wenn alle Werte ≥ 0 sind.
  while (positiv && schritte[0] < 0) schritte.shift();
  return { von: schritte[0], bis: schritte[schritte.length - 1], schritte };
}

// Wie alt sind die Preise? Kalendertage (nach Ortszeit) seit dem letzten erfolgreichen Abruf, null wenn nie abgerufen.
export function preisAlterTage(preiseStand, jetzt = Date.now()) {
  if (!preiseStand) return null;
  const lokal = (ms) => {
    const d = new Date(ms);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / TAG_MS);
  };
  return Math.max(0, lokal(jetzt) - lokal(preiseStand));
}

