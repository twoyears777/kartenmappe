// 3D-Ansicht der Karte: reine Rechnung ohne Browser (in tests/karte3d.test.mjs geprüft).
// Die Karte wird nur mit dem Finger (oder der Maus) geneigt – bewusst nicht über den Bewegungssensor des Geräts.
import { VARIANTEN, standardVariante } from './sammlung.js';

export const NEIGUNG_MAX = 26; // Grad; mehr wirkt verzerrt und versteckt die Karte

const begrenzen = (wert, grenze) => Math.max(-grenze, Math.min(grenze, wert));
const zahl = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

// Aus dem Weg des Fingers seit dem Aufsetzen (Pixel) die Neigung der Karte in Grad.
// Die Karte folgt dem Finger wie eine Kugel unter der Hand: nach rechts ziehen dreht die Vorderseite nach rechts
// (y > 0), nach unten ziehen dreht sie nach unten (x < 0). Ein Weg über die halbe Kartenbreite ergibt die volle Neigung.
//   Rückgabe { x, y }: Drehung um die waagerechte und um die senkrechte Achse (für rotateX/rotateY).
export function neigung(dx, dy, breite, hoehe) {
  const b = Math.max(1, zahl(breite));
  const h = Math.max(1, zahl(hoehe));
  const runden = (g) => Math.round(g * 10) / 10 || 0; // „|| 0“: kein -0
  return {
    x: runden(begrenzen((-zahl(dy) / (h / 2)) * NEIGUNG_MAX, NEIGUNG_MAX)),
    y: runden(begrenzen((zahl(dx) / (b / 2)) * NEIGUNG_MAX, NEIGUNG_MAX)),
  };
}

// War das ein Antippen (dreht die Karte um) und kein Ziehen? Kurz und fast ohne Weg.
export const TIPP_WEG = 10;   // Pixel
export const TIPP_ZEIT = 450; // Millisekunden
export function istTipp(dx, dy, dauer) {
  return Math.hypot(zahl(dx), zahl(dy)) <= TIPP_WEG && zahl(dauer) >= 0 && zahl(dauer) <= TIPP_ZEIT;
}

// Wo der Lichtreflex auf der Karte liegt und wie stark er ist. Er wandert der Neigung entgegen – wie bei einer
// echten Karte unter einer Lampe. Flach gehalten ist er schwach, geneigt deutlich.
//   Rückgabe { x, y } in Prozent der Kartenfläche (0–100), staerke 0–1.
export function lichtreflex(neig) {
  const x = begrenzen(zahl(neig?.x), NEIGUNG_MAX) / NEIGUNG_MAX;
  const y = begrenzen(zahl(neig?.y), NEIGUNG_MAX) / NEIGUNG_MAX;
  const schief = Math.min(1, Math.hypot(x, y));
  return {
    x: Math.round(50 - y * 38),
    y: Math.round(50 + x * 38),
    staerke: Math.round((0.12 + schief * 0.43) * 100) / 100,
  };
}

// Wo die Karte glitzert:
//   'keine'   – Normal (und 1. Edition): kein Folieneffekt
//   'bild'    – Holo bei einfachen Karten: nur das Illustrationsbild
//   'flaeche' – Holo bei allem anderen (ex, V, Karten mit Bild über die ganze Fläche): die ganze Karte
//   'umBild'  – Reverse Holo: alles außer dem Illustrationsbild
// Das ist eine Annäherung fürs Auge; wie die Folie einer einzelnen Karte wirklich aussieht, weiß die App nicht.
const EINFACH = ['häufig', 'ungewöhnlich', 'selten', 'holografisch selten', 'holo selten', 'selten holo', 'common', 'uncommon', 'rare', 'holo rare', 'rare holo'];
export function folienArt(variante, selten) {
  if (variante === 'reverse') return 'umBild';
  if (variante !== 'holo') return 'keine';
  return EINFACH.includes(String(selten ?? '').trim().toLowerCase()) ? 'bild' : 'flaeche';
}

// Mit welcher Ausführung die Ansicht beginnt: mit einer, die man besitzt (Holo vor Reverse vor dem Rest –
// die glitzernde zuerst), sonst mit der üblichen.
export function startVariante(angeboten, eigeneVarianten) {
  const wahl = VARIANTEN.filter((v) => (angeboten || []).includes(v));
  const hat = (v) => wahl.includes(v) && (eigeneVarianten?.[v] || 0) > 0;
  return ['holo', 'reverse', 'normal', 'firstEdition'].find(hat) || standardVariante(wahl);
}
