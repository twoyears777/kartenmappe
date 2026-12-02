// Ausführungen (Normal, Holo, Reverse, 1. Edition) aus dem Datenarchiv von TCGdex (tcgdex/cards-database).
// Die laufende Kartendatenbank liefert neue Angaben manchmal erst Wochen später aus (Fall DLR 001, Dezember 2026:
// im Archiv seit 15.11. mit Normal und Reverse, die Kartendatenbank meldete weiter nur Normal). Darum kommt eine
// feste Tabelle mit der App (js/daten/varianten-tabelle.js, erzeugt mit werkzeuge/varianten-holen.mjs), und die
// App zeigt alles an, was die Kartendatenbank ODER die Tabelle kennt. Reine Logik ohne Browser (tests/varianten.test.mjs).
import { VARIANTEN } from './sammlung.js';

const KUERZEL = { normal: 'n', holo: 'h', reverse: 'r', firstEdition: 'e' };
const AUS_KUERZEL = Object.fromEntries(Object.entries(KUERZEL).map(([v, k]) => [k, v]));

// Sucht nach `variants:` den zugehörigen Block ([…] oder {…}) und gibt seinen Inhalt zurück.
function block(text, start) {
  const auf = text[start];
  const zu = auf === '[' ? ']' : '}';
  let tiefe = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === auf) tiefe++;
    else if (text[i] === zu && --tiefe === 0) return text.slice(start + 1, i);
  }
  return null;
}

// Liest die Ausführungen aus dem Text einer Kartendatei des Archivs. Regeln wie im Server von TCGdex
// (server/compiler/utils/cardUtil.ts): Liste → Typen der Einträge, Stempel „1st-edition“ → 1. Edition;
// alte Form { normal, holo, reverse, firstEdition } → normal ist ohne Angabe wahr, der Rest falsch;
// ohne Angabe → nur Normal. Unbekannte Typen (z. B. „metal“, „blue-border“) werden übergangen.
export function variantenAusKartenDatei(text) {
  const m = /^\s*variants\s*:\s*([[{])/m.exec(text);
  if (!m) return ['normal'];
  const inhalt = block(text, m.index + m[0].length - 1);
  if (inhalt === null) return null;
  const gefunden = new Set();
  if (m[1] === '[') {
    for (const t of inhalt.matchAll(/\btype\s*:\s*["']([^"']+)["']/g)) if (KUERZEL[t[1]] && t[1] !== 'firstEdition') gefunden.add(t[1]);
    if (/["']1st-edition["']/.test(inhalt)) gefunden.add('firstEdition');
  } else {
    const wert = (name, vorgabe) => {
      const w = new RegExp('["\']?\\b' + name + '\\b["\']?\\s*:\\s*(true|false)').exec(inhalt)?.[1];
      return w ? w === 'true' : vorgabe;
    };
    if (wert('normal', true)) gefunden.add('normal');
    for (const v of ['holo', 'reverse', 'firstEdition']) if (wert(v, false)) gefunden.add(v);
  }
  return VARIANTEN.filter((v) => gefunden.has(v));
}

export const kodieren = (liste) => VARIANTEN.filter((v) => liste.includes(v)).map((v) => KUERZEL[v]).join('');
export const dekodieren = (kode) => VARIANTEN.filter((v) => [...String(kode || '')].some((k) => AUS_KUERZEL[k] === v));

// Kompakte Form je Set: [häufigste Ausführungen, { Nummer: abweichende Ausführungen }].
export function setVerdichten(karten) {
  const zaehler = new Map();
  for (const kode of Object.values(karten)) zaehler.set(kode, (zaehler.get(kode) || 0) + 1);
  const standard = [...zaehler].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || 'n';
  const abweichend = {};
  for (const nr of Object.keys(karten).sort()) if (karten[nr] !== standard) abweichend[nr] = karten[nr];
  return [standard, abweichend];
}

// Ausführungen einer Karte laut Tabelle; undefined, wenn die Tabelle das Set oder die Karte nicht kennt.
// kartenId: „me06-001“ (Set-Kennung, Bindestrich, Nummer wie im Archiv).
export function variantenLautTabelle(tabelle, kartenId) {
  const i = String(kartenId).lastIndexOf('-');
  if (i <= 0) return undefined;
  const eintrag = tabelle?.[String(kartenId).slice(0, i)];
  if (!Array.isArray(eintrag)) return undefined;
  const nr = String(kartenId).slice(i + 1);
  const [standard, abweichend, nummern] = eintrag;
  // nummern: alle Nummern des Sets als Text („001 002 …“), damit unbekannte Nummern (Promos, Tippfehler) nicht
  // fälschlich die Standard-Ausführungen bekommen.
  if (nummern !== undefined && !String(nummern).split(' ').includes(nr)) return undefined;
  const liste = dekodieren(abweichend?.[nr] ?? standard);
  return liste.length ? liste : undefined;
}

// Vereinigt die Angaben der Kartendatenbank mit denen der Tabelle (feste Reihenfolge).
// Ohne Angabe der Kartendatenbank (undefined/leer) bleibt es dabei – sonst gälte eine nie nachgeladene Karte
// als bestätigt. Nur wenn die Kartendatenbank etwas meldet, wird ergänzt.
export function variantenZusammen(lautDatenbank, lautTabelle) {
  if (!Array.isArray(lautDatenbank) || !lautDatenbank.length) return lautDatenbank;
  if (!lautTabelle?.length) return lautDatenbank;
  return VARIANTEN.filter((v) => lautDatenbank.includes(v) || lautTabelle.includes(v));
}
