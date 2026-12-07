// Einstellungen dieses Geräts (nicht Teil der Sammlung, werden nicht abgeglichen).
import { basisPruefen } from '../logik/preise.js';

const SCHLUESSEL = 'kartenmappe_preisbasis';
const hoerer = new Set();

function lesen() {
  try {
    return localStorage.getItem(SCHLUESSEL);
  } catch {
    return null;
  }
}
let basis = basisPruefen(lesen());

// Preisbasis für alle Werte der App: 'trend' oder 'schnitt30'.
export const preisbasis = () => basis;
export function preisbasisSetzen(neu) {
  neu = basisPruefen(neu);
  if (neu === basis) return;
  basis = neu;
  try {
    localStorage.setItem(SCHLUESSEL, basis);
  } catch { /* gilt dann nur bis zum Neuladen */ }
  for (const h of hoerer) {
    try {
      h(basis);
    } catch (fehler) {
      console.error(fehler);
    }
  }
}
export function beiAenderung(h) {
  hoerer.add(h);
  return () => hoerer.delete(h);
}

// Foto-Scan: Wurde der Hinweis, wohin das Foto geht, auf diesem Gerät schon bestätigt?
const SCAN_HINWEIS = 'kartenmappe_scan_hinweis';
let scanHinweis = null;
export function scanHinweisGesehen() {
  if (scanHinweis === null) {
    try {
      scanHinweis = localStorage.getItem(SCAN_HINWEIS) === '1';
    } catch {
      scanHinweis = false;
    }
  }
  return scanHinweis;
}
export function scanHinweisMerken() {
  scanHinweis = true;
  try {
    localStorage.setItem(SCAN_HINWEIS, '1');
  } catch { /* gilt dann nur bis zum Neuladen */ }
}

// Foto-Scan: Wie oft stimmte die vorgeschlagene Ausführung? Der Konto-Server schickt die Zahlen bei jedem Scan mit;
// hier steht der letzte Stand für die Anzeige unter „Mehr“ – je Konto (nutzer = Kennung des angemeldeten Kontos).
// { faelle, treffer } oder null.
const SCAN_QUOTE = 'kartenmappe_scan_quote';
export function scanQuote(nutzer) {
  try {
    const q = JSON.parse(localStorage.getItem(SCAN_QUOTE) || 'null');
    const ok = q && nutzer && q.nutzer === nutzer && Number.isInteger(q.faelle) && Number.isInteger(q.treffer) && q.faelle > 0 && q.treffer >= 0 && q.treffer <= q.faelle;
    return ok ? { faelle: q.faelle, treffer: q.treffer } : null;
  } catch {
    return null;
  }
}
export function scanQuoteMerken(nutzer, erfahrung) {
  try {
    if (nutzer && erfahrung?.faelle > 0) localStorage.setItem(SCAN_QUOTE, JSON.stringify({ nutzer, faelle: erfahrung.faelle, treffer: erfahrung.treffer }));
  } catch { /* nur eine Anzeige */ }
}
