// Zugriff auf TCGdex (https://tcgdex.dev) – frei, ohne Schlüssel, deutsche Kartendaten.
import { setIdAusKartenId } from '../logik/sammlung.js';
import { serieVonSet, istPocket, ersatzBild } from '../logik/suche.js';
import { SET_KUERZEL } from './kuerzel.js';
import { VARIANTEN_TABELLE } from './varianten-tabelle.js';
import { variantenLautTabelle, variantenZusammen } from '../logik/varianten.js';

const BASIS = 'https://api.tcgdex.net/v2/de';
const TAG = 24 * 60 * 60 * 1000;
const ZEITLIMIT = 15000;
const speicher = new Map(); // Kurzzeit-Cache im Arbeitsspeicher

// Fehler mit Art: 'offline' (keine Verbindung/Zeitüberschreitung) oder 'server' (Datenbank antwortet mit Fehler).
export class ApiFehler extends Error {
  constructor(art, nachricht) {
    super(nachricht);
    this.name = 'ApiFehler';
    this.art = art;
  }
}

// --- Kleiner dauerhafter Cache (IndexedDB), damit Set-Listen nicht jedes Mal neu laden ---
let dbVersprechen = null;
function db() {
  if (dbVersprechen) return dbVersprechen;
  dbVersprechen = new Promise((fertig) => {
    try {
      const anfrage = indexedDB.open('kartenmappe-cache', 1);
      anfrage.onupgradeneeded = () => anfrage.result.createObjectStore('kv');
      anfrage.onsuccess = () => fertig(anfrage.result);
      anfrage.onerror = () => fertig(null);
      anfrage.onblocked = () => fertig(null);
    } catch {
      fertig(null);
    }
  });
  return dbVersprechen;
}
async function cacheLesen(schluessel) {
  const d = await db();
  if (!d) return null;
  return new Promise((fertig) => {
    try {
      const a = d.transaction('kv').objectStore('kv').get(schluessel);
      a.onsuccess = () => fertig(a.result || null);
      a.onerror = () => fertig(null);
    } catch {
      fertig(null);
    }
  });
}
async function cacheSchreiben(schluessel, wert) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction('kv', 'readwrite').objectStore('kv').put({ zeit: Date.now(), wert }, schluessel);
  } catch { /* Cache ist nur Komfort */ }
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// Eine Anfrage mit Zeitlimit. 404 → null. Bei Netzfehler, Zeitüberschreitung, 429 oder 5xx wird wiederholt.
async function holen(pfad, versuche = 3) {
  let letzter = new ApiFehler('offline', 'Keine Verbindung zur Kartendatenbank.');
  for (let versuch = 1; versuch <= versuche; versuch++) {
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), ZEITLIMIT);
    try {
      const antwort = await fetch(BASIS + pfad, { signal: abbruch.signal });
      if (antwort.status === 404) return null;
      if (antwort.ok) return await antwort.json();
      letzter = new ApiFehler('server', 'Die Kartendatenbank antwortet mit einem Fehler (' + antwort.status + ').');
      if (antwort.status !== 429 && antwort.status < 500) throw letzter; // Wiederholen hilft hier nicht
    } catch (fehler) {
      if (fehler === letzter && fehler.art === 'server' && !wiederholbar(fehler)) throw fehler;
      if (!(fehler instanceof ApiFehler)) letzter = new ApiFehler('offline', 'Keine Verbindung zur Kartendatenbank.');
    } finally {
      clearTimeout(uhr);
    }
    if (versuch < versuche) await warte(800 * versuch * versuch); // 0,8 s, dann 3,2 s: übersteht kurze Aussetzer
  }
  throw letzter;
}
const wiederholbar = (fehler) => /\((429|5\d\d)\)/.test(fehler.message);

// Holt mit dauerhaftem Cache; bei Netzfehler wird ein alter Cache-Stand benutzt.
async function mitCache(pfad, maxAlter) {
  if (speicher.has(pfad)) return speicher.get(pfad);
  const alt = await cacheLesen(pfad);
  if (alt && Date.now() - alt.zeit < maxAlter) {
    speicher.set(pfad, alt.wert);
    return alt.wert;
  }
  try {
    const wert = await holen(pfad);
    if (wert) {
      speicher.set(pfad, wert);
      cacheSchreiben(pfad, wert);
    }
    return wert;
  } catch (fehler) {
    if (alt) return alt.wert;
    throw fehler;
  }
}

// Alle Sets, neueste zuerst: [{id, name, logo, symbol, cardCount:{total, official}}]
export async function sets() {
  const liste = (await mitCache('/sets', TAG)) || [];
  // Nur Einträge mit Kennung und Name: Ein kaputter Eintrag in der Antwort soll keine Ansicht zum Absturz bringen.
  return Array.isArray(liste) ? liste.filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && s.id && typeof s.name === 'string').reverse() : [];
}

// Nachschlagewerk aller Sets: { [id]: { id, name, offiziell, gesamt, serie, pocket, kuerzel } }. Bleibt nach dem ersten
// Laden im Speicher. kuerzel („DLR“) steht nicht in der Set-Liste: Es kommt aus der festen Tabelle js/daten/kuerzel.js
// oder, für neuere Sets, aus dem einzelnen Set (siehe kuerzelNachladen).
let verzeichnis = null;
export async function setVerzeichnis() {
  if (verzeichnis) return verzeichnis;
  const liste = await sets();
  // Ohne Prototyp: Eine Kennung wie „constructor“ findet dann nichts, statt eine Funktion zu liefern.
  const aus = Object.create(null);
  const ganz = (x) => Math.max(0, Math.floor(Number(x) || 0)); // Zahlen aus der Kartendatenbank immer als Zahl (nie als Text ins HTML)
  for (const s of liste) {
    if (!s || typeof s.id !== 'string' || !s.id) continue;
    aus[s.id] = {
      id: s.id, name: s.name, offiziell: ganz(s.cardCount?.official), gesamt: ganz(s.cardCount?.total), serie: serieVonSet(s), pocket: istPocket(s),
      kuerzel: (Object.hasOwn(SET_KUERZEL, s.id) && SET_KUERZEL[s.id]) || '',
    };
  }
  if (liste.length) verzeichnis = aus;
  return aus;
}

// Sets, die neuer sind als die Kürzel-Tabelle, bringen ihr Kürzel erst im einzelnen Set mit. Holt es für höchstens
// drei solcher Sets (Cache: ein Tag, wie beim Öffnen eines Sets). Ältere Sets ohne Kürzel werden nicht abgefragt.
// Rückgabe: true, wenn ein Kürzel dazugekommen ist.
// Gleichzeitige Aufrufe (Suche und Reiter „Sets“) teilen sich einen Lauf. Erledigt ist es erst, wenn die
// Kartendatenbank geantwortet hat (auch mit „gibt es nicht“); ohne Verbindung wird beim nächsten Aufruf erneut versucht.
let kuerzelErledigt = false;
let kuerzelLauf = null;
export function kuerzelNachladen() {
  if (kuerzelErledigt) return Promise.resolve(false); // einmal je App-Start genügt (Set-Cache: ein Tag)
  if (!kuerzelLauf) kuerzelLauf = kuerzelLaden().finally(() => { kuerzelLauf = null; });
  return kuerzelLauf;
}
async function kuerzelLaden() {
  await setVerzeichnis();
  if (!verzeichnis) return false;
  const neuere = [];
  for (const s of await sets()) {
    if (SET_KUERZEL[s.id]) break; // ab hier kennt die Tabelle die Sets
    if (!istPocket(s) && !verzeichnis[s.id]?.kuerzel) neuere.push(s.id);
  }
  let neu = false;
  let antworten = 0;
  const auswahl = neuere.slice(0, 3);
  for (const id of auswahl) {
    try {
      const k = (await set(id))?.abbreviation?.official;
      antworten += 1;
      if (k && verzeichnis[id] && !verzeichnis[id].kuerzel) {
        verzeichnis[id].kuerzel = String(k);
        neu = true;
      }
    } catch {
      // ohne Verbindung bleibt es bei der Tabelle
    }
  }
  if (!auswahl.length || antworten > 0) kuerzelErledigt = true;
  return neu;
}
export const holeVerzeichnis = () => verzeichnis || {};

// Englisches Bild als Ersatz für eine Karte ohne deutsches Bild (null, wenn die Serie des Sets nicht bekannt ist).
export function ersatzBildFuer(setId, nummer) {
  const set = holeVerzeichnis()[setId];
  return set ? ersatzBild(set.serie, setId, nummer) : null;
}

export async function setNamen() {
  const liste = await sets();
  return Object.fromEntries(liste.map((s) => [s.id, s.name]));
}

// Ein Set mit allen Karten: {id, name, releaseDate, serie, cardCount, cards:[{id, localId, name, image}]}
export function set(id) {
  return mitCache('/sets/' + encodeURIComponent(id), TAG);
}

// Kartensuche nach Name (Teilwort). Liefert [{id, localId, name, image}]
export const SUCH_GRENZE = 120;
export async function suche(begriff) {
  const q = begriff.trim();
  if (q.length < 2) return [];
  const pfad = '/cards?name=' + encodeURIComponent(q) + '&pagination:page=1&pagination:itemsPerPage=' + SUCH_GRENZE;
  if (speicher.has(pfad)) return speicher.get(pfad);
  const liste = (await holen(pfad, 2)) || [];
  const sauber = Array.isArray(liste) ? liste.filter((k) => k && k.id && k.name) : [];
  speicher.set(pfad, sauber);
  return sauber;
}

// Volle Karte inkl. Preis. frisch=true umgeht den Kurzzeit-Cache (Preis-Aktualisierung).
// versuche: wie oft bei Netzfehlern (der Foto-Scan wartet nur einen Versuch lang – er kommt auch ohne aus).
export async function karte(id, { frisch = false, versuche = 3 } = {}) {
  const pfad = '/cards/' + encodeURIComponent(id);
  const alt = speicher.get(pfad);
  if (!frisch && alt && Date.now() - alt.zeit < 10 * 60 * 1000) return alt.wert;
  const wert = await holen(pfad, versuche);
  if (wert && wert.id) speicher.set(pfad, { zeit: Date.now(), wert });
  return wert && wert.id ? wert : null;
}

export function bildUrl(bild, groesse = 'low') {
  return bild ? `${bild}/${groesse}.webp` : null;
}

// Ausführungen laut mitgelieferter Tabelle (undefined, wenn sie die Karte nicht kennt). Hilft auch ohne Verbindung.
export const tabellenVarianten = (id) => variantenLautTabelle(VARIANTEN_TABELLE, id);

// Ergänzt die Ausführungen einer Karte um die aus der mitgelieferten Tabelle (Kartendatenbank hinkt manchmal hinterher).
export function variantenErgaenzt(id, verfuegbar) {
  return variantenZusammen(verfuegbar, variantenLautTabelle(VARIANTEN_TABELLE, id));
}

// Macht aus einer API-Karte (voll oder Kurzform) die Stammdaten für die Sammlung.
// verfuegbar ist nur gesetzt, wenn die Karte Varianten-Angaben mitbringt (also bei der vollen Karte).
export function infoAusApi(k, setInfo) {
  const verfuegbar = k.variants
    ? ['normal', 'holo', 'reverse', 'firstEdition'].filter((v) => k.variants[v])
    : undefined;
  return {
    id: k.id,
    name: k.name,
    nr: k.localId || '',
    setId: k.set?.id || setInfo?.id || setIdAusKartenId(k.id),
    setName: k.set?.name || setInfo?.name || '',
    bild: k.image || null,
    selten: k.rarity || '',
    verfuegbar: variantenErgaenzt(k.id, verfuegbar && verfuegbar.length ? verfuegbar : verfuegbar ? ['normal'] : undefined),
  };
}
