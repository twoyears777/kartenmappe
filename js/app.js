// Einstieg: Navigation über den Hash, Ansichten wechseln, Kartenblatt öffnen.
import { beiAenderung, vervollstaendigen } from './zustand.js';
import * as sammlung from './ansicht/sammlung.js';
import * as suche from './ansicht/suche.js';
import * as sets from './ansicht/sets.js';
import * as mehr from './ansicht/mehr.js';
import * as blatt from './ansicht/karte.js';
import * as wache from './wache.js';
import * as abgleichDienst from './abgleich-dienst.js';

const haupt = document.querySelector('#haupt');
const ansichten = {
  sammlung: { modul: sammlung, zeigen: (el) => sammlung.zeigen(el), tab: 'sammlung' },
  suche: { modul: suche, zeigen: (el) => suche.zeigen(el), tab: 'suche' },
  sets: { modul: sets, zeigen: (el) => sets.zeigen(el), tab: 'sets' },
  set: { modul: sets, zeigen: (el, arg) => sets.zeigenSet(el, arg), tab: 'sets' },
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
  const name = ansichten[teile[0]] ? teile[0] : 'sammlung';
  return { name, arg: teile[1] || '', kartenId };
}

function route() {
  const { name, arg, kartenId } = zerlegen();
  const schluessel = name + '/' + arg;
  if (schluessel !== aktuell) {
    aktuell = schluessel;
    aktiv = ansichten[name];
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
});

wache.starten();
abgleichDienst.starten();
vervollstaendigen(); // holt nach, was beim letzten Mal ohne Netz eingetragen wurde

window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
