// Prüfung im echten Browser: Rundgang, Import, Sicherung, Fehlerfälle.
// Aufruf: npm run pruefen        – mit aufgezeichneten Antworten der Kartendatenbank (tests/muster/api),
//                                  dadurch immer gleich und ohne Last für TCGdex. Bilder sind Platzhalter.
//         LIVE=1 npm run pruefen – gegen die echte Kartendatenbank (für Bildschirmfotos und vor Veröffentlichungen)
//         LIVE=1 ARCA_DATEI=/pfad/export.csv npm run pruefen – zusätzlich mit einem echten Arca-Export
//         LIVE_KONTO=1 NUR=Konto npm run pruefen – Konto-Prüfungen gegen den echten Konto-Server, Kartendaten aus den Mustern
//         NUR=Import npm run pruefen – nur Prüfungen, deren Name den Text enthält
//         LIVE_KONTO=1 SCAN_FOTO=/pfad/foto.jpg NUR=Foto-Scan npm run pruefen – zusätzlich ein echtes Foto durch die echte Erkennung
//         NICHT=Konto npm run pruefen – ohne Prüfungen, deren Name den Text enthält (z. B. bei erschöpfter Registrierungs-Grenze)
// Bildschirmfotos landen in bilder-pruefung/.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { leseCsv } from '../js/logik/import.js';
// require statt import: findet auch ein global installiertes Playwright.
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 8137;
const LIVE = Boolean(process.env.LIVE);
const KONTO_ECHT = LIVE || Boolean(process.env.LIVE_KONTO); // echter Konto-Server (legt Wegwerf-Konten an und löscht sie wieder)
const CORS = { 'access-control-allow-origin': '*' };
const musterDatei = (pfad) => 'tests/muster/api/' + pfad.replace(/^\//, '').replace(/[^A-Za-z0-9.-]+/g, '_') + '.json';
const URL_APP = `http://localhost:${PORT}/`;
const ZIEL = 'bilder-pruefung';
const HANDY = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const server = spawn('node', ['werkzeuge/server.mjs'], { env: { ...process.env, PORT }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
await rm(ZIEL, { recursive: true, force: true });
await mkdir(ZIEL, { recursive: true });

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
const ergebnisse = [];

// ---------- Nachbau des Konto-Servers (nur ohne LIVE): Konten, Zugänge, eine Sammlung je Konto, Tagesstände ----------
const KONTO_SERVER = /^https:\/\/ooyidrnrxhbxlfohvxrm\.supabase\.co\//;
const konten = { nutzer: new Map(), zugaenge: new Map(), erneuerer: new Map(), sammlungen: new Map(), staende: new Map(), erfahrungen: new Map(), nr: 0 };
async function kontoServer(route) {
  const anfrage = route.request();
  const kopf = { ...CORS, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const antwort = (status, daten) => route.fulfill({ status, headers: kopf, contentType: 'application/json', body: daten === undefined ? '' : JSON.stringify(daten) });
  if (anfrage.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: kopf });
  const u = new URL(anfrage.url());
  const koerper = anfrage.postData() ? JSON.parse(anfrage.postData()) : undefined;
  const wer = konten.zugaenge.get((anfrage.headers().authorization || '').replace('Bearer ', ''));
  const sitzung = (id, name) => {
    const zugang = 'z' + ++konten.nr;
    konten.zugaenge.set(zugang, id);
    konten.erneuerer.set('e' + konten.nr, id);
    return { access_token: zugang, refresh_token: 'e' + konten.nr, expires_in: 3600, user: { id, user_metadata: { name } } };
  };
  if (u.pathname === '/functions/v1/registrieren') {
    if (konten.nutzer.has(koerper.name)) return antwort(409, { fehler: 'vergeben' });
    konten.nutzer.set(koerper.name, { id: 'id-' + koerper.name, passwort: koerper.passwort });
    return antwort(200, { ok: true });
  }
  if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
    const name = koerper.email.split('@')[0];
    const k = konten.nutzer.get(name);
    return k && k.passwort === koerper.password ? antwort(200, sitzung(k.id, name)) : antwort(400, { error_code: 'invalid_credentials' });
  }
  if (u.pathname === '/auth/v1/token') {
    const id = konten.erneuerer.get(koerper.refresh_token);
    if (!id) return antwort(400, { error_code: 'refresh_token_not_found' });
    konten.erneuerer.delete(koerper.refresh_token);
    return antwort(200, sitzung(id, id.replace('id-', '')));
  }
  if (u.pathname === '/auth/v1/logout') return antwort(204);
  if (!wer) return antwort(401, { message: 'JWT expired' });
  if (u.pathname === '/auth/v1/user') {
    [...konten.nutzer.values()].find((k) => k.id === wer).passwort = koerper.password;
    return antwort(200, { id: wer });
  }
  if (u.pathname === '/rest/v1/rpc/konto_loeschen') {
    for (const [n, k] of konten.nutzer) if (k.id === wer) konten.nutzer.delete(n);
    konten.sammlungen.delete(wer);
    konten.staende.delete(wer);
    konten.erfahrungen.delete(wer);
    return antwort(204);
  }
  // Foto-Scan: Erfahrungen mit der Ausführung – dieselben Regeln wie in der Datenbank (Migration scan_erfahrungen)
  if (u.pathname === '/rest/v1/scan_erfahrungen') {
    if (anfrage.method() === 'GET') return antwort(200, konten.erfahrungen.get(wer) || []);
    if (anfrage.method() !== 'POST') return antwort(403, { code: '42501' });
    const ausfuehrung = ['normal', 'holo', 'reverse', 'firstEdition'];
    const erlaubt = ['karte', 'selten', 'verfuegbar', 'gesehen', 'vorschlag', 'grund', 'richtig'];
    if (Object.keys(koerper).some((k) => !erlaubt.includes(k))) return antwort(403, { code: '42501' });
    const passt = /^[A-Za-z0-9.-]{3,40}$/.test(koerper.karte) && typeof koerper.selten === 'string' && koerper.selten.length <= 60
      && /^[nhre]{2,4}$/.test(koerper.verfuegbar) && /^[nhru][jnu][jnu]$/.test(koerper.gesehen) && ausfuehrung.includes(koerper.vorschlag)
      && ['erfahrung', 'gesehen', 'glanz', 'standard'].includes(koerper.grund) && ausfuehrung.includes(koerper.richtig);
    if (!passt) return antwort(400, { code: '23514' });
    konten.erfahrungen.set(wer, [...(konten.erfahrungen.get(wer) || []), koerper]);
    return antwort(201);
  }
  if (u.pathname === '/rest/v1/sammlung_staende') return antwort(200, konten.staende.get(wer) || []);
  if (u.pathname === '/rest/v1/sammlungen') {
    const zeile = konten.sammlungen.get(wer);
    const tagesstand = (daten) => konten.staende.set(wer, [{ tag: new Date().toISOString().slice(0, 10), daten }, ...(konten.staende.get(wer) || []).filter((z) => z.tag !== new Date().toISOString().slice(0, 10))]);
    if (anfrage.method() === 'GET') return antwort(200, zeile ? [zeile] : []);
    if (anfrage.method() === 'POST') {
      if (![...konten.nutzer.values()].some((k) => k.id === wer)) return antwort(409, { code: '23503' }); // Konto gelöscht
      if (zeile) return antwort(409, { code: '23505' });
      konten.sammlungen.set(wer, { daten: koerper.daten, fassung: 1, geaendert: new Date().toISOString() });
      tagesstand(koerper.daten);
      return antwort(201, [{ fassung: 1 }]);
    }
    if (anfrage.method() === 'PATCH') {
      if (!zeile || 'eq.' + zeile.fassung !== u.searchParams.get('fassung')) return antwort(200, []);
      // wie der Server (Migration format_schutz): kein Rückschritt auf ein älteres Speicherformat
      const format = (d) => (typeof d?.version === 'number' ? d.version : 0);
      if (format(koerper.daten) < format(zeile.daten)) return antwort(400, { code: 'P0001', message: `format: im Konto liegt Format ${format(zeile.daten)}, gesendet wurde Format ${format(koerper.daten)}` });
      zeile.daten = koerper.daten;
      zeile.fassung += 1;
      tagesstand(koerper.daten);
      return antwort(200, [{ fassung: zeile.fassung }]);
    }
  }
  return antwort(404, {});
}
let bildNr = 0;

// Führt eine benannte Prüfung in einem frischen Browser-Profil aus.
async function pruefung(name, ablauf, optionen = HANDY) {
  if (process.env.NUR && !name.includes(process.env.NUR)) return; // NUR=Export prüft nur passende Prüfungen
  if (process.env.NICHT && name.includes(process.env.NICHT)) return; // NICHT=Konto lässt passende Prüfungen aus
  const kontext = await browser.newContext({ serviceWorkers: 'block', ...optionen, acceptDownloads: true });
  if (!LIVE) {
    await kontext.route(/^https:\/\/api\.tcgdex\.net\//, async (r) => {
      const u = new URL(r.request().url());
      const pfad = decodeURIComponent(u.pathname.replace('/v2/de', '') + u.search);
      try {
        await r.fulfill({ contentType: 'application/json', headers: CORS, body: await readFile(musterDatei(pfad)) });
      } catch {
        await r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: '{"fehler":"kein Muster für ' + pfad + '"}' });
      }
    });
    await kontext.route(/^https:\/\/assets\.tcgdex\.net\//, (r) => r.fulfill({ path: 'icons/icon-192.png', contentType: 'image/png', headers: CORS }));
    if (!KONTO_ECHT) await kontext.route(KONTO_SERVER, kontoServer);
  }
  const seite = await kontext.newPage();
  const fehler = [];
  // Fehlende Bilder bei TCGdex (404) fängt die App selbst ab; gemeldet werden nur eigene Fehler.
  seite.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && fehler.push('Konsole: ' + m.text()));
  seite.on('pageerror', (e) => fehler.push('Skriptfehler: ' + e.message));
  seite.on('response', (a) => a.status() >= 400 && a.url().includes('localhost') && fehler.push(`${a.status()} ${a.url()}`));
  const bild = async (titel) => {
    await seite.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await seite.waitForTimeout(300);
    // Auf dem Handy wächst die Fensterbreite mit, wenn etwas übersteht (die Seite wird verkleinert): darum auch gegen
    // die eingestellte Breite prüfen.
    const soll = seite.viewportSize().width;
    const breit = await seite.evaluate((soll) => document.documentElement.scrollWidth > window.innerWidth + 1 || window.innerWidth > soll + 1, soll);
    if (breit) fehler.push(`${titel}: Seite läuft seitlich über`);
    await seite.screenshot({ path: `${ZIEL}/${String(++bildNr).padStart(2, '0')}-${titel}.png` });
  };
  // Weitere „Geräte“ (eigene Browser-Profile) für Prüfungen mit mehreren Geräten.
  const weitere = [];
  const neuesGeraet = async () => {
    const k = await browser.newContext({ serviceWorkers: 'block', ...optionen });
    if (!LIVE) {
      await k.route(/^https:\/\/api\.tcgdex\.net\//, async (r) => {
        const u = new URL(r.request().url());
        try {
          await r.fulfill({ contentType: 'application/json', headers: CORS, body: await readFile(musterDatei(decodeURIComponent(u.pathname.replace('/v2/de', '') + u.search))) });
        } catch {
          await r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: '{}' });
        }
      });
      await k.route(/^https:\/\/assets\.tcgdex\.net\//, (r) => r.fulfill({ path: 'icons/icon-192.png', contentType: 'image/png', headers: CORS }));
      if (!KONTO_ECHT) await k.route(KONTO_SERVER, kontoServer);
    }
    const s2 = await k.newPage();
    s2.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && fehler.push('Konsole (weiteres Gerät): ' + m.text()));
    s2.on('pageerror', (e) => fehler.push('Skriptfehler (weiteres Gerät): ' + e.message));
    weitere.push(k);
    return s2;
  };
  const start = Date.now();
  try {
    await ablauf(seite, bild, kontext, fehler, neuesGeraet);
    if (fehler.length) throw new Error(fehler.join('\n'));
    ergebnisse.push({ name, ok: true, ms: Date.now() - start });
    console.log(`ok   ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    await seite.screenshot({ path: `${ZIEL}/FEHLER-${name.replace(/[^a-z0-9]+/gi, '-')}.png` }).catch(() => {});
    let n = 1;
    for (const k of weitere) for (const s2 of k.pages()) await s2.screenshot({ path: `${ZIEL}/FEHLER-${name.replace(/[^a-z0-9]+/gi, '-')}-geraet${++n}.png` }).catch(() => {});
    ergebnisse.push({ name, ok: false, grund: e.message });
    console.log(`FEHLER ${name}\n     ${e.message.split('\n').join('\n     ')}`);
  }
  for (const k of weitere) await k.close();
  await kontext.close();
}

const stand = (seite) => seite.evaluate(() => JSON.parse(localStorage.getItem('kartenmappe_stand')));
// Wartet, bis eine (auch asynchrone) Bedingung im Browser wahr ist. Achtung: page.waitForFunction wartet bei
// async-Funktionen nicht, weil schon das Versprechen als „wahr“ gilt.
async function warteBis(seite, bedingung, arg, zeit = 20000, was = 'Bedingung') {
  const ende = Date.now() + zeit;
  for (;;) {
    if (await seite.evaluate(bedingung, arg).catch(() => false)) return;
    if (Date.now() > ende) throw new Error('Zeitüberschreitung beim Warten auf: ' + was);
    await new Promise((r) => setTimeout(r, 250));
  }
}
const SW_APP_CACHE = (await readFile('sw.js', 'utf8')).match(/const APP = '([^']+)'/)[1];
const text = (seite, wahl) => seite.locator(wahl).first().innerText();
const dialoge = (seite, annehmen = true) => seite.on('dialog', (d) => (annehmen ? d.accept() : d.dismiss()));

// ---------- 1. Rundgang: suchen, eintragen, rückgängig, Kartenblatt, Set, neu laden ----------
async function rundgang(seite, bild) {
  await seite.goto(URL_APP);
  await seite.waitForSelector('.leer');
  await bild('leer');
  await seite.click('text=Karte suchen');
  await seite.fill('#suchfeld', 'Glurak');
  await seite.waitForSelector('.kachel[data-id="sv03.5-006"]');
  await bild('suche');
  await seite.click('[data-plus="sv03.5-006"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-006"] .marke');
  assert.equal(await text(seite, '.kachel[data-id="sv03.5-006"] .marke'), '1×');
  // Rückgängig nimmt das Exemplar wieder heraus
  await seite.click('.meldung button');
  await seite.waitForSelector('.kachel[data-id="sv03.5-006"] .marke', { state: 'detached' });
  assert.equal(Object.keys((await stand(seite)).karten).length, 0, 'Rückgängig leert die Sammlung wieder');
  await seite.click('[data-plus="sv03.5-006"]');
  // Die Karte gibt es nur als Holo: das schnelle Plus muss nach dem Nachladen auf Holo umbuchen.
  await seite.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-006']?.preis, null, { timeout: 90000 });
  assert.deepEqual((await stand(seite)).karten['sv03.5-006'].varianten, { holo: 1 });
  // Kartenblatt
  await seite.click('.kachel[data-id="sv03.5-006"] .kachel-bild');
  await seite.waitForSelector('.varianten');
  await seite.click('[data-variante="holo"][data-schritt="1"]');
  assert.equal(await text(seite, '.variante output'), '2');
  assert.match(await text(seite, '.blatt-summe'), /€/);
  await bild('kartenblatt');
  await seite.keyboard.press('Escape');
  await seite.waitForSelector('#blatt', { state: 'hidden' });
  assert.ok(!seite.url().includes('/karte/'), 'Schließen führt zur Suche zurück');
  assert.equal(await seite.inputValue('#suchfeld'), 'Glurak', 'Suchbegriff bleibt erhalten');
  // Sets
  await seite.click('.tabs [data-tab="sets"]');
  await seite.waitForSelector('.setzeile');
  assert.match(await text(seite, '.setzeile'), /151/, 'angefangenes Set steht oben');
  await bild('sets');
  await seite.click('.setzeile');
  await seite.waitForSelector('#setkarten .kachel');
  for (const id of ['sv03.5-001', 'sv03.5-004', 'sv03.5-007', 'sv03.5-025']) await seite.click(`[data-plus="${id}"]`);
  await seite.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).every((k) => k.preis), null, { timeout: 90000 });
  assert.match(await text(seite, '#setstand'), /5 von \d+ Karten/);
  await bild('set');
  await seite.click('[data-filter="fehlt"]');
  assert.equal(await seite.locator('#setkarten .kachel[data-id="sv03.5-001"]').count(), 0, 'Filter „Fehlt“ blendet vorhandene aus');
  await seite.click('[data-filter="habe"]');
  assert.equal(await seite.locator('#setkarten .kachel').count(), 5);
  // Sammlung, neu laden: alles noch da
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.waitForSelector('#liste .kachel');
  await seite.reload();
  await seite.waitForSelector('#liste .kachel');
  assert.equal(await seite.locator('#liste .kachel').count(), 5, 'nach dem Neuladen sind alle Karten da');
  assert.match(await text(seite, '.kopf-zahlen'), /6 Karten · 5 verschiedene/);
  await seite.selectOption('[data-filter="sortierung"]', 'wert');
  assert.equal(await seite.locator('#liste .kachel').first().getAttribute('data-id'), 'sv03.5-006', 'teuerste Karte zuerst');
  await seite.fill('#filter', 'pika');
  assert.equal(await seite.locator('#liste .kachel').count(), 1);
  await seite.fill('#filter', '');
  await bild('sammlung');
  // Unlesbare Adresse (abgeschnittener Link) führt zur Sammlung statt zu einer leeren Seite
  await seite.goto(URL_APP + '#/set/%E0');
  await seite.reload();
  await seite.waitForSelector('#liste .kachel');
  // Direkter Link auf ein Kartenblatt, Schließen ohne Verlauf
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-025');
  await seite.waitForSelector('.varianten');
  await seite.click('.blatt-zu');
  await seite.waitForSelector('#blatt', { state: 'hidden' });
  assert.ok(seite.url().endsWith('#/sammlung'));
}

// ---------- 2. Import aus Arca: Vorschau, Übernehmen, Vervollständigen, Zurückholen ----------
async function importPruefen(seite, bild) {
  dialoge(seite);
  await seite.goto(URL_APP + '#/mehr');
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.waitForSelector('.bericht');
  const bericht = await text(seite, '.bericht');
  assert.match(bericht, /8 Karten \(6 verschiedene\) aus 2 Sets/);
  assert.match(bericht, /1 Zeile wird nicht übernommen/);
  await bild('import-vorschau');
  await seite.click('#uebernehmen-ersetzen');
  await seite.waitForSelector('#liste .kachel');
  // Vervollständigen: jede Karte bekommt Bild und echten Preis
  await seite.waitForFunction(() => {
    const s = JSON.parse(localStorage.getItem('kartenmappe_stand'));
    return s.preiseStand && Object.values(s.karten).every((k) => k.bild && k.preis && k.preis.quelle !== 'import');
  }, null, { timeout: 60000 });
  const s = await stand(seite);
  assert.equal(Object.keys(s.karten).length, 6);
  assert.deepEqual(s.karten['sv03.5-001'].varianten, { normal: 1, reverse: 1 });
  assert.deepEqual(s.karten['sv03.5-004'].varianten, { normal: 2 });
  assert.equal(s.karten['sv03.5-004'].merkmale.length, 2);
  assert.deepEqual(s.karten['sv03.5-006'].varianten, { holo: 1 });
  assert.equal(s.karten['sv03.5-006'].merkmale[0].erwerb, 'gekauft');
  assert.equal(new Date(s.karten['sv03.5-001'].seit).getDate(), 20);
  assert.match(await text(seite, '.kopf-zahlen'), /8 Karten · 6 verschiedene/);
  await bild('import-sammlung');
  // Angaben je Exemplar im Kartenblatt
  await seite.click('.kachel[data-id="sv03.5-004"] .kachel-bild');
  await seite.waitForSelector('.merkmale');
  assert.match(await text(seite, '.merkmale'), /Zustand Played \(PL\)/);
  await bild('import-kartenblatt');
  await seite.click('.blatt-zu');
  // Zweiter Import „hinzufügen“ verdoppelt die Mengen
  await seite.goto(URL_APP + '#/mehr');
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.click('#uebernehmen-hinzu');
  await seite.waitForSelector('#liste .kachel');
  assert.match(await text(seite, '.kopf-zahlen'), /16 Karten · 6 verschiedene/);
  // Zurückholen
  await seite.click('.tabs [data-tab="mehr"]');
  await seite.waitForSelector('#fruehere li');
  assert.equal(await seite.locator('#fruehere li').count(), 1);
  assert.match(await text(seite, '#fruehere li'), /Vor: Import \(hinzugefügt\)[\s\S]*8 Karten, 6 verschiedene/);
  await seite.click('#zurueck');
  await seite.click('.tabs [data-tab="sammlung"]');
  assert.match(await text(seite, '.kopf-zahlen'), /8 Karten · 6 verschiedene/);
  // Das Zurückholen lässt sich selbst zurücknehmen: Der Stand von eben (16 Karten) steht jetzt in der Liste.
  await seite.click('.tabs [data-tab="mehr"]');
  await seite.waitForSelector('#fruehere li');
  assert.equal(await seite.locator('#fruehere li').count(), 1, 'der zurückgeholte Stand steht nicht doppelt da');
  assert.match(await text(seite, '#fruehere li'), /Vor: Früheren Stand zurückgeholt[\s\S]*16 Karten, 6 verschiedene/);
  await seite.click('#zurueck');
  assert.match(await text(seite, '#fruehere li'), /8 Karten, 6 verschiedene/);
  assert.equal(Object.values((await stand(seite)).karten).reduce((n, k) => n + Object.values(k.varianten).reduce((a, b) => a + b, 0), 0), 16);
  // Dritter großer Schritt: Jetzt stehen zwei Stände zur Wahl; dazu der Stand vom Tagesbeginn (hier: von Hand hinterlegt).
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.click('#uebernehmen-hinzu');
  await seite.waitForSelector('#liste .kachel');
  await seite.evaluate(() => {
    const k = { id: 'sv03.5-006', name: 'Glurak-ex', setId: 'sv03.5', nr: '006', varianten: { holo: 1 }, seit: 5, geaendert: 5 };
    localStorage.setItem('kartenmappe_sicherung_tag', JSON.stringify({ version: 3, karten: { 'sv03.5-006': k }, entfernt: {}, verlauf: [] }));
  });
  await seite.click('.tabs [data-tab="mehr"]');
  await seite.waitForSelector('#fruehere li');
  const zeilen = await seite.locator('#fruehere li').allInnerTexts();
  assert.equal(zeilen.length, 3, zeilen.join(' | '));
  assert.match(zeilen[0], /Vor: Import \(hinzugefügt\)[\s\S]*16 Karten/);
  assert.match(zeilen[1], /Vor: Früheren Stand zurückgeholt[\s\S]*8 Karten/);
  assert.match(zeilen[2], /Beginn des Tages[\s\S]*1 Karte, 1 verschiedene/);
  await bild('fruehere-staende');
  // Den älteren der beiden zurückholen: Der jetzige (24) rückt nach vorn, der gewählte verschwindet aus der Liste.
  await seite.click('#fruehere li:nth-child(2) [data-zurueck]');
  await seite.waitForFunction(() => document.querySelectorAll('#fruehere li').length === 3 && /24 Karten/.test(document.querySelector('#fruehere li').textContent));
  assert.match(await text(seite, '#fruehere li:nth-child(2)'), /16 Karten/);
  assert.equal(Object.keys((await stand(seite)).karten).length, 6);
  // Stand vom Tagesbeginn zurückholen
  await seite.click('#fruehere li:nth-child(3) [data-zurueck]');
  await warteBis(seite, () => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).join() === 'sv03.5-006', null, 5000, 'Tagesstand zurückgeholt');
  assert.match(await text(seite, '#fruehere li'), /Vor: Stand vom Tagesbeginn zurückgeholt[\s\S]*8 Karten/);
  await seite.click('#zurueck');
  await seite.click('.tabs [data-tab="sammlung"]');
  assert.match(await text(seite, '.kopf-zahlen'), /8 Karten · 6 verschiedene/);
  // Falsche Datei wird abgelehnt, nichts ändert sich
  await seite.click('.tabs [data-tab="mehr"]');
  let meldung = '';
  seite.once('dialog', (d) => { meldung = d.message(); });
  await seite.setInputFiles('#csv', 'package.json');
  await seite.waitForTimeout(400);
  assert.match(meldung, /kenne ich noch nicht/);
  assert.equal(Object.keys((await stand(seite)).karten).length, 6);
}

// ---------- 3. Sicherungsdatei: speichern, löschen, einspielen ----------
async function sicherungPruefen(seite, bild) {
  dialoge(seite);
  // Ob der Browser die Daten dauerhaft behält, bestimmt hier die Prüfung (ein Merkzettel im Speicher).
  await seite.addInitScript(() => {
    const antwort = async () => localStorage.getItem('pruef_dauerhaft') === 'ja';
    try {
      Object.defineProperty(navigator.storage, 'persist', { value: antwort, configurable: true });
      Object.defineProperty(navigator.storage, 'persisted', { value: antwort, configurable: true });
    } catch { /* dann gilt, was der Browser sagt */ }
  });
  await seite.goto(URL_APP + '#/mehr');
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.click('#uebernehmen-ersetzen');
  await seite.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).preiseStand, null, { timeout: 60000 });
  const vorher = await stand(seite);
  await seite.click('.tabs [data-tab="mehr"]');
  const [download] = await Promise.all([seite.waitForEvent('download'), seite.click('#export')]);
  assert.match(download.suggestedFilename(), /^kartenmappe-\d{4}-\d{2}-\d{2}\.json$/);
  const pfad = await download.path();
  const inhalt = JSON.parse(await readFile(pfad, 'utf8'));
  assert.equal(Object.keys(inhalt.karten).length, 6);
  assert.match(await text(seite, 'main'), /Zuletzt als Datei exportiert: heute/);
  await seite.click('#leeren');
  await seite.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).length === 0);
  await seite.setInputFiles('#import', pfad);
  await seite.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).length === 6);
  // Eine Datei, die wie eine Sicherung aussieht, aber keine lesbaren Karten enthält, darf die Sammlung nicht leeren.
  for (const unsinn of ['{"karten":[{"name":"x"}]}', '{"karten":{"a-1":{"anzahl":2}}}', '{"andere":"app"}', 'kein json']) {
    let meldung = '';
    seite.once('dialog', (d) => { meldung = d.message(); });
    await seite.setInputFiles('#import', { name: 'falsch.json', mimeType: 'application/json', buffer: Buffer.from(unsinn) });
    await seite.waitForTimeout(300);
    assert.match(meldung, /keine (lesbaren Karten|Sicherungsdatei)/, unsinn);
    assert.equal(Object.keys((await stand(seite)).karten).length, 6, 'Sammlung bleibt unverändert: ' + unsinn);
  }
  const nachher = await stand(seite);
  for (const id of Object.keys(vorher.karten)) {
    assert.deepEqual(nachher.karten[id].varianten, vorher.karten[id].varianten);
    assert.deepEqual(nachher.karten[id].merkmale, vorher.karten[id].merkmale);
    assert.deepEqual(nachher.karten[id].preis, vorher.karten[id].preis);
  }

  // Erinnerung ohne Konto: erst nach 30 Tagen ohne Sicherungsdatei, nach „Später“ eine Woche Ruhe.
  const TAG = 86400000;
  const erinnerung = seite.locator('.banner[data-kennung="sicherung"]');
  const merk = (werte) => seite.evaluate((w) => {
    for (const [k, v] of Object.entries(w)) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, String(v));
  }, werte);
  const neuLaden = async () => { await seite.reload(); await seite.waitForSelector('#export'); };
  assert.equal(await erinnerung.count(), 0, 'heute gesichert: kein Hinweis');
  assert.ok(Number(await seite.evaluate(() => localStorage.getItem('kartenmappe_ohne_sicherung_seit'))) > Date.now() - 600000, 'die Frist läuft, seit Karten da sind');
  await merk({ kartenmappe_export_zeit: Date.now() - 29 * TAG, kartenmappe_ohne_sicherung_seit: Date.now() - 60 * TAG });
  await neuLaden();
  assert.equal(await erinnerung.count(), 0, '29 Tage: noch kein Hinweis');
  await merk({ kartenmappe_export_zeit: Date.now() - 31 * TAG });
  await neuLaden();
  await erinnerung.waitFor();
  assert.match(await erinnerung.textContent(), /nur auf diesem Gerät.*über 30 Tage alt/);
  assert.deepEqual(await erinnerung.locator('button').allTextContents(), ['Zu „Mehr“', 'Später']);
  await bild('sicherung-erinnerung');
  await erinnerung.locator('button', { hasText: 'Später' }).click();
  assert.equal(await erinnerung.count(), 0);
  await neuLaden();
  assert.equal(await erinnerung.count(), 0, 'nach „Später“ bleibt eine Woche Ruhe');
  await merk({ kartenmappe_erinnert: Date.now() - 8 * TAG, kartenmappe_export_zeit: null });
  await seite.goto(URL_APP + '#/sammlung');
  await seite.reload();
  await erinnerung.waitFor();
  assert.match(await erinnerung.textContent(), /Speichere eine Sicherungsdatei oder melde dich an/);
  await erinnerung.locator('button', { hasText: 'Mehr' }).click();
  await seite.waitForSelector('#export');
  assert.equal(await erinnerung.count(), 0, 'der Weg zu „Mehr“ räumt den Hinweis weg');
  assert.match(await text(seite, 'main'), /Du hast noch keine Sicherungsdatei gespeichert/);
  // Sichern beendet die Erinnerung sofort.
  await merk({ kartenmappe_erinnert: Date.now() - 8 * TAG });
  await neuLaden();
  await erinnerung.waitFor();
  await Promise.all([seite.waitForEvent('download'), seite.click('#export')]);
  await warteBis(seite, () => !document.querySelector('.banner[data-kennung="sicherung"]'), null, 5000, 'Hinweis verschwindet nach dem Sichern');
  // Leere Sammlung: nie ein Hinweis, auch wenn die Merkzettel alt sind.
  await merk({ kartenmappe_export_zeit: Date.now() - 90 * TAG, kartenmappe_erinnert: null });
  await neuLaden();
  await erinnerung.waitFor();
  await seite.click('#leeren');
  await warteBis(seite, () => !document.querySelector('.banner[data-kennung="sicherung"]'), null, 5000, 'leere Sammlung: kein Hinweis');
  await seite.click('#zurueck');
  await erinnerung.waitFor();
  await erinnerung.locator('button', { hasText: 'Später' }).click();

  // Vor dem Ersetzen durch einen Import: ohne Konto bietet die Vorschau an, vorher eine Sicherungsdatei zu speichern.
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.waitForSelector('#export-vorher');
  const [vorab] = await Promise.all([seite.waitForEvent('download'), seite.click('#export-vorher')]);
  assert.equal(Object.keys(JSON.parse(await readFile(await vorab.path(), 'utf8')).karten).length, 6);
  await seite.waitForSelector('#uebernehmen-ersetzen'); // die Vorschau steht noch
  await bild('import-vorher-sichern');
  await seite.click('#vorschau-abbrechen');

  // Sagt der Browser nicht zu, die Daten dauerhaft zu behalten, steht das (ohne Konto) bei der Sicherungsdatei.
  await seite.waitForSelector('#nicht-dauerhaft');
  assert.match(await text(seite, '#nicht-dauerhaft'), /darf sie von selbst löschen.*Home-Bildschirm/);
  assert.match(await seite.locator('#diagnose').textContent(), /Speicher dauerhaft: nein/);
  await bild('speicher-nicht-dauerhaft');
  await merk({ pruef_dauerhaft: 'ja' });
  await neuLaden();
  await warteBis(seite, () => /Speicher dauerhaft: ja/.test(document.querySelector('#diagnose')?.textContent || ''), null, 5000, 'Antwort des Browsers');
  assert.equal(await seite.locator('#nicht-dauerhaft').count(), 0);
}

// ---------- 4. Beschädigter Speicher ----------
async function defektPruefen(seite, bild) {
  await seite.goto(URL_APP);
  await seite.evaluate(() => {
    const gut = { version: 2, karten: { 'sv03.5-025': { id: 'sv03.5-025', name: 'Pikachu', setId: 'sv03.5', setName: '151', nr: '025', varianten: { normal: 3 }, seit: 1, preis: { trend: 0.23 } } }, verlauf: [] };
    localStorage.setItem('kartenmappe_sicherung_tag', JSON.stringify(gut));
    localStorage.setItem('kartenmappe_sicherung_datum', '2000-01-01');
    localStorage.setItem('kartenmappe_stand', '{"karten":{"sv03.5-025":{"varian');
  });
  await seite.reload();
  await seite.waitForSelector('.banner');
  assert.match(await text(seite, '.banner'), /beschädigt/);
  await seite.waitForSelector('#liste .kachel');
  assert.match(await text(seite, '.kopf-zahlen'), /3 Karten/);
  await bild('wiederhergestellt');
  assert.equal(await seite.evaluate(() => localStorage.getItem('kartenmappe_defekt')), '{"karten":{"sv03.5-025":{"varian');
  // Ganz ohne Sicherung: leer starten, deutlich sagen, Rohdaten aufheben
  await seite.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('kartenmappe_stand', 'kaputt');
  });
  await seite.reload();
  await seite.waitForSelector('.banner');
  assert.match(await text(seite, '.banner'), /nicht wiederherstellen/);
  await seite.waitForSelector('.leer');
  assert.equal(await seite.evaluate(() => localStorage.getItem('kartenmappe_defekt')), 'kaputt');
}

// ---------- 5. Ohne Verbindung zur Kartendatenbank ----------
async function offlinePruefen(seite, bild, kontext) {
  await seite.goto(URL_APP + '#/sets');
  await seite.waitForSelector('.setzeile');
  await seite.goto(URL_APP + '#/set/sv03.5');
  await seite.waitForSelector('#setkarten .kachel');
  await seite.click('[data-plus="sv03.5-025"]');
  await seite.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-025']?.preis, null, { timeout: 90000 });
  await seite.reload();
  await seite.waitForSelector('#setkarten .kachel');
  await kontext.route(/tcgdex\.net/, (r) => r.abort());
  // Ein noch nie geladenes Set zeigt einen verständlichen Fehler
  await seite.goto(URL_APP + '#/set/sv04');
  await seite.waitForSelector('#nochmal', { timeout: 30000 });
  assert.match(await text(seite, 'main'), /nicht erreichbar/);
  // Bereits geladene Sets kommen aus dem Cache
  await seite.goto(URL_APP + '#/sets');
  await seite.waitForSelector('.setzeile');
  await seite.click('.setzeile');
  await seite.waitForSelector('#setkarten .kachel', { timeout: 20000 });
  // Eintragen geht auch ohne Netz, der Preis kommt später
  await seite.click('[data-plus="sv03.5-001"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-001"] .marke');
  // Ohne Netz noch nie nachgeladen: Die mitgelieferte Tabelle sagt, was es gibt (Bisasam: Normal und Reverse)
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-001');
  await seite.waitForSelector('.varianten', { timeout: 30000 });
  assert.deepEqual(await seite.$$eval('[data-variante][data-schritt="1"]', (l) => l.map((e) => e.dataset.variante)), ['normal', 'reverse']);
  await seite.click('#andere-ausfuehrung');
  assert.deepEqual(await seite.$$eval('[data-variante][data-schritt="1"]', (l) => l.map((e) => e.dataset.variante)), ['normal', 'holo', 'reverse', 'firstEdition']);
  assert.match(await text(seite, '.blatt-inhalt'), /weiß die App noch nicht/);
  await seite.click('.blatt-zu');
  // Eigene Karte lässt sich mit gespeicherten Daten öffnen und zählen
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-025');
  await seite.waitForSelector('.varianten', { timeout: 30000 });
  assert.match(await text(seite, '.blatt-inhalt'), /gespeicherten Daten/);
  await seite.click('[data-variante="normal"][data-schritt="1"]');
  assert.equal(await text(seite, '.variante output'), '2');
  await bild('offline-kartenblatt');
  await seite.click('.blatt-zu');
  // Gespeicherte Ausführungen sind veraltet (Fall DLR 001: nur „Normal“ gemerkt, es gibt sie auch als Reverse).
  // Die Tabelle ergänzt Reverse; „Andere Ausführung eintragen“ bietet alle Ausführungen an, auch ohne Netz.
  await seite.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('kartenmappe_stand'));
    st.karten['sv03.5-025'].verfuegbar = ['normal'];
    localStorage.setItem('kartenmappe_stand', JSON.stringify(st));
  });
  await seite.reload();
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-025');
  await seite.waitForSelector('.varianten', { timeout: 30000 });
  const plusVarianten = () => seite.$$eval('[data-variante][data-schritt="1"]', (l) => l.map((e) => e.dataset.variante));
  assert.deepEqual(await plusVarianten(), ['normal', 'reverse'], 'Tabelle ergänzt Reverse');
  await seite.click('#andere-ausfuehrung');
  assert.deepEqual(await plusVarianten(), ['normal', 'holo', 'reverse', 'firstEdition']);
  assert.equal(await seite.evaluate(() => document.activeElement?.dataset.variante), 'holo', 'Fokus springt auf die erste weitere Ausführung');
  assert.match(await text(seite, '.blatt-inhalt'), /nur als Normal und Reverse Holo\./);
  await seite.click('[data-variante="reverse"][data-schritt="1"]');
  await warteBis(seite, () => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-025'].varianten.reverse === 1, null, 10000, 'Reverse eingetragen');
  assert.deepEqual(await plusVarianten(), ['normal', 'holo', 'reverse', 'firstEdition'], 'nach dem Eintragen bleibt die Auswahl offen');
  await bild('offline-andere-ausfuehrung');
  await seite.click('.blatt-zu');
  await seite.waitForSelector('#blatt', { state: 'hidden' });
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-025');
  await seite.waitForSelector('.varianten', { timeout: 30000 });
  assert.deepEqual(await plusVarianten(), ['normal', 'reverse'], 'eingetragenes Reverse bleibt sichtbar, der Rest ist wieder eingeklappt');
  assert.ok(await seite.$('#andere-ausfuehrung'), 'Knopf für weitere Ausführungen bleibt da');
  await seite.click('.blatt-zu');
  // Suche zeigt einen verständlichen Fehler mit „Noch einmal“
  await seite.click('.tabs [data-tab="suche"]');
  await seite.fill('#suchfeld', 'Evoli');
  await seite.waitForSelector('#nochmal', { timeout: 30000 });
  assert.match(await text(seite, '#treffer'), /nicht erreichbar/);
  await bild('offline-suche');
  // Kürzel und Nummer: Das Set liegt im Cache, die Karte wird auch ohne Netz gefunden
  await seite.fill('#suchfeld', 'MEW 25');
  await seite.waitForSelector('#treffer .kachel[data-id="sv03.5-025"]', { timeout: 30000 });
  // Ein nie geladenes Set (Paradoxrift) ohne Netz: verständlicher Fehler
  await seite.fill('#suchfeld', 'par1');
  await seite.waitForSelector('#nochmal', { timeout: 30000 });
  assert.match(await text(seite, '#treffer'), /nicht erreichbar/);
  // Preise aktualisieren: bricht ab, alte Preise bleiben
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.waitForSelector('#aktualisieren:not([disabled])', { timeout: 60000 });
  await seite.click('#aktualisieren');
  await seite.waitForSelector('#aktualisieren:not([disabled])', { timeout: 60000 });
  const s = await stand(seite);
  assert.ok(s.karten['sv03.5-025'].preis.trend > 0, 'vorhandener Preis bleibt trotz Fehler erhalten');
  assert.deepEqual(s.karten['sv03.5-025'].varianten, { normal: 2, reverse: 1 });
  assert.deepEqual(s.karten['sv03.5-001'].verfuegbar, [], 'offline eingetragene Karte ist noch unbestätigt');
  // Netz wieder da: die offline eingetragene Karte wird von selbst vervollständigt, „Noch einmal“ funktioniert
  await kontext.unroute(/tcgdex\.net/);
  await seite.evaluate(() => window.dispatchEvent(new Event('online')));
  await seite.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-001']?.preis, null, { timeout: 90000 });
  // Beim Wechsel zurück zur Suche wird von selbst neu gesucht (kein Tipp auf „Noch einmal“ nötig).
  await seite.click('.tabs [data-tab="suche"]');
  await seite.waitForSelector('#treffer .kachel', { timeout: 30000 });
}

// ---------- 5b. Kartendatenbank mit veralteten Ausführungen (Fall DLR 001, Dezember 2026) ----------
// TCGdex meldete Skaraborn (DLR 001) nur als „Normal“ und ohne Reverse-Preis, obwohl es die Karte als Reverse gibt.
async function veralteteAusfuehrungen(seite, bild, kontext) {
  const antwort = {
    id: 'me06-001', localId: '001', name: 'Skaraborn', rarity: 'Häufig', category: 'Pokemon',
    set: { id: 'me06', name: 'Delta-Herrschaft', cardCount: { official: 103, total: 191 } },
    variants: { firstEdition: false, holo: false, normal: true, reverse: false, wPromo: false },
    pricing: { cardmarket: { updated: '2026-12-01T16:33:31.859Z', unit: 'EUR', idProduct: 918810, avg: 0.03, low: 0.02, trend: 0.03, avg7: 0.03, avg30: 0.03 } },
  };
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/cards\/me06-001$/, (r) => r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(antwort) }));
  await seite.goto(URL_APP);
  await seite.evaluate(() => {
    localStorage.setItem('kartenmappe_stand', JSON.stringify({ version: 2, karten: { 'me06-001': { id: 'me06-001', name: 'Skaraborn', setId: 'me06', setName: 'Delta-Herrschaft', nr: '001', varianten: { normal: 1 }, verfuegbar: ['normal'], seit: 1, geaendert: 1, preis: { trend: 0.03, schnitt30: 0.03, stand: '2026-12-01' } } }, verlauf: [], preiseStand: Date.now() }));
  });
  await seite.reload();
  await seite.goto(URL_APP + '#/sammlung/karte/me06-001');
  await seite.waitForSelector('.varianten');
  await warteBis(seite, () => !!document.querySelector('.blatt-inhalt h2') && document.querySelector('.blatt-inhalt').innerText.includes('001/103'), null, 10000, 'Karte frisch geladen');
  assert.doesNotMatch(await text(seite, '.blatt-inhalt'), /gespeicherten Daten/, 'frisch von der Kartendatenbank');
  assert.deepEqual(await seite.$$eval('[data-variante][data-schritt="1"]', (l) => l.map((e) => e.dataset.variante)), ['normal', 'reverse'], 'Reverse steht ohne Umweg da');
  assert.match(await text(seite, '.variante:nth-child(2)'), /wie Normal, kein Reverse-Preis bekannt/);
  assert.doesNotMatch(await text(seite, '.variante:nth-child(1)'), /wie Normal/);
  assert.doesNotMatch(await text(seite, '.preise'), /Reverse/, 'keine erfundene Reverse-Preiszeile');
  await warteBis(seite, () => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['me06-001'].verfuegbar.join() === 'normal,reverse', null, 10000, 'gespeicherte Ausführungen erneuert');
  await seite.click('[data-variante="reverse"][data-schritt="1"]');
  await warteBis(seite, () => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['me06-001'].varianten.reverse === 1, null, 10000, 'Reverse eingetragen');
  assert.deepEqual((await stand(seite)).karten['me06-001'].varianten, { normal: 1, reverse: 1 });
  assert.match(await text(seite, '.blatt-summe'), /0,06/, 'Reverse zählt mit dem normalen Preis');
  await bild('dlr001-reverse');
  // Maskeregen (DLR 104) gibt es nur als Holo; früher meldete die Kartendatenbank „nur Normal“. Beim Öffnen wird umgebucht.
  // Ausgangsstand wie auf dem iPhone: 0.7.3 hat die Ausführungen schon erneuert (verfuegbar: holo), Normal ist geblieben.
  const holoKarte = {
    id: 'me06-104', localId: '104', name: 'Maskeregen', rarity: 'Illustration selten', category: 'Pokemon',
    set: { id: 'me06', name: 'Delta-Herrschaft', cardCount: { official: 103, total: 141 } },
    variants: { firstEdition: false, holo: true, normal: false, reverse: false, wPromo: false },
    pricing: { cardmarket: { updated: '2026-12-03T15:42:06.679Z', unit: 'EUR', idProduct: 918940, avg: 1.5, low: 0.74, trend: 1.27, avg7: 1.77, avg30: 1.98 } },
  };
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/cards\/me06-104$/, (r) => r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(holoKarte) }));
  await seite.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('kartenmappe_stand'));
    s.karten['me06-104'] = { id: 'me06-104', name: 'Maskeregen', setId: 'me06', setName: 'Delta-Herrschaft', nr: '104', varianten: { normal: 1 }, verfuegbar: ['holo'], merkmale: [{ v: 'normal', notiz: 'aus dem Booster' }], seit: 1, geaendert: 1, preis: { trend: 1.2, schnitt30: 1.2, stand: '2026-12-01' } };
    localStorage.setItem('kartenmappe_stand', JSON.stringify(s));
  });
  await seite.goto(URL_APP + '#/sammlung');
  await seite.reload();
  await seite.goto(URL_APP + '#/sammlung/karte/me06-104');
  await warteBis(seite, () => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['me06-104'].varianten.holo === 1, null, 10000, 'Maskeregen umgebucht');
  const maske = (await stand(seite)).karten['me06-104'];
  assert.deepEqual(maske.varianten, { holo: 1 });
  assert.equal(maske.merkmale[0].v, 'holo', 'die Notiz wandert mit');
  assert.ok(maske.geaendert > 1, 'zählt als Änderung (für den Abgleich)');
  await warteBis(seite, () => document.querySelector('.varianten')?.innerText.includes('Holo'), null, 10000, 'Blatt zeigt Holo');
  assert.match(await text(seite, '.varianten'), /Holo[\s\S]*1/);
  assert.doesNotMatch(await text(seite, '.varianten'), /Normal/, 'kein Normal mehr angeboten');
  // „Andere Ausführung eintragen“ bietet Normal hier nicht an (die Eingabe würde sonst beim nächsten Laden umgebucht)
  await seite.click('#andere-ausfuehrung');
  await warteBis(seite, () => document.querySelectorAll('[data-variante][data-schritt="1"]').length > 1, null, 10000, 'weitere Ausführungen');
  assert.deepEqual(await seite.$$eval('[data-variante][data-schritt="1"]', (l) => l.map((e) => e.dataset.variante)), ['holo', 'reverse', 'firstEdition']);
}

// ---------- 5c. Delta-Herrschaft-Altlast schon beim Start umbuchen (0.8.2) ----------
// Stand wie vor 0.7.3: Maskeregen (DLR 104, nur Holo) steht bei Normal, verfuegbar noch „normal“. Ohne die Karte zu öffnen
// und ohne Preisabruf soll sie nach dem Start bei Holo stehen. Skaraborn (DLR 001, Normal gibt es) wird nicht abgefragt.
async function altlastBeimStart(seite, bild, kontext) {
  const holoKarte = {
    id: 'me06-104', localId: '104', name: 'Maskeregen', rarity: 'Illustration selten', category: 'Pokemon',
    set: { id: 'me06', name: 'Delta-Herrschaft', cardCount: { official: 103, total: 141 } },
    variants: { firstEdition: false, holo: true, normal: false, reverse: false, wPromo: false },
    pricing: { cardmarket: { updated: '2026-12-03T15:42:06.679Z', unit: 'EUR', idProduct: 918940, avg: 1.5, low: 0.74, trend: 1.27, avg7: 1.77, avg30: 1.98 } },
  };
  const abrufe = [];
  let netz = false;
  const handler = (r) => {
    abrufe.push(r.request().url());
    if (!netz) return r.abort('internetdisconnected');
    if (/me06-104$/.test(r.request().url())) return r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(holoKarte) });
    // DLR 105: laut Tabelle nur Holo, die Kartendatenbank kennt aber Normal – bleibt Normal, wird danach nicht mehr gefragt
    if (/me06-105$/.test(r.request().url())) return r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify({ ...holoKarte, id: 'me06-105', localId: '105', name: 'Testkarte', variants: { normal: true, holo: true } }) });
    return r.fulfill({ status: 404, headers: CORS, body: '' });
  };
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/cards\/me06-/, handler);
  const k = (id, name, nr, varianten, verfuegbar) => ({ id, name, setId: 'me06', setName: 'Delta-Herrschaft', nr, varianten, verfuegbar, merkmale: [], seit: 1, geaendert: 1, preis: { trend: 1, schnitt30: 1, stand: '2026-12-01' } });
  await seite.goto(URL_APP);
  await seite.evaluate((karten) => {
    localStorage.setItem('kartenmappe_stand', JSON.stringify({ version: 2, karten, verlauf: [], preiseStand: Date.now() }));
  }, {
    'me06-104': k('me06-104', 'Maskeregen', '104', { normal: 2 }, ['normal']),
    'me06-001': k('me06-001', 'Skaraborn', '001', { normal: 1 }, ['normal']),
    'me06-105': k('me06-105', 'Testkarte', '105', { normal: 1 }, ['normal']),
    'me06-106': k('me06-106', 'Unbekannt', '106', { normal: 1 }, ['normal']), // Kartendatenbank: 404
  });
  // Erst ohne Netz: nichts ändert sich, nichts geht verloren, kein Fehler
  await seite.reload();
  await warteBis(seite, () => !!document.querySelector('#haupt')?.dataset.ansicht, null, 10000, 'App gestartet');
  await seite.waitForTimeout(1500);
  assert.deepEqual((await stand(seite)).karten['me06-104'].varianten, { normal: 2 }, 'ohne Netz unverändert');
  assert.ok(abrufe.every((u) => /me06-10[456]$/.test(u)), 'nur Altlast-Karten werden abgefragt: ' + abrufe.join());
  // Verbindung kommt zurück: wird nachgeholt, ohne Neustart
  netz = true;
  await seite.evaluate(() => window.dispatchEvent(new Event('online')));
  await warteBis(seite, () => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['me06-104'].varianten.holo === 2, null, 10000, 'Maskeregen beim Start umgebucht');
  const st = await stand(seite);
  assert.deepEqual(st.karten['me06-104'].varianten, { holo: 2 });
  assert.ok(st.karten['me06-104'].geaendert > 1, 'zählt als Änderung (Abgleich)');
  assert.deepEqual(st.karten['me06-001'].varianten, { normal: 1 }, 'Skaraborn bleibt Normal');
  assert.ok(!abrufe.some((u) => /me06-001$/.test(u)), 'Skaraborn nicht abgefragt');
  await warteBis(seite, () => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['me06-106'].verfuegbar.includes('holo'), null, 10000, '404-Karte abgeschlossen');
  const st2 = await stand(seite);
  assert.deepEqual(st2.karten['me06-105'].varianten, { normal: 1 }, 'Datenbank kennt Normal: bleibt');
  assert.deepEqual(st2.karten['me06-106'].varianten, { normal: 1 }, '404: nichts umgebucht');
  // Zweiter Start: nichts mehr zu tun, keine Abfrage
  const vorher = abrufe.length;
  await seite.reload();
  await seite.waitForTimeout(1500);
  assert.equal(abrufe.length, vorher, 'beim nächsten Start keine Abfrage mehr');
  await kontext.unroute(/api\.tcgdex\.net\/v2\/de\/cards\/me06-/, handler);
}

// ---------- 5d. Kürzel eines Sets, das neuer ist als die Kürzel-Tabelle (0.8.2) ----------
// Ein erfundenes Set „me07“ ohne Logo. Im Reiter „Sets“ (ohne vorher die Suche zu öffnen) soll sein Kürzel erscheinen;
// ohne Verbindung steht die Kennung da, und beim nächsten Öffnen wird es erneut versucht. Nie mehr als ein Abruf je Versuch.
async function kuerzelNeuesSet(seite, bild, kontext) {
  const liste = JSON.parse(await readFile(new URL('../tests/muster/api/sets.json', import.meta.url), 'utf8'));
  liste.push({ id: 'me07', name: 'Erfundenes Set', cardCount: { total: 120, official: 100 } });
  const setsHandler = (r) => r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(liste) });
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/sets$/, setsHandler);
  let netz = false;
  const abrufe = [];
  const setHandler = (r) => {
    abrufe.push(r.request().url());
    if (!netz) return r.abort('internetdisconnected');
    return r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify({ id: 'me07', name: 'Erfundenes Set', abbreviation: { official: 'NEU' }, cardCount: { total: 120, official: 100 }, cards: [] }) });
  };
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/sets\/me07$/, setHandler);
  await seite.goto(URL_APP + '#/sets');
  await seite.waitForSelector('.setzeile[href="#/set/me07"]');
  await seite.waitForTimeout(5000); // holen() versucht es dreimal (0,8 s und 3,2 s Pause)
  assert.equal((await text(seite, '.setzeile[href="#/set/me07"] .setlogo')).trim(), 'ME07', 'ohne Verbindung: Kennung');
  assert.equal(abrufe.length, 3, 'ein Versuch (drei Anläufe): ' + abrufe.join());
  // Verbindung wieder da: Reiter erneut öffnen, Kürzel erscheint ohne Neustart
  netz = true;
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.click('.tabs [data-tab="sets"]');
  await warteBis(seite, () => document.querySelector('.setzeile[href="#/set/me07"] .setlogo')?.textContent.trim() === 'NEU', null, 10000, 'Kürzel NEU');
  assert.equal(abrufe.length, 4);
  // Danach erledigt: kein weiterer Abruf, auch nicht aus der Suche
  await seite.click('.tabs [data-tab="suche"]');
  await seite.click('.tabs [data-tab="sets"]');
  await seite.waitForSelector('.setzeile[href="#/set/me07"]');
  await seite.waitForTimeout(500);
  assert.equal(abrufe.length, 4, 'kein weiterer Abruf');
  await bild('kuerzel-neues-set');
  await kontext.unroute(/api\.tcgdex\.net\/v2\/de\/sets\/me07$/, setHandler);
  await kontext.unroute(/api\.tcgdex\.net\/v2\/de\/sets$/, setsHandler);
}

// ---------- Sicherheit: Skript aus fremden Daten läuft nicht; Bilder, Balken und Grenzen kommen ohne Skript/Stil im HTML aus ----------
async function sicherheitPruefen(seite, bild, kontext, fehler) {
  const BOESE = '<img src=x onerror=__xss=1>';
  // Eine verfälschte Set-Liste, wie sie eine gekaperte Kartendatenbank liefern könnte
  const liste = JSON.parse(await readFile(new URL('../tests/muster/api/sets.json', import.meta.url), 'utf8'));
  for (const s of liste) if (s.id === 'sv03.5') s.cardCount = { total: 207, official: BOESE };
  liste.push({ id: 'constructor', name: BOESE, cardCount: { total: BOESE, official: BOESE } }, { id: 7 }, null);
  const setsHandler = (r) => r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(liste) });
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/sets$/, setsHandler);
  const ohneLogo = (r) => r.abort();
  await kontext.route(/assets\.tcgdex\.net\/.*\/(logo|symbol)\.webp$/, ohneLogo);
  await seite.goto(URL_APP + '#/sets');
  await seite.evaluate(() => {
    document.addEventListener('securitypolicyviolation', () => { window.__csp = (window.__csp || 0) + 1; });
  });
  // 1. Set-Logo lädt nicht: An seine Stelle tritt das Kürzel (ohne onerror-Attribut)
  await seite.waitForSelector('.setzeile[href="#/set/sv03.5"]');
  await seite.locator('.setzeile[href="#/set/sv03.5"]').scrollIntoViewIfNeeded();
  await warteBis(seite, () => {
    const logo = document.querySelector('.setzeile[href="#/set/sv03.5"] .setlogo');
    return !logo.querySelector('img') && logo.querySelector('.setkuerzel')?.textContent === 'MEW';
  }, null, 10000, 'Kürzel statt Logo');
  assert.equal(await seite.locator('#haupt [onerror], #haupt [style]').count(), 0, 'kein Skript und kein Stil im erzeugten HTML');
  // 2. Verfälschte Zahlen werden zu Zahlen, nie zu HTML
  assert.deepEqual(await seite.evaluate(async () => {
    const v = (await import('./js/daten/api.js')).holeVerzeichnis();
    return [v['sv03.5'].offiziell, v['sv03.5'].gesamt, typeof v.constructor === 'function' ? 'Funktion' : v.constructor?.offiziell, v.toString];
  }), [0, 207, 0, undefined]);
  await seite.goto(URL_APP + '#/set/sv03.5/karte/sv03.5-006');
  await seite.waitForSelector('#blatt h2');
  assert.doesNotMatch(await seite.locator('#blatt').innerHTML(), /<img src="?x/);
  assert.equal(await seite.evaluate(() => window.__xss), undefined);
  // 3. Großes Kartenbild lädt nicht: Das nächste aus der Kette tritt an seine Stelle (hier das kleine deutsche, das
  //    der Browser aus der Set-Ansicht schon hat); der Rest der Kette bleibt für weitere Fehlschläge stehen.
  const versucht = [];
  const ohneBild = (r) => (versucht.push(new URL(r.request().url()).pathname), r.abort());
  await kontext.route(/assets\.tcgdex\.net\/.*\/004\/high\.webp$/, ohneBild);
  await seite.goto(URL_APP + '#/set/sv03.5/karte/sv03.5-004');
  await warteBis(seite, () => {
    const b = document.querySelector('#blatt .blatt-bild img');
    return b && b.src.endsWith('/de/sv/sv03.5/004/low.webp') && b.naturalWidth > 0;
  }, null, 10000, 'kleines Bild als Ersatz');
  assert.deepEqual(versucht, ['/de/sv/sv03.5/004/high.webp']);
  assert.equal(await seite.locator('#blatt .blatt-bild img').getAttribute('data-ersatz'), 'https://assets.tcgdex.net/en/sv/sv03.5/004/high.webp https://assets.tcgdex.net/en/sv/sv03.5/004/low.webp');
  // Schlägt alles fehl, bleibt der Name der Karte stehen
  await seite.evaluate(() => {
    const b = document.querySelector('#blatt .blatt-bild img');
    b.removeAttribute('data-ersatz');
    b.dispatchEvent(new Event('error'));
  });
  assert.equal(await seite.locator('#blatt .blatt-bild img').count(), 0);
  assert.match(await text(seite, '#blatt .blatt-bild'), /Glumanda/);
  await kontext.unroute(/assets\.tcgdex\.net\/.*\/004\/high\.webp$/, ohneBild);
  // 4. Balken: Die Breite kommt aus dem Stylesheet
  assert.deepEqual(await seite.evaluate(() => [0, 1, 37, 50, 99, 100].map((p) => {
    const b = document.createElement('span');
    b.className = 'balken';
    b.innerHTML = `<span data-breite="${p}"></span>`;
    document.querySelector('#haupt').append(b);
    const anteil = Math.round((b.firstChild.getBoundingClientRect().width / b.getBoundingClientRect().width) * 100);
    b.remove();
    return anteil;
  })), [0, 1, 37, 50, 99, 100]);
  // 5. Selbst wenn fremdes HTML in die Seite käme: Die Content-Security-Policy führt es nicht aus
  await seite.evaluate(() => {
    const haupt = document.querySelector('#haupt');
    haupt.insertAdjacentHTML('beforeend', '<button id="probe" onclick="window.__xss=2">x</button><p id="probe2" style="display:none">y</p>');
    document.querySelector('#probe').click();
  });
  await warteBis(seite, () => window.__csp >= 2, null, 5000, 'zwei gemeldete Verstöße');
  assert.equal(await seite.evaluate(() => window.__xss), undefined, 'Skript im HTML läuft nicht');
  assert.notEqual(await seite.evaluate(() => getComputedStyle(document.querySelector('#probe2')).display), 'none', 'Stil im HTML wirkt nicht');
  await seite.evaluate(() => document.querySelectorAll('#probe, #probe2').forEach((e) => e.remove()));
  await seite.waitForTimeout(200);
  // Die beiden absichtlichen Verstöße stehen als Fehler in der Konsole – nur diese ausnehmen.
  const verstoesse = fehler.filter((f) => /Content Security Policy/.test(f));
  assert.equal(verstoesse.length, 2, verstoesse.join('\n'));
  for (let i = fehler.length; i--;) if (/Content Security Policy/.test(fehler[i])) fehler.splice(i, 1);
  // 6. Adressen, die wie Eigenschaften jedes Objekts heißen, führen zur Sammlung statt zu einem Fehler
  for (const adresse of ['#/constructor', '#/__proto__', '#/toString/x']) {
    await seite.goto(URL_APP + adresse);
    await seite.waitForSelector('#haupt[data-ansicht="sammlung"]');
    assert.doesNotMatch(await text(seite, '#haupt'), /konnte nicht aufgebaut werden/);
  }
  // 7. Sicherungsdatei: zu groß → abgelehnt; mit gefährlichen Kennungen und Ballast → nur die echte Karte kommt an
  await seite.goto(URL_APP + '#/mehr');
  let meldung = '';
  seite.once('dialog', (d) => { meldung = d.message(); d.accept(); });
  await seite.setInputFiles('#import', { name: 'riesig.json', mimeType: 'application/json', buffer: Buffer.alloc(20 * 1024 * 1024 + 1, 0x20) });
  for (let i = 0; i < 50 && !meldung; i++) await seite.waitForTimeout(100);
  assert.match(meldung, /zu groß/);
  assert.equal(await stand(seite), null, 'nichts gespeichert');
  const datei = `{"version":3,"karten":{"__proto__":{"name":"B","varianten":{"normal":1}},"constructor":{"name":"B","varianten":{"normal":1}},
    "sv03.5-006":{"name":"Glurak-ex","setId":"sv03.5","nr":"006","varianten":{"holo":1},"preis":{"trend":5,"ballast":"${'y'.repeat(50000)}"}}}}`;
  await seite.setInputFiles('#import', { name: 'sicherung.json', mimeType: 'application/json', buffer: Buffer.from(datei) });
  await warteBis(seite, () => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand') || '{"karten":{}}').karten).length === 1, null, 10000, 'eine Karte eingespielt');
  const danach = await stand(seite);
  assert.deepEqual(Object.keys(danach.karten), ['sv03.5-006']);
  assert.equal(danach.karten['sv03.5-006'].preis.ballast, undefined);
  assert.ok(JSON.stringify(danach).length < 2000, 'kein Ballast im Speicher');
  await kontext.unroute(/assets\.tcgdex\.net\/.*\/(logo|symbol)\.webp$/, ohneLogo);
  await kontext.unroute(/api\.tcgdex\.net\/v2\/de\/sets$/, setsHandler);
}

// ---------- Sammlung als Tabelle (CSV) ----------
async function tabellePruefen(seite, bild) {
  await seite.goto(URL_APP + '#/mehr');
  assert.ok(await seite.locator('#tabelle').isDisabled(), 'leere Sammlung: nichts zu speichern');
  // Sammlung mit Angaben zu einzelnen Exemplaren, einer Karte ohne Preis und einer Notiz, die wie eine Formel aussieht
  await seite.evaluate(() => {
    const k = (id, name, setId, setName, nr, varianten, merkmale, preis) => ({ id, name, setId, setName, nr, varianten, merkmale, preis, verfuegbar: Object.keys(varianten), seit: new Date(2026, 9, 20, 12).getTime(), geaendert: 1 });
    localStorage.setItem('kartenmappe_stand', JSON.stringify({ version: 2, entfernt: {}, verlauf: [], preiseStand: Date.now(), karten: {
      'me06-001': k('me06-001', 'Skaraborn', 'me06', 'Delta-Herrschaft', '001', { normal: 3, reverse: 1 }, [{ v: 'normal', zustand: 'NM', kaufpreis: 0.5, notiz: '=HYPERLINK("x")' }], { trend: 0.03, schnitt30: 0.04, trendFolie: 0.05 }),
      'sv04-002': k('sv04-002', 'Ohne Preis', 'sv04', 'Paradoxrift', '002', { normal: 2 }, [], null),
      'sv03.5-006': k('sv03.5-006', 'Glurak-ex', 'sv03.5', '151', '006', { holo: 1 }, [], { trend: 7.5, schnitt30: 8 }),
    } }));
  });
  await seite.reload();
  await seite.waitForSelector('#tabelle:not([disabled])');
  assert.match(await text(seite, 'main'), /Sammlung als Tabelle[\s\S]*Cardmarket-Trend/);
  await seite.locator('#tabelle').scrollIntoViewIfNeeded();
  await bild('tabelle');
  const laden = async () => {
    const [download] = await Promise.all([seite.waitForEvent('download'), seite.click('#tabelle')]);
    assert.match(download.suggestedFilename(), /^kartenmappe-\d{4}-\d{2}-\d{2}\.csv$/);
    return readFile(await download.path(), 'utf8');
  };
  const roh = await laden();
  assert.ok(roh.startsWith('\uFEFFName;Set;Kürzel;'), 'BOM und Semikolon');
  const zeilen = leseCsv(roh);
  const kopf = zeilen[0];
  const sp = (z, name) => z[kopf.indexOf(name)];
  assert.equal(zeilen.length, 1 + 5);
  assert.ok(zeilen.every((z) => z.length === kopf.length), 'jede Zeile hat alle Spalten');
  // Summe der Anzahl = Karten in der App (3 + 1 + 2 + 1)
  assert.equal(zeilen.slice(1).reduce((n, z) => n + Number(sp(z, 'Anzahl')), 0), 7);
  const skara = zeilen.filter((z) => sp(z, 'TCGdex-ID') === 'me06-001');
  assert.deepEqual(skara.map((z) => [sp(z, 'Ausführung'), sp(z, 'Anzahl'), sp(z, 'Zustand'), sp(z, 'Kaufpreis (€)')]),
    [['Normal', '1', 'NM (Near Mint)', '0,5'], ['Normal', '2', '', ''], ['Reverse Holo', '1', '', '']]);
  assert.equal(sp(skara[0], 'Kürzel'), 'DLR');
  assert.equal(sp(skara[0], 'Notiz'), `'=HYPERLINK("x")`, 'Formel wird nicht ausgeführt');
  assert.equal(sp(skara[2], 'Stückpreis (€)'), '0,05');
  assert.equal(sp(zeilen.find((z) => sp(z, 'TCGdex-ID') === 'sv04-002'), 'Wert (€)'), '', 'ohne Preis: leer statt 0');
  assert.match(await text(seite, '.meldung'), /Tabelle gespeichert/);
  assert.doesNotMatch(await text(seite, 'main'), /Zuletzt als Datei exportiert/, 'die Tabelle zählt nicht als Sicherung');
  // Preisbasis „Ø 30 Tage“: steht im Text und gilt für die Preise in der Tabelle
  await seite.evaluate(() => localStorage.setItem('kartenmappe_preisbasis', 'schnitt30'));
  await seite.reload();
  await seite.waitForSelector('#tabelle:not([disabled])');
  assert.match(await text(seite, 'main'), /Sammlung als Tabelle[\s\S]*Ø 30 Tage/);
  const glurak = leseCsv(await laden()).find((z) => z[kopf.indexOf('TCGdex-ID')] === 'sv03.5-006');
  assert.equal(glurak[kopf.indexOf('Stückpreis (€)')], '8');
  // Als Homebildschirm-App auf dem iPhone: über „Teilen“ (nachgestellt). Abbrechen speichert nichts und meldet nichts.
  await seite.evaluate(() => {
    window.geteilt = [];
    window.teilenAbbrechen = false;
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    navigator.canShare = () => true;
    navigator.share = async ({ files, title }) => {
      if (window.teilenAbbrechen) throw new DOMException('abgebrochen', 'AbortError');
      window.geteilt.push({ name: files[0].name, typ: files[0].type, titel: title, text: await files[0].text() });
    };
  });
  await seite.click('#tabelle');
  await warteBis(seite, () => window.geteilt.length === 1, null, 5000, 'Tabelle geteilt');
  const geteilt = await seite.evaluate(() => window.geteilt[0]);
  assert.match(geteilt.name, /\.csv$/);
  assert.equal(geteilt.typ, 'text/csv');
  assert.ok(geteilt.text.includes('Skaraborn'));
  await seite.click('#export');
  await warteBis(seite, () => window.geteilt.length === 2, null, 5000, 'Sicherung geteilt');
  assert.match(await seite.evaluate(() => window.geteilt[1].name), /\.json$/);
  await warteBis(seite, () => /Zuletzt als Datei exportiert: heute/.test(document.querySelector('main').innerText), null, 5000, 'Sicherung vermerkt');
  // Abbrechen: Die Tabelle meldet nichts, die Sicherung vermerkt nichts
  await seite.evaluate(() => {
    window.teilenAbbrechen = true;
    window.teilenVersucht = 0;
    const share = navigator.share;
    navigator.share = (a) => { window.teilenVersucht += 1; return share(a); };
    document.querySelector('.meldung')?.remove();
    // Den Vermerk der Sicherung auf „vor 3 Tagen“ zurückdrehen, damit sich ein neuer Vermerk zeigen würde
    localStorage.setItem('kartenmappe_export_zeit', String(Date.now() - 3 * 864e5));
  });
  await seite.click('#tabelle');
  await warteBis(seite, () => window.teilenVersucht === 1, null, 5000, 'Teilen der Tabelle versucht');
  await seite.waitForTimeout(200);
  assert.equal(await seite.locator('.meldung').count(), 0, 'abgebrochen: keine Meldung');
  await seite.reload();
  await seite.waitForSelector('#export');
  const vermerkVorher = await text(seite, 'main');
  assert.match(vermerkVorher, /Zuletzt als Datei exportiert: vor 3 Tagen/, 'Vermerk zurückgedreht');
  await seite.evaluate(() => {
    window.teilenVersucht = 0;
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    navigator.canShare = () => true;
    navigator.share = async () => { window.teilenVersucht += 1; throw new DOMException('abgebrochen', 'AbortError'); };
  });
  await seite.click('#export');
  await warteBis(seite, () => window.teilenVersucht === 1, null, 5000, 'Teilen der Sicherung versucht');
  await seite.waitForTimeout(200);
  assert.match(await text(seite, 'main'), /Zuletzt als Datei exportiert: vor 3 Tagen/, 'abgebrochene Sicherung wird nicht vermerkt');
}

// ---------- 6. Zwei Fenster gleichzeitig ----------
async function zweiFenster(seite, bild, kontext) {
  await seite.goto(URL_APP + '#/set/sv03.5');
  await seite.waitForSelector('#setkarten .kachel');
  const zweite = await kontext.newPage();
  await zweite.goto(URL_APP + '#/set/sv03.5');
  await zweite.waitForSelector('#setkarten .kachel');
  await seite.click('[data-plus="sv03.5-001"]');
  await zweite.waitForSelector('.kachel[data-id="sv03.5-001"] .marke');
  await zweite.click('[data-plus="sv03.5-004"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-004"] .marke');
  await seite.waitForTimeout(1500);
  const s = await stand(seite);
  assert.deepEqual(Object.keys(s.karten).sort(), ['sv03.5-001', 'sv03.5-004'], 'kein Fenster überschreibt das andere');
}

// ---------- 7. Hinweis auf neue Version ----------
async function versionPruefen(seite, bild) {
  await seite.goto(URL_APP);
  await seite.waitForSelector('.leer');
  await seite.waitForTimeout(500);
  assert.equal(await seite.locator('.banner').count(), 0, 'ohne neue Version kein Hinweis');
  await seite.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: '{"version":"9.9.9"}' }));
  await seite.evaluate(() => window.dispatchEvent(new Event('online')));
  await seite.waitForSelector('.banner');
  assert.match(await text(seite, '.banner'), /Version 9\.9\.9 ist da/);
  await bild('neue-version');
}

// ---------- 8. App startet ohne Internet (Service Worker) ----------
async function offlineStart(seite, bild, kontext) {
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-025');
  await seite.waitForSelector('.varianten');
  await seite.click('[data-variante="normal"][data-schritt="1"]');
  await seite.click('.blatt-zu');
  await seite.waitForSelector('#liste .kachel');
  // Schon nach dem allerersten Öffnen muss die App ohne Internet starten (wichtig direkt nach „Zum Home-Bildschirm“).
  await seite.evaluate(() => navigator.serviceWorker.ready);
  await warteBis(seite, async (name) => (await caches.has(name)) && (await (await caches.open(name)).keys()).length >= 30, SW_APP_CACHE, 20000, 'App-Dateien im Cache');
  await kontext.setOffline(true);
  await seite.reload();
  await seite.waitForSelector('#liste .kachel', { timeout: 20000 });
  assert.match(await text(seite, '.kopf-zahlen'), /1 Karte · 1 verschiedene/);
  for (const tab of ['mehr', 'sets', 'suche', 'sammlung']) await seite.click(`.tabs [data-tab="${tab}"]`);
  await seite.waitForSelector('#liste .kachel');
  // Wieder online: Bilder werden geladen und liegen danach auch ohne Internet vor.
  await kontext.setOffline(false);
  await seite.reload();
  await seite.waitForFunction(() => { const b = document.querySelector('#liste .kachel img'); return b && b.complete && b.naturalWidth > 0; }, null, { timeout: 30000 });
  await seite.waitForLoadState('networkidle');
  await kontext.setOffline(true);
  await seite.reload();
  await seite.waitForFunction(() => { const b = document.querySelector('#liste .kachel img'); return b && b.complete && b.naturalWidth > 0; }, null, { timeout: 10000 });
  await bild('offline-start');
  await kontext.setOffline(false);
}

// ---------- 9. Import, während gerade Preise geladen werden ----------
async function importWaehrendPreislauf(seite, bild, kontext) {
  dialoge(seite);
  // Kartendatenbank künstlich langsam, damit der automatische Preisabruf beim Import noch läuft.
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/cards\//, async (r) => {
    await new Promise((f) => setTimeout(f, 1500));
    await r.fallback();
  });
  await seite.goto(URL_APP);
  await seite.evaluate(() => {
    localStorage.setItem('kartenmappe_stand', JSON.stringify({ version: 2, karten: { 'sv04-001': { id: 'sv04-001', name: 'Gehweiher', setId: 'sv04', setName: 'Paradoxrift', nr: '001', varianten: { normal: 1 }, verfuegbar: ['normal'], seit: 1, preis: { trend: 0.03 } } }, verlauf: [], preiseStand: 1 }));
  });
  await seite.reload(); // alte Preise → der Abruf startet von selbst
  await seite.waitForSelector('#aktualisieren[disabled]');
  await seite.click('.tabs [data-tab="mehr"]');
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.click('#uebernehmen-hinzu');
  await seite.waitForFunction(() => {
    const s = JSON.parse(localStorage.getItem('kartenmappe_stand'));
    return Object.keys(s.karten).length === 6 && Object.values(s.karten).every((k) => k.bild && k.verfuegbar.length && k.preis && k.preis.quelle !== 'import');
  }, null, { timeout: 60000 });
  assert.deepEqual((await stand(seite)).karten['sv04-001'].varianten, { normal: 2 });
  // Schnelles Plus während eines laufenden Abrufs wird ebenfalls vervollständigt
  await seite.goto(URL_APP + '#/set/sv03.5');
  await seite.waitForSelector('#setkarten .kachel');
  await seite.evaluate(() => { const s = JSON.parse(localStorage.getItem('kartenmappe_stand')); s.preiseStand = 1; localStorage.setItem('kartenmappe_stand', JSON.stringify(s)); });
  await seite.goto(URL_APP + '#/sammlung');
  await seite.reload();
  await seite.waitForSelector('#aktualisieren[disabled]');
  await seite.goto(URL_APP + '#/set/sv03.5');
  await seite.waitForSelector('#setkarten .kachel');
  await seite.click('[data-plus="sv03.5-007"]');
  await seite.waitForFunction(() => { const k = JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-007']; return k && k.varianten.normal === 2 && !k.geraten; }, null, { timeout: 60000 });
}

// ---------- 10. Konto: zwei Geräte gleichen ab ----------
const kartenIds = async (seite) => Object.keys((await stand(seite)).karten).sort();
async function anmelden(seite, name, passwort, neu = false) {
  await seite.goto(URL_APP + '#/mehr');
  await seite.fill('#konto-form [name="name"]', name);
  await seite.fill('#konto-form [name="passwort"]', passwort);
  await seite.click(`#konto-form [data-art="${neu ? 'neu' : 'anmelden'}"]`);
}
const gesichert = (seite, zeit = 20000) => seite.waitForSelector('#konto-block .punkt.gut', { timeout: zeit });
async function abgleichen(seite) {
  await seite.goto(URL_APP + '#/mehr');
  await seite.waitForSelector('[data-tun="abgleichen"]:not([disabled])');
  await seite.evaluate(() => document.querySelector('.meldung')?.remove()); // keine alte Meldung mit der neuen verwechseln
  await seite.click('[data-tun="abgleichen"]');
  await seite.waitForFunction(() => document.querySelector('.meldung.sichtbar')?.textContent.includes('Abgeglichen'), null, { timeout: 20000 });
}
async function plusImSet(seite, ...ids) {
  await seite.goto(URL_APP + '#/set/sv03.5');
  await seite.waitForSelector('#setkarten .kachel');
  for (const id of ids) await seite.click(`[data-plus="${id}"]`);
}

async function kontoZweiGeraete(handy, bild, kontext, fehler, neuesGeraet) {
  const name = 'pruef-' + Math.random().toString(36).slice(2, 10);
  const passwort = 'Pruefung-' + Math.random().toString(36).slice(2, 12);
  dialoge(handy);
  // Eingaben werden geprüft, bevor etwas gesendet wird
  await anmelden(handy, 'ab', 'kurz', true);
  await handy.waitForSelector('.formfehler');
  assert.match(await text(handy, '.formfehler'), /Nutzername/);
  assert.equal(await handy.inputValue('#konto-form [name="name"]'), 'ab', 'Eingabe bleibt zum Korrigieren stehen');
  // Handy: Karte eintragen, Konto anlegen → Sammlung landet im Konto
  await plusImSet(handy, 'sv03.5-001');
  await anmelden(handy, name, passwort, true);
  await gesichert(handy);
  assert.match(await text(handy, '#konto-block'), new RegExp('Angemeldet als ' + name));
  await bild('konto-angemeldet');
  // Rechner: falsches Passwort, dann anmelden → Sammlung kommt an
  const rechner = await neuesGeraet();
  dialoge(rechner);
  await anmelden(rechner, name, 'falsches-passwort');
  await rechner.waitForSelector('.formfehler');
  assert.match(await text(rechner, '.formfehler'), /stimmt nicht/);
  await anmelden(rechner, name.toUpperCase(), passwort); // Groß-/Kleinschreibung des Namens ist egal
  await gesichert(rechner);
  assert.deepEqual(await kartenIds(rechner), ['sv03.5-001']);
  // Vervollständigen auf dem zweiten Gerät: Preis und Bild sind da
  await rechner.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-001'].preis, null, { timeout: 60000 });
  // Derselbe Name lässt sich nicht noch einmal anlegen
  const dritter = await neuesGeraet();
  await anmelden(dritter, name, 'anderes-passwort', true);
  await dritter.waitForSelector('.formfehler');
  assert.match(await text(dritter, '.formfehler'), /gibt es schon/);
  // Rechner trägt ein, Handy zählt hoch – beides ohne vorher abzugleichen; danach haben beide alles
  await plusImSet(rechner, 'sv03.5-004', 'sv03.5-007');
  await plusImSet(handy, 'sv03.5-001', 'sv03.5-025');
  await abgleichen(rechner);
  await abgleichen(handy);
  await abgleichen(rechner);
  assert.deepEqual(await kartenIds(handy), ['sv03.5-001', 'sv03.5-004', 'sv03.5-007', 'sv03.5-025']);
  assert.deepEqual(await kartenIds(rechner), await kartenIds(handy));
  assert.deepEqual((await stand(rechner)).karten['sv03.5-001'].varianten, { normal: 2 });
  // Entfernen wandert mit
  await handy.goto(URL_APP + '#/sammlung/karte/sv03.5-004');
  await handy.waitForSelector('.varianten');
  await handy.click('[data-variante="normal"][data-schritt="-1"]');
  await handy.click('.blatt-zu');
  await abgleichen(handy);
  await abgleichen(rechner);
  assert.deepEqual(await kartenIds(rechner), ['sv03.5-001', 'sv03.5-007', 'sv03.5-025']);
  // Von selbst: Änderung wird ohne Zutun nach wenigen Sekunden gesichert
  await plusImSet(rechner, 'sv03.5-006');
  await rechner.goto(URL_APP + '#/mehr');
  await gesichert(rechner, 30000);
  await abgleichen(handy);
  assert.ok((await kartenIds(handy)).includes('sv03.5-006'));
  // Funkloch am Handy: weiterarbeiten, Hinweis, später wird nachgereicht
  // (Abfangen statt „offline“: so greift es auch beim nachgebauten Server.)
  const FUNKLOCH = /supabase\.co|tcgdex\.net/;
  await kontext.route(FUNKLOCH, (r) => r.abort());
  await handy.goto(URL_APP + '#/sammlung/karte/sv03.5-025');
  await handy.waitForSelector('.varianten', { timeout: 30000 });
  await handy.click('[data-variante="normal"][data-schritt="1"]');
  await handy.click('.blatt-zu');
  await handy.click('.tabs [data-tab="mehr"]');
  await handy.waitForSelector('#konto-block .punkt.warn', { timeout: 60000 });
  assert.match(await text(handy, '#konto-block .status'), /Wartet auf Internet/);
  await bild('konto-funkloch');
  assert.deepEqual((await stand(handy)).karten['sv03.5-025'].varianten, { normal: 2 }, 'die Änderung ist auf dem Gerät sicher');
  await kontext.unroute(FUNKLOCH);
  await handy.evaluate(() => window.dispatchEvent(new Event('online')));
  await gesichert(handy, 30000);
  await abgleichen(rechner);
  assert.deepEqual((await stand(rechner)).karten['sv03.5-025'].varianten, { normal: 2 });
  // Frühere Stände
  await rechner.click('[data-tun="staende"]');
  await rechner.waitForSelector('.staende li');
  assert.match(await text(rechner, '.staende'), /Karten/);
  await rechner.click('[data-tun="zurueck"]');
  // Neu laden: bleibt angemeldet. Abmelden: Sammlung bleibt auf dem Gerät. Wieder anmelden: keine Rückfrage.
  await rechner.reload();
  await rechner.waitForSelector('[data-tun="abgleichen"]');
  await rechner.click('#konto-block summary');
  await rechner.click('[data-tun="abmelden"]');
  await rechner.waitForSelector('#konto-form');
  assert.equal((await kartenIds(rechner)).length, 4);
  await anmelden(rechner, name, passwort);
  await gesichert(rechner);
  // Aufräumen: Konto löschen (wichtig im LIVE-Lauf)
  await rechner.click('#konto-block summary');
  await rechner.click('[data-tun="loeschen"]');
  await rechner.waitForSelector('#konto-form');
  assert.equal((await kartenIds(rechner)).length, 4, 'Sammlung auf dem Gerät bleibt nach dem Löschen des Kontos');
  // Das Handy merkt beim nächsten Abgleich, dass es abgemeldet ist, und sagt es deutlich
  await handy.goto(URL_APP + '#/mehr');
  await handy.waitForSelector('[data-tun="abgleichen"]:not([disabled])');
  await handy.click('[data-tun="abgleichen"]');
  await handy.waitForSelector('#konto-form', { timeout: 30000 });
}

// ---------- Etiketten im Kartenblatt (0.9.0) ----------
async function etikettenPruefen(seite, bild) {
  const chips = () => seite.$$eval('#blatt .etiketten li > span', (l) => l.map((e) => e.textContent));
  const vorschlaege = () => seite.$$eval('#blatt [data-etikett-dazu]', (l) => l.map((e) => e.dataset.etikettDazu));
  const meldung = async (muster) => {
    await seite.waitForFunction((m) => new RegExp(m).test(document.querySelector('.meldung.sichtbar')?.textContent || ''), muster.source);
    await seite.evaluate(() => document.querySelector('.meldung')?.remove());
  };
  const karte = async (id) => (await stand(seite)).karten[id];
  const eintragen = async (name) => {
    await seite.fill('#etikett-neu', name);
    await seite.press('#etikett-neu', 'Enter');
  };
  // „×“ und Vorschläge überhören kurz nach einem Tipp den nächsten (Doppeltipp-Sperre, 400 ms): hier abwarten.
  const ruhe = () => seite.waitForTimeout(450);

  // Karte, die nicht in der Sammlung ist: keine Etiketten (sie gehören zur eigenen Karte)
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-004');
  await seite.waitForSelector('#blatt [data-variante="normal"][data-schritt="1"]');
  assert.equal(await seite.locator('#etikett-form').count(), 0);
  await seite.click('#blatt [data-variante="normal"][data-schritt="1"]');
  await seite.waitForSelector('#etikett-form');
  assert.match(await text(seite, '#blatt'), /Eigene Schlagworte für diese Karte/);
  assert.deepEqual(await vorschlaege(), [], 'noch keine Etiketten in der Sammlung, also keine Vorschläge');
  assert.equal(await seite.locator('#etikett-vorschlaege').isHidden(), true);
  const vorher = await karte('sv03.5-004');
  assert.equal('etiketten' in vorher, false);

  // Tippen und Eingabetaste: Etikett steht da, Feld ist leer und bereit fürs nächste
  await eintragen('  Tausch ');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 1);
  assert.deepEqual(await chips(), ['Tausch']);
  assert.equal(await seite.inputValue('#etikett-neu'), '');
  assert.equal(await seite.evaluate(() => document.activeElement?.id), 'etikett-neu', 'bereit fürs nächste Etikett');
  let k = await karte('sv03.5-004');
  assert.deepEqual(k.etiketten, ['Tausch']);
  assert.equal(k.geaendert, vorher.geaendert, 'die Zeit der Mengen bleibt stehen (ein Etikett überstimmt keine Mengenänderung)');
  assert.ok(k.etikettenZeit > vorher.geaendert, 'die Etiketten haben ihre eigene Zeit (für den Abgleich)');
  // Knopf „Hinzufügen“ geht genauso
  await seite.fill('#etikett-neu', 'Mappe 1');
  await seite.click('#etikett-form button[type="submit"]');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 2);
  // Doppelt (andere Schreibweise), leer, nur Trennzeichen
  await eintragen('TAUSCH');
  await meldung(/hat die Karte schon/);
  assert.equal(await seite.inputValue('#etikett-neu'), 'TAUSCH', 'die Eingabe bleibt zum Ändern stehen');
  await eintragen('   ');
  await meldung(/Gib ein Etikett ein/);
  await eintragen(' ;, ');
  await meldung(/Gib ein Etikett ein/);
  // Sonderzeichen sind Text, kein HTML; Komma und Semikolon trennen nur Listen
  await eintragen('<img src=x onerror=__xss=1>');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 3);
  await eintragen('a;b, c');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 4);
  assert.deepEqual(await chips(), ['Tausch', 'Mappe 1', '<img src=x onerror=__xss=1>', 'a b c']);
  assert.equal(await seite.locator('#blatt .etiketten img').count(), 0);
  assert.equal(await seite.evaluate(() => window.__xss), undefined);
  // Überlang: das Feld nimmt nur 30 Zeichen; sehr breite Etiketten sprengen das Blatt nicht
  await seite.fill('#etikett-neu', 'W'.repeat(60));
  assert.equal((await seite.inputValue('#etikett-neu')).length, 30);
  await seite.press('#etikett-neu', 'Enter');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 5);
  assert.equal(await seite.evaluate(() => { const b = document.querySelector('#blatt .blatt-inhalt'); return b.scrollWidth <= b.clientWidth + 1; }), true, 'nichts steht seitlich über');
  await bild('etiketten');

  // Entfernen mit „×“; mit der Tastatur bleibt der Fokus bei den Etiketten
  // Doppeltipp auf „×“: Das nächste Etikett rückt an dieselbe Stelle – der zweite Tipp darf es nicht mitnehmen.
  await seite.evaluate(() => {
    document.querySelector('#blatt [data-etikett-weg="a b c"]').click();
    document.querySelector('#blatt .etiketten li:last-child [data-etikett-weg]').click();
  });
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 4);
  assert.deepEqual(await chips(), ['Tausch', 'Mappe 1', '<img src=x onerror=__xss=1>', 'W'.repeat(30)], 'nur das angetippte Etikett ist weg');
  assert.equal(await seite.getAttribute('#blatt [data-etikett-weg="Tausch"]', 'aria-label'), 'Etikett Tausch entfernen');
  await seite.focus(`#blatt [data-etikett-weg="${'W'.repeat(30)}"]`);
  await ruhe();
  await seite.keyboard.press('Enter');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 3);
  assert.equal(await seite.evaluate(() => document.activeElement?.dataset.etikettWeg), '<img src=x onerror=__xss=1>', 'Fokus auf dem nächsten Etikett');
  await ruhe();
  await seite.keyboard.press('Enter');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 2);
  assert.deepEqual((await karte('sv03.5-004')).etiketten, ['Tausch', 'Mappe 1']);

  // Menge ändern lässt die Etiketten stehen
  await seite.click('#blatt [data-variante="normal"][data-schritt="1"]');
  await seite.waitForFunction(() => document.querySelector('#blatt output[aria-label="Anzahl Normal"]')?.textContent === '2');
  assert.deepEqual(await chips(), ['Tausch', 'Mappe 1']);

  // Zweite Karte: Vorschläge aus den bisherigen Etiketten, häufigste zuerst
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-001');
  await seite.waitForSelector('#blatt [data-variante="normal"][data-schritt="1"]');
  await seite.click('#blatt [data-variante="normal"][data-schritt="1"]');
  await seite.waitForSelector('#etikett-form');
  assert.deepEqual(await vorschlaege(), ['Mappe 1', 'Tausch']);
  assert.equal(await seite.getAttribute('#blatt [data-etikett-dazu="Tausch"]', 'aria-label'), 'Etikett Tausch hinzufügen');
  // Tippen grenzt ein
  await seite.type('#etikett-neu', 'ta');
  assert.deepEqual(await vorschlaege(), ['Tausch']);
  // Das Blatt zeichnet sich neu (Preise, Abgleich): Das halb getippte Etikett und die Schreibmarke bleiben
  await seite.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'kartenmappe_stand', storageArea: localStorage, newValue: localStorage.getItem('kartenmappe_stand') })));
  await seite.waitForTimeout(150);
  assert.equal(await seite.inputValue('#etikett-neu'), 'ta');
  assert.equal(await seite.evaluate(() => document.activeElement?.id), 'etikett-neu');
  assert.deepEqual(await vorschlaege(), ['Tausch'], 'die Vorschläge passen weiter zum Getippten');
  await seite.keyboard.type('u');
  assert.equal(await seite.inputValue('#etikett-neu'), 'tau', 'weitertippen an derselben Stelle');
  // Klein getippt, groß vorhanden: Es gilt die Schreibweise, die es schon gibt
  await seite.fill('#etikett-neu', 'tausch');
  await seite.press('#etikett-neu', 'Enter');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 1);
  assert.deepEqual(await chips(), ['Tausch']);
  // Vorschlag antippen
  assert.deepEqual(await vorschlaege(), ['Mappe 1']);
  await seite.fill('#etikett-neu', 'Ma');
  assert.deepEqual(await vorschlaege(), ['Mappe 1']);
  await ruhe();
  await seite.click('#blatt [data-etikett-dazu="Mappe 1"]');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 2);
  assert.deepEqual(await vorschlaege(), []);
  assert.equal(await seite.inputValue('#etikett-neu'), '', 'der getippte Anfang des Vorschlags bleibt nicht im Feld stehen');
  assert.equal(await seite.evaluate(() => document.querySelector('#blatt').contains(document.activeElement)), true, 'der Fokus fällt nicht aus dem Blatt');

  // Höchstens 12 je Karte: danach verschwindet das Feld, mit Erklärung
  for (let i = 3; i <= 12; i++) {
    await eintragen('Nr ' + i);
    await seite.waitForFunction((n) => document.querySelectorAll('#blatt .etiketten li').length === n, i);
  }
  assert.equal(await seite.locator('#etikett-form').count(), 0);
  assert.match(await text(seite, '#blatt'), /Mehr als 12 Etiketten je Karte gehen nicht/);
  assert.equal(await seite.evaluate(() => document.activeElement?.dataset.etikettWeg), 'Nr 12', 'das Feld ist weg: Der Fokus liegt auf dem letzten Etikett, nicht im Leeren');
  await ruhe();
  await seite.click('#blatt [data-etikett-weg="Nr 12"]');
  await seite.waitForSelector('#etikett-form');

  // Tabelle: Spalte „Etiketten“, in jeder Zeile der Karte
  const csv = await seite.evaluate(async () => {
    const { alsCsv } = await import('./js/logik/tabelle.js');
    return alsCsv(JSON.parse(localStorage.getItem('kartenmappe_stand')));
  });
  const zeilen = csv.split('\r\n');
  const spalte = zeilen[0].split(';').indexOf('Etiketten');
  assert.ok(spalte > 0);
  assert.equal(zeilen.find((z) => z.includes('sv03.5-004')).split(';')[spalte], 'Tausch, Mappe 1');

  // Sicherungsdatei: speichern, Sammlung löschen, einspielen – die Etiketten sind wieder da
  dialoge(seite);
  await seite.click('.blatt-zu');
  await seite.goto(URL_APP + '#/mehr');
  const [download] = await Promise.all([seite.waitForEvent('download'), seite.click('#export')]);
  const pfad = await download.path();
  await seite.evaluate(() => { const s = JSON.parse(localStorage.getItem('kartenmappe_stand')); s.karten = {}; localStorage.setItem('kartenmappe_stand', JSON.stringify(s)); });
  await seite.reload();
  await seite.waitForSelector('#export');
  assert.deepEqual(await kartenIds(seite), []);
  await seite.setInputFiles('#import', pfad);
  await seite.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).length === 2);
  assert.deepEqual((await karte('sv03.5-004')).etiketten, ['Tausch', 'Mappe 1']);
  assert.equal((await karte('sv03.5-001')).etiketten.length, 11);

  // Sicherung aus einer neueren App-Version: wird nicht eingespielt (es ginge verloren, was diese Version nicht kennt)
  const hinweise = [];
  seite.on('dialog', (d) => hinweise.push(d.message()));
  const neuere = JSON.stringify({ app: 'kartenmappe', version: 99, karten: { 'sv03.5-025': { id: 'sv03.5-025', name: 'Pikachu', varianten: { normal: 1 }, zukunft: 1 } } });
  await seite.setInputFiles('#import', { name: 'neuer.json', mimeType: 'application/json', buffer: Buffer.from(neuere) });
  await seite.waitForTimeout(400);
  assert.ok(hinweise.some((h) => /neueren Version der App/.test(h)), 'Hinweis: ' + hinweise.join(' | '));
  assert.deepEqual(await kartenIds(seite), ['sv03.5-001', 'sv03.5-004'], 'die Sammlung bleibt unverändert');

  // Gerätespeicher aus einer neueren App-Version (zweites Fenster ist schon aktualisiert): ansehen ja, überschreiben nein
  const zukunft = await seite.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('kartenmappe_stand'));
    const neu = JSON.stringify({ version: 99, karten: s.karten, entfernt: {}, verlauf: s.verlauf, zukunft: { x: 1 } });
    localStorage.setItem('kartenmappe_stand', neu);
    window.dispatchEvent(new StorageEvent('storage', { key: 'kartenmappe_stand', storageArea: localStorage, newValue: neu }));
    return neu;
  });
  await seite.waitForFunction(() => /neueren Version der App gespeichert/.test(document.querySelector('#banner')?.textContent || ''));
  assert.match(await text(seite, '#banner'), /Jetzt laden/);
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-004');
  await seite.waitForSelector('#blatt [data-variante="normal"][data-schritt="1"]');
  await seite.click('#blatt [data-variante="normal"][data-schritt="1"]');
  await seite.waitForTimeout(300);
  assert.equal(await seite.evaluate(() => localStorage.getItem('kartenmappe_stand')), zukunft, 'der neuere Stand wird nicht überschrieben');
  await bild('etiketten-neuere-version');
  // Nach dem Neuladen (mit derselben, alten Version): weiterhin geschützt, mit Hinweis
  await seite.reload();
  await seite.waitForFunction(() => /neueren Version der App gespeichert/.test(document.querySelector('#banner')?.textContent || ''));
  assert.equal(await seite.evaluate(() => localStorage.getItem('kartenmappe_stand')), zukunft);
}

// ---------- Konto: Etiketten wandern mit; ältere und neuere App-Versionen zerstören nichts (0.9.0) ----------
async function kontoEtiketten(handy, bild, kontext, fehler, neuesGeraet) {
  const name = 'pruef-' + Math.random().toString(36).slice(2, 10);
  const passwort = 'Pruefung-' + Math.random().toString(36).slice(2, 12);
  dialoge(handy);
  const etikett = async (seite, id, neu, weg) => {
    await seite.goto(URL_APP + '#/sammlung/karte/' + id);
    await seite.waitForSelector('#etikett-form');
    if (weg) await seite.click(`#blatt [data-etikett-weg="${weg}"]`);
    if (neu) {
      await seite.fill('#etikett-neu', neu);
      await seite.press('#etikett-neu', 'Enter');
      await seite.waitForSelector(`#blatt [data-etikett-weg="${neu}"]`);
    }
    await seite.click('.blatt-zu');
  };
  // Direkter Zugriff aufs Konto mit der Anmeldung der Seite – so, wie es eine andere App-Version täte.
  const imKonto = (seite, methode, daten, fassung) => seite.evaluate(async ({ methode, daten, fassung }) => {
    const { SERVER } = await import('./js/daten/konfig.js');
    const sitzung = JSON.parse(localStorage.getItem('kartenmappe_konto'));
    const antwort = await fetch(`${SERVER.url}/rest/v1/sammlungen?select=daten,fassung${fassung ? '&fassung=eq.' + fassung : ''}`, {
      method: methode,
      headers: { apikey: SERVER.schluessel, authorization: 'Bearer ' + sitzung.zugang, 'content-type': 'application/json', prefer: 'return=representation' },
      body: daten ? JSON.stringify({ daten }) : undefined,
    });
    return { status: antwort.status, daten: await antwort.json().catch(() => null) };
  }, { methode, daten, fassung });

  // Handy: Karte mit Etikett, Konto anlegen
  await plusImSet(handy, 'sv03.5-001', 'sv03.5-004');
  await etikett(handy, 'sv03.5-001', 'Tausch');
  await anmelden(handy, name, passwort, true);
  await gesichert(handy);
  let zeile = (await imKonto(handy, 'GET')).daten[0];
  assert.equal(zeile.daten.version, 3, 'im Konto steht das Format der App');
  assert.deepEqual(zeile.daten.karten['sv03.5-001'].etiketten, ['Tausch']);
  // Rechner: anmelden – das Etikett ist da. Dort ersetzen; das Handy bekommt es.
  const rechner = await neuesGeraet();
  dialoge(rechner);
  await anmelden(rechner, name, passwort);
  await gesichert(rechner);
  assert.deepEqual((await stand(rechner)).karten['sv03.5-001'].etiketten, ['Tausch']);
  await etikett(rechner, 'sv03.5-001', 'Mappe 1', 'Tausch');
  await abgleichen(rechner);
  await abgleichen(handy);
  assert.deepEqual((await stand(handy)).karten['sv03.5-001'].etiketten, ['Mappe 1']);
  // Etikett ganz entfernen wandert auch mit
  await etikett(handy, 'sv03.5-001', null, 'Mappe 1');
  await etikett(handy, 'sv03.5-004', 'Lieblinge');
  await abgleichen(handy);
  await abgleichen(rechner);
  assert.equal((await stand(rechner)).karten['sv03.5-001'].etiketten, undefined);
  assert.deepEqual((await stand(rechner)).karten['sv03.5-004'].etiketten, ['Lieblinge']);

  // Eine ältere App-Version (Format 2, kennt keine Etiketten) will ihren Stand speichern: Der Server lehnt ab.
  zeile = (await imKonto(handy, 'GET')).daten[0];
  const alt = JSON.parse(JSON.stringify(zeile.daten));
  alt.version = 2;
  for (const k of Object.values(alt.karten)) { delete k.etiketten; delete k.etikettenZeit; }
  const abgelehnt = await imKonto(handy, 'PATCH', alt, zeile.fassung);
  assert.equal(abgelehnt.status, 400, JSON.stringify(abgelehnt));
  assert.match(abgelehnt.daten.message, /^format/);
  assert.deepEqual((await imKonto(handy, 'GET')).daten[0].daten.karten['sv03.5-004'].etiketten, ['Lieblinge'], 'die Etiketten im Konto sind noch da');

  // Eine neuere App-Version hat gespeichert (Format 99): Diese Version liest das nicht ein und überschreibt es nicht.
  const neuer = { ...zeile.daten, version: 99, zukunft: { x: 1 } };
  const angenommen = await imKonto(handy, 'PATCH', neuer, zeile.fassung);
  assert.equal(angenommen.status, 200, JSON.stringify(angenommen));
  await plusImSet(rechner, 'sv03.5-007');
  await rechner.goto(URL_APP + '#/mehr');
  await rechner.waitForFunction(() => /neueren Version der App/.test(document.querySelector('#konto-block')?.textContent || ''), null, { timeout: 30000 });
  await bild('konto-neuere-version');
  assert.ok((await kartenIds(rechner)).includes('sv03.5-007'), 'die Änderung bleibt auf dem Gerät');
  const danach = (await imKonto(handy, 'GET')).daten[0];
  assert.equal(danach.daten.version, 99);
  assert.deepEqual(danach.daten.zukunft, { x: 1 }, 'im Konto ist nichts überschrieben');
  assert.equal(danach.fassung, angenommen.daten[0].fassung);
  // Frühere Stände aus der neueren Version werden nicht zum Zurückholen angeboten (heute liegt nur der neuere vor)
  await rechner.click('[data-tun="staende"]');
  await rechner.waitForFunction(() => /Noch keine früheren Stände/.test(document.querySelector('#konto-block')?.textContent || ''), null, { timeout: 20000 });
  assert.equal(await rechner.locator('.staende li').count(), 0);

  // Aufräumen: Konto löschen (wichtig im LIVE-Lauf)
  await handy.goto(URL_APP + '#/mehr');
  await handy.waitForSelector('#konto-block summary');
  await handy.click('#konto-block summary');
  await handy.click('[data-tun="loeschen"]');
  await handy.waitForSelector('#konto-form');
}

// ---------- 11. Konto: erste Begegnung von Gerät und Konto, Passwort ändern, abgelaufene Anmeldung ----------
async function kontoBegegnung(handy, bild, kontext, fehler, neuesGeraet) {
  const name = 'pruef-' + Math.random().toString(36).slice(2, 10);
  const passwort = 'Pruefung-' + Math.random().toString(36).slice(2, 12);
  dialoge(handy);
  await plusImSet(handy, 'sv03.5-001');
  await anmelden(handy, name, passwort, true);
  await gesichert(handy);
  // Gerät mit eigener Sammlung meldet sich an: es wird gefragt, nichts wird ungefragt vermischt
  const zweites = await neuesGeraet();
  dialoge(zweites);
  await plusImSet(zweites, 'sv03.5-007');
  await anmelden(zweites, name, passwort);
  await zweites.waitForSelector('[data-klaeren="zusammen"]');
  assert.match(await text(zweites, '#konto-block'), /Auf diesem Gerät liegen 1 Karten, im Konto 1/);
  assert.deepEqual(await kartenIds(zweites), ['sv03.5-007'], 'vor der Entscheidung bleibt alles, wie es war');
  await bild('konto-frage');
  await zweites.click('[data-klaeren="zusammen"]');
  await gesichert(zweites);
  assert.deepEqual(await kartenIds(zweites), ['sv03.5-001', 'sv03.5-007']);
  // Drittes Gerät nimmt die Sammlung aus dem Konto; die eigene lässt sich zurückholen
  const drittes = await neuesGeraet();
  dialoge(drittes);
  await plusImSet(drittes, 'sv03.5-025');
  await anmelden(drittes, name, passwort);
  await drittes.waitForSelector('[data-klaeren="konto"]');
  await drittes.click('[data-klaeren="konto"]');
  await gesichert(drittes);
  assert.deepEqual(await kartenIds(drittes), ['sv03.5-001', 'sv03.5-007']);
  await drittes.goto(URL_APP + '#/mehr');
  assert.match(await text(drittes, 'main'), /Sammlung aus dem Konto übernommen/);
  // „Stand von davor zurückholen“ darf danach die Sammlung im Konto nicht verdrängen: die alte Gerätesammlung kommt dazu
  await drittes.click('#zurueck');
  await drittes.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).length === 3);
  await abgleichen(drittes);
  await abgleichen(zweites);
  assert.deepEqual(await kartenIds(zweites), ['sv03.5-001', 'sv03.5-007', 'sv03.5-025'], 'nichts aus dem Konto ging verloren');
  // Abgemeldet die Sammlung löschen und wieder anmelden: Das Konto darf dadurch NICHT geleert werden.
  await drittes.goto(URL_APP + '#/mehr');
  await drittes.click('#konto-block summary');
  await drittes.click('[data-tun="abmelden"]');
  await drittes.waitForSelector('#konto-form');
  await drittes.click('#leeren');
  await drittes.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('kartenmappe_stand')).karten).length === 0);
  await anmelden(drittes, name, passwort);
  await gesichert(drittes);
  assert.deepEqual(await kartenIds(drittes), ['sv03.5-001', 'sv03.5-007', 'sv03.5-025'], 'die Sammlung kommt aus dem Konto zurück');
  await abgleichen(zweites);
  assert.equal((await kartenIds(zweites)).length, 3, 'andere Geräte behalten alles');
  // Abgemeldet eine einzelne Karte entfernen, dann „zusammenführen“: Die Karte bleibt im Konto erhalten.
  await drittes.click('#konto-block summary');
  await drittes.click('[data-tun="abmelden"]');
  await drittes.waitForSelector('#konto-form');
  await drittes.goto(URL_APP + '#/sammlung/karte/sv03.5-007');
  await drittes.waitForSelector('.varianten');
  await drittes.click('[data-variante="normal"][data-schritt="-1"]');
  await drittes.click('.blatt-zu');
  await anmelden(drittes, name, passwort);
  await drittes.waitForSelector('[data-klaeren="zusammen"]');
  await drittes.click('[data-klaeren="zusammen"]');
  await gesichert(drittes);
  assert.deepEqual(await kartenIds(drittes), ['sv03.5-001', 'sv03.5-007', 'sv03.5-025'], '„Zusammenführen“ löscht nichts');
  // Passwort ändern: altes gilt nicht mehr, neues gilt
  await zweites.goto(URL_APP + '#/mehr');
  await zweites.click('#konto-block summary');
  await zweites.click('[data-tun="passwort"]');
  await zweites.fill('#passwort-form [name="neu"]', passwort + '-neu');
  await zweites.click('#passwort-form [type="submit"]');
  await zweites.waitForSelector('[data-tun="abgleichen"]');
  const viertes = await neuesGeraet();
  await anmelden(viertes, name, passwort);
  await viertes.waitForSelector('.formfehler');
  await anmelden(viertes, name, passwort + '-neu');
  await gesichert(viertes);
  assert.deepEqual(await kartenIds(viertes), ['sv03.5-001', 'sv03.5-007', 'sv03.5-025']);
  if (!KONTO_ECHT) {
    // Der Server vergisst alle Zugänge (wie nach Ablauf): die App erneuert still und gleicht weiter ab
    konten.zugaenge.clear();
    await abgleichen(viertes);
    // Auch das Erneuern geht nicht mehr: deutlicher Hinweis, Sammlung bleibt auf dem Gerät
    konten.zugaenge.clear();
    konten.erneuerer.clear();
    await viertes.goto(URL_APP + '#/mehr');
    await viertes.click('[data-tun="abgleichen"]');
    await viertes.waitForSelector('.banner');
    assert.match(await text(viertes, '.banner'), /abgemeldet/);
    assert.equal((await kartenIds(viertes)).length, 3);
    await anmelden(viertes, name, passwort + '-neu');
    await gesichert(viertes);
    await viertes.waitForSelector('.banner', { state: 'detached' });
  }
  // Aufräumen (mit dem zuletzt angemeldeten Gerät)
  dialoge(viertes);
  await viertes.goto(URL_APP + '#/mehr');
  await viertes.waitForSelector('[data-tun="abgleichen"]');
  await viertes.click('#konto-block summary');
  await viertes.click('[data-tun="loeschen"]');
  await viertes.waitForSelector('#konto-form');
  if (!KONTO_ECHT) assert.equal(konten.nutzer.has(name), false, 'Konto ist auf dem Server gelöscht');
  // Ein Gerät mit abgelaufener Anmeldung, das sein Konto löschen will, bekommt eine klare Auskunft statt Stille
  if (!KONTO_ECHT) {
    await zweites.goto(URL_APP + '#/mehr');
    await zweites.waitForSelector('[data-tun="abgleichen"]');
    await zweites.click('#konto-block summary');
    await zweites.click('[data-tun="loeschen"]');
    await zweites.waitForSelector('#konto-form');
    assert.equal((await kartenIds(zweites)).length, 3);
  }
}

// ---------- 12. Suche mit Nummer und Set, Ausführung wählen, englische Ersatzbilder ----------
async function suchePruefen(seite, bild) {
  const trefferIds = () => seite.$$eval('#treffer .kachel', (l) => l.map((e) => e.dataset.id).sort());
  await seite.goto(URL_APP + '#/suche');
  await seite.fill('#suchfeld', 'Glurak');
  await seite.waitForSelector('.kachel[data-id="sv03.5-006"]');
  const alle = (await trefferIds()).length;
  assert.ok(alle > 50, 'Namenssuche liefert viele Glurak-Karten');
  assert.equal((await trefferIds()).filter((id) => /^(P-A|A\d|B\d)/.test(id)).length, 0, 'keine Karten aus dem Handyspiel Pocket');
  // Karte ohne deutsches Bild zeigt das englische, mit Kennzeichen
  assert.match(await seite.getAttribute('.kachel[data-id="base1-4"] img', 'src'), /assets\.tcgdex\.net\/en\/base\/base1\/4\/low\.webp/);
  assert.ok(await seite.$('.kachel[data-id="base1-4"] .kachel-bild.englisch'));
  assert.equal(await seite.$('.kachel[data-id="sv03.5-006"] .kachel-bild.englisch'), null);
  // Set-Knöpfe grenzen ein und wieder aus
  await seite.waitForSelector('#setwahl [data-set="sv03.5"]');
  await seite.click('#setwahl [data-set="sv03.5"]');
  assert.deepEqual(await trefferIds(), ['sv03.5-006', 'sv03.5-183', 'sv03.5-199']);
  await bild('suche-set');
  await seite.click('#setwahl [data-set="sv03.5"]');
  assert.equal((await trefferIds()).length, alle);
  // Nummer dazu
  await seite.fill('#suchfeld', 'Glurak 006');
  await seite.waitForFunction(() => document.querySelectorAll('#treffer .kachel').length === 3);
  assert.deepEqual(await trefferIds(), ['ecard1-6', 'ex16-6', 'sv03.5-006']);
  await seite.fill('#suchfeld', 'Glurak 6/165'); // (die aufgezeichneten Antworten kennen nur diese Schreibweise)
  await seite.waitForFunction(() => document.querySelectorAll('#treffer .kachel').length === 2);
  assert.deepEqual(await trefferIds(), ['ecard1-6', 'sv03.5-006']);
  await seite.fill('#suchfeld', 'Glurak SWSH050'); // Nummer mit Kürzel, wie sie auf Promo-Karten steht
  await seite.waitForSelector('.kachel[data-id="swshp-SWSH050"]');
  assert.deepEqual(await trefferIds(), ['swshp-SWSH050'], 'nur die Karte mit dieser Nummer');
  await seite.fill('#suchfeld', '151 Glurak');
  await seite.waitForFunction(() => document.querySelectorAll('#treffer .kachel').length === 3);
  assert.deepEqual(await trefferIds(), ['sv03.5-006', 'sv03.5-183', 'sv03.5-199']);
  await bild('suche-nummer');
  // Nur Nummer/Gesamt, ganz ohne Namen
  await seite.fill('#suchfeld', '025/165');
  await warteBis(seite, () => document.querySelectorAll('#treffer .kachel').length === 2, null, 20000, '025/165');
  // Expedition hat ebenfalls 165 Karten; TURBOstart (162 offiziell, 165 mit Geheimkarten) passt nicht
  assert.deepEqual(await trefferIds(), ['ecard1-25', 'sv03.5-025']);
  await seite.fill('#suchfeld', '25');
  await seite.waitForFunction(() => /Nummer allein/.test(document.querySelector('#treffer').textContent));
  await seite.fill('#suchfeld', 'Glurak 999/999');
  await seite.waitForFunction(() => /Keine Karte/.test(document.querySelector('#treffer').textContent));
  // Set-Kürzel und Nummer, wie unten links auf der Karte („MEW 025/165“ = 151, „PAR 001“ = Paradoxrift)
  for (const [eingabe, erwartet] of [['mew25', ['sv03.5-025']], ['MEW 025/165', ['sv03.5-025']], ['par1', ['sv04-001']], ['PAR 001', ['sv04-001']], ['Glurak mew6', ['sv03.5-006']]]) {
    await seite.fill('#suchfeld', eingabe);
    await warteBis(seite, (ids) => [...document.querySelectorAll('#treffer .kachel')].map((e) => e.dataset.id).sort().join() === ids.join(), erwartet, 20000, eingabe);
    if (eingabe === 'mew25') await bild('suche-kuerzel');
  }
  // „Glurak 6“ mit Kürzel davor als eigenes Wort: kann auch ein Name sein, die Namenstreffer stehen vorn
  await seite.fill('#suchfeld', 'Glurak MEW 6');
  await warteBis(seite, () => document.querySelector('#treffer .kachel')?.dataset.id === 'sv03.5-006', null, 20000, 'Glurak MEW 6');
  await seite.fill('#suchfeld', 'MEW 025/182'); // falsche Gesamtzahl
  await seite.waitForFunction(() => /Keine Karte/.test(document.querySelector('#treffer').textContent));
  await seite.fill('#suchfeld', 'xyz25'); // unbekanntes Kürzel: bleibt eine Nummer
  await seite.waitForFunction(() => /Nummer allein/.test(document.querySelector('#treffer').textContent));
  // Lange drücken: Ausführung wählen (Bisasam gibt es als Normal und Reverse Holo)
  await seite.goto(URL_APP + '#/set/sv03.5');
  await seite.waitForSelector('#setkarten .kachel');
  const lang = async (id) => {
    // in die Bildmitte holen: Am unteren Rand läge der Knopf unter der Reiterleiste oder einer Meldung
    await seite.locator(`[data-plus="${id}"]`).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const feld = await seite.locator(`[data-plus="${id}"]`).boundingBox();
    await seite.mouse.move(feld.x + feld.width / 2, feld.y + feld.height / 2);
    await seite.mouse.down();
    await seite.waitForSelector('.variantenmenue [data-wahl]');
    await seite.mouse.up();
  };
  // Antwortet die Kartendatenbank langsam, zeigt das Menü sofort, was die mitgelieferte Tabelle kennt (kein „Holo“)
  let freigeben;
  const gebremst = new Promise((r) => { freigeben = r; });
  const bremse = async (r) => { await gebremst; await r.fallback(); };
  await seite.route(/api\.tcgdex\.net\/v2\/de\/cards\/sv03\.5-001$/, bremse);
  await lang('sv03.5-001');
  assert.deepEqual(await seite.$$eval('.variantenmenue [data-wahl]', (l) => l.map((e) => e.dataset.wahl)), ['normal', 'reverse'], 'sofort aus der Tabelle');
  freigeben(); // die Bremse bleibt stehen und reicht ab jetzt alles durch (Abbauen mitten in einer Anfrage wäre unsicher)
  await seite.waitForTimeout(300);
  assert.deepEqual(await seite.$$eval('.variantenmenue [data-wahl]', (l) => l.map((e) => e.dataset.wahl)), ['normal', 'reverse'], 'angeboten wird, was es von der Karte gibt');
  assert.equal(Object.keys((await stand(seite))?.karten || {}).length, 0, 'langes Drücken allein trägt nichts ein');
  await bild('ausfuehrung-waehlen');
  await seite.click('.variantenmenue [data-wahl="reverse"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-001"] .marke');
  assert.deepEqual((await stand(seite)).karten['sv03.5-001'].varianten, { reverse: 1 });
  await seite.click('.meldung button'); // Rückgängig nimmt genau diese Ausführung zurück
  await seite.waitForSelector('.kachel[data-id="sv03.5-001"] .marke', { state: 'detached' });
  await lang('sv03.5-001');
  await seite.keyboard.press('Escape');
  await seite.waitForSelector('.variantenmenue', { state: 'detached' });
  await seite.click('[data-plus="sv03.5-001"]'); // kurzer Tipp trägt weiter sofort ein
  await seite.waitForSelector('.kachel[data-id="sv03.5-001"] .marke');
  assert.deepEqual((await stand(seite)).karten['sv03.5-001'].varianten, { normal: 1 });

  // --- Menü, wenn Kartendatenbank und mitgelieferte Tabelle voneinander abweichen ---
  const wahl = () => seite.$$eval('.variantenmenue [data-wahl]', (l) => l.map((e) => e.dataset.wahl));
  const musterKarte = async (id) => JSON.parse(await readFile(`tests/muster/api/cards_${id}.json`, 'utf8'));
  // Antwort der Kartendatenbank für eine Karte festlegen, aber erst auf Zuruf ausliefern.
  const verzoegert = async (id, antwort) => {
    let los;
    const warten = new Promise((r) => { los = r; });
    await seite.route(new RegExp(`api\\.tcgdex\\.net/v2/de/cards/${id.replace('.', '\\.')}$`), async (r) => {
      await warten;
      if (antwort === 'fehler') return r.abort();
      return r.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(antwort) });
    });
    return los;
  };
  // 1. Die Kartendatenbank kennt MEHR als die Tabelle (Schiggy: Tabelle Normal + Reverse, Datenbank zusätzlich Holo):
  //    erst die Tabelle, dann wird das Menü um die neue Ausführung ergänzt – und sie lässt sich eintragen.
  let los = await verzoegert('sv03.5-007', { ...(await musterKarte('sv03.5-007')), variants: { normal: true, holo: true, reverse: true, firstEdition: false } });
  await lang('sv03.5-007');
  assert.deepEqual(await wahl(), ['normal', 'reverse'], 'sofort: was die Tabelle kennt');
  los();
  await seite.waitForFunction(() => document.querySelectorAll('.variantenmenue [data-wahl]').length === 3);
  assert.deepEqual(await wahl(), ['normal', 'holo', 'reverse'], 'danach: was die Kartendatenbank zusätzlich kennt');
  const lage = await seite.locator('.variantenmenue').boundingBox();
  assert.ok(lage.x >= 0 && lage.x + lage.width <= seite.viewportSize().width + 1 && lage.y >= 0, 'das gewachsene Menü bleibt im Bild');
  await seite.click('.variantenmenue [data-wahl="holo"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-007"] .marke');
  assert.deepEqual((await stand(seite)).karten['sv03.5-007'].varianten, { holo: 1 });
  // 2. Die Kartendatenbank kennt WENIGER als die Tabelle (hinkt hinterher: Glumanda nur „Normal“):
  //    Es bleibt bei dem, was die Tabelle kennt – nichts verschwindet aus dem Menü.
  los = await verzoegert('sv03.5-004', { ...(await musterKarte('sv03.5-004')), variants: { normal: true, holo: false, reverse: false, firstEdition: false } });
  await lang('sv03.5-004');
  assert.deepEqual(await wahl(), ['normal', 'holo', 'reverse']);
  los();
  await seite.waitForTimeout(400);
  assert.deepEqual(await wahl(), ['normal', 'holo', 'reverse'], 'Datenbank ODER Tabelle');
  await seite.click('.variantenmenue [data-wahl="reverse"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-004"] .marke');
  assert.deepEqual((await stand(seite)).karten['sv03.5-004'].varianten, { reverse: 1 });
  // 3. Die Kartendatenbank antwortet gar nicht (Fehler): Das Menü bleibt benutzbar, mit dem Stand der Tabelle.
  los = await verzoegert('sv03.5-025', 'fehler');
  await lang('sv03.5-025');
  los();
  await seite.waitForTimeout(400);
  assert.deepEqual(await wahl(), ['normal', 'reverse']);
  await seite.click('.variantenmenue [data-wahl="reverse"]');
  await seite.waitForSelector('.kachel[data-id="sv03.5-025"] .marke');
  assert.deepEqual((await stand(seite)).karten['sv03.5-025'].varianten, { reverse: 1 });
  // 4. Alte Karte, die die Tabelle nicht führt: erst Normal/Holo/Reverse, dann genau das, was die Kartendatenbank
  //    nennt – hier auch „1. Edition“, die vorher nicht zur Wahl stand.
  los = await verzoegert('ecard1-1', { id: 'ecard1-1', localId: '1', name: 'Simsala', rarity: 'Selten', set: { id: 'ecard1', name: 'Expedition', cardCount: { official: 165, total: 165 } }, variants: { normal: false, holo: true, reverse: true, firstEdition: true } });
  await seite.goto(URL_APP + '#/set/ecard1');
  await seite.waitForSelector('#setkarten [data-plus="ecard1-1"]');
  await lang('ecard1-1');
  assert.deepEqual(await wahl(), ['normal', 'holo', 'reverse'], 'ohne Wissen: die üblichen drei');
  los();
  await seite.waitForFunction(() => document.querySelector('.variantenmenue [data-wahl="firstEdition"]'));
  assert.deepEqual(await wahl(), ['holo', 'reverse', 'firstEdition'], 'danach: was es von der Karte wirklich gibt');
  assert.match(await text(seite, '.variantenmenue [data-wahl="firstEdition"]'), /1\. Edition/);
  await seite.click('.variantenmenue [data-wahl="firstEdition"]');
  await seite.waitForSelector('.kachel[data-id="ecard1-1"] .marke');
  assert.deepEqual((await stand(seite)).karten['ecard1-1'].varianten, { firstEdition: 1 });
  // Kurzer Tipp danach: Die Karte zählt hoch. Spätestens nach dem Nachladen steht nichts bei „Normal“, das es von
  // dieser Karte nicht gibt (eine geratene Ausführung wird dann umgebucht), und die bewusst gewählte bleibt unberührt.
  // Das Nachladen kommt auch dann, wenn gerade ein Durchgang an einer anderen Karte scheitert (hier: Pikachu aus
  // Schritt 3, dessen Abruf weiter fehlschlägt) – Befund dieser Prüfung, 7.12.2026.
  await seite.click('[data-plus="ecard1-1"]');
  await seite.waitForFunction(() => {
    const k = JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['ecard1-1'];
    return k.verfuegbar.length === 3 && !k.geraten && Object.values(k.varianten).reduce((a, b) => a + b, 0) === 2;
  }, null, { timeout: 20000 });
  const simsala = (await stand(seite)).karten['ecard1-1'];
  assert.equal(simsala.varianten.normal, undefined, 'kein „Normal“, das es von der Karte nicht gibt');
  assert.equal(simsala.varianten.firstEdition, 1, 'die gewählte Ausführung bleibt');
  assert.deepEqual(simsala.verfuegbar, ['holo', 'reverse', 'firstEdition']);
}

// ---------- 13. Sammlung filtern, Liste, Sets nach Serie, Set-Wert, Angaben bearbeiten ----------
async function ordnungPruefen(seite, bild) {
  dialoge(seite);
  await seite.goto(URL_APP + '#/mehr');
  await seite.setInputFiles('#csv', 'tests/muster/arca-beispiel.csv');
  await seite.click('#uebernehmen-ersetzen');
  await seite.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('kartenmappe_stand')); return s.preiseStand && Object.values(s.karten).every((k) => k.selten); }, null, { timeout: 60000 });
  await seite.waitForSelector('#liste .kachel');
  const zahl = () => seite.locator('#liste > *').count();
  // Filter
  await seite.selectOption('[data-filter="setId"]', 'sv04');
  assert.equal(await zahl(), 1);
  assert.match(await text(seite, '#auswahl'), /Auswahl: 1 Karte \(1 verschiedene\)/);
  await seite.selectOption('[data-filter="setId"]', '');
  await seite.selectOption('[data-filter="selten"]', 'Doppelselten');
  assert.equal(await seite.locator('#liste .kachel').first().getAttribute('data-id'), 'sv03.5-006');
  assert.equal(await zahl(), 1);
  await seite.selectOption('[data-filter="selten"]', '');
  await seite.selectOption('[data-filter="nur"]', 'mehrfach');
  assert.deepEqual(await seite.$$eval('#liste .kachel', (l) => l.map((e) => e.dataset.id).sort()), ['sv03.5-001', 'sv03.5-004']);
  assert.match(await text(seite, '#auswahl'), /4 Karten \(2 verschiedene\).*2 doppelt/);
  await bild('sammlung-filter');
  await seite.selectOption('[data-filter="nur"]', 'mitAngaben');
  assert.deepEqual(await seite.$$eval('#liste .kachel', (l) => l.map((e) => e.dataset.id).sort()), ['sv03.5-004', 'sv03.5-006']);
  await seite.click('#filter-zurueck');
  assert.equal(await zahl(), 6);
  assert.equal(await seite.inputValue('[data-filter="nur"]'), '');
  // Liste statt Raster, bleibt nach dem Neuladen
  await seite.click('#darstellung');
  await seite.waitForSelector('#liste .zeile');
  assert.equal(await zahl(), 6);
  assert.match(await text(seite, '#liste .zeile[data-id="sv03.5-001"]'), /1× Normal, 1× Reverse Holo/);
  await bild('sammlung-liste');
  await seite.reload();
  await seite.waitForSelector('#liste .zeile');
  await seite.click('#liste .zeile[data-id="sv03.5-004"]');
  await seite.waitForSelector('.varianten');
  // Angaben zu Exemplaren: vorhandene (aus dem Import) ändern, neue anlegen, entfernen
  assert.equal(await seite.locator('.merkmale li').count(), 2);
  await seite.click('[data-angabe="0"]');
  await seite.selectOption('#angabe-form [name="zustand"]', 'LP');
  await seite.fill('#angabe-form [name="kaufpreis"]', '1,50');
  await seite.fill('#angabe-form [name="notiz"]', 'vom <b>Flohmarkt</b>');
  await seite.click('#angabe-form [type="submit"]');
  await seite.waitForSelector('#angabe-form', { state: 'detached' });
  assert.match(await text(seite, '.merkmale li'), /Light Played \(LP\).*Kaufpreis 1,50\s€.*vom <b>Flohmarkt<\/b>/, 'Notiz erscheint als Text, nicht als HTML');
  let s = await stand(seite);
  assert.deepEqual(s.karten['sv03.5-004'].merkmale[0], { v: 'normal', zustand: 'LP', kaufpreis: 1.5, erwerb: 'gezogen', aus: 'Booster', notiz: 'vom <b>Flohmarkt</b>' });
  assert.equal(await seite.locator('[data-angabe="neu"]').count(), 0, 'zwei Exemplare, zwei Angaben: keine weitere möglich');
  await seite.click('[data-angabe="1"]');
  await seite.click('[data-angabe-weg="1"]');
  assert.equal(await seite.locator('.merkmale li').count(), 1);
  // Vertippt? „Rückgängig“ bringt die Angabe zurück – die Meldung liegt über dem Kartenblatt.
  await seite.waitForFunction(() => /Angabe entfernt/.test(document.querySelector('.meldung.sichtbar')?.textContent || ''));
  await bild('rueckgaengig-angabe');
  await seite.click('.meldung button');
  await seite.waitForFunction(() => document.querySelectorAll('.merkmale li').length === 2);
  assert.equal((await stand(seite)).karten['sv03.5-004'].merkmale.length, 2);
  assert.match(await text(seite, '.meldung'), /Wiederhergestellt/);
  await seite.click('[data-angabe="1"]');
  await seite.click('[data-angabe-weg="1"]');
  assert.equal(await seite.locator('.merkmale li').count(), 1);
  await seite.click('[data-angabe="neu"]');
  await seite.fill('#angabe-form [name="kaufpreis"]', 'teuer');
  await seite.click('#angabe-form [type="submit"]');
  await seite.waitForFunction(() => /keine Zahl/.test(document.querySelector('.meldung.sichtbar')?.textContent || ''));
  assert.equal((await stand(seite)).karten['sv03.5-004'].merkmale.length, 1, 'ungültige Eingabe speichert nichts');
  await seite.fill('#angabe-form [name="kaufpreis"]', '');
  await seite.selectOption('#angabe-form [name="zustand"]', 'PO');
  // Während des Tippens ändert sich die Sammlung (hier: ein Exemplar einer anderen Ausführung dazu).
  // Das Blatt wird dabei neu gezeichnet – die Eingaben im Formular müssen stehen bleiben.
  await seite.fill('#angabe-form [name="notiz"]', 'noch nicht gespeichert');
  await seite.click('[data-variante="reverse"][data-schritt="1"]');
  await seite.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-004'].varianten.reverse === 1);
  assert.equal(await seite.inputValue('#angabe-form [name="notiz"]'), 'noch nicht gespeichert');
  assert.equal(await seite.inputValue('#angabe-form [name="zustand"]'), 'PO');
  await seite.fill('#angabe-form [name="notiz"]', '');
  await seite.click('[data-variante="reverse"][data-schritt="-1"]');
  await bild('angabe-bearbeiten');
  await seite.click('#angabe-form [type="submit"]');
  await seite.waitForSelector('#angabe-form', { state: 'detached' });
  s = await stand(seite);
  assert.deepEqual(s.karten['sv03.5-004'].merkmale.map((m) => m.zustand), ['LP', 'PO']);
  // Ein Exemplar weniger: die überzählige Angabe verschwindet mit
  await seite.click('[data-variante="normal"][data-schritt="-1"]');
  assert.equal((await stand(seite)).karten['sv03.5-004'].merkmale.length, 1);
  // … und kommt mit „Rückgängig“ samt Kaufpreis und Notiz zurück.
  assert.match(await text(seite, '.meldung.sichtbar'), /1 × Normal entfernt \(samt Angaben\)/);
  await seite.click('.meldung button');
  await seite.waitForFunction(() => document.querySelectorAll('.merkmale li').length === 2);
  s = await stand(seite);
  assert.deepEqual(s.karten['sv03.5-004'].varianten, { normal: 2 });
  assert.deepEqual(s.karten['sv03.5-004'].merkmale.map((m) => m.zustand), ['LP', 'PO']);
  assert.equal(s.karten['sv03.5-004'].merkmale[0].notiz, 'vom <b>Flohmarkt</b>');
  // Das letzte Exemplar: Die Karte verschwindet mit Angaben und Etiketten – „Rückgängig“ holt alles wieder.
  await seite.fill('#etikett-neu', 'Tausch');
  await seite.press('#etikett-neu', 'Enter');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 1);
  await seite.click('[data-variante="normal"][data-schritt="-1"]');
  await seite.click('[data-variante="normal"][data-schritt="-1"]');
  await seite.waitForFunction(() => !JSON.parse(localStorage.getItem('kartenmappe_stand')).karten['sv03.5-004']);
  assert.ok((await stand(seite)).entfernt['sv03.5-004']);
  assert.match(await text(seite, '.meldung.sichtbar'), /Glumanda entfernt/);
  await bild('rueckgaengig-karte');
  await seite.click('.meldung button');
  await seite.waitForFunction(() => document.querySelectorAll('#blatt .etiketten li').length === 1);
  s = await stand(seite);
  assert.deepEqual(s.karten['sv03.5-004'].varianten, { normal: 1 });
  assert.deepEqual(s.karten['sv03.5-004'].etiketten, ['Tausch']);
  assert.deepEqual(s.karten['sv03.5-004'].merkmale.map((m) => m.zustand), ['LP']);
  assert.equal(s.entfernt['sv03.5-004'], undefined);
  assert.equal(await seite.locator('.merkmale li').count(), 1);
  // Nach ein paar Sekunden ist der Knopf weg: Später lässt sich nichts mehr versehentlich zurückdrehen.
  await seite.click('[data-variante="normal"][data-schritt="1"]');
  await seite.click('[data-variante="normal"][data-schritt="-1"]');
  await seite.waitForSelector('.meldung button');
  await seite.mouse.move(5, 5);
  await seite.evaluate(() => document.activeElement?.blur());
  await seite.waitForSelector('.meldung button', { state: 'detached', timeout: 10000 });
  await seite.click('.blatt-zu');
  // Sets: Angefangene mit Wert, Rest nach Serien, keine Pocket-Sets
  const logoKaputt = (r) => r.fulfill({ status: 404, headers: CORS, body: '' });
  await seite.route(/assets\.tcgdex\.net\/de\/sv\/sv03\.5\/logo/, logoKaputt);
  await seite.click('.tabs [data-tab="sets"]');
  await seite.waitForSelector('.setzeile');
  // Ohne Logo und Symbol (Delta-Herrschaft, Promos) steht das Kürzel da statt eines leeren Rahmens, ebenso wenn ein Logo nicht lädt
  assert.equal((await text(seite, '.setzeile[href="#/set/me06"] .setlogo')).trim(), 'DLR');
  assert.equal((await text(seite, '.setzeile[href="#/set/svp"] .setlogo')).trim(), 'SVP');
  assert.equal(await seite.locator('.setzeile[href="#/set/sv04"] .setlogo img').count(), 1, 'vorhandenes Logo bleibt ein Bild');
  await warteBis(seite, () => document.querySelector('.setzeile[href="#/set/sv03.5"] .setlogo')?.textContent.trim() === 'MEW');
  assert.equal(await seite.locator('.setlogo-leer').count(), 0);
  await seite.unroute(/assets\.tcgdex\.net\/de\/sv\/sv03\.5\/logo/, logoKaputt);
  const titel = await seite.$$eval('#setliste h2', (l) => l.map((e) => e.textContent));
  assert.deepEqual(titel.slice(0, 3), ['Angefangen', 'Mega-Entwicklung', 'Karmesin & Purpur']);
  assert.ok(titel.includes('Grundserie') && !titel.some((t) => /Pocket|tcgp/i.test(t)));
  assert.equal(await seite.locator('.setzeile[href="#/set/A1a"], .setzeile[href="#/set/P-A"]').count(), 0);
  assert.match(await text(seite, '.setzeile[href="#/set/sv03.5"]'), /5 von 207 · 2 % · \d+,\d\d\s€/);
  assert.equal(await seite.locator('.setzeile').first().getAttribute('href'), '#/set/sv04', 'neueste zuerst');
  await seite.selectOption('#setreihenfolge', 'fortschritt');
  assert.equal(await seite.locator('.setzeile').first().getAttribute('href'), '#/set/sv03.5', 'am weitesten zuerst');
  await bild('sets-serien');
  await seite.fill('#setfilter', 'paradox');
  assert.equal(await seite.locator('.setzeile').count(), 1);
  await seite.click('.setzeile');
  await seite.waitForSelector('#setkarten .kachel');
  assert.match(await text(seite, '#setstand'), /1 von \d+ Karten.*Wert deiner Karten: \d+,\d\d\s€/);
}

// ---------- 14. Echter Export (nur wenn angegeben) ----------
async function echterExport(seite, bild) {
  dialoge(seite);
  await seite.goto(URL_APP + '#/mehr');
  await seite.setInputFiles('#csv', process.env.ARCA_DATEI);
  await seite.waitForSelector('.bericht');
  console.log('     Vorschau: ' + (await text(seite, '.bericht')).replace(/\n+/g, ' | '));
  await bild('echt-vorschau');
  await seite.click('#uebernehmen-ersetzen');
  await seite.waitForFunction(() => JSON.parse(localStorage.getItem('kartenmappe_stand')).preiseStand, null, { timeout: 300000 });
  const s = await stand(seite);
  const karten = Object.values(s.karten);
  const stueck = karten.reduce((n, k) => n + Object.values(k.varianten).reduce((a, b) => a + b, 0), 0);
  console.log(`     ${stueck} Karten, ${karten.length} verschiedene, ohne Bild ${karten.filter((k) => !k.bild).length}, noch Import-Preis ${karten.filter((k) => k.preis?.quelle === 'import').length}, ohne Preis ${karten.filter((k) => !k.preis).length}, Speicher ${Math.round(JSON.stringify(s).length / 1024)} KB`);
  console.log('     ' + (await text(seite, '.kopf-wert')) + ' · ' + (await text(seite, '.kopf-zahlen')));
  await seite.waitForTimeout(1500);
  assert.equal(await text(seite, '#aktualisieren'), 'Preise aktualisieren', 'Knopf ist nach dem Laden wieder frei');
  await bild('echt-sammlung');
  await seite.selectOption('[data-filter="sortierung"]', 'wert');
  await bild('echt-sammlung-nach-wert');
  await seite.click('.tabs [data-tab="sets"]');
  await seite.waitForSelector('.setzeile');
  await bild('echt-sets');
  // Tempo: Kartenblatt öffnen und zählen in einer großen Sammlung
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.waitForSelector('#liste .kachel');
  const t0 = Date.now();
  await seite.click('#liste .kachel .kachel-bild');
  await seite.waitForSelector('.varianten');
  await seite.click('[data-schritt="1"]');
  await seite.click('[data-schritt="-1"]');
  console.log(`     Kartenblatt öffnen und zweimal zählen: ${Date.now() - t0} ms`);
  await seite.reload();
  await seite.waitForSelector('#liste .kachel');
  // Die Liste zeichnet schrittweise (120 Karten, der Rest beim Scrollen)
  for (let i = 0; i < 20 && await seite.locator('.weitere').count(); i++) {
    await seite.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await seite.waitForTimeout(80);
  }
  assert.equal(await seite.locator('#liste .kachel').count(), karten.length);
}

// ---------- 15. Wertentwicklung: Diagramm, Gewinner und Verlierer, Einsatz, Preisbasis, alte Preise ----------
const TAG_MS = 86400000;
const tagNrHeute = () => { const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / TAG_MS); };
const datumVon = (nr) => new Date(nr * TAG_MS).toISOString().slice(0, 10);
function wertStand() {
  const T = tagNrHeute();
  const karte = (id, name, setId, setName, nr, varianten, preis, extra = {}) => ({ id, name, setId, setName, nr, varianten, verfuegbar: Object.keys(varianten), bild: `https://assets.tcgdex.net/de/sv/${setId}/${nr}`, seit: 1, geaendert: 1, preis, ...extra });
  const verlauf = [];
  for (let t = T - 399; t <= T; t++) {
    const e = { datum: datumVon(t), wert: Math.round((5.5 + 0.8 * Math.sin(t / 23) + (t - T + 400) / 130) * 100) / 100, karten: 4 + Math.floor((t - T + 400) / 100) };
    if (t > T - 10) e.schnitt = Math.round(e.wert * 90) / 100;
    verlauf.push(e);
  }
  return {
    version: 2,
    karten: {
      'sv03.5-006': karte('sv03.5-006', 'Glurak-ex', 'sv03.5', '151', '006', { holo: 1 }, { trend: 7.53, schnitt30: 7.94, stand: '2026-12-01' }, { merkmale: [{ v: 'holo', kaufpreis: 5, zustand: 'NM' }] }),
      'sv03.5-001': karte('sv03.5-001', 'Bisasam', 'sv03.5', '151', '001', { normal: 2, reverse: 1 }, { trend: 0.1, trendFolie: 0.5, schnitt30: 0.12, schnitt30Folie: 0.6 }),
      'sv03.5-004': karte('sv03.5-004', 'Glumanda', 'sv03.5', '151', '004', { normal: 1 }, { trend: 0.2, schnitt30: 0.25 }),
      'sv03.5-007': karte('sv03.5-007', 'Schiggy', 'sv03.5', '151', '007', { normal: 1 }, { trend: 0.15 }),
      'sv03.5-025': karte('sv03.5-025', 'Pikachu', 'sv03.5', '151', '025', { normal: 1 }, { trend: 0.3, schnitt30: 0.28 }),
      'sv04-001': karte('sv04-001', 'Gehweiher', 'sv04', 'Paradoxrift', '001', { normal: 1 }, { trend: 0.03 }),
    },
    entfernt: {},
    verlauf,
    preiseStand: Date.now() - 5 * TAG_MS,
  };
}
// Schreibt Punkte direkt ins Preisgedächtnis (wie es eine frühere Sitzung hinterlassen hätte).
const gedaechtnisSchreiben = (seite, eintraege) => seite.evaluate((eintraege) => new Promise((fertig, fehler) => {
  const a = indexedDB.open('kartenmappe-preise', 1);
  a.onupgradeneeded = () => a.result.createObjectStore('karten');
  a.onerror = () => fehler(a.error);
  a.onsuccess = () => {
    const t = a.result.transaction('karten', 'readwrite');
    for (const [id, punkte] of Object.entries(eintraege)) t.objectStore('karten').put(punkte, id);
    t.oncomplete = () => { a.result.close(); fertig(); };
  };
}), eintraege);
const gedaechtnisLesen = (seite) => seite.evaluate(() => new Promise((fertig) => {
  const a = indexedDB.open('kartenmappe-preise', 1);
  a.onsuccess = () => {
    const aus = {};
    const z = a.result.transaction('karten').objectStore('karten').openCursor();
    z.onsuccess = () => { if (!z.result) { a.result.close(); return fertig(aus); } aus[z.result.key] = z.result.value; z.result.continue(); };
  };
}));

// „Nur Preise“: Wertentwicklung ohne den Zuwachs durch neu eingetragene Karten (0.9.1, Wunsch Lukas).
async function nurPreisePruefen(seite, bild, kontext) {
  const T = tagNrHeute();
  const jetzt = Date.now();
  const karte = (id, name, nr, varianten, preis, seit) => ({ id, name, setId: 'sv03.5', setName: '151', nr, varianten, verfuegbar: Object.keys(varianten), bild: `https://assets.tcgdex.net/de/sv/sv03.5/${nr}`, seit, geaendert: seit, preis });
  const stand = {
    version: 3,
    karten: {
      'sv03.5-006': karte('sv03.5-006', 'Glurak-ex', '006', { holo: 1 }, { trend: 7.53, stand: datumVon(T) }, jetzt - 100 * TAG_MS),
      // vor fünf Tagen eingetragen; vorher stieg der Preis von 1 € auf 3 € – das zählt nicht
      'sv03.5-001': karte('sv03.5-001', 'Bisasam', '001', { normal: 2 }, { trend: 4, stand: datumVon(T) }, new Date(datumVon(T - 5) + 'T12:00:00').getTime()), // Mittag: sicher auch um die Zeitumstellung
    },
    entfernt: {},
    verlauf: [{ datum: datumVon(T - 30), wert: 4, karten: 1 }, { datum: datumVon(T - 20), wert: 7, karten: 1 }, { datum: datumVon(T - 1), wert: 15.53, karten: 3 }],
    preiseStand: jetzt,
  };
  const gestoert = (r) => r.abort('failed'); // kein Preisabruf: Das Gedächtnis soll nur die Muster-Punkte enthalten
  await kontext.route(/^https:\/\/api\.tcgdex\.net\//, gestoert);
  await seite.goto(URL_APP + '#/wert');
  await seite.waitForSelector('.leer');
  await seite.evaluate((s) => localStorage.setItem('kartenmappe_stand', JSON.stringify(s)), stand);
  await seite.reload();
  await seite.waitForSelector('#w-kopf .kopf-wert');
  // Ohne gemerkte Preise: verständlicher Hinweis statt Zahlen
  await seite.click('[data-wertart="preise"]');
  await seite.waitForFunction(() => /merkt sich bei jedem Preisabruf/.test(document.querySelector('#w-kopf').textContent));
  assert.equal(await seite.locator('#w-kopf svg').count(), 0);
  await gedaechtnisSchreiben(seite, {
    'sv03.5-006': [[T - 20, 500, 0, 0, 0], [T - 10, 700, 0, 0, 0], [T - 1, 753, 0, 0, 0]],
    'sv03.5-001': [[T - 20, 100, 0, 0, 0], [T - 5, 300, 0, 0, 0], [T - 1, 400, 0, 0, 0]],
  });
  await seite.reload();
  await seite.waitForSelector('#w-kopf .kopf-wert');
  assert.match(await text(seite, '#w-kopf .kopf-titel'), /Preisentwicklung deiner Karten/, 'die Wahl bleibt nach dem Neuladen');
  // Glurak 5,00 → 7,53 = +2,53; Bisasam erst ab dem Eintragen: 2 × (3,00 → 4,00) = +2,00
  assert.match(await text(seite, '#w-kopf .kopf-wert'), /^\+4,53\s€$/);
  assert.equal(await seite.locator('#w-kopf .kopf-wert.steigt').count(), 1);
  const kopfText = await text(seite, '#w-kopf');
  assert.match(kopfText, /\+41\s%/);
  assert.match(kopfText, /11,00\s€ → 15,53\s€/);
  // Gesamtwert seit T − 20: 7,00 → 15,53 = +8,53, davon +4,53 durch Preise, +4,00 durch neue Karten
  assert.match(kopfText, /Gesamtwert seit[\s\S]*\+8,53\s€[\s\S]*\+4,53\s€ durch Preise[\s\S]*\+4,00\s€ durch neue/);
  assert.match(kopfText, /seit dem/, 'Hinweis: Gedächtnis beginnt später als der Zeitraum');
  // Tabelle: Beginn (±0), T − 10 (+2,00), T − 1 (+4,53), heute
  await seite.click('#w-tabelle summary');
  await tabellenZeilen(seite, 4);
  assert.match(await text(seite, '#w-tabelle tbody'), /^\S.*\+4,53\s€[\s\S]*\+2,00\s€[\s\S]*±0,00\s€$/);
  await seite.click('#w-tabelle summary');
  // Ablesen im Diagramm
  const svg = seite.locator('#diagramm svg');
  const box = await svg.boundingBox();
  assert.ok(box.width <= seite.viewportSize().width - 32 + 1, 'Diagramm passt in die Breite');
  await seite.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  await seite.waitForSelector('.ablesen:not([hidden])');
  assert.match(await text(seite, '.ablesen'), /\+2,00\s€[\s\S]*seit Beginn/);
  assert.equal(await seite.locator('#diagramm .null-linie').count(), 1, 'Null-Linie steht im Bild');
  await bild('wert-nur-preise');
  // Preisbasis Ø 30 Tage: Die Punkte haben keinen Schnitt, der Trend springt ein – gleiche Zahlen, kein Absturz
  await seite.selectOption('#preisbasis', 'schnitt30');
  await seite.waitForFunction(() => document.querySelector('#w-kopf .kopf-titel').textContent.includes('Ø 30 Tage'));
  assert.match(await text(seite, '#w-kopf .kopf-wert'), /^\+4,53\s€$/);
  await seite.selectOption('#preisbasis', 'trend');
  // Zurück zum Gesamtwert: alte Ansicht mit Kartenanzahl beim Ablesen
  await seite.click('[data-wertart="gesamt"]');
  await seite.waitForFunction(() => /Wert deiner Sammlung/.test(document.querySelector('#w-kopf .kopf-titel').textContent));
  assert.match(await text(seite, '#w-kopf .kopf-wert'), /15,53\s€/);
  await kontext.unroute(/^https:\/\/api\.tcgdex\.net\//, gestoert);
}

// Die Tabelle wird beim Öffnen gebaut (das toggle-Ereignis kommt verzögert): auf die erwartete Zeilenzahl warten.
const tabellenZeilen = (seite, n) => seite.waitForFunction((n) => document.querySelectorAll('#w-tabelle tbody tr').length === n, n, { timeout: 5000 })
  .catch(async () => assert.fail(`Tabelle: erwartet ${n} Zeilen, da sind ${await seite.locator('#w-tabelle tbody tr').count()}`));
async function wertPruefen(seite, bild, kontext) {
  const T = tagNrHeute();
  await seite.goto(URL_APP + '#/wert');
  await seite.waitForSelector('.leer');
  await seite.evaluate((s) => localStorage.setItem('kartenmappe_stand', JSON.stringify(s)), wertStand());
  await gedaechtnisSchreiben(seite, {
    'sv03.5-006': [[T - 40, 500, 0, 600, 0], [T - 2, 700, 0, 750, 0], [T - 1, 753, 0, 794, 0]],
    'sv04-001': [[T - 2, 10, 0, 0, 0], [T - 1, 3, 0, 0, 0]],
    'sv03.5-004': 'kaputt', // beschädigter Eintrag: wird verworfen, nichts stürzt ab
    'sv03.5-025': [[1, 2]],
  });
  await seite.reload();
  await seite.waitForSelector('#w-kopf .kopf-wert');
  // Preise sind fünf Tage alt: deutlicher Hinweis, Werte trotzdem da
  assert.match(await text(seite, '.preis-alt'), /vor 5 Tagen/);
  assert.match(await text(seite, '#w-kopf .kopf-wert'), /\d,\d\d\s€/);
  // Gewinner und Verlierer seit dem letzten Abruf: Glurak 7,00 → 7,53, Gehweiher 0,10 → 0,03
  await seite.waitForSelector('#w-bewegung .zeile');
  const bewegung = await text(seite, '#w-bewegung');
  assert.match(bewegung, /Gestiegen[\s\S]*Glurak-ex[\s\S]*\+0,53\s€/);
  assert.match(bewegung, /Gefallen[\s\S]*Gehweiher[\s\S]*−0,07\s€/);
  await seite.click('[data-bewegung="30"]');
  assert.match(await text(seite, '#w-bewegung'), /Glurak-ex[\s\S]*\+2,53\s€/, 'über 30 Tage: Vergleich mit dem Preis von vor 40 Tagen');
  assert.doesNotMatch(await text(seite, '#w-bewegung'), /Gehweiher/, 'ohne Preis vor 30 Tagen kein Vergleich');
  // Diagramm: Zeitraum wählen, Werte als Tabelle, Werte ablesen
  await seite.click('[data-zeitraum="30"]');
  await seite.click('#w-tabelle summary');
  await tabellenZeilen(seite, 31);
  await seite.click('[data-zeitraum="alles"]');
  await tabellenZeilen(seite, 400);
  await seite.click('[data-zeitraum="90"]');
  await tabellenZeilen(seite, 91);
  await seite.click('#w-tabelle summary');
  const svg = seite.locator('#diagramm svg');
  const box = await svg.boundingBox();
  assert.ok(box.width <= seite.viewportSize().width - 32 + 1, 'Diagramm passt in die Breite');
  await seite.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
  await seite.waitForSelector('.ablesen:not([hidden])');
  assert.match(await text(seite, '.ablesen'), /\d,\d\d\s€[\s\S]*Karten/);
  await bild('wert-ablesen');
  await svg.focus();
  await seite.keyboard.press('ArrowRight');
  await seite.keyboard.press('Escape');
  await seite.waitForSelector('.ablesen', { state: 'hidden' });
  // Einsatz und Gewinn: ein Exemplar mit Kaufpreis 5 €
  const einsatz = await text(seite, '#w-einsatz');
  assert.match(einsatz, /Bezahlt\s*5,00\s€/);
  assert.match(einsatz, /Heute wert\s*7,53\s€/);
  assert.match(einsatz, /\+2,53\s€/);
  assert.match(einsatz, /1 von 8 Exemplaren/);
  // Wertvollste Karten und Wert je Set
  assert.equal(await seite.locator('#w-top .zeile').count(), 6);
  assert.match(await text(seite, '#w-top .zeile'), /Glurak-ex/);
  assert.equal(await seite.locator('#w-sets .setwert').count(), 2);
  assert.match(await text(seite, '#w-sets .setwert'), /151/);
  await bild('wert');
  await seite.evaluate(() => document.querySelector('#w-einsatz').scrollIntoView());
  await bild('wert-mitte');
  await seite.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await bild('wert-unten');
  // Preisbasis 30-Tage-Schnitt: gilt in der ganzen App und bleibt nach dem Neuladen
  const vorher = await text(seite, '#w-kopf .kopf-wert');
  await seite.selectOption('#preisbasis', 'schnitt30');
  await seite.waitForFunction(() => document.querySelector('#w-kopf .kopf-titel').textContent.includes('Ø 30 Tage'));
  assert.notEqual(await text(seite, '#w-kopf .kopf-wert'), vorher);
  assert.match(await text(seite, '#w-einsatz'), /Heute wert\s*7,94\s€/);
  await seite.reload();
  await seite.waitForSelector('#w-kopf .kopf-wert');
  assert.match(await text(seite, '#w-kopf .kopf-titel'), /Ø 30 Tage/);
  await seite.click('[data-zeitraum="alles"]');
  await seite.click('#w-tabelle summary');
  await tabellenZeilen(seite, 10);
  assert.equal((await gedaechtnisLesen(seite))['sv03.5-006'].at(-1)[0], T - 1, 'Öffnen ohne Preisabruf trägt nichts ins Gedächtnis ein');
  // Kartendatenbank gestört: Preise lassen sich nicht holen, alles bleibt benutzbar
  const gestoert = (r) => r.abort('failed');
  await kontext.route(/^https:\/\/api\.tcgdex\.net\//, gestoert);
  await seite.click('#wert-aktualisieren');
  await seite.waitForSelector('.meldung', { timeout: 60000 });
  assert.match(await text(seite, '.meldung'), /nicht erreichbar/);
  assert.match(await text(seite, '.preis-alt'), /vor 5 Tagen/);
  await seite.click('#w-top .zeile');
  await seite.waitForSelector('.varianten', { timeout: 30000 });
  assert.match(await text(seite, '.blatt-inhalt'), /gespeicherten Daten/);
  assert.match(await text(seite, '.variante'), /7,94\s€ je Stück/, 'Kartenblatt rechnet mit der gewählten Basis');
  await seite.click('.blatt-zu');
  await kontext.unroute(/^https:\/\/api\.tcgdex\.net\//, gestoert); // nur die Störung entfernen, nicht die Muster
  // Sammlung: zeigt die Basis; der automatische Abruf holt frische Preise und füttert das Gedächtnis
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.waitForSelector('#kopf');
  assert.match(await text(seite, '#kopf'), /Ø 30 Tage/);
  await seite.waitForFunction(() => Date.now() - JSON.parse(localStorage.getItem('kartenmappe_stand')).preiseStand < 60000, null, { timeout: 60000 });
  await seite.waitForSelector('#preisalter:not(.preis-alt)');
  await seite.waitForTimeout(500); // dem Schreiben ins Gedächtnis Zeit geben
  const g = await gedaechtnisLesen(seite);
  for (const id of ['sv03.5-006', 'sv03.5-001', 'sv03.5-004', 'sv03.5-007', 'sv03.5-025', 'sv04-001']) {
    assert.ok(Array.isArray(g[id]) && g[id].at(-1)[0] === T, `Gedächtnis hat heutigen Preis für ${id}`);
  }
  assert.deepEqual(g['sv03.5-006'].slice(0, 3), [[T - 40, 500, 0, 600, 0], [T - 2, 700, 0, 750, 0], [T - 1, 753, 0, 794, 0]], 'frühere Punkte bleiben');
  // Kleiner Verlauf in der Sammlung führt zur Wertentwicklung
  await seite.click('.verlauf-link');
  await seite.waitForSelector('#w-kopf');
  assert.equal(await seite.locator('.tabs [aria-current]').getAttribute('data-tab'), 'wert');
}

// ---------- 16. Bilder der eigenen Karten bleiben auch ohne Kartendatenbank ----------
async function eigeneBilder(seite, bild, kontext) {
  await seite.goto(URL_APP + '#/wert');
  await seite.waitForSelector('.leer');
  const s = wertStand();
  s.preiseStand = Date.now(); // kein automatischer Preisabruf
  await seite.evaluate((s) => localStorage.setItem('kartenmappe_stand', JSON.stringify(s)), s);
  await seite.reload();
  await seite.evaluate(() => navigator.serviceWorker.ready);
  await warteBis(seite, async () => (await (await caches.open('kartenmappe-eigene-bilder-v1')).keys()).length === 6, null, 40000, 'sechs Bilder im Lager der eigenen Karten');
  const adressen = await seite.evaluate(async () => (await (await caches.open('kartenmappe-eigene-bilder-v1')).keys()).map((a) => a.url).sort());
  assert.ok(adressen.every((u) => /^https:\/\/assets\.tcgdex\.net\/de\/sv\/sv0[34](\.5)?\/\d{3}\/low\.webp$/.test(u)), adressen.join(', '));
  // Allgemeinen Bilder-Cache leeren und die Kartendatenbank „ausfallen“ lassen: Die eigenen Bilder kommen aus dem Lager.
  await seite.evaluate(async () => { for (const n of await caches.keys()) if (n.startsWith('kartenmappe-bilder')) await caches.delete(n); });
  const gestoert = (r) => r.abort('failed');
  await kontext.route(/^https:\/\/(api|assets)\.tcgdex\.net\//, gestoert);
  await seite.goto(URL_APP + '#/sammlung');
  await seite.reload();
  await seite.waitForSelector('#liste .kachel');
  await seite.waitForFunction(() => [...document.querySelectorAll('#liste .kachel img')].length === 6 && [...document.querySelectorAll('#liste .kachel img')].every((b) => b.complete && b.naturalWidth > 0), null, { timeout: 15000 });
  // Kartenblatt: großes Bild fehlt, das kleine aus dem Lager springt ein
  await seite.click('.kachel[data-id="sv03.5-006"] .kachel-bild');
  await seite.waitForSelector('.varianten', { timeout: 30000 });
  await seite.waitForFunction(() => { const b = document.querySelector('.blatt-bild img'); return b && b.complete && b.naturalWidth > 0 && b.src.endsWith('/low.webp'); }, null, { timeout: 15000 });
  await bild('stoerung-kartenblatt');
  await kontext.unroute(/^https:\/\/(api|assets)\.tcgdex\.net\//, gestoert);
}

// ---------- 17. Ansicht wechseln, während Preise laden: keine Ansicht überschreibt die andere ----------
async function ansichtWaehrendAbruf(seite, bild, kontext) {
  const langsam = async (r) => { await new Promise((f) => setTimeout(f, 1200)); await r.fallback(); };
  await kontext.route(/api\.tcgdex\.net\/v2\/de\/cards\//, langsam);
  await seite.goto(URL_APP + '#/wert');
  await seite.waitForSelector('.leer');
  await seite.evaluate((s) => localStorage.setItem('kartenmappe_stand', JSON.stringify(s)), wertStand());
  await seite.goto(URL_APP + '#/sammlung');
  await seite.reload(); // Preise alt: der automatische Abruf startet
  await seite.waitForSelector('#aktualisieren[disabled]');
  await seite.click('.verlauf-link');
  await seite.waitForSelector('#w-kopf');
  await seite.waitForFunction(() => Date.now() - JSON.parse(localStorage.getItem('kartenmappe_stand')).preiseStand < 60000, null, { timeout: 60000 });
  await seite.waitForTimeout(300);
  assert.ok(await seite.locator('#w-kopf').count(), 'Wert-Ansicht steht noch');
  assert.equal(await seite.locator('#kopf').count(), 0, 'Sammlung hat sich nicht darübergelegt');
  // Und umgekehrt: Abruf in „Wert“ starten, dann zur Sammlung
  await seite.click('#wert-aktualisieren');
  await seite.click('.tabs [data-tab="sammlung"]');
  await seite.waitForSelector('#kopf');
  await seite.waitForFunction(() => !document.querySelector('#aktualisieren')?.disabled, null, { timeout: 60000 });
  await seite.waitForTimeout(300);
  assert.equal(await seite.locator('#w-kopf').count(), 0);
  assert.ok(await seite.locator('#liste .kachel').count() === 6);
  await kontext.unroute(/api\.tcgdex\.net\/v2\/de\/cards\//, langsam);
}

// ---------- 18. Große Sammlung: Tempo, schrittweises Zeichnen, Karte ohne Eintrag in der Datenbank, voller Speicher ----------
// Lukas' Sammlung hat rund 400 verschiedene Karten; geprüft wird mit 3000, damit noch Luft ist.
async function grosseSammlung(seite, bild, kontext) {
  // 3000 erfundene Karten: Bilder und Kartenabrufe nie an TCGdex schicken, auch nicht im Lauf gegen die echte
  // Datenbank (sonst wären es beim Scrollen tausende Anfragen an ein freies Gemeinschaftsprojekt).
  const bildErsatz = (r) => r.fulfill({ path: 'icons/icon-192.png', contentType: 'image/png', headers: CORS });
  const unbekannt = (r) => r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: '{}' });
  if (LIVE) {
    await kontext.route(/^https:\/\/assets\.tcgdex\.net\//, bildErsatz);
    await kontext.route(/^https:\/\/api\.tcgdex\.net\/v2\/de\/cards\//, unbekannt);
  }
  try {
    await grosseSammlungAblauf(seite, bild);
  } finally {
    if (LIVE) {
      await kontext.unroute(/^https:\/\/assets\.tcgdex\.net\//, bildErsatz);
      await kontext.unroute(/^https:\/\/api\.tcgdex\.net\/v2\/de\/cards\//, unbekannt);
    }
  }
}
async function grosseSammlungAblauf(seite, bild) {
  const sets = JSON.parse(await readFile('tests/muster/api/sets.json', 'utf8')).slice(90, 150);
  const karten = {};
  for (let i = 0; i < 3000; i++) {
    const s = sets[i % sets.length];
    const nr = String(Math.floor(i / sets.length) + 1).padStart(3, '0');
    // Die letzte Karte kennt die Kartendatenbank sicher nicht (auch nicht im Lauf gegen die echte Datenbank)
    const id = i === 2999 ? `${s.id}-zz999` : `${s.id}-${nr}`;
    karten[id] = { id, name: (i === 2999 ? 'Zuletzt' : ['Glurak', 'Pikachu', 'Evoli', 'Mewtu', 'Bisasam'][i % 5]) + ' ' + i, nr, setId: s.id, setName: s.name,
      bild: `https://assets.tcgdex.net/de/sv/${s.id}/${nr}`, selten: 'Häufig', verfuegbar: ['normal', 'reverse'], varianten: { normal: 1 + (i % 3 === 0) },
      merkmale: [], preis: { trend: (i % 50) / 10 + 0.02, schnitt30: 0.1 }, seit: 1e12 + i, geaendert: 1e12 + i };
  }
  const verlauf = Array.from({ length: 730 }, (_, t) => ({ datum: datumVon(tagNrHeute() - 729 + t), wert: 1000 + t, karten: 3000 }));
  await seite.goto(URL_APP + '#/mehr');
  await seite.evaluate((t) => localStorage.setItem('kartenmappe_stand', t), JSON.stringify({ version: 2, karten, entfernt: {}, verlauf, preiseStand: Date.now() }));
  await seite.reload();
  await seite.waitForSelector('.tabs');
  // Zeit bis zur fertig gezeichneten Ansicht (ohne Drosselung; dient als Wächter gegen grobe Verschlechterungen)
  const messen = (hash, wahl) => seite.evaluate(async ([hash, wahl]) => {
    const t = performance.now();
    location.hash = hash;
    while (!document.querySelector(wahl)) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t;
  }, [hash, wahl]);
  const zeiten = { sammlung: await messen('#/sammlung', '#liste .kachel'), wert: await messen('#/wert', '#w-sets .setwert'), sets: await messen('#/sets', '.setzeile') };
  zeiten.sammlung2 = await messen('#/sammlung', '#liste .kachel');
  console.log('     Zeiten bei 3000 Karten (ms):', Object.entries(zeiten).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
  for (const [k, v] of Object.entries(zeiten)) assert.ok(v < 1500, `${k} braucht ${Math.round(v)} ms`);
  // Nur der erste Block ist gezeichnet; beim Scrollen kommen die übrigen dazu, bis alle da sind
  assert.equal(await seite.locator('#liste .kachel').count(), 120);
  assert.match(await text(seite, '.weitere'), /2880 weitere Karten/);
  assert.match(await text(seite, '.kopf-zahlen'), /4000 Karten · 3000 verschiedene/);
  await bild('gross');
  for (let i = 0; i < 60 && await seite.locator('.weitere').count(); i++) {
    await seite.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await seite.waitForTimeout(60);
  }
  assert.equal(await seite.locator('#liste .kachel').count(), 3000, 'nach dem Scrollen sind alle Karten gezeichnet');
  assert.equal(await seite.locator('#liste .kachel[data-id]').last().locator('.kachel-name').innerText(), 'Glurak 0', 'Reihenfolge stimmt (Neueste zuerst)');
  // Der Filter findet auch Karten, die noch nicht gezeichnet waren
  await seite.evaluate(() => window.scrollTo(0, 0));
  await seite.fill('#filter', 'Zuletzt');
  await seite.waitForFunction(() => document.querySelectorAll('#liste .kachel').length === 1);
  await seite.fill('#filter', '');
  await seite.waitForFunction(() => document.querySelectorAll('#liste .kachel').length === 120);
  // Neuaufbau mit anderer Reihenfolge (Sortierung „Meiste Exemplare“, dann +): die Stelle in der Liste bleibt
  await seite.selectOption('[data-filter="sortierung"]', 'anzahl');
  for (let i = 0; i < 3; i++) {
    await seite.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await seite.waitForTimeout(80);
  }
  await seite.evaluate(() => window.scrollBy(0, -600));
  const stelle = await seite.evaluate(() => window.scrollY);
  const tief = await seite.evaluate(() => [...document.querySelectorAll('#liste .kachel')].find((k) => k.getBoundingClientRect().top > 100).dataset.id);
  await seite.click(`.kachel[data-id="${tief}"] .kachel-bild`);
  await seite.waitForSelector('.varianten');
  await seite.click('[data-variante="normal"][data-schritt="1"]');
  await seite.click('[data-variante="normal"][data-schritt="1"]');
  await seite.keyboard.press('Escape');
  await seite.waitForSelector('#blatt', { state: 'hidden' });
  await seite.waitForTimeout(200);
  const danach = await seite.evaluate(() => window.scrollY);
  assert.ok(stelle > 3000 && Math.abs(danach - stelle) < 5, `Scrollstelle ${stelle} → ${danach}`);
  await seite.selectOption('[data-filter="sortierung"]', 'neu');
  await seite.evaluate(() => window.scrollTo(0, 0));
  // Listenansicht: ebenfalls schrittweise
  await seite.click('#darstellung');
  assert.equal(await seite.locator('#liste .zeile').count(), 120);
  await seite.click('#darstellung');
  // Eine eigene Karte, die die Kartendatenbank nicht kennt (404): lässt sich trotzdem zählen und entfernen
  const id = Object.keys(karten)[2999];
  await seite.goto(URL_APP + '#/sammlung/karte/' + id);
  await seite.waitForSelector('.varianten');
  assert.match(await text(seite, '.blatt-inhalt'), /gibt es in der Kartendatenbank nicht[\s\S]*gespeicherten Daten/);
  await seite.click('[data-variante="normal"][data-schritt="-1"]');
  await seite.waitForFunction((id) => !JSON.parse(localStorage.getItem('kartenmappe_stand')).karten[id], id);
  await seite.click('.blatt-zu');
  await seite.waitForSelector('#blatt', { state: 'hidden' });
  assert.match(await text(seite, '.kopf-zahlen'), /4001 Karten · 2999 verschiedene/);
  // Voller Speicher. Stufe 1: Die Tagessicherung (Kopie von gestern) weicht, die Änderung selbst wird gespeichert.
  const fuellen = () => seite.evaluate(() => {
    // bis auf das letzte Zeichen füllen: erst große, dann immer kleinere Stücke
    let nr = Object.keys(localStorage).length;
    for (let groesse = 1 << 20; groesse >= 1; groesse >>= 1) {
      try { for (;;) localStorage.setItem('fueller' + nr++, 'x'.repeat(groesse)); } catch { /* voll für diese Größe */ }
    }
  });
  const erste = Object.keys(karten)[0];
  assert.ok(await seite.evaluate(() => localStorage.getItem('kartenmappe_sicherung_tag')), 'Tagessicherung liegt vor');
  await fuellen();
  await seite.goto(URL_APP + '#/sammlung/karte/' + erste);
  await seite.waitForSelector('.varianten');
  await seite.click('[data-variante="reverse"][data-schritt="1"]'); // neue Ausführung: der Stand wird länger
  await seite.waitForFunction((id) => JSON.parse(localStorage.getItem('kartenmappe_stand')).karten[id].varianten.reverse === 1, erste);
  assert.equal(await seite.evaluate(() => localStorage.getItem('kartenmappe_sicherung_tag')), null, 'die Tagessicherung musste weichen');
  assert.equal(await seite.locator('#banner .banner').count(), 0, 'gespeichert: keine Warnung');
  // Stufe 2: Es ist nichts mehr zu opfern. Die App sagt es deutlich, statt still Änderungen zu verlieren.
  await fuellen();
  await seite.goto(URL_APP + '#/sammlung/karte/' + Object.keys(karten)[1]);
  await seite.waitForSelector('.varianten');
  await seite.click('[data-variante="reverse"][data-schritt="1"]'); // wieder eine neue Ausführung
  await seite.click('.blatt-zu');
  await seite.waitForSelector('#banner .banner', { timeout: 5000 });
  assert.match(await text(seite, '#banner'), /Speicher des Browsers ist voll/);
  await bild('gross-voll');
  await seite.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('fueller')) localStorage.removeItem(k); });
}

// ---------- 19. Barrierefreiheit: Namen, Bildtexte, Überschriften, Kontrast, Tippflächen, große Schrift ----------
// Eigene, schlanke Regeln (ohne Zusatzpaket) nach WCAG 2.2 AA. Eine einmalige Prüfung mit axe-core fand bei 0.7.0
// darüber hinaus nichts.
function zugangPruefenImBrowser() {
  const maengel = [];
  const sichtbar = (e) => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && !e.closest('[hidden], [aria-hidden="true"]'); };
  const wer = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '')) + ' „' + (e.textContent || '').trim().slice(0, 30) + '“';
  const name = (e) => (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(' ').map((i) => document.getElementById(i)?.textContent || '').join(' ')
    || (e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent) || e.closest('label')?.textContent || e.textContent
    || [...e.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ') || e.title || '').trim();
  const bedien = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex="-1"])')].filter(sichtbar);
  for (const e of bedien) {
    if (!name(e)) maengel.push('ohne Namen: ' + wer(e));
    const r = e.getBoundingClientRect();
    // Mindestgröße 24 × 24 (WCAG 2.5.8); Links im Fließtext sind ausgenommen
    const imText = e.tagName === 'A' && getComputedStyle(e).display === 'inline';
    if (!imText && (r.width < 24 || r.height < 24)) maengel.push(`Tippfläche ${Math.round(r.width)}×${Math.round(r.height)}: ${wer(e)}`);
  }
  for (const i of document.querySelectorAll('img')) if (!i.hasAttribute('alt')) maengel.push('Bild ohne alt: ' + i.src.slice(-40));
  const h1 = [...document.querySelectorAll('h1')].filter(sichtbar).length;
  if (h1 !== 1 && !document.querySelector('#blatt:not([hidden])')) maengel.push(`${h1} Hauptüberschriften statt einer`);
  // Kontrast: Textfarbe gegen die tatsächliche Hintergrundfarbe (durchscheinende Flächen werden verrechnet)
  const farbe = (t) => {
    // rgb(…)/rgba(…) in 0–255, color(srgb …) (z. B. aus color-mix) in 0–1
    const m = t.replace(/^color\(srgb/, '').match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0];
    const f = t.startsWith('color(') ? 255 : 1;
    return [m[0] * f, m[1] * f, m[2] * f, m[3] ?? 1];
  };
  const misch = (o, u) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3])).concat(1);
  const hintergrund = (e) => {
    const schichten = [];
    for (let x = e; x; x = x.parentElement) {
      const c = farbe(getComputedStyle(x).backgroundColor);
      if (c[3] > 0) schichten.push(c);
      if (c[3] >= 1) break;
    }
    return schichten.reverse().reduce((u, o) => misch(o, u), farbe(getComputedStyle(document.body).backgroundColor));
  };
  const hell = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const e of document.querySelectorAll('body *')) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !sichtbar(e) || e.closest('svg, .kachel.fehlt, option')) continue;
    const st = getComputedStyle(e);
    if (e.closest('[disabled]') || Number(st.opacity) < 1) continue;
    const vorne = farbe(st.color);
    const hinten = hintergrund(e);
    const v = misch(vorne, hinten);
    const [a, b] = [hell(v), hell(hinten)].sort((x, y) => y - x);
    const verh = (a + 0.05) / (b + 0.05);
    const gross = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && Number(st.fontWeight) >= 700);
    if (verh < (gross ? 3 : 4.5)) maengel.push(`Kontrast ${verh.toFixed(2)}: ${wer(e)}`);
  }
  return [...new Set(maengel)];
}
async function barrierefreiheit(seite, bild) {
  await seite.goto(URL_APP + '#/mehr');
  // Mit Etiketten: im Kartenblatt stehen dann Etiketten, Eingabefeld und Vorschläge (alles wird mitgeprüft).
  const mitEtiketten = wertStand();
  mitEtiketten.karten['sv03.5-006'].etiketten = ['Tausch', 'Mappe 1'];
  mitEtiketten.karten[Object.keys(mitEtiketten.karten).find((id) => id !== 'sv03.5-006')].etiketten = ['Lieblinge', 'Ein ziemlich langes Etikett'];
  await seite.evaluate((s) => localStorage.setItem('kartenmappe_stand', JSON.stringify(s)), { ...mitEtiketten, preiseStand: Date.now() });
  const ansichten = [
    ['Sammlung', '#/sammlung', '#liste .kachel'],
    ['Liste', null, '#liste .zeile', () => seite.click('#darstellung')],
    ['Suche', '#/suche', '.kachel[data-id="sv03.5-006"]', () => seite.fill('#suchfeld', 'Glurak')],
    ['Sets', '#/sets', '.setzeile'],
    ['Set', '#/set/sv03.5', '#setkarten .kachel'],
    ['Wert', '#/wert', '#w-sets .setwert'],
    ['Mehr', '#/mehr', '.tabs [aria-current]'],
    ['Kartenblatt', '#/sammlung/karte/sv03.5-006', '#blatt [data-etikett-dazu="Lieblinge"]'],
    ['Angabe bearbeiten', null, '#angabe-form', () => seite.click('[data-angabe="0"]')],
    ['Foto-Scan ohne Konto', '#/suche', '#scanblatt h2', () => seite.click('[data-scan-start]')],
    ['3D-Ansicht', '#/sammlung/karte/sv03.5-004', '#karte3d .k3-karte', async () => { await seite.waitForSelector('[data-3d]'); await seite.click('[data-3d]'); }],
  ];
  const alle = [];
  await seite.reload();
  for (const [name, adresse, wahl, tun] of ansichten) {
    if (adresse) await seite.goto(URL_APP + adresse);
    await tun?.();
    await seite.waitForSelector(wahl);
    await seite.waitForTimeout(300);
    for (const m of await seite.evaluate(zugangPruefenImBrowser)) alle.push(`${name}: ${m}`);
    // Große Schrift (etwa die größte Stufe ohne „Größerer Text“ unter Bedienungshilfen, doppelte Grundgröße):
    // nichts darf seitlich überstehen. Die Set-Knöpfe der Suche sind eine absichtlich seitlich scrollbare Leiste.
    // Über das Stil-Objekt gesetzt: Ein eingefügtes <style> verbietet die Content-Security-Policy der Seite.
    await seite.evaluate(() => document.documentElement.style.setProperty('font-size', '34px', 'important'));
    await seite.waitForTimeout(150);
    const breite = await seite.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (breite > 1) alle.push(`${name}: bei großer Schrift ${breite}px zu breit`);
    if (name === 'Sammlung' || name === 'Kartenblatt' || name === '3D-Ansicht') await bild('gross-schrift-' + name.toLowerCase());
    await seite.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  assert.deepEqual(alle, [], 'Mängel bei der Barrierefreiheit:\n' + alle.join('\n'));
}

// ---------- 20. Diagramm mit dem Finger: waagerecht ziehen liest ab, senkrecht wischen scrollt die Seite ----------
async function diagrammFinger(seite, bild, kontext) {
  await seite.goto(URL_APP + '#/mehr');
  await seite.evaluate((s) => localStorage.setItem('kartenmappe_stand', JSON.stringify(s)), { ...wertStand(), preiseStand: Date.now() });
  await seite.goto(URL_APP + '#/wert');
  await seite.reload();
  await seite.waitForSelector('#diagramm svg');
  const cdp = await kontext.newCDPSession(seite);
  const finger = async (punkte) => {
    const [erster, ...rest] = punkte;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: erster[0], y: erster[1] }] });
    for (const [x, y] of rest) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await seite.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await seite.waitForTimeout(300);
  };
  const box = await seite.locator('#diagramm svg').boundingBox();
  const mitte = box.y + box.height / 2;
  // Waagerecht ziehen: der abgelesene Tag wandert mit, die Seite bleibt stehen
  const schritte = (x0, x1, y0, y1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  await finger(schritte(box.x + 20, box.x + box.width * 0.4, mitte, mitte));
  const tag1 = await text(seite, '.ablesen');
  await finger(schritte(box.x + box.width * 0.4, box.x + box.width - 10, mitte, mitte));
  const tag2 = await text(seite, '.ablesen');
  assert.notEqual(tag1, tag2, 'Ziehen wählt einen anderen Tag');
  assert.equal(await seite.evaluate(() => window.scrollY), 0, 'waagerechtes Ziehen scrollt nicht');
  await bild('diagramm-finger');
  // Senkrecht wischen, auf dem Diagramm beginnend: die Seite scrollt
  await finger(schritte(box.x + box.width / 2, box.x + box.width / 2, mitte, mitte - 300, 15));
  await seite.waitForTimeout(500);
  assert.ok(await seite.evaluate(() => window.scrollY) > 50, 'senkrechtes Wischen über dem Diagramm scrollt die Seite');
}

// ---------- Foto-Scan: Karte fotografieren, Treffer bestätigen, eintragen; Fehlerfälle ----------
// Die Erkennung (Edge-Funktion karte-erkennen) ist hier immer nachgebaut: Die Prüfung kostet kein Guthaben und
// schickt kein Bild weg. Gegen den echten Server prüft werkzeuge/scan-probe.mjs.
async function fotoScan(seite, bild, kontext) {
  const FOTO = 'icons/icon-512.png';
  const karte = (felder) => ({ istKarte: true, name: '', setKuerzel: '', nummer: '', gesamt: '', sprache: 'de', sicher: 'hoch', problem: 'keins', ...felder });
  const GLURAK = karte({ name: 'Glurak ex', setKuerzel: 'MEW', nummer: '006', gesamt: '165' });
  const BISASAM = karte({ name: 'Bisasam', setKuerzel: 'MEW', nummer: '001', gesamt: '165' }); // gibt es als Normal und Reverse
  // Erfahrungen, die die App dem Konto-Server meldet (welche Ausführung vorgeschlagen, welche eingetragen wurde)
  const gemeldet = [];
  const antwortenAufMeldung = [];
  const merkeMeldung = (anfrage) => {
    if (anfrage.method() === 'POST' && /\/rest\/v1\/scan_erfahrungen$/.test(new URL(anfrage.url()).pathname)) gemeldet.push(JSON.parse(anfrage.postData()));
  };
  seite.on('request', merkeMeldung);
  seite.on('response', (antwort) => {
    if (antwort.request().method() === 'POST' && /\/rest\/v1\/scan_erfahrungen$/.test(new URL(antwort.url()).pathname)) antwortenAufMeldung.push(antwort.status());
  });
  const bis = async (bedingung, was) => {
    for (const ende = Date.now() + 15000; !bedingung();) {
      if (Date.now() > ende) throw new Error('Zeitüberschreitung: ' + was);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const ausfuehrungen = () => seite.$$eval('#scanblatt [data-variante]', (l) => l.map((e) => [e.dataset.variante, e.getAttribute('aria-pressed')]));
  // Was der nachgebaute Server als Nächstes antwortet: { status, daten } | 'abbruch' | Funktion (wartet selbst)
  const antworten = [];
  const anfragen = [];
  let echt = false;
  const erkennung = async (route) => {
    const anfrage = route.request();
    const kopf = { ...CORS, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (anfrage.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: kopf });
    if (echt) return route.continue(); // nur mit SCAN_FOTO: dieses eine Foto geht wirklich an den Konto-Server
    anfragen.push({ zugang: anfrage.headers().authorization || '', bild: JSON.parse(anfrage.postData()).bild });
    const a = antworten.shift() || { status: 500, daten: { fehler: 'server' } };
    if (a === 'abbruch') return route.abort();
    if (a.warten) await a.warten;
    return route.fulfill({ status: a.status, headers: kopf, contentType: 'application/json', body: JSON.stringify(a.daten) });
  };
  await kontext.route(/\/functions\/v1\/karte-erkennen$/, erkennung);
  const ok = (erkannt, rest = 150) => ({ status: 200, daten: { ok: true, rest, erkannt } });
  // Das Blatt überhört kurz nach einem Tipp auf einen Knopf den nächsten (Doppeltipp-Sperre, 400 ms). Ein Mensch
  // tippt nicht so schnell auf zwei verschiedene Knöpfe, die Prüfung schon – darum wartet sie hier die Sperre ab.
  let getippt = 0;
  const ruhe = async () => {
    const warten = getippt + 450 - Date.now();
    if (warten > 0) await seite.waitForTimeout(warten);
  };
  const tippen = async (wahl) => {
    await ruhe();
    await seite.click(wahl);
    getippt = Date.now();
  };
  // Foto „machen“: Der Knopf muss die Dateiauswahl des Browsers öffnen.
  const fotografieren = async (wahl, datei = FOTO) => {
    await ruhe();
    const [auswahl] = await Promise.all([
      seite.waitForEvent('filechooser', { timeout: 5000 }).catch(() => { throw new Error(`„${wahl}“ hat die Kamera nicht geöffnet (Anfrage ${anfragen.length + 1})`); }),
      seite.click(wahl),
    ]);
    getippt = Date.now();
    await auswahl.setFiles(datei);
  };
  const titel = (text) => seite.waitForFunction((t) => document.querySelector('#scanblatt h2')?.textContent.includes(t), text, { timeout: 15000 });
  const blattText = () => text(seite, '#scanblatt .blatt-inhalt');
  const gesperrt = () => seite.evaluate(() => document.querySelector('#haupt').inert);
  const eigene = async () => Object.keys((await stand(seite))?.karten || {}).sort(); // vor dem ersten Eintragen ist noch nichts gespeichert

  // 1. Ohne Konto: Der Knopf erklärt, was fehlt, und öffnet keine Kamera.
  await seite.goto(URL_APP + '#/suche');
  await seite.waitForSelector('[data-scan-start]');
  let kamera = false;
  const merkeKamera = () => { kamera = true; };
  seite.on('filechooser', merkeKamera);
  await seite.click('[data-scan-start]');
  await titel('braucht ein Konto');
  assert.equal(kamera, false, 'ohne Konto öffnet sich keine Kamera');
  assert.equal(await gesperrt(), true, 'der Hintergrund ist gesperrt, solange das Blatt offen ist');
  await bild('scan-ohne-konto');
  await tippen('#scanblatt a[href="#/mehr"]');
  await seite.waitForSelector('#konto-form');
  assert.equal(await seite.locator('#scanblatt').isHidden(), true, 'der Seitenwechsel schließt das Blatt');
  assert.equal(await gesperrt(), false);

  // 2. Mit Konto, erstes Mal: Hinweis, wohin das Foto geht – erst danach die Kamera.
  const name = 'pruef-' + Math.random().toString(36).slice(2, 10);
  const passwort = 'Pruefung-' + Math.random().toString(36).slice(2, 12);
  dialoge(seite);
  await anmelden(seite, name, passwort, true);
  await gesichert(seite);
  await seite.goto(URL_APP + '#/suche');
  await seite.waitForSelector('[data-scan-start]');
  await seite.click('[data-scan-start]');
  await titel('Karte per Foto erkennen');
  assert.equal(kamera, false, 'vor dem Hinweis öffnet sich keine Kamera');
  assert.match(await blattText(), /Anthropic/);
  assert.match(await blattText(), /speichert das Foto nicht/);
  await bild('scan-hinweis');
  seite.off('filechooser', merkeKamera);

  // 3. Foto → eindeutiger Treffer → ansehen, Ausführung, eintragen
  antworten.push(ok(GLURAK));
  await fotografieren('[data-hinweis-ok]');
  await titel('Glurak-ex');
  await seite.waitForSelector('#scanblatt [data-eintragen]:not([disabled])');
  assert.equal(anfragen.length, 1);
  assert.match(anfragen[0].zugang, /^Bearer .+/, 'die Anfrage ist angemeldet');
  assert.match(anfragen[0].bild, /^\/9j\//, 'verschickt wird ein JPEG');
  assert.ok(anfragen[0].bild.length < 1400000, 'das Foto bleibt unter der Größengrenze des Servers');
  assert.match(await blattText(), /151 · Nr\. 006\/165 · Doppelselten/);
  assert.match(await blattText(), /Abgelesen: Glurak ex · MEW 006\/165/);
  assert.deepEqual(await seite.$$eval('#scanblatt [data-variante]', (l) => l.map((e) => [e.dataset.variante, e.getAttribute('aria-pressed')])), [['holo', 'true']]);
  assert.match(await seite.getAttribute('#scanblatt .blatt-bild img', 'src'), /sv03\.5\/006\/high\.webp$/);
  assert.deepEqual(await eigene(), [], 'vor dem Bestätigen wird nichts eingetragen');
  await bild('scan-treffer');
  await tippen('#scanblatt [data-eintragen]');
  await titel('Eingetragen');
  assert.match(await blattText(), /Glurak-ex · Holo – jetzt 1× in deiner Sammlung/);
  let s = await stand(seite);
  assert.deepEqual(s.karten['sv03.5-006'].varianten, { holo: 1 });
  assert.ok(s.karten['sv03.5-006'].preis, 'Preis kommt gleich mit');
  assert.deepEqual(s.karten['sv03.5-006'].verfuegbar, ['holo']);
  await bild('scan-eingetragen');

  // 4. Rückgängig führt zurück zur Karte; noch einmal eintragen
  await tippen('#scanblatt [data-rueckgaengig]');
  await titel('Glurak-ex');
  assert.deepEqual(await eigene(), []);
  await tippen('#scanblatt [data-eintragen]');
  await titel('Eingetragen');

  // 5. Nächste Karte: nur der Name lesbar → Auswahl aus mehreren, wählen, andere Karte, zurück
  antworten.push(ok(karte({ name: 'Glurak', sicher: 'mittel' })));
  await fotografieren('#scanblatt [data-foto]');
  await titel('Welche Karte ist es?');
  const zurWahl = await seite.$$eval('#scanblatt [data-wahl]', (l) => l.length);
  assert.ok(zurWahl >= 2 && zurWahl <= 6, 'zwei bis sechs Karten zur Auswahl, es sind ' + zurWahl);
  assert.equal(await seite.$('#scanblatt a[href*="/karte/"]'), null, 'die Kacheln führen nicht aus dem Blatt heraus');
  await bild('scan-auswahl');
  // Doppeltipp auf eine Karte: Der zweite Tipp träfe, was danach an derselben Stelle steht – er zählt nicht.
  // (Zwei Tipps im selben Augenblick, der zweite gezielt auf einen Knopf des neuen Blatts: „Andere Karte“.)
  await ruhe();
  await seite.evaluate(() => {
    document.querySelector('#scanblatt [data-wahl="1"]').click();
    document.querySelector('#scanblatt [data-andere]').click();
  });
  getippt = Date.now();
  await seite.waitForSelector('#scanblatt [data-eintragen]:not([disabled])');
  assert.match(await text(seite, '#scanblatt h2'), /^Glurak$/, 'nach dem Doppeltipp steht die gewählte Karte da – der zweite Tipp hat nichts getan');
  await tippen('#scanblatt [data-andere]');
  await titel('Welche Karte ist es?');
  assert.equal((await seite.$$('#scanblatt [data-wahl]')).length, zurWahl);

  // 6. Dieselbe Karte ein zweites Mal: zählt hoch
  antworten.push(ok(GLURAK));
  await fotografieren('#scanblatt [data-foto]');
  await titel('Glurak-ex');
  assert.match(await blattText(), /Schon in deiner Sammlung: 1×/);
  // Doppeltipp auf „Eintragen“: einmal eingetragen, und „Nächste Karte“ (steht danach an derselben Stelle) öffnet keine Kamera
  // (auch nicht „Rückgängig“). Der zweite und dritte Tipp kommen im selben Augenblick wie der erste.
  await seite.waitForSelector('#scanblatt [data-eintragen]:not([disabled])');
  await ruhe();
  const doppelt = await seite.evaluate(() => {
    document.querySelector('#scanblatt [data-eintragen]').click();
    const tipp = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('#scanblatt label[for="scan-kamera"]').dispatchEvent(tipp); // „Nächste Karte“
    document.querySelector('#scanblatt [data-rueckgaengig]').click();
    return { kameraVerhindert: tipp.defaultPrevented, titel: document.querySelector('#scanblatt h2').textContent };
  });
  getippt = Date.now();
  assert.equal(doppelt.kameraVerhindert, true, 'der zweite Tipp öffnet nicht die Kamera');
  assert.match(doppelt.titel, /Eingetragen/, 'der zweite Tipp nimmt den Eintrag nicht zurück');
  await titel('Eingetragen');
  assert.match(await blattText(), /jetzt 2× in deiner Sammlung/);
  assert.deepEqual((await stand(seite)).karten['sv03.5-006'].varianten, { holo: 2 });

  // 6a. Karte mit mehreren Ausführungen: Das Foto entscheidet (Glanz um das Bild → Reverse), der Nutzer kann ändern
  assert.equal(gemeldet.length, 0, 'bei nur einer Ausführung (Glurak-ex) gibt es nichts zu lernen');
  antworten.push(ok({ ...BISASAM, ausfuehrung: 'reverse', glanzBild: 'nein', glanzRest: 'ja' }));
  await fotografieren('#scanblatt [data-foto]');
  await titel('Bisasam');
  await seite.waitForSelector('#scanblatt [data-eintragen]:not([disabled])');
  assert.deepEqual(await ausfuehrungen(), [['normal', 'false'], ['reverse', 'true']]);
  assert.match(await blattText(), /Nach dem Foto vorgeschlagen: Reverse Holo\. Stimmt das nicht, tippe die richtige an\./);
  assert.equal(await seite.getAttribute('#scanblatt .wahl', 'aria-describedby'), 'scan-warum');
  await bild('scan-ausfuehrung');
  await tippen('#scanblatt [data-variante="normal"]');
  assert.deepEqual(await ausfuehrungen(), [['normal', 'true'], ['reverse', 'false']]);
  await tippen('#scanblatt [data-eintragen]');
  await titel('Eingetragen');
  assert.match(await blattText(), /Bisasam · Normal – jetzt 1×/);
  // Gemeldet wird erst, wenn der Eintrag bleibt: „Rückgängig“ meldet nichts
  await tippen('#scanblatt [data-rueckgaengig]');
  await titel('Bisasam');
  assert.deepEqual(await ausfuehrungen(), [['normal', 'true'], ['reverse', 'false']], 'die eigene Wahl bleibt nach „Rückgängig“ stehen');
  await tippen('#scanblatt [data-eintragen]');
  await titel('Eingetragen');
  assert.equal(gemeldet.length, 0);
  await tippen('#scanblatt [data-zu]');
  await bis(() => antwortenAufMeldung.length === 1, 'die Erfahrung wird beim Schließen gemeldet');
  assert.deepEqual(gemeldet, [{ karte: 'sv03.5-001', selten: 'Häufig', verfuegbar: 'nr', gesehen: 'rnj', vorschlag: 'reverse', grund: 'gesehen', richtig: 'normal' }]);
  assert.equal(antwortenAufMeldung[0], 201, 'der Konto-Server nimmt die Erfahrung an');
  assert.deepEqual((await stand(seite)).karten['sv03.5-001'].varianten, { normal: 1 });

  // 6b. Erfahrung schlägt das Foto: In derselben Lage wurde bisher meist „Normal“ eingetragen
  antworten.push({ status: 200, daten: { ok: true, rest: 150, erkannt: { ...BISASAM, ausfuehrung: 'reverse', glanzBild: 'nein', glanzRest: 'ja' }, erfahrung: { gruppen: [{ v: 'nr', g: 'rnj', r: 'normal', n: 3 }], faelle: 4, treffer: 1 } } });
  await fotografieren('[data-scan-start]');
  await titel('Bisasam');
  await seite.waitForSelector('#scanblatt [data-eintragen]:not([disabled])');
  assert.deepEqual(await ausfuehrungen(), [['normal', 'true'], ['reverse', 'false']]);
  assert.match(await blattText(), /Nach deinen bisherigen Scans vorgeschlagen: Normal\./);
  assert.match(await blattText(), /Schon in deiner Sammlung: 1×/);

  // 6c. Auf dem Foto nichts zu erkennen: übliche Ausführung, mit der Bitte zu prüfen. Neues Foto ohne Eintragen meldet nichts.
  antworten.push(ok(BISASAM));
  await fotografieren('#scanblatt [data-foto]');
  await titel('Bisasam');
  await seite.waitForSelector('#scanblatt [data-eintragen]:not([disabled])');
  assert.deepEqual(await ausfuehrungen(), [['normal', 'true'], ['reverse', 'false']]);
  assert.match(await blattText(), /Die Ausführung war auf dem Foto nicht zu erkennen\. Bitte prüfen\./);
  assert.equal(gemeldet.length, 1, 'ohne Eintragen keine Meldung');
  await tippen('#scanblatt [data-variante="reverse"]');
  await tippen('#scanblatt [data-eintragen]');
  await titel('Eingetragen');
  assert.match(await blattText(), /Bisasam · Reverse Holo – jetzt 2×/);

  // 7. Keine Karte / nichts lesbar / nicht gefunden
  antworten.push(ok(karte({ istKarte: false, problem: 'unscharf' })));
  await fotografieren('#scanblatt [data-foto]');
  await titel('Nicht erkannt');
  // Das nächste Foto meldet die Erfahrung zur Karte davor
  await bis(() => antwortenAufMeldung.length === 2, 'die Erfahrung wird beim nächsten Foto gemeldet');
  assert.deepEqual(gemeldet[1], { karte: 'sv03.5-001', selten: 'Häufig', verfuegbar: 'nr', gesehen: 'uuu', vorschlag: 'normal', grund: 'standard', richtig: 'reverse' });
  assert.equal(antwortenAufMeldung[1], 201);
  assert.match(await blattText(), /keine Pokémon-Karte.*unscharf/s);
  assert.equal(await seite.$('#scanblatt [data-weitersuchen]'), null, 'ohne Abgelesenes gibt es nichts zum Weitersuchen');
  antworten.push(ok(karte({ problem: 'abgeschnitten' })));
  await fotografieren('#scanblatt label[for="scan-mediathek"]');
  await titel('Nicht erkannt');
  assert.match(await blattText(), /nicht zu lesen.*nicht ganz im Bild/s);
  antworten.push({ status: 200, daten: { ok: true, rest: 3, erkannt: null, grund: 'abgelehnt' } });
  await fotografieren('#scanblatt [data-foto]');
  await titel('Nicht erkannt');
  assert.match(await blattText(), /Dieses Foto wurde nicht ausgewertet/);
  assert.equal(await seite.$('#scanblatt [data-nochmal]'), null, 'ein abgelehntes Foto noch einmal zu schicken hilft nicht');
  // Die Erkennung liefert keine brauchbare Antwort: Das liegt nicht am Foto → dasselbe Foto noch einmal
  antworten.push({ status: 200, daten: { ok: true, rest: 3, erkannt: null, grund: 'unlesbar' } }, ok(GLURAK, 2));
  const vorUnlesbar = anfragen.length;
  await fotografieren('#scanblatt [data-foto]');
  await titel('Nicht erkannt');
  assert.match(await blattText(), /keine brauchbare Antwort.*nicht an deinem Foto/s);
  await bild('scan-ohne-antwort');
  await tippen('#scanblatt [data-nochmal]');
  await titel('Glurak-ex');
  assert.equal(anfragen.length, vorUnlesbar + 2);
  assert.equal(anfragen.at(-1).bild, anfragen.at(-2).bild, 'dasselbe Foto noch einmal');
  assert.match(await blattText(), /Heute noch 2 Foto-Scans/);
  // Fremder Text in der Antwort wird nie als HTML eingebaut
  antworten.push(ok(karte({ name: '<img src=x onerror="window.gehackt=1">Zzyzxqwertzuiop', nummer: '999' }), 3));
  await fotografieren('#scanblatt [data-foto]');
  await titel('Nicht erkannt');
  assert.match(await blattText(), /Zu „<img src=x onerror="window\.gehackt=1">Zzyzxqwertzuiop · 999“ gibt es in der Kartendatenbank keine passende Karte/);
  assert.equal(await seite.evaluate(() => window.gehackt), undefined);
  assert.equal(await seite.$('#scanblatt img[src="x"]'), null);
  await bild('scan-nicht-gefunden');
  // … und lässt sich in der Suche von Hand weitersuchen
  await tippen('#scanblatt [data-weitersuchen]');
  assert.equal(await seite.locator('#scanblatt').isHidden(), true);
  assert.equal(await seite.inputValue('#suchfeld'), 'Zzyzxqwertzuiop 999');
  assert.equal(await gesperrt(), false);

  // 8. Nach dem ersten Mal öffnet der Knopf gleich die Kamera. Fehler des Servers:
  antworten.push({ status: 429, daten: { fehler: 'grenze_konto' } });
  await fotografieren('[data-scan-start]');
  await titel('Das hat nicht geklappt');
  assert.match(await blattText(), /aufgebraucht \(200 am Tag\)/);
  assert.equal(await seite.$('#scanblatt [data-nochmal]'), null, 'bei erreichter Grenze hilft Wiederholen nicht');
  antworten.push({ status: 503, daten: { fehler: 'guthaben' } });
  await fotografieren('#scanblatt [data-foto]');
  await titel('Das hat nicht geklappt');
  assert.match(await blattText(), /Guthaben/);
  // überlastet → „Noch einmal versuchen“ schickt dasselbe Foto erneut
  antworten.push({ status: 503, daten: { fehler: 'ueberlastet' } }, ok(GLURAK));
  const vorher = anfragen.length;
  await fotografieren('#scanblatt [data-foto]');
  await titel('Das hat nicht geklappt');
  await bild('scan-fehler');
  await tippen('#scanblatt [data-nochmal]');
  await titel('Glurak-ex');
  assert.equal(anfragen.length, vorher + 2);
  assert.equal(anfragen.at(-1).bild, anfragen.at(-2).bild, 'dasselbe Foto');
  // keine Verbindung zum Konto-Server
  antworten.push('abbruch');
  await fotografieren('#scanblatt [data-foto]');
  await titel('Das hat nicht geklappt');
  assert.match(await blattText(), /Keine Verbindung zum Konto-Server/);
  assert.ok(await seite.$('#scanblatt [data-nochmal]'));
  // Datei, die kein Bild ist
  const [auswahl] = await Promise.all([seite.waitForEvent('filechooser'), tippen('#scanblatt [data-foto]')]);
  const bisher = anfragen.length;
  await auswahl.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('das ist kein Bild') });
  await titel('Das hat nicht geklappt');
  assert.match(await blattText(), /konnte nicht verarbeitet werden/);
  assert.equal(anfragen.length, bisher, 'ein unlesbares Foto wird gar nicht erst verschickt');
  assert.equal(await seite.$('#scanblatt [data-nochmal]'), null);

  // 9. Kartendatenbank nicht erreichbar: Abgelesenes bleibt stehen und lässt sich weitersuchen
  // Alle Set-Listen sperren, nicht nur Paradoxrift: Mit der echten Kartendatenbank (LIVE=1) gibt es ein zweites Set
  // mit 182 Karten, dessen Nr. 24 sonst zur Auswahl stünde.
  const funkloch = (r) => r.abort();
  const FUNKLOCH = /api\.tcgdex\.net\/v2\/de\/(sets\/|cards\?name=Lokroko)/;
  await kontext.route(FUNKLOCH, funkloch);
  antworten.push(ok(karte({ name: 'Lokroko', setKuerzel: 'PAR', nummer: '024', gesamt: '182' })));
  await fotografieren('#scanblatt [data-foto]');
  await seite.waitForFunction(() => /nicht gefunden/.test(document.querySelector('#scanblatt h2')?.textContent), null, { timeout: 40000 });
  assert.match(await blattText(), /Abgelesen wurde: Lokroko · PAR 024\/182/);
  assert.ok(await seite.$('#scanblatt [data-weitersuchen]'));
  await kontext.unroute(FUNKLOCH, funkloch);

  // 10. Schließen, während die Erkennung läuft: Die späte Antwort öffnet nichts mehr und trägt nichts ein
  let loslassen;
  antworten.push({ ...ok(GLURAK), warten: new Promise((r) => { loslassen = r; }) });
  await fotografieren('#scanblatt [data-foto]');
  await titel('Lese die Karte');
  assert.ok(await seite.$('#scanblatt .scan-foto img[src^="blob:"]'), 'das eigene Foto ist als Vorschau zu sehen');
  await bild('scan-laeuft');
  await seite.keyboard.press('Escape');
  assert.equal(await seite.locator('#scanblatt').isHidden(), true);
  loslassen();
  await seite.waitForTimeout(800);
  assert.equal(await seite.locator('#scanblatt').isHidden(), true, 'die späte Antwort öffnet das Blatt nicht wieder');
  assert.equal(await gesperrt(), false);
  assert.deepEqual((await stand(seite)).karten['sv03.5-006'].varianten, { holo: 2 });

  // 11. Tastatur: Der Kamera-Knopf lässt sich mit der Eingabetaste auslösen
  antworten.push(ok(GLURAK));
  await seite.focus('[data-scan-start]');
  const [perTaste] = await Promise.all([seite.waitForEvent('filechooser', { timeout: 5000 }), seite.keyboard.press('Enter')]);
  await perTaste.setFiles(FOTO);
  await titel('Glurak-ex');
  assert.equal(await seite.evaluate(() => document.activeElement?.tagName), 'H2', 'der neue Stand bekommt den Fokus');

  // Nur auf Wunsch (LIVE_KONTO=1 SCAN_FOTO=/pfad/foto.jpg): ein echtes Foto durch die echte Erkennung, vom Browser aus.
  // Kostet einen Bruchteil eines Cents; zeigt, dass Anmeldung, Herkunftsfreigabe (CORS) und Antwortformat zusammenpassen.
  if (process.env.SCAN_FOTO && KONTO_ECHT) {
    echt = true;
    await fotografieren('#scanblatt [data-foto]', process.env.SCAN_FOTO);
    await seite.waitForFunction(() => !document.querySelector('#scanblatt .dreher') && !document.querySelector('#scanblatt [data-eintragen][disabled]'), null, { timeout: 90000 });
    console.log('     echter Scan: ' + (await blattText()).replace(/\s+/g, ' ').slice(0, 200));
    assert.doesNotMatch(await text(seite, '#scanblatt h2'), /nicht geklappt/);
    await bild('scan-echt');
    echt = false;
  }

  // 12. Anmeldung abgelaufen: verständliche Meldung statt stillem Scheitern
  antworten.push({ status: 401, daten: { fehler: 'anmeldung' } }, { status: 401, daten: { fehler: 'anmeldung' } });
  await fotografieren('#scanblatt [data-foto]');
  await titel('Das hat nicht geklappt');
  assert.match(await blattText(), /Anmeldung ist abgelaufen/);
  assert.ok(await seite.$('#scanblatt a[href="#/mehr"]'));
  await tippen('#scanblatt [data-zu]');
  // ohne Anmeldung erklärt der Knopf wieder, was fehlt
  await seite.click('[data-scan-start]');
  await titel('braucht ein Konto');
  await tippen('#scanblatt [data-zu]');
  await kontext.unroute(/\/functions\/v1\/karte-erkennen$/, erkennung);
  // Aufräumen: Konto löschen (wichtig im LIVE-Lauf, sonst bleibt ein Wegwerf-Konto auf dem echten Server)
  await anmelden(seite, name, passwort);
  await gesichert(seite);
  // Unter „Mehr“ steht, wie oft der Vorschlag der Ausführung stimmte (Stand des letzten Scans mit Erfahrungen: Schritt 6b)
  assert.match(await text(seite, '#scan-quote'), /Bei 1 von 4 Karten mit mehreren Ausführungen stimmte der Vorschlag gleich/);
  assert.equal(gemeldet.length, 2, 'insgesamt genau zwei Meldungen');
  await seite.click('#konto-block summary');
  await seite.click('[data-tun="loeschen"]');
  await seite.waitForSelector('#konto-form', { timeout: 20000 });
  assert.equal(await seite.$('#scan-quote'), null, 'ohne Konto keine Scan-Zeile');
  seite.off('request', merkeMeldung);
}

// ---------- 3D-Ansicht der Karte: öffnen, mit dem Finger neigen, umdrehen, Ausführung wählen, schließen ----------
async function karte3dPruefen(seite, bild) {
  const eig = (name) => seite.evaluate((n) => document.querySelector('#karte3d .k3-karte').style.getPropertyValue(n), name);
  const grad = async (name) => parseFloat(await eig(name));
  const mitte = async () => {
    const r = await seite.locator('#karte3d .k3-karte').boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, b: r.width, h: r.height };
  };
  const folie = () => seite.getAttribute('#karte3d .k3-karte', 'data-folie');
  const gewaehlt = () => seite.$$eval('#karte3d [data-variante]', (l) => l.map((e) => [e.dataset.variante, e.getAttribute('aria-pressed')]));

  // Glumanda: gibt es als Normal, Holo und Reverse. Eine Reverse eintragen – damit beginnt die Ansicht.
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-004');
  await seite.waitForSelector('#blatt [data-variante="reverse"][data-schritt="1"]');
  assert.equal(await seite.getAttribute('#blatt [data-3d]', 'aria-label'), 'Glumanda groß ansehen, neigen und umdrehen');
  await seite.click('#blatt [data-variante="reverse"][data-schritt="1"]');
  await seite.waitForFunction(() => document.querySelector('#blatt output[aria-label="Anzahl Reverse Holo"]')?.textContent === '1');
  assert.equal(await seite.locator('#karte3d').isHidden(), true);
  await seite.click('#blatt [data-3d]');
  await seite.waitForSelector('#karte3d .k3-karte');
  assert.equal(await seite.getAttribute('#karte3d', 'role'), 'dialog');
  assert.equal(await seite.getAttribute('#karte3d', 'aria-label'), 'Glumanda ansehen');
  assert.equal(await seite.evaluate(() => document.activeElement?.matches('#karte3d [data-zu]')), true, 'der Fokus liegt in der Ansicht');
  assert.equal(await seite.evaluate(() => document.querySelector('#blatt').inert), true, 'das Kartenblatt darunter ist gesperrt');
  assert.deepEqual(await gewaehlt(), [['normal', 'false'], ['holo', 'false'], ['reverse', 'true']], 'beginnt mit der eigenen Ausführung');
  assert.equal(await folie(), 'umBild');
  await seite.waitForFunction(() => { const b = document.querySelector('#karte3d .k3-vorn img'); return b && b.complete && b.naturalWidth > 0; }, null, { timeout: 15000 });
  assert.match(await seite.getAttribute('#karte3d .k3-vorn img', 'src'), /sv03\.5\/004\/high\.webp$/, 'das große Bild');
  // In Ruhe: flach, Reflex in der Mitte
  assert.equal(await grad('--kx'), 0);
  assert.equal(await grad('--ky'), 0);
  assert.equal(await eig('--lx'), '50%');

  // Ausführung wählen ändert, wo die Karte glitzert
  await seite.click('#karte3d [data-variante="holo"]');
  assert.equal(await folie(), 'bild', 'Holo einer gewöhnlichen Karte: nur das Bild');
  assert.notEqual(await seite.$eval('#karte3d .k3-folie', (e) => getComputedStyle(e).clipPath), 'none');
  assert.ok(Number(await seite.$eval('#karte3d .k3-folie', (e) => getComputedStyle(e).opacity)) > 0.2);
  await seite.click('#karte3d [data-variante="normal"]');
  assert.equal(await folie(), 'keine');
  assert.equal(await seite.$eval('#karte3d .k3-folie', (e) => getComputedStyle(e).opacity), '0', 'Normal glitzert nicht');
  await seite.click('#karte3d [data-variante="reverse"]');
  assert.deepEqual(await gewaehlt(), [['normal', 'false'], ['holo', 'false'], ['reverse', 'true']]);

  // Neigen: Die Karte folgt dem Finger, der Reflex wandert, beim Loslassen kehrt sie zurück – ohne sich umzudrehen
  const m = await mitte();
  await seite.mouse.move(m.x, m.y);
  await seite.mouse.down();
  await seite.mouse.move(m.x + m.b / 4, m.y - m.h / 8, { steps: 6 });
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) > 5);
  const [kx, ky] = [await grad('--kx'), await grad('--ky')];
  assert.ok(ky > 10 && ky <= 26, 'nach rechts gezogen: Drehung um die senkrechte Achse, ' + ky);
  assert.ok(kx > 3 && kx <= 26, 'nach oben gezogen: Drehung um die waagerechte Achse, ' + kx);
  assert.ok(parseFloat(await eig('--lx')) < 50, 'der Reflex wandert der Neigung entgegen');
  assert.ok(Number(await eig('--ls')) > 0.3, 'geneigt ist der Reflex stärker');
  assert.equal(await seite.$eval('#karte3d .k3-karte', (e) => e.classList.contains('k3-ruhe')), false, 'unter dem Finger folgt die Karte ohne Verzögerung');
  assert.match(await seite.$eval('#karte3d .k3-karte', (e) => getComputedStyle(e).transform), /^matrix3d/);
  await bild('karte3d-geneigt');
  // weit über den Rand hinaus: nicht mehr als die Grenze
  await seite.mouse.move(m.x + 2000, m.y + 2000, { steps: 3 });
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) === 26);
  assert.equal(await grad('--kx'), -26);
  await seite.mouse.up();
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) === 0);
  assert.equal(await grad('--kx'), 0);
  assert.equal(await seite.getAttribute('#karte3d [data-drehen]', 'aria-pressed'), 'false', 'Ziehen dreht die Karte nicht um');

  // Antippen dreht um: Rückseite der Kartenmappe
  await seite.mouse.click(m.x, m.y);
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) === 180);
  assert.equal(await seite.getAttribute('#karte3d [data-drehen]', 'aria-pressed'), 'true');
  assert.equal(await text(seite, '#karte3d .k3-status'), 'Rückseite');
  assert.match(await seite.$eval('#karte3d .k3-hinten svg text', (e) => e.textContent), /Kartenmappe/, 'eigene Rückseite');
  await seite.waitForTimeout(600);
  await bild('karte3d-rueckseite');
  // Neben die Karte getippt: nichts passiert (weder Umdrehen noch Schließen)
  await seite.mouse.click(m.x - m.b / 2 - 12, m.y);
  await seite.waitForTimeout(100);
  assert.equal(await grad('--ky'), 180);
  assert.equal(await seite.locator('#karte3d').isVisible(), true);
  // Knopf „Umdrehen“ (für Tastatur und VoiceOver) dreht zurück
  await seite.focus('#karte3d [data-drehen]');
  await seite.keyboard.press('Enter');
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) === 0);
  assert.equal(await text(seite, '#karte3d .k3-status'), 'Vorderseite');

  // Mit einem echten Finger (Berührung): antippen dreht ebenfalls um
  await seite.touchscreen.tap(m.x, m.y);
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) === 180);
  await seite.touchscreen.tap(m.x, m.y);
  await seite.waitForFunction(() => parseFloat(document.querySelector('#karte3d .k3-karte').style.getPropertyValue('--ky')) === 0);

  // Bewegung: gleitet in die Ruhelage – außer bei „Bewegung reduzieren“
  assert.equal(await seite.$eval('#karte3d .k3-karte', (e) => getComputedStyle(e).transitionDuration), '0.45s');
  await seite.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await seite.$eval('#karte3d .k3-karte', (e) => getComputedStyle(e).transitionDuration), '0s', '„Bewegung reduzieren“ wird beachtet');
  await seite.emulateMedia({ reducedMotion: 'no-preference' });

  // Escape schließt nur die Ansicht; das Kartenblatt bleibt und bekommt den Fokus zurück
  await seite.keyboard.press('Escape');
  assert.equal(await seite.locator('#karte3d').isHidden(), true);
  assert.equal(await seite.locator('#blatt').isVisible(), true, 'das Kartenblatt bleibt offen');
  assert.ok(seite.url().includes('/karte/sv03.5-004'));
  assert.equal(await seite.evaluate(() => document.querySelector('#blatt').inert), false);
  assert.equal(await seite.evaluate(() => document.activeElement?.matches('#blatt [data-3d]')), true, 'der Fokus kehrt zum Bild zurück');
  assert.deepEqual((await stand(seite)).karten['sv03.5-004'].varianten, { reverse: 1 }, 'die Ansicht ändert nichts an der Sammlung');

  // Das Blatt zeichnet sich neu, während die Ansicht offen ist (z. B. Abgleich): Die Ansicht bleibt stehen
  await seite.click('#blatt [data-3d]');
  await seite.waitForSelector('#karte3d .k3-karte');
  await seite.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'kartenmappe_stand', newValue: localStorage.getItem('kartenmappe_stand') })));
  await seite.waitForTimeout(200);
  assert.equal(await seite.locator('#karte3d .k3-karte').isVisible(), true);
  // „×“ schließt; ein Seitenwechsel schließt Ansicht und Blatt und gibt die Seite wieder frei
  await seite.click('#karte3d [data-zu]');
  assert.equal(await seite.locator('#karte3d').isHidden(), true);
  await seite.click('#blatt [data-3d]');
  await seite.waitForSelector('#karte3d .k3-karte');
  await seite.evaluate(() => { location.hash = '#/sets'; });
  await seite.waitForSelector('.setzeile');
  assert.equal(await seite.locator('#karte3d').isHidden(), true);
  assert.equal(await seite.locator('#blatt').isHidden(), true);
  assert.equal(await seite.evaluate(() => document.querySelector('#haupt').inert), false);
  assert.equal(await seite.evaluate(() => document.querySelector('#blatt').inert), false);

  // Karte mit nur einer Ausführung (Glurak-ex, Holo): keine Auswahl, die ganze Fläche glitzert
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-006');
  await seite.waitForSelector('#blatt [data-variante="holo"]');
  await seite.click('#blatt [data-3d]');
  await seite.waitForSelector('#karte3d .k3-karte');
  assert.equal(await seite.$('#karte3d [data-variante]'), null);
  assert.equal(await folie(), 'flaeche');
  await bild('karte3d');
  await seite.keyboard.press('Escape');

  // Kein Bild ladbar: Der Name bleibt stehen, die Ansicht funktioniert trotzdem
  const keinBild = (r) => r.abort();
  await seite.context().route(/assets\.tcgdex\.net/, keinBild);
  await seite.goto(URL_APP + '#/sammlung/karte/sv03.5-001');
  await seite.waitForSelector('#blatt [data-variante="normal"]');
  await seite.click('#blatt [data-3d]');
  await seite.waitForSelector('#karte3d .k3-karte');
  await seite.waitForFunction(() => !document.querySelector('#karte3d .k3-vorn img'), null, { timeout: 15000 });
  assert.equal(await text(seite, '#karte3d .k3-vorn span'), 'Bisasam');
  await seite.context().unroute(/assets\.tcgdex\.net/, keinBild);
  await seite.keyboard.press('Escape');
  assert.equal(await seite.locator('#karte3d').isHidden(), true);
}

await pruefung('Rundgang', rundgang);
await pruefung('Rundgang dunkel', rundgang, { ...HANDY, colorScheme: 'dark' });
await pruefung('Rundgang breit', rundgang, { viewport: { width: 1100, height: 800 } });
await pruefung('Import aus Arca', importPruefen);
await pruefung('Sicherungsdatei', sicherungPruefen);
await pruefung('Tabelle', tabellePruefen);
await pruefung('Tabelle dunkel', tabellePruefen, { ...HANDY, colorScheme: 'dark' });
await pruefung('Beschädigter Speicher', defektPruefen);
await pruefung('Ohne Verbindung', offlinePruefen);
await pruefung('Veraltete Ausführungen', veralteteAusfuehrungen);
await pruefung('Delta-Herrschaft beim Start', altlastBeimStart);
await pruefung('Kürzel neuer Sets', kuerzelNeuesSet);
await pruefung('Zwei Fenster', zweiFenster);
await pruefung('Neue Version', versionPruefen);
await pruefung('Start ohne Internet', offlineStart, { ...HANDY, serviceWorkers: 'allow' });
await pruefung('Import während Preisabruf', importWaehrendPreislauf);
await pruefung('Suche und Ausführung', suchePruefen);
await pruefung('Ordnung in der Sammlung', ordnungPruefen);
await pruefung('Wertentwicklung', wertPruefen);
await pruefung('Wertentwicklung dunkel', wertPruefen, { ...HANDY, colorScheme: 'dark' });
await pruefung('Wertentwicklung breit', wertPruefen, { viewport: { width: 1100, height: 800 } });
await pruefung('Wert: nur Preise', nurPreisePruefen);
await pruefung('Wert: nur Preise dunkel', nurPreisePruefen, { ...HANDY, colorScheme: 'dark' });
await pruefung('Bilder bei Störung', eigeneBilder, { ...HANDY, serviceWorkers: 'allow' });
await pruefung('Wert: Ansichtswechsel während Preisabruf', ansichtWaehrendAbruf);
await pruefung('Große Sammlung', grosseSammlung);
await pruefung('Diagramm mit dem Finger', diagrammFinger);
await pruefung('Barrierefreiheit', barrierefreiheit);
await pruefung('Barrierefreiheit dunkel', barrierefreiheit, { ...HANDY, colorScheme: 'dark' });
await pruefung('3D-Ansicht', karte3dPruefen);
await pruefung('3D-Ansicht dunkel', karte3dPruefen, { ...HANDY, colorScheme: 'dark' });
await pruefung('Sicherheit', sicherheitPruefen);
await pruefung('Etiketten', etikettenPruefen);
await pruefung('Etiketten dunkel', etikettenPruefen, { ...HANDY, colorScheme: 'dark' });
await pruefung('Foto-Scan', fotoScan);
// Die dunkle Fassung nur mit nachgebautem Konto-Server: Jedes Wegwerf-Konto zählt bei der echten Registrierung mit (5 je Stunde).
if (!KONTO_ECHT) await pruefung('Foto-Scan dunkel', fotoScan, { ...HANDY, colorScheme: 'dark' });
await pruefung('Konto: zwei Geräte', kontoZweiGeraete);
await pruefung('Konto: erste Begegnung', kontoBegegnung);
await pruefung('Konto: Etiketten und andere Versionen', kontoEtiketten);
if (process.env.ARCA_DATEI && LIVE) await pruefung('Echter Export', echterExport);
else if (process.env.ARCA_DATEI) console.log('Echter Export übersprungen: braucht LIVE=1');

await browser.close();
server.kill();
const fehl = ergebnisse.filter((e) => !e.ok);
console.log(fehl.length ? `\n${fehl.length} von ${ergebnisse.length} Prüfungen fehlgeschlagen.` : `\nAlle ${ergebnisse.length} Prüfungen bestanden.`);
// Eine abgebrochene Prüfung räumt ihr Wegwerf-Konto nicht mehr auf (auch „Foto-Scan“ und „Etiketten“ legen eins an).
if (fehl.length && KONTO_ECHT) console.log('Achtung: Auf dem echten Konto-Server können Wegwerf-Konten (pruef-…) übrig sein – nachsehen und löschen.');
process.exit(fehl.length ? 1 : 0);
