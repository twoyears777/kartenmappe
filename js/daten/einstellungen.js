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
