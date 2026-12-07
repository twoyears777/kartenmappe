// Wache: fängt unerwartete Fehler ab, meldet Speicherprobleme und neue Versionen.
import { banner, melden } from './ansicht/hilfen.js';
import { holeSpeicherProblem, beiAenderung, startZustand } from './zustand.js';
import { VERSION } from './version.js';
import { beiStatus } from './abgleich-dienst.js';

const protokoll = [];
let letztePruefung = 0;

export const fehlerProtokoll = () => [...protokoll];
export const geladeneVersion = () => VERSION;

function merken(text) {
  protokoll.push(`${new Date().toISOString().slice(11, 19)} ${String(text).slice(0, 300)}`);
  if (protokoll.length > 20) protokoll.shift();
}

async function versionHolen() {
  const antwort = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
  if (!antwort.ok) throw new Error('version.json ' + antwort.status);
  return String((await antwort.json()).version || '');
}

// Prüft höchstens alle 15 Minuten, ob eine neuere Version bereitsteht.
async function aufNeueVersionPruefen(sofort = false) {
  if ((!sofort && Date.now() - letztePruefung < 15 * 60 * 1000) || navigator.onLine === false) return;
  letztePruefung = Date.now();
  try {
    const neu = await versionHolen();
    if (neu && neu !== VERSION) {
      banner('version', `Version ${neu} ist da.`, { text: 'Jetzt laden', tun: () => location.reload() });
    }
  } catch { /* offline oder gerade nicht erreichbar */ }
}

function speicherPruefen() {
  const problem = holeSpeicherProblem();
  banner(
    'speicher',
    problem === 'voll'
      ? 'Der Speicher des Browsers ist voll. Deine letzten Änderungen sind nicht gesichert. Speichere unter „Mehr“ eine Sicherungsdatei.'
      : problem === 'gesperrt'
        ? 'Dieser Browser erlaubt gerade kein Speichern (z. B. privater Modus). Änderungen gehen beim Schließen verloren.'
        : problem === 'neuer'
          ? 'Deine Sammlung wurde mit einer neueren Version der App gespeichert. Bis du neu lädst, wird hier nichts gespeichert.'
          : null,
    problem === 'neuer' ? { text: 'Jetzt laden', tun: () => location.reload() } : undefined,
  );
}

export function starten() {
  window.addEventListener('error', (e) => {
    // Fehler beim Laden von Bildern landen auch hier (ohne message) und sind kein App-Fehler.
    if (!e.message) return;
    merken(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`);
    melden('Da ist etwas schiefgelaufen. Lade die Seite neu, falls etwas hängt.');
  });
  window.addEventListener('unhandledrejection', (e) => {
    merken('Unbehandelt: ' + (e.reason?.message || e.reason));
  });

  if (startZustand === 'wiederhergestellt') {
    banner('start', 'Die gespeicherte Sammlung war beschädigt. Geladen wurde die letzte Sicherung von gestern oder davor – bitte prüfe, ob etwas fehlt.', { text: 'Verstanden', tun: () => banner('start', null) });
  } else if (startZustand === 'defekt') {
    banner('start', 'Die gespeicherte Sammlung war beschädigt und ließ sich nicht wiederherstellen. Spiele unter „Mehr“ deine letzte Sicherungsdatei ein.', { text: 'Verstanden', tun: () => banner('start', null) });
  }

  speicherPruefen();
  beiAenderung(speicherPruefen);

  // Anmeldung abgelaufen: deutlich sagen, denn bis zur neuen Anmeldung wird nichts gesichert.
  // Im Konto liegt ein Stand aus einer neueren Version: gleich nachsehen, ob sie zum Laden bereitsteht.
  beiStatus((s) => {
    if (s.grund === 'veraltet') aufNeueVersionPruefen(true);
  });
  beiStatus((s) => banner('konto', s.art === 'abgelaufen' ? 'Du bist abgemeldet. Bis du dich unter „Mehr“ neu anmeldest, wird die Sammlung nicht im Konto gesichert.' : null,
    s.art === 'abgelaufen' ? { text: 'Zu „Mehr“', tun: () => { location.hash = '#/mehr'; } } : undefined));

  // Den Browser bitten, die Daten nicht von selbst zu löschen (wirkt je nach Browser).
  navigator.storage?.persist?.().catch(() => {});

  aufNeueVersionPruefen(true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') aufNeueVersionPruefen();
  });
  window.addEventListener('online', () => aufNeueVersionPruefen(true));
}
