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

// Preis für ein Stück einer Variante. Reverse nutzt die Folien-Spalte von Cardmarket,
// alle anderen Varianten den normalen Trendpreis. Gibt null zurück, wenn unbekannt.
export function stueckpreis(preis, variante) {
  if (!preis) return null;
  const normal = preis.trend ?? preis.schnitt30 ?? preis.schnitt7 ?? null;
  if (variante === 'reverse') return preis.trendFolie ?? preis.schnitt30Folie ?? normal;
  return normal ?? preis.trendFolie ?? preis.schnitt30Folie ?? null;
}

export function kartenwert(karte) {
  let summe = 0;
  for (const v of VARIANTEN) {
    const n = karte.varianten[v] || 0;
    if (n > 0) summe += n * (stueckpreis(karte.preis, v) || 0);
  }
  return runden(summe);
}

export function gesamtwert(stand) {
  let summe = 0;
  for (const k of Object.values(stand.karten)) summe += kartenwert(k);
  return runden(summe);
}

export function ohnePreis(stand) {
  return Object.values(stand.karten).filter((k) => stueckpreis(k.preis, 'normal') === null).length;
}

export function runden(x) {
  return Math.round(x * 100) / 100;
}

// Hält pro Tag genau einen Eintrag mit dem aktuellen Gesamtwert fest.
export function verlaufEintragen(stand, datum) {
  const eintrag = {
    datum,
    wert: gesamtwert(stand),
    karten: Object.values(stand.karten).reduce((s, k) => s + anzahl(k), 0),
  };
  const letzter = stand.verlauf[stand.verlauf.length - 1];
  if (letzter && letzter.datum === datum) stand.verlauf[stand.verlauf.length - 1] = eintrag;
  else if (!letzter || letzter.datum < datum) stand.verlauf.push(eintrag);
  if (stand.verlauf.length > 730) stand.verlauf.splice(0, stand.verlauf.length - 730);
  return stand;
}

// Veränderung gegenüber dem letzten früheren Tag: {differenz, datum} oder null.
export function veraenderung(stand) {
  const v = stand.verlauf;
  if (v.length < 2) return null;
  const heute = v[v.length - 1];
  const davor = v[v.length - 2];
  return { differenz: runden(heute.wert - davor.wert), datum: davor.datum };
}

export function datumHeute(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
