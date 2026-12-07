import test from 'node:test';
import assert from 'node:assert/strict';
import { erstelleKonto, nameGueltig, nameSaeubern } from '../js/daten/konto.js';
import { erstelleWolke } from '../js/daten/wolke.js';
import { FORMAT } from '../js/logik/sammlung.js';

const SERVER = { url: 'https://server.test', schluessel: 'oeffentlich', domain: 'nutzer.test.invalid' };

function lager() {
  const d = new Map();
  return { d, getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) };
}

// Nachbau des Konto-Servers: Konten, Zugänge mit Ablauf, eine Sammlung je Konto.
function server() {
  const s = { konten: new Map(), zugaenge: new Map(), erneuerer: new Map(), sammlungen: new Map(), anfragen: [], nr: 0, aus: false };
  const antwort = (status, daten) => ({ status, json: async () => { if (daten === undefined) throw new Error('leer'); return daten; } });
  const neueSitzung = (id, name) => {
    const zugang = 'z' + ++s.nr;
    const erneuern = 'e' + s.nr;
    s.zugaenge.set(zugang, id);
    s.erneuerer.set(erneuern, id);
    return { access_token: zugang, refresh_token: erneuern, expires_in: 3600, user: { id, user_metadata: { name } } };
  };
  s.holen = async (url, opt) => {
    if (s.aus) throw new TypeError('Failed to fetch');
    const u = new URL(url);
    const koerper = opt.body ? JSON.parse(opt.body) : undefined;
    const wer = s.zugaenge.get((opt.headers.authorization || '').replace('Bearer ', ''));
    s.anfragen.push(`${opt.method} ${u.pathname}${u.search}`);
    assert.equal(opt.headers.apikey, 'oeffentlich');
    if (u.pathname === '/functions/v1/registrieren') {
      if (s.konten.has(koerper.name)) return antwort(409, { fehler: 'vergeben' });
      s.konten.set(koerper.name, { id: 'id-' + koerper.name, passwort: koerper.passwort });
      return antwort(200, { ok: true });
    }
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
      const name = koerper.email.split('@')[0];
      assert.equal(koerper.email, name + '@nutzer.test.invalid');
      const k = s.konten.get(name);
      return k && k.passwort === koerper.password ? antwort(200, neueSitzung(k.id, name)) : antwort(400, { error_code: 'invalid_credentials' });
    }
    if (u.pathname === '/auth/v1/token') {
      const id = s.erneuerer.get(koerper.refresh_token);
      if (!id) return antwort(400, { error_code: 'refresh_token_not_found' });
      s.erneuerer.delete(koerper.refresh_token);
      return antwort(200, neueSitzung(id, id.replace('id-', '')));
    }
    if (u.pathname === '/auth/v1/logout') return antwort(204);
    if (!wer) return antwort(401, { message: 'JWT expired' });
    if (u.pathname === '/auth/v1/user') {
      [...s.konten.values()].find((k) => k.id === wer).passwort = koerper.password;
      return antwort(200, { id: wer });
    }
    if (u.pathname === '/rest/v1/rpc/konto_loeschen') {
      for (const [n, k] of s.konten) if (k.id === wer) s.konten.delete(n);
      s.sammlungen.delete(wer);
      return antwort(204);
    }
    if (u.pathname === '/rest/v1/sammlung_staende') return antwort(200, s.staende || []);
    if (u.pathname === '/rest/v1/sammlungen') {
      const zeile = s.sammlungen.get(wer);
      if (opt.method === 'GET') return antwort(200, zeile ? [zeile] : []);
      if (opt.method === 'POST') {
        if (![...s.konten.values()].some((k) => k.id === wer)) return antwort(409, { code: '23503' });
        if (zeile) return antwort(409, { code: '23505' });
        s.sammlungen.set(wer, { daten: koerper.daten, fassung: 1, geaendert: 'jetzt' });
        return antwort(201, [{ fassung: 1 }]);
      }
      if (opt.method === 'PATCH') {
        if (!zeile || 'eq.' + zeile.fassung !== u.searchParams.get('fassung')) return antwort(200, []);
        const format = (d) => (typeof d?.version === 'number' ? d.version : 0);
        if (format(koerper.daten) < format(zeile.daten)) return antwort(400, { code: 'P0001', message: 'format: im Konto liegt Format ' + format(zeile.daten) });
        zeile.daten = koerper.daten;
        zeile.fassung += 1;
        return antwort(200, [{ fassung: zeile.fassung }]);
      }
    }
    return antwort(404, {});
  };
  return s;
}

function aufbau() {
  const s = server();
  const l = lager();
  let zeit = 1_000_000;
  const konto = erstelleKonto({ speicher: l, holen: s.holen, jetzt: () => zeit, server: SERVER });
  return { s, l, konto, vor: (ms) => { zeit += ms; }, neuesFenster: () => erstelleKonto({ speicher: l, holen: s.holen, jetzt: () => zeit, server: SERVER }) };
}

test('Nutzernamen: Regeln und Säubern', () => {
  assert.equal(nameSaeubern('  Lukas_H '), 'lukas_h');
  for (const gut of ['lukas', 'Lukas.H', 'a-b_c', 'abc', 'x'.repeat(24), '7up']) assert.ok(nameGueltig(gut), gut);
  for (const schlecht of ['ab', 'x'.repeat(25), 'lu kas', 'jürgen', '.punkt', 'a@b', '', null, 'a/b', '<b>']) assert.ok(!nameGueltig(schlecht), String(schlecht));
});

test('Registrieren meldet direkt an; die Anmeldung übersteht einen Neustart', async () => {
  const { konto, neuesFenster } = aufbau();
  const sitzung = await konto.registrieren(' Lukas ', 'geheim-geheim');
  assert.equal(sitzung.name, 'lukas');
  assert.equal(sitzung.nutzer, 'id-lukas');
  assert.equal(neuesFenster().sitzung().nutzer, 'id-lukas');
});

test('Eingaben werden geprüft, bevor der Server gefragt wird; Fehler sind verständlich', async () => {
  const { konto, s } = aufbau();
  await assert.rejects(konto.registrieren('ab', 'geheim-geheim'), (e) => e.art === 'eingabe' && /Nutzername/.test(e.message));
  await assert.rejects(konto.registrieren('lukas', 'kurz'), (e) => e.art === 'eingabe' && /8 Zeichen/.test(e.message));
  assert.equal(s.anfragen.length, 0);
  await konto.registrieren('lukas', 'geheim-geheim');
  await assert.rejects(konto.registrieren('lukas', 'anderes-passwort'), (e) => e.art === 'vergeben');
  await assert.rejects(konto.anmelden('lukas', 'falsch-falsch'), (e) => e.art === 'falsch');
  await assert.rejects(konto.anmelden('gibtsnicht', 'geheim-geheim'), (e) => e.art === 'falsch');
  await assert.rejects(konto.anmelden('lu kas', 'x'), (e) => e.art === 'falsch');
  s.aus = true;
  await assert.rejects(konto.anmelden('lukas', 'geheim-geheim'), (e) => e.art === 'offline');
});

test('Abgelaufener Zugang wird von selbst erneuert – auch bei mehreren Anfragen gleichzeitig nur einmal', async () => {
  const { konto, s, vor } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const wolke = erstelleWolke(konto);
  assert.equal(await wolke.anlegen({ karten: {} }), 1);
  vor(2 * 60 * 60 * 1000);
  s.zugaenge.clear(); // der Server kennt den alten Zugang nicht mehr
  s.anfragen.length = 0;
  const [a, b, c] = await Promise.all([wolke.holen(), wolke.holen(), wolke.holen()]);
  assert.equal(a.fassung, 1);
  assert.equal(b.fassung, 1);
  assert.equal(c.fassung, 1);
  assert.equal(s.anfragen.filter((x) => x.includes('refresh_token')).length, 1);
});

test('Server lehnt den Zugang überraschend ab (401): einmal erneuern und wiederholen', async () => {
  const { konto, s } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const wolke = erstelleWolke(konto);
  await wolke.anlegen({ karten: {} });
  s.zugaenge.clear();
  assert.equal((await wolke.holen()).fassung, 1);
});

test('Erneuern nicht mehr möglich: abgemeldet mit klarer Meldung, Beobachter erfahren es', async () => {
  const { konto, s, vor } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const gesehen = [];
  konto.beiAenderung((sitzung) => gesehen.push(sitzung));
  vor(2 * 60 * 60 * 1000);
  s.erneuerer.clear();
  await assert.rejects(erstelleWolke(konto).holen(), (e) => e.art === 'abgelaufen');
  assert.equal(konto.sitzung(), null);
  assert.deepEqual(gesehen, [null]);
});

test('Server kurz nicht erreichbar beim Erneuern: Anmeldung bleibt bestehen', async () => {
  const { konto, s, vor } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  vor(2 * 60 * 60 * 1000);
  s.aus = true;
  await assert.rejects(erstelleWolke(konto).holen(), (e) => e.art === 'offline');
  assert.ok(konto.sitzung(), 'ein Funkloch meldet niemanden ab');
  s.aus = false;
  assert.equal(await erstelleWolke(konto).holen(), null);
});

test('Zwei Fenster: erneuert eines, nutzt das andere dessen neuen Zugang statt den verbrauchten', async () => {
  const { konto, s, vor, neuesFenster } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const zweites = neuesFenster();
  vor(2 * 60 * 60 * 1000);
  await erstelleWolke(konto).holen();
  s.anfragen.length = 0;
  await erstelleWolke(zweites).holen();
  assert.equal(s.anfragen.filter((x) => x.includes('refresh_token')).length, 0);
  assert.ok(zweites.sitzung());
});

test('Sammlung im Konto: anlegen, ändern mit Fassung, Konflikt, zweites Anlegen', async () => {
  const { konto } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const wolke = erstelleWolke(konto);
  assert.equal(await wolke.holen(), null);
  assert.equal(await wolke.anlegen({ karten: { a: 1 } }), 1);
  assert.equal(await wolke.anlegen({ karten: {} }), null, 'gibt es schon');
  assert.equal(await wolke.aendern({ karten: { a: 2 } }, 1), 2);
  assert.equal(await wolke.aendern({ karten: { a: 3 } }, 1), null, 'veraltete Fassung');
  assert.deepEqual((await wolke.holen()).daten, { karten: { a: 2 } });
});

test('Passwort ändern, abmelden, Konto löschen', async () => {
  const { konto, s } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  await assert.rejects(konto.passwortAendern('kurz'), (e) => e.art === 'eingabe');
  assert.equal(await konto.passwortAendern('neues-passwort'), true);
  await konto.abmelden();
  assert.equal(konto.sitzung(), null);
  await assert.rejects(konto.anmelden('lukas', 'geheim-geheim'), (e) => e.art === 'falsch');
  await konto.anmelden('lukas', 'neues-passwort');
  await konto.loeschen();
  assert.equal(konto.sitzung(), null);
  assert.equal(s.konten.size, 0);
});

test('Beschädigte gespeicherte Anmeldung: wie nicht angemeldet', () => {
  const l = lager();
  l.setItem('kartenmappe_konto', '{kaputt');
  assert.equal(erstelleKonto({ speicher: l, holen: async () => {}, server: SERVER }).sitzung(), null);
  l.setItem('kartenmappe_konto', '{"zugang":"x"}');
  assert.equal(erstelleKonto({ speicher: l, holen: async () => {}, server: SERVER }).sitzung(), null);
});

test('Konto wurde von einem anderen Gerät gelöscht: klare Auskunft und lokal abgemeldet, statt Dauerfehler', async () => {
  const { konto, s, neuesFenster } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const anderes = neuesFenster();
  s.konten.clear(); // Konto gelöscht; der alte Zugang gilt beim Server noch
  s.sammlungen.clear();
  const wolke = erstelleWolke(anderes);
  assert.equal(await wolke.holen(), null);
  await assert.rejects(wolke.anlegen({ karten: {} }), (e) => e.art === 'abgelaufen' && /gibt es nicht mehr/.test(e.message));
  assert.equal(anderes.sitzung(), null);
});

// ---- Schutz vor älteren App-Versionen (seit 0.9.0) ----

test('Konto: Stand aus neuerer App-Version wird nicht herausgegeben; der Server lehnt den Rückschritt aufs alte Format ab', async () => {
  const { konto, s } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  const wolke = erstelleWolke(konto);
  assert.equal(await wolke.anlegen({ version: FORMAT, karten: {} }), 1);
  // Ein anderes Gerät mit neuerer Version speichert.
  const zeile = [...s.sammlungen.values()][0];
  zeile.daten = { version: FORMAT + 1, karten: {}, neuesFeld: 1 };
  await assert.rejects(wolke.holen(), (e) => e.art === 'veraltet' && /neu/.test(e.message));
  // Selbst wenn diese Version trotzdem schriebe: Der Server nimmt es nicht an (wie die Datenbank).
  await assert.rejects(wolke.aendern({ version: FORMAT, karten: {} }, zeile.fassung), (e) => e.art === 'veraltet');
  assert.equal(zeile.daten.neuesFeld, 1);
  // Gleiches Format geht weiter wie bisher.
  zeile.daten = { version: FORMAT, karten: {} };
  assert.equal(await wolke.aendern({ version: FORMAT, karten: {} }, zeile.fassung), zeile.fassung);
});

test('Konto: frühere Stände aus einer neueren App-Version werden nicht angeboten', async () => {
  const { konto, s } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  s.staende = [{ tag: '2026-12-07', daten: { version: FORMAT + 1, karten: {} } }, { tag: '2026-12-06', daten: { version: 2, karten: {} } }];
  assert.deepEqual((await erstelleWolke(konto).staende()).map((z) => z.tag), ['2026-12-06']);
});

test('Zeitüberschreitung ist „offline“, aber als solche erkennbar (der Foto-Scan sagt dann etwas anderes)', async () => {
  const { konto, s, l } = aufbau();
  await konto.registrieren('lukas', 'geheim-geheim');
  // Der Server antwortet nicht; die Anfrage endet erst, wenn die App sie abbricht. (Dieselbe Anmeldung, anderes Netz.)
  const haengt = erstelleKonto({
    speicher: l,
    holen: (url, { signal }) => new Promise((_, abgelehnt) => signal.addEventListener('abort', () => abgelehnt(new Error('abgebrochen')))),
    jetzt: () => 1_000_000,
    server: SERVER,
  });
  await assert.rejects(haengt.mitZugang('/functions/v1/karte-erkennen', { koerper: {}, zeitlimit: 30 }), (e) => e.art === 'offline' && e.zeitlimit === true);
  // Ein gewöhnlicher Netzfehler trägt die Marke nicht.
  s.aus = true;
  await assert.rejects(konto.mitZugang('/functions/v1/karte-erkennen', { koerper: {} }), (e) => e.art === 'offline' && !e.zeitlimit);
});
