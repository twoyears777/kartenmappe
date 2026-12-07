// Einstieg: Navigation über den Hash, Ansichten wechseln, Kartenblatt öffnen.
import { beiAenderung, vervollstaendigen, holeStand } from './zustand.js';
import * as sammlung from './ansicht/sammlung.js';
import * as suche from './ansicht/suche.js';
import * as sets from './ansicht/sets.js';
import * as mehr from './ansicht/mehr.js';
import * as wert from './ansicht/wert.js';
import * as bildlager from './daten/bildlager.js';
import * as einstellungen from './daten/einstellungen.js';
import { setVerzeichnis, holeVerzeichnis } from './daten/api.js';
import * as blatt from './ansicht/karte.js';
import * as wache from './wache.js';
import * as abgleichDienst from './abgleich-dienst.js';
import { bildFehlerEinrichten } from './ansicht/hilfen.js';

bildFehlerEinrichten(); // vor dem ersten Zeichnen: Bilder, die nicht laden, bekommen ihren Ersatz
const haupt = document.querySelector('#haupt');
const ansichten = {
  sammlung: { modul: sammlung, zeigen: (el) => sammlung.zeigen(el), tab: 'sammlung' },
  suche: { modul: suche, zeigen: (el) => suche.zeigen(el), tab: 'suche' },
  sets: { modul: sets, zeigen: (el) => sets.zeigen(el), tab: 'sets' },
  set: { modul: sets, zeigen: (el, arg) => sets.zeigenSet(el, arg), tab: 'sets' },
  wert: { modul: wert, zeigen: (el) => wert.zeigen(el), tab: 'wert' },
  mehr: { modul: mehr, zeigen: (el) => mehr.zeigen(el), tab: 'mehr' },
};
let aktuell = null;
let aktiv = null;
let blattPerKlick = false;

function zerlegen() {
  let teile;
  try {
    teile = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    teile = []; // unlesbare Adresse (z. B. abgeschnittener Link): zur Sammlung
  }
  let kartenId = null;
  const k = teile.indexOf('karte');
  if (k >= 0) {
    kartenId = teile[k + 1] || null;
    teile.splice(k);
  }
  const name = Object.hasOwn(ansichten, teile[0] ?? '') ? teile[0] : 'sammlung'; // hasOwn: „#/constructor“ ist keine Ansicht
  return { name, arg: teile[1] || '', kartenId };
}

function route() {
  const { name, arg, kartenId } = zerlegen();
  const schluessel = name + '/' + arg;
  if (schluessel !== aktuell) {
    aktuell = schluessel;
    aktiv = ansichten[name];
    // Woran Ansichten erkennen, ob sie gerade zu sehen sind (alle teilen sich dasselbe Element).
    haupt.dataset.ansicht = aktiv.tab;
    try {
      aktiv.zeigen(haupt, arg);
    } catch (fehler) {
      console.error(fehler);
      haupt.innerHTML = '<p class="hinweis">Diese Ansicht konnte nicht aufgebaut werden. Lade die Seite neu.</p>';
    }
    window.scrollTo(0, 0);
    for (const a of document.querySelectorAll('.tabs a')) {
      a.toggleAttribute('aria-current', a.dataset.tab === aktiv.tab);
    }
  }
  if (!kartenId) blattPerKlick = false;
  blatt.zeigen(kartenId);
}

// Merkt sich, ob das Blatt per Klick in der App geöffnet wurde (dann führt „Zurück“ heraus).
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href*="/karte/"]');
  if (link) blattPerKlick = true;
});

blatt.einrichten(() => {
  if (blattPerKlick) history.back();
  else location.replace(location.hash.replace(/\/karte\/.*$/, '') || '#/sammlung');
});

beiAenderung(() => {
  aktiv?.modul.aktualisieren();
  blatt.aktualisieren();
  bilderPlanen(60000);
});

// Andere Preisbasis gewählt: alle Werte neu zeichnen.
einstellungen.beiAenderung(() => {
  aktiv?.modul.aktualisieren();
  blatt.aktualisieren();
});

// Bilder der eigenen Karten auf dem Gerät halten (gegen Ausfälle der Kartendatenbank). Läuft im Hintergrund,
// kurz nach dem Start und eine Minute nach der letzten Änderung, jeweils für höchstens 40 neue Bilder.
let bilderUhr = null;
function bilderPlanen(ms) {
  clearTimeout(bilderUhr);
  bilderUhr = setTimeout(async () => {
    if (navigator.onLine === false) return;
    // Das Set-Verzeichnis kennt die englischen Ersatzbilder; ohne es geht es auch (nur deutsche Bilder).
    await Promise.race([setVerzeichnis().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    // Ohne Verzeichnis fehlen die englischen Ersatzbilder in der Liste: dann nichts entfernen, nur ergänzen.
    const ergebnis = await bildlager.abgleichen(holeStand().karten, { entfernen: Object.keys(holeVerzeichnis()).length > 0 });
    // Alles geladen, aber es fehlen noch mehr: in fünf Minuten die nächsten. Gab es Fehler: erst beim nächsten Anlass.
    if (ergebnis?.offen && ergebnis.geladen === ergebnis.offen) bilderPlanen(5 * 60 * 1000);
  }, ms);
}
window.addEventListener('online', () => bilderPlanen(10000));
bilderPlanen(8000);

wache.starten();
abgleichDienst.starten();
vervollstaendigen(); // holt nach, was beim letzten Mal ohne Netz eingetragen wurde

window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
