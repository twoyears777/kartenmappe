// Service Worker.
// App-Dateien: beim Einrichten vorab in den Cache (damit die App schon nach dem ersten Öffnen ohne Internet startet),
//              danach „Netz zuerst“ (Updates kommen sofort an, ohne Netz hilft der Cache).
// Kartenbilder: „Cache zuerst“ (ändern sich nie, sparen Daten); gemerkt werden nur erfolgreich geladene Bilder.
//              Gesucht wird auch im Lager der eigenen Karten, das die App selbst füllt.
const APP = 'kartenmappe-app-v13';
const BILDER = 'kartenmappe-bilder-v2';
const MAX_BILDER = 1500;
const EIGENE = 'kartenmappe-eigene-bilder-v1'; // Bilder der eigenen Karten (js/daten/bildlager.js), wird nicht verdrängt

// Alle Dateien der App. tests/aufbau.test.mjs prüft, dass diese Liste vollständig ist.
const GRUNDAUSSTATTUNG = [
  './',
  'index.html',
  'manifest.json',
  'design/grund.css',
  'design/elemente.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'js/abgleich-dienst.js',
  'js/app.js',
  'js/version.js',
  'js/wache.js',
  'js/zustand.js',
  'js/ansicht/hilfen.js',
  'js/ansicht/karte.js',
  'js/ansicht/karte3d.js',
  'js/ansicht/konto.js',
  'js/ansicht/mehr.js',
  'js/ansicht/sammlung.js',
  'js/ansicht/scan.js',
  'js/ansicht/sets.js',
  'js/ansicht/suche.js',
  'js/ansicht/wert.js',
  'js/daten/api.js',
  'js/daten/bildlager.js',
  'js/daten/einstellungen.js',
  'js/daten/konfig.js',
  'js/daten/konto.js',
  'js/daten/kuerzel.js',
  'js/daten/varianten-tabelle.js',
  'js/daten/preisgedaechtnis.js',
  'js/daten/scan.js',
  'js/daten/speicher.js',
  'js/daten/wolke.js',
  'js/logik/abgleich-ablauf.js',
  'js/logik/abgleich.js',
  'js/logik/bildplan.js',
  'js/logik/filter.js',
  'js/logik/import.js',
  'js/logik/preise.js',
  'js/logik/karte3d.js',
  'js/logik/scan.js',
  'js/logik/sammlung.js',
  'js/logik/suche.js',
  'js/logik/tabelle.js',
  'js/logik/varianten.js',
  'js/logik/wertentwicklung.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(APP)
      // Jede Datei einzeln und am HTTP-Cache vorbei; eine fehlende Datei verhindert das Einrichten nicht.
      .then((cache) => Promise.allSettled(GRUNDAUSSTATTUNG.map((pfad) => fetch(pfad, { cache: 'no-cache' }).then((a) => (a.ok ? cache.put(pfad, a) : null)))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith('kartenmappe-') && ![APP, BILDER, EIGENE].includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const anfrage = e.request;
  if (anfrage.method !== 'GET') return;
  const url = new URL(anfrage.url);
  if (url.hostname === 'assets.tcgdex.net') {
    e.respondWith(bild(anfrage));
  } else if (url.origin === self.location.origin && !url.pathname.endsWith('/version.json')) {
    // version.json geht immer direkt ans Netz: daran erkennt die App neue Versionen.
    e.respondWith(appDatei(anfrage));
  }
});

async function appDatei(anfrage) {
  const cache = await caches.open(APP);
  try {
    const antwort = await fetch(anfrage, { cache: 'no-cache' });
    if (antwort.ok && antwort.type === 'basic') cache.put(anfrage, antwort.clone()).catch(() => {});
    return antwort;
  } catch (fehler) {
    const alt = (await cache.match(anfrage, { ignoreSearch: true }))
      || (anfrage.mode === 'navigate' ? await cache.match('index.html') : null);
    if (alt) return alt;
    throw fehler;
  }
}

async function bild(anfrage) {
  const cache = await caches.open(BILDER);
  const alt = (await cache.match(anfrage.url)) || (await (await caches.open(EIGENE)).match(anfrage.url));
  if (alt) return alt;
  // Mit CORS laden (der Bildserver erlaubt das): nur so ist erkennbar, ob wirklich ein Bild kam.
  // Fehlerantworten (404, 429, 5xx) werden nicht gemerkt, sonst bliebe ein Bild dauerhaft kaputt.
  const antwort = await fetch(anfrage.url, { mode: 'cors', credentials: 'omit' });
  // Abrufe des Bildlagers (fetch aus der App, kein <img>) legt die App selbst ab: nicht doppelt speichern
  // und nicht die angesehenen Bilder aus dem allgemeinen Cache verdrängen.
  if (anfrage.destination !== 'image') return antwort;
  if (antwort.ok) cache.put(anfrage.url, antwort.clone()).then(() => aufraeumen(cache)).catch(() => {});
  return antwort;
}

async function aufraeumen(cache) {
  const schluessel = await cache.keys();
  for (const s of schluessel.slice(0, Math.max(0, schluessel.length - MAX_BILDER))) await cache.delete(s);
}
