// Bildlager: hält die Bilder der eigenen Karten auf dem Gerät (Cache „kartenmappe-eigene-bilder-v1“).
// Anders als der allgemeine Bilder-Cache des Service Workers wird hier nichts verdrängt, solange die Karte zur
// Sammlung gehört. So bleiben die eigenen Karten zu sehen, auch wenn die Kartendatenbank länger gestört ist.
// Schonend: Bilder, die schon im allgemeinen Cache liegen, werden umkopiert; aus dem Netz kommen je Lauf
// höchstens 40 Bilder, eines nach dem anderen.
import { bildPlan } from '../logik/bildplan.js';
import { bildUrl, ersatzBildFuer } from './api.js';

export const LAGER = 'kartenmappe-eigene-bilder-v1';
const JE_LAUF = 40;
const fehlgeschlagen = new Set(); // in dieser Sitzung nicht ladbar (z. B. 404): nicht erneut versuchen
let laeuft = null;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function kandidaten(karten) {
  return Object.values(karten).map((k) => [bildUrl(k.bild, 'low'), bildUrl(ersatzBildFuer(k.setId, k.nr), 'low')]);
}

// Ein Durchgang. Rückgabe: { geladen, entfernt, offen } oder null (kein Cache verfügbar / läuft schon).
// entfernen: false, wenn die Liste der Adressen unvollständig sein kann (Set-Verzeichnis fehlt) – dann wird nichts gelöscht.
export function abgleichen(karten, { entfernen = true } = {}) {
  if (laeuft) return laeuft;
  laeuft = (async () => {
    try {
      if (typeof caches === 'undefined') return null;
      const lager = await caches.open(LAGER);
      const vorhanden = new Set((await lager.keys()).map((a) => a.url));
      const plan = bildPlan(kandidaten(karten), vorhanden, fehlgeschlagen, JE_LAUF);
      if (entfernen) for (const url of plan.weg) await lager.delete(url);
      let geladen = 0;
      let netzFehler = []; // Adressen, die gerade am Netz scheiterten (nicht am Bild)
      for (const liste of plan.laden) {
        let ergebnis = 'fehlt';
        for (const url of liste) {
          ergebnis = await holen(lager, url);
          if (ergebnis === 'ok') break;
          if (ergebnis === 'fehlt') fehlgeschlagen.add(url); // nur echte Lücken merken
          else netzFehler.push(url);
        }
        if (ergebnis === 'ok') {
          geladen += 1;
          netzFehler = [];
        } else if (netzFehler.length >= 3) {
          break; // offenbar kein Netz oder Server überlastet: beim nächsten Lauf erneut

        }
      }
      return { geladen, entfernt: entfernen ? plan.weg.length : 0, offen: plan.laden.length };
    } catch {
      return null; // Speicher voll oder gesperrt: beim nächsten Anlass erneut
    }
  })();
  laeuft.finally(() => {
    laeuft = null;
  });
  return laeuft;
}

const ZEITLIMIT = 20000;
// Rückgabe: 'ok' | 'fehlt' (Server hat dieses Bild nicht) | 'netz' (keine Verbindung, Server überlastet oder gestört,
// Zeitlimit – oder das Bild ließ sich nicht ablegen)
async function holen(lager, url) {
  // Liegt das Bild schon im allgemeinen Bilder-Cache (beim Ansehen geladen)? Dann ohne Netz übernehmen.
  const da = await caches.match(url);
  if (da && da.ok) {
    await lager.put(url, da);
    return 'ok';
  }
  if (navigator.onLine === false) return 'netz';
  // Mit Zeitlimit (gilt bis das Bild ganz da ist): Ein hängender Abruf hielte sonst das ganze Sichern der Bilder an.
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), ZEITLIMIT);
  try {
    const antwort = await fetch(url, { mode: 'cors', credentials: 'omit', signal: abbruch.signal });
    if (antwort.status === 404 || antwort.status === 410) return 'fehlt';
    if (!antwort.ok) return 'netz';
    await lager.put(url, antwort);
  } catch {
    return 'netz';
  } finally {
    clearTimeout(uhr);
  }
  await pause(150); // nicht drängeln: TCGdex ist ein freies Gemeinschaftsprojekt
  return 'ok';
}

// Wie viele Bilder liegen im Lager? (für die Diagnose)
export async function anzahl() {
  try {
    if (typeof caches === 'undefined') return 0;
    return (await (await caches.open(LAGER)).keys()).length;
  } catch {
    return 0;
  }
}
