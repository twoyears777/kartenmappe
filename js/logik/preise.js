// Preise: reine Logik. Quelle der Zahlen ist Cardmarket (EUR) über TCGdex.
import { VARIANTEN, anzahl } from './sammlung.js';

const zahl = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null);

// Macht aus dem pricing-Objekt der API unser kompaktes Preis-Objekt (oder null).
export function preisAusApi(pricing) {
  const cm = pricing?.cardmarket;
  if (!cm) return null;
  const preis = {
    trend: zahl(cm.trend),
    schnitt30: zahl(cm.avg30),
    schnitt7: zahl(cm.avg7),
    ab: zahl(cm.low),
    trendFolie: zahl(cm['trend-holo']),
    schnitt30Folie: zahl(cm['avg30-holo']),
    produkt: cm.idProduct || null,
    stand: cm.updated || null,
  };
  const hatWert = preis.trend || preis.schnitt30 || preis.trendFolie || preis.schnitt30Folie;
  return hatWert ? preis : null;
}

// Preisbasis: 'trend' (Cardmarket-Trend) oder 'schnitt30' (Durchschnitt der letzten 30 Tage).
export const BASEN = { trend: 'Cardmarket-Trend', schnitt30: 'Ø 30 Tage' };
export const basisPruefen = (b) => (b === 'schnitt30' ? 'schnitt30' : 'trend');

// Preis für ein Stück einer Variante. Reverse nutzt die Folien-Spalte von Cardmarket,
// alle anderen Varianten die normale Spalte. Fehlt der Wert der gewählten Basis, gilt der der anderen.
// Gibt null zurück, wenn unbekannt.
export function stueckpreis(preis, variante, basis = 'trend') {
  if (!preis) return null;
  const s30 = basis === 'schnitt30';
  const normal = (s30 ? preis.schnitt30 ?? preis.trend : preis.trend ?? preis.schnitt30) ?? preis.schnitt7 ?? null;
  const folie = s30 ? preis.schnitt30Folie ?? preis.trendFolie : preis.trendFolie ?? preis.schnitt30Folie;
  if (variante === 'reverse') return folie ?? normal;
  return normal ?? folie ?? null;
}

// true, wenn für Reverse kein eigener Preis vorliegt und stueckpreis() deshalb den normalen nimmt.
export function preisWieNormal(preis, variante, basis = 'trend') {
  if (!preis || variante !== 'reverse') return false;
  const folie = basis === 'schnitt30' ? preis.schnitt30Folie ?? preis.trendFolie : preis.trendFolie ?? preis.schnitt30Folie;
  return folie == null && stueckpreis(preis, 'normal', basis) != null;
}

export function kartenwert(karte, basis = 'trend') {
  let summe = 0;
  for (const v of VARIANTEN) {
    const n = karte.varianten[v] || 0;
    if (n > 0) summe += n * (stueckpreis(karte.preis, v, basis) || 0);
  }
  return runden(summe);
}

export function gesamtwert(stand, basis = 'trend') {
  let summe = 0;
  for (const k of Object.values(stand.karten)) summe += kartenwert(k, basis);
  return runden(summe);
}

export function ohnePreis(stand) {
  return Object.values(stand.karten).filter((k) => stueckpreis(k.preis, 'normal') === null).length;
}

export function runden(x) {
  return Math.round(x * 100) / 100;
}

// Hält pro Tag genau einen Eintrag mit dem aktuellen Gesamtwert fest (wert: Trend, schnitt: Ø 30 Tage).
export function verlaufEintragen(stand, datum) {
  const eintrag = {
    datum,
    wert: gesamtwert(stand),
    schnitt: gesamtwert(stand, 'schnitt30'),
    karten: Object.values(stand.karten).reduce((s, k) => s + anzahl(k), 0),
  };
  const letzter = stand.verlauf[stand.verlauf.length - 1];
  if (letzter && letzter.datum === datum) stand.verlauf[stand.verlauf.length - 1] = eintrag;
  else if (!letzter || letzter.datum < datum) stand.verlauf.push(eintrag);
  if (stand.verlauf.length > 730) stand.verlauf.splice(0, stand.verlauf.length - 730);
  return stand;
}

// Wert eines Verlaufseintrags in der gewählten Basis (null, wenn der Eintrag diese Basis nicht kennt:
// Einträge vor 0.5.0 haben nur den Trend).
export const verlaufsWert = (e, basis = 'trend') => (basis === 'schnitt30' ? (Number.isFinite(e.schnitt) ? e.schnitt : null) : e.wert);

// Veränderung gegenüber dem letzten früheren Tag: {differenz, datum} oder null.
export function veraenderung(stand, basis = 'trend') {
  const v = stand.verlauf.filter((e) => verlaufsWert(e, basis) !== null);
  if (v.length < 2) return null;
  const heute = v[v.length - 1];
  const davor = v[v.length - 2];
  return { differenz: runden(verlaufsWert(heute, basis) - verlaufsWert(davor, basis)), datum: davor.datum };
}

export function datumHeute(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
