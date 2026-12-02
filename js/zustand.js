// Zentraler Zustand: Sammlung laden, ändern, speichern, Ansichten benachrichtigen.
import { leererStand, ergaenzen, setzeAnzahl, aktualisiereKarte, standardVariante } from './logik/sammlung.js';
import { preisAusApi, verlaufEintragen, datumHeute } from './logik/preise.js';
import * as api from './daten/api.js';

const SCHLUESSEL = 'kartenmappe_stand';
const hoerer = new Set();
let stand = laden();

function laden() {
  try {
    const roh = localStorage.getItem(SCHLUESSEL);
    return roh ? ergaenzen(JSON.parse(roh)) : leererStand();
  } catch {
    return leererStand();
  }
}

function sichern() {
  verlaufEintragen(stand, datumHeute());
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(stand));
  } catch (fehler) {
    console.error('Speichern fehlgeschlagen', fehler);
  }
  for (const h of hoerer) h(stand);
}

export const holeStand = () => stand;
export function beiAenderung(h) {
  hoerer.add(h);
  return () => hoerer.delete(h);
}

export function anzahlSetzen(info, variante, n) {
  setzeAnzahl(stand, info, variante, n);
  sichern();
}

// Schnelles „+“: sofort eintragen, Preis und Details im Hintergrund nachladen.
export async function schnellHinzu(kurz, setInfo) {
  const vorhanden = stand.karten[kurz.id];
  const info = vorhanden || api.infoAusApi(kurz, setInfo);
  const variante = standardVariante(vorhanden?.verfuegbar);
  const bisher = vorhanden?.varianten[variante] || 0;
  setzeAnzahl(stand, info, variante, bisher + 1);
  sichern();
  if (vorhanden?.preis) return;
  try {
    const voll = await api.karte(kurz.id);
    const karte = stand.karten[kurz.id];
    if (!voll || !karte) return;
    const neu = api.infoAusApi(voll);
    // Falls „normal“ geraten war, die Karte aber z. B. nur als Holo existiert: umbuchen.
    if (!vorhanden && neu.verfuegbar && !neu.verfuegbar.includes(variante)) {
      const richtig = standardVariante(neu.verfuegbar);
      const n = karte.varianten[variante] || 0;
      delete karte.varianten[variante];
      karte.varianten[richtig] = (karte.varianten[richtig] || 0) + n;
    }
    aktualisiereKarte(stand, kurz.id, neu, preisAusApi(voll.pricing));
    sichern();
  } catch { /* Preis kommt beim nächsten Aktualisieren */ }
}

export function karteNachgeladen(voll) {
  if (!stand.karten[voll.id]) return;
  aktualisiereKarte(stand, voll.id, api.infoAusApi(voll), preisAusApi(voll.pricing));
  sichern();
}

// Holt für alle Karten frische Preise. fortschritt(erledigt, gesamt)
export async function preiseAktualisieren(fortschritt) {
  const ids = Object.keys(stand.karten);
  let erledigt = 0;
  let fehler = 0;
  const schlange = [...ids];
  async function arbeiter() {
    while (schlange.length) {
      const id = schlange.shift();
      try {
        const voll = await api.karte(id, { frisch: true });
        if (voll) aktualisiereKarte(stand, id, api.infoAusApi(voll), preisAusApi(voll.pricing));
      } catch {
        fehler += 1;
      }
      erledigt += 1;
      fortschritt?.(erledigt, ids.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, ids.length) }, arbeiter));
  stand.preiseStand = Date.now();
  sichern();
  return { gesamt: ids.length, fehler };
}

export function ersetzen(roh) {
  stand = ergaenzen(roh);
  sichern();
}

export function exportieren() {
  return JSON.stringify({ app: 'kartenmappe', exportiert: new Date().toISOString(), ...stand }, null, 1);
}
