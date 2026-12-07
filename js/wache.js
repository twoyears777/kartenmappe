// Wache: fängt unerwartete Fehler ab, meldet Speicherprobleme und neue Versionen.
import { banner, melden } from './ansicht/hilfen.js';
import { holeSpeicherProblem, beiAenderung, startZustand, erinnerungFaellig, erinnerungSpaeter, letzteSicherung } from './zustand.js';
import { VERSION } from './version.js';
import { beiStatus, holeStatus } from './abgleich-dienst.js';

const protokoll = [];
let letztePruefung = 0;

export const fehlerProtokoll = () => [...protokoll];
export const geladeneVersion = () => VERSION;

function merken(text) {
  protokoll.push(`${new Date().toISOString().slice(11, 19)} ${String(text).slice(0, 300)}`);
  if (protokoll.length > 20) protokoll.shift();
}

async function versionHolen() {
  // Mit Zeitlimit: Eine hängende Verbindung (Funkloch) soll die Prüfung nicht für immer offen halten.
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), 15000);
  try {
    const antwort = await fetch('version.json?t=' + Date.now(), { cache: 'no-store', signal: abbruch.signal });
    if (!antwort.ok) throw new Error('version.json ' + antwort.status);
    return String((await antwort.json()).version || '');
  } finally {
    clearTimeout(uhr);
  }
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

// Behält der Browser die Daten dauerhaft? 'ja' | 'nein' | 'unbekannt' (ältere Browser, oder die Antwort steht noch aus).
// Bei 'nein' darf er sie von selbst löschen, etwa wenn der Platz knapp wird oder die Seite lange nicht geöffnet wurde.
let dauerhaft = 'unbekannt';
export const speicherDauerhaft = () => dauerhaft;
const dauerhaftHoerer = new Set();
export function beiDauerhaft(h) {
  dauerhaftHoerer.add(h);
  return () => dauerhaftHoerer.delete(h);
}
async function dauerhaftErbitten() {
  try {
    const lagerung = navigator.storage;
    if (!lagerung?.persist) return;
    // Erst fragen, ob es schon gilt; die Bitte selbst kann je nach Browser eine Rückfrage auslösen oder still abgelehnt werden.
    const ergebnis = (await lagerung.persisted?.()) || (await lagerung.persist());
    dauerhaft = ergebnis ? 'ja' : 'nein';
  } catch {
    dauerhaft = 'unbekannt';
  }
  for (const h of dauerhaftHoerer) h(dauerhaft);
}

// Ohne Konto liegt die Sammlung nur auf diesem Gerät: nach 30 Tagen ohne Sicherungsdatei daran erinnern.
function sicherungErinnern() {
  const angemeldet = !['aus', 'abgelaufen'].includes(holeStatus().art);
  if (!erinnerungFaellig(angemeldet)) return banner('sicherung', null);
  banner('sicherung',
    letzteSicherung()
      ? 'Deine Sammlung liegt nur auf diesem Gerät, und die letzte Sicherungsdatei ist über 30 Tage alt.'
      : 'Deine Sammlung liegt nur auf diesem Gerät. Speichere eine Sicherungsdatei oder melde dich an, damit nichts verloren geht.',
    [{ text: 'Zu „Mehr“', tun: () => { erinnerungSpaeter(); location.hash = '#/mehr'; } }, { text: 'Später', tun: erinnerungSpaeter }]);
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

  // Den Browser bitten, die Daten nicht von selbst zu löschen (wirkt je nach Browser); das Ergebnis steht unter „Mehr“.
  dauerhaftErbitten();

  sicherungErinnern();
  beiAenderung(sicherungErinnern);
  beiStatus(sicherungErinnern);

  aufNeueVersionPruefen(true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') aufNeueVersionPruefen();
  });
  window.addEventListener('online', () => aufNeueVersionPruefen(true));
}
