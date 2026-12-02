// Durchklick-Prüfung im echten Browser (iPhone-Breite) mit echten Kartendaten.
// Aufruf: npm run ansehen  → Bilder in bilder-pruefung/, Fehler in der Ausgabe.
import { createRequire } from 'node:module';
// require statt import: findet auch ein global installiertes Playwright.
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';

const PORT = 8137;
const ZIEL = 'bilder-pruefung';
const server = spawn('node', ['werkzeuge/server.mjs'], { env: { ...process.env, PORT }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
await mkdir(ZIEL, { recursive: true });

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
const fehler = [];
let schritt = 0;

async function lauf(name, optionen, ablauf) {
  const kontext = await browser.newContext(optionen);
  const seite = await kontext.newPage();
  // Fehlende Bilder bei TCGdex (404) fängt die App selbst ab; gemeldet werden nur eigene Fehler.
  seite.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && fehler.push(`[${name}] ${m.text()}`));
  seite.on('response', (a) => a.status() >= 400 && a.url().includes('localhost') && fehler.push(`[${name}] ${a.status()} ${a.url()}`));
  seite.on('pageerror', (e) => fehler.push(`[${name}] ${e.message}`));
  const bild = async (titel) => {
    await seite.waitForLoadState('networkidle').catch(() => {});
    await seite.waitForTimeout(250);
    const breit = await seite.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (breit) fehler.push(`[${name}] ${titel}: Seite läuft seitlich über`);
    await seite.screenshot({ path: `${ZIEL}/${String(++schritt).padStart(2, '0')}-${name}-${titel}.png` });
  };
  await ablauf(seite, bild);
  await kontext.close();
}

async function rundgang(seite, bild) {
  await seite.goto(`http://localhost:${PORT}/`);
  await bild('leer');
  await seite.click('text=Karte suchen');
  await seite.fill('#suchfeld', 'Glurak');
  await seite.waitForSelector('.kachel');
  await bild('suche');
  await seite.click('[data-plus="sv03.5-006"]');
  await seite.click('.kachel[data-id="sv03.5-006"] .kachel-bild');
  await seite.waitForSelector('.varianten');
  await seite.click('[data-variante="holo"][data-schritt="1"]');
  await bild('kartenblatt');
  await seite.click('.blatt-zu');
  await seite.click('.tabs [data-tab="sets"]');
  await seite.waitForSelector('.setzeile');
  await bild('sets');
  await seite.goto(`http://localhost:${PORT}/#/set/sv03.5`);
  await seite.waitForSelector('#setkarten .kachel');
  for (const id of ['sv03.5-001', 'sv03.5-004', 'sv03.5-007', 'sv03.5-025']) await seite.click(`[data-plus="${id}"]`);
  await seite.waitForTimeout(1500);
  await bild('set');
  await seite.click('[data-filter="fehlt"]');
  await bild('set-fehlt');
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.waitForSelector('#liste .kachel');
  await seite.click('#aktualisieren');
  await seite.waitForSelector('#aktualisieren:not([disabled])');
  await bild('sammlung');
  await seite.click('.tabs [data-tab="mehr"]');
  await bild('mehr');
  const stand = await seite.evaluate(() => JSON.parse(localStorage.getItem('kartenmappe_stand')));
  const karten = Object.values(stand.karten);
  console.log(`${karten.length} Karten, ohne Preis: ${karten.filter((k) => !k.preis).length}, Verlauf: ${JSON.stringify(stand.verlauf)}`);
  console.log(karten.map((k) => `${k.name} ${JSON.stringify(k.varianten)} ${k.preis?.trend ?? '-'}`).join(' | '));
}

await lauf('iphone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, rundgang);
await lauf('dunkel', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, rundgang);
await lauf('breit', { viewport: { width: 1100, height: 800 } }, rundgang);

await browser.close();
server.kill();
console.log(fehler.length ? 'FEHLER:\n' + fehler.join('\n') : 'Keine Fehler.');
process.exit(fehler.length ? 1 : 0);
