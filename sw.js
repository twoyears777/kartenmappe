// Service Worker: App-Dateien „Netz zuerst“ (Updates kommen sofort an, offline hilft der Cache),
// Kartenbilder „Cache zuerst“ (ändern sich nie, sparen Daten).
const APP = 'kartenmappe-app-v1';
const BILDER = 'kartenmappe-bilder-v1';
const MAX_BILDER = 1500;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n !== APP && n !== BILDER).map((n) => caches.delete(n))))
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
    const alt = await cache.match(anfrage, { ignoreSearch: true });
    if (alt) return alt;
    throw fehler;
  }
}

async function bild(anfrage) {
  const cache = await caches.open(BILDER);
  const alt = await cache.match(anfrage);
  if (alt) return alt;
  const antwort = await fetch(anfrage);
  if (antwort.ok || antwort.type === 'opaque') {
    cache.put(anfrage, antwort.clone()).then(() => aufraeumen(cache)).catch(() => {});
  }
  return antwort;
}

async function aufraeumen(cache) {
  const schluessel = await cache.keys();
  for (const s of schluessel.slice(0, Math.max(0, schluessel.length - MAX_BILDER))) await cache.delete(s);
}
