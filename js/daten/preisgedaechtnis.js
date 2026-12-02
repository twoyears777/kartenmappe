// Preisgedächtnis: frühere Preise der eigenen Karten, dauerhaft auf dem Gerät (IndexedDB „kartenmappe-preise“).
// Regeln (Strecken, Ausdünnen) in js/logik/wertentwicklung.js. Bleibt auf dem Gerät: Preise sind öffentlich und
// lassen sich nicht aus dem Konto wiederherstellen, gehen bei Verlust des Gedächtnisses aber nur als Rückblick verloren.
import { punktEintragen, punktePruefen, werteAusPreis, tagNr, gleicheWerte } from '../logik/wertentwicklung.js';

const DB = 'kartenmappe-preise';
const ABLAGE = 'karten';
const VERGESSEN_NACH = 120; // Tage ohne Abruf: Karte gehört offenbar nicht mehr zur Sammlung

const gedaechtnis = new Map(); // id → punkte
let ladeVersprechen = null;
let geladen = false;
let dbVersprechen = null;
const hoerer = new Set();
let warteschlange = []; // Abrufe, die eingetragen werden sollen, sobald geladen ist
let nurArbeitsspeicher = false; // Lesen schlug fehl: nichts zurückschreiben, sonst gingen ungelesene Verläufe verloren

function db() {
  if (dbVersprechen) return dbVersprechen;
  dbVersprechen = new Promise((fertig) => {
    try {
      const anfrage = indexedDB.open(DB, 1);
      anfrage.onupgradeneeded = () => anfrage.result.createObjectStore(ABLAGE);
      anfrage.onsuccess = () => fertig(anfrage.result);
      anfrage.onerror = () => fertig(null);
      anfrage.onblocked = () => fertig(null);
    } catch {
      fertig(null);
    }
  });
  return dbVersprechen;
}

// Liest das Gedächtnis einmal ein. Ohne IndexedDB (privater Modus) arbeitet es nur im Arbeitsspeicher.
export function laden() {
  if (ladeVersprechen) return ladeVersprechen;
  ladeVersprechen = (async () => {
    const d = await db();
    if (d) {
      await new Promise((fertig) => {
        try {
          const ablage = d.transaction(ABLAGE).objectStore(ABLAGE);
          const anfrage = ablage.openCursor();
          anfrage.onsuccess = () => {
            const zeiger = anfrage.result;
            if (!zeiger) return fertig();
            const punkte = punktePruefen(zeiger.value);
            // Was in dieser Sitzung schon eingetragen wurde, hat Vorrang.
            if (punkte.length && !gedaechtnis.has(String(zeiger.key))) gedaechtnis.set(String(zeiger.key), punkte);
            zeiger.continue();
          };
          anfrage.onerror = () => {
            nurArbeitsspeicher = true;
            fertig();
          };
        } catch {
          nurArbeitsspeicher = true;
          fertig();
        }
      });
    }
    geladen = true;
    const offen = warteschlange;
    warteschlange = [];
    for (const { abrufe, datum } of offen) eintragen(abrufe, datum);
    melden();
  })();
  return ladeVersprechen;
}

export const holen = () => gedaechtnis;
export const istGeladen = () => geladen;
export function beiAenderung(h) {
  hoerer.add(h);
  return () => hoerer.delete(h);
}
function melden() {
  for (const h of hoerer) {
    try {
      h();
    } catch (fehler) {
      console.error(fehler);
    }
  }
}

// Trägt frisch abgerufene Preise ein. abrufe: [[kartenId, preis]], datum: Tag des Abrufs ('JJJJ-MM-TT').
// Schreibt nur, was sich geändert hat, in einem Rutsch. Vergisst Karten, die lange nicht mehr abgerufen wurden
// (weil sie nicht mehr zur Sammlung gehören).
export function eintragen(abrufe, datum) {
  if (!geladen) {
    warteschlange.push({ abrufe, datum });
    laden();
    return;
  }
  const tag = tagNr(datum);
  if (tag === null) return;
  const schreiben = new Map();
  for (const [id, preis] of abrufe) {
    const werte = werteAusPreis(preis);
    if (!werte) continue;
    const alt = gedaechtnis.get(id) || [];
    const letzter = alt[alt.length - 1];
    if (letzter && letzter[0] === tag && gleicheWerte(letzter, werte)) continue; // heute schon so eingetragen
    const neu = punktEintragen(alt, tag, werte);
    if (neu !== alt) {
      gedaechtnis.set(id, neu);
      schreiben.set(id, neu);
    }
  }
  const weg = [];
  for (const [id, punkte] of gedaechtnis) {
    if (punkte[punkte.length - 1][0] < tag - VERGESSEN_NACH) weg.push(id);
  }
  for (const id of weg) gedaechtnis.delete(id);
  if (!schreiben.size && !weg.length) return;
  ablegen(schreiben, weg);
  melden();
}

async function ablegen(schreiben, weg) {
  if (nurArbeitsspeicher) return;
  const d = await db();
  if (!d) return;
  try {
    const ablage = d.transaction(ABLAGE, 'readwrite').objectStore(ABLAGE);
    for (const [id, punkte] of schreiben) ablage.put(punkte, id);
    for (const id of weg) ablage.delete(id);
  } catch { /* voll oder gesperrt: das Gedächtnis ist Komfort, die Sammlung selbst liegt woanders */ }
}

// Ungefährer Platzbedarf (für die Diagnose).
export function groesse() {
  let punkte = 0;
  for (const p of gedaechtnis.values()) punkte += p.length;
  return { karten: gedaechtnis.size, punkte };
}
