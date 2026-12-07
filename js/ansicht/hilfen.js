// Gemeinsame Helfer für alle Ansichten.
import { bildUrl, ersatzBildFuer, tabellenVarianten } from '../daten/api.js';
import { setIdAusKartenId, VARIANTEN_NAMEN } from '../logik/sammlung.js';
import { preisAlterTage } from '../logik/wertentwicklung.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (z) => ESC[z]);

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n === null || n === undefined ? '–' : euroFormat.format(n));

// Betrag mit Vorzeichen: „+1,20 €“ / „−1,20 €“
export const euroDiff = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + euroFormat.format(Math.abs(n));
export const prozentDiff = (p) => (p === null || p === undefined ? '' : (p > 0 ? '+' : p < 0 ? '−' : '±') + Math.abs(p).toLocaleString('de-DE', { maximumFractionDigits: p !== 0 && Math.abs(p) < 10 ? 1 : 0 }) + ' %');

// Wie alt sind die Preise? Ab drei Tagen als Hinweis hervorgehoben (z. B. bei einer Störung der Kartendatenbank).
export function preisStandHtml(preiseStand, jetzt = Date.now()) {
  const tage = preisAlterTage(preiseStand, jetzt);
  if (tage === null) return '';
  const wann = tage === 0 ? 'heute' : tage === 1 ? 'gestern' : `vor ${tage} Tagen`;
  if (tage < 3) return `<p class="klein" id="preisalter">Preise vom ${datumKurz(preiseStand)} (${wann})</p>`;
  return `<p class="preis-alt" id="preisalter"><b>Preise vom ${datumKurz(preiseStand)}, also ${wann}.</b> Neue Preise kamen seitdem nicht an. Werte und Bilder deiner Karten bleiben trotzdem nutzbar; tippe auf „Preise aktualisieren“, um es erneut zu versuchen.</p>`;
}

export function datumKurz(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function kartenLink(id) {
  const basis = location.hash.replace(/\/karte\/.*$/, '') || '#/sammlung';
  return basis + '/karte/' + encodeURIComponent(id);
}

// Bild einer Karte als HTML: deutsches Bild, sonst (oder wenn es nicht lädt) das englische als Ersatz.
// Darunter liegt immer der Namens-Platzhalter: sichtbar, solange das Bild lädt oder falls es keines gibt.
// Was bei einem Ladefehler passiert, steht am Bild (data-bei-fehler) und wird von bildFehlerEinrichten() erledigt –
// ohne Skript im HTML, damit die Seite fremdes Skript grundsätzlich verbieten kann (Content-Security-Policy).
export function bildHtml(k, groesse = 'low') {
  const deutsch = bildUrl(k.image ?? k.bild, groesse);
  const ersatz = bildUrl(ersatzBildFuer(k.setId || setIdAusKartenId(k.id), k.localId ?? k.nr), groesse);
  const quelle = deutsch || ersatz;
  return {
    englisch: !deutsch && Boolean(ersatz),
    html: `<span class="kachel-ersatz"><b>${esc(k.localId ?? k.nr ?? '')}</b>${esc(k.name)}</span>${
      quelle ? `<img src="${esc(quelle)}"${deutsch && ersatz ? ` data-ersatz="${esc(ersatz)}"` : ''} alt="" loading="lazy" decoding="async" data-bei-fehler="englisch">` : ''}`,
  };
}

// Ein gemeinsamer Hörer für Bilder, die nicht laden (einmal beim Start aufrufen). Am Bild steht, was dann gilt:
//   data-bei-fehler="kette"    – nächste Adresse aus data-ersatz (durch Leerzeichen getrennt), sonst Bild entfernen
//                                 (darunter liegt der Name der Karte)
//   data-bei-fehler="englisch" – wie „kette“; das Elternelement wird als englisches Ersatzbild markiert
//   data-bei-fehler="kuerzel"  – das Bild wird durch das Set-Kürzel aus data-ersatz ersetzt (als Text, nie als HTML)
// Bilder ohne diese Angabe bleiben unberührt.
export function bildFehlerEinrichten(wurzel = document) {
  wurzel.addEventListener('error', (e) => {
    const bild = e.target;
    const art = bild?.tagName === 'IMG' ? bild.dataset.beiFehler : '';
    if (!art) return;
    if (art === 'kuerzel') {
      bild.replaceWith(Object.assign(document.createElement('span'), { className: 'setkuerzel', textContent: bild.dataset.ersatz || '' }));
      return;
    }
    const rest = (bild.dataset.ersatz || '').split(' ').filter(Boolean);
    const eltern = bild.parentNode;
    if (rest.length) {
      if (rest.length > 1) bild.dataset.ersatz = rest.slice(1).join(' ');
      else bild.removeAttribute('data-ersatz');
      bild.src = rest[0];
      if (art === 'englisch') eltern?.classList.add('englisch');
    } else {
      if (art === 'englisch') eltern?.classList.remove('englisch');
      bild.remove();
    }
  }, true); // Fehler von Bildern steigen nicht auf: in der Fangphase abholen
}

// Balken (Fortschritt, Anteil) von 0 bis 100 Prozent. Die Breite steht als data-breite am inneren Element und kommt
// aus dem Stylesheet (design/elemente.css) – ein style-Attribut im HTML verbietet die Content-Security-Policy.
export function balkenHtml(prozent, beschriftung = '') {
  const p = Math.max(0, Math.min(100, Math.round(Number(prozent) || 0)));
  return `<span class="balken"${beschriftung ? ` role="img" aria-label="${esc(beschriftung)}"` : ''}><span data-breite="${p}"></span></span>`;
}

// Eine Kartenkachel. opt: {anzahl, zeile, fehlt, plus}
export function kachel(k, opt = {}) {
  const bild = bildHtml(k);
  return `<div class="kachel${opt.fehlt ? ' fehlt' : ''}" data-id="${esc(k.id)}">
    <a class="kachel-bild${bild.englisch ? ' englisch' : ''}" href="${esc(kartenLink(k.id))}" aria-label="${esc(k.name)}">${bild.html}</a>
    ${opt.anzahl ? `<span class="marke">${opt.anzahl}×</span>` : ''}
    ${opt.plus ? `<button class="plus" data-plus="${esc(k.id)}" aria-label="${esc(k.name)} hinzufügen (lange drücken für die Ausführung)">+</button>` : ''}
    <div class="kachel-text"><span class="kachel-name">${esc(k.name)}</span>${opt.zeile ? `<span class="kachel-zeile">${opt.zeile}</span>` : ''}</div>
  </div>`;
}

// Dieselbe Karte als Zeile für die Listenansicht. opt: {anzahl, zeile, rechts}
export function listenzeile(k, opt = {}) {
  const bild = bildHtml(k);
  return `<a class="zeile" data-id="${esc(k.id)}" href="${esc(kartenLink(k.id))}">
    <span class="zeile-bild${bild.englisch ? ' englisch' : ''}">${bild.html}</span>
    <span class="zeile-text"><span class="kachel-name">${esc(k.name)}</span><span class="kachel-zeile">${opt.zeile || ''}</span></span>
    <span class="zeile-rechts">${opt.rechts || ''}${opt.anzahl ? `<span class="klein">${opt.anzahl}×</span>` : ''}</span>
  </a>`;
}

// Plus-Knöpfe: kurzer Tipp trägt sofort ein, langes Drücken öffnet die Auswahl der Ausführung.
//   beimTipp(id, knopf)   beiWahl(id, variante)   variantenVon(id) → Promise<string[]> (was es von der Karte gibt)
export function plusBedienung(behaelter, { beimTipp, beiWahl, variantenVon }) {
  let uhr = null;
  let lang = false;
  let druck = null; // der Knopf, der gerade gedrückt gehalten wird
  const abbrechen = () => {
    clearTimeout(uhr);
    druck = null;
  };
  // Finger oder Maus verlässt den Knopf: kein langes Drücken mehr.
  behaelter.addEventListener('pointermove', (e) => {
    if (druck && document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-plus]') !== druck) abbrechen();
  });
  behaelter.addEventListener('pointerdown', (e) => {
    const knopf = e.target.closest('[data-plus]');
    if (!knopf) return;
    lang = false;
    abbrechen();
    druck = knopf;
    uhr = setTimeout(() => {
      lang = true;
      variantenMenue(knopf, knopf.dataset.plus, variantenVon(knopf.dataset.plus), (v) => beiWahl(knopf.dataset.plus, v));
    }, 450);
  });
  for (const ende of ['pointerup', 'pointerleave', 'pointercancel']) behaelter.addEventListener(ende, abbrechen);
  behaelter.addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-plus]')) e.preventDefault(); // langes Drücken soll kein Browser-Menü öffnen
  });
  behaelter.addEventListener('click', (e) => {
    const knopf = e.target.closest('[data-plus]');
    if (!knopf) return;
    if (lang) {
      lang = false; // das Loslassen nach langem Drücken ist kein Tipp
      return;
    }
    beimTipp(knopf.dataset.plus, knopf);
  });
}

function variantenMenue(knopf, id, versprechen, beiWahl) {
  document.querySelector('.variantenmenue')?.remove();
  const menue = document.createElement('div');
  menue.className = 'variantenmenue';
  menue.setAttribute('role', 'menu');
  // Sofort eine Auswahl zeigen (auch ohne Netz benutzbar): was die mitgelieferte Tabelle kennt, sonst Normal, Holo
  // und Reverse. Sie wird ersetzt, sobald die Kartendatenbank sagt, was es von der Karte gibt.
  const fuellen = (liste) => {
    menue.innerHTML = liste.map((v) => `<button type="button" role="menuitem" data-wahl="${v}">+ ${VARIANTEN_NAMEN[v]}</button>`).join('');
  };
  fuellen(tabellenVarianten(id)?.length ? tabellenVarianten(id) : ['normal', 'holo', 'reverse']);
  document.body.append(menue);
  const r = knopf.getBoundingClientRect();
  const platzieren = () => {
    const breite = menue.offsetWidth;
    menue.style.left = Math.max(8, Math.min(window.innerWidth - breite - 8, r.right - breite)) + 'px';
    menue.style.top = Math.max(8, r.top + window.scrollY - menue.offsetHeight - 6) + 'px';
  };
  platzieren();
  const zu = () => {
    menue.remove();
    document.removeEventListener('pointerdown', aussen, true);
    document.removeEventListener('keydown', taste);
    window.removeEventListener('hashchange', zu);
  };
  window.addEventListener('hashchange', zu); // Seitenwechsel: das Menü gehört zur verlassenen Ansicht
  const aussen = (e) => {
    if (!menue.contains(e.target)) zu();
  };
  const taste = (e) => {
    if (e.key === 'Escape') zu();
  };
  // erst nach dem Loslassen auf Tipps außerhalb reagieren
  setTimeout(() => document.addEventListener('pointerdown', aussen, true), 0);
  document.addEventListener('keydown', taste);
  menue.addEventListener('click', (e) => {
    const wahl = e.target.closest('[data-wahl]')?.dataset.wahl;
    if (!wahl) return;
    zu();
    beiWahl(wahl);
  });
  Promise.resolve(versprechen).catch(() => null).then((varianten) => {
    if (!menue.isConnected || !varianten?.length) return;
    fuellen(varianten);
    platzieren();
  });
}

let meldungZeit = null;
// Kurze Meldung am unteren Rand. aktion: { text, tun } zeigt einen Knopf (z. B. „Rückgängig“).
export function melden(text, aktion) {
  let el = document.querySelector('.meldung');
  if (!el) {
    el = document.createElement('div');
    el.className = 'meldung';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = '';
  const span = document.createElement('span');
  span.textContent = text;
  el.append(span);
  if (aktion) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.textContent = aktion.text;
    knopf.addEventListener('click', () => {
      el.classList.remove('sichtbar');
      knopf.remove();
      aktion.tun();
    });
    el.append(knopf);
  }
  el.classList.add('sichtbar');
  clearTimeout(meldungZeit);
  // Eine Meldung mit Knopf („Rückgängig“) bleibt stehen, solange der Finger, die Maus oder der Fokus darauf ist
  // (sonst verschwindet sie mit VoiceOver oft, bevor man den Knopf erreicht).
  // Beim Ausblenden verschwindet der Knopf ganz: Unsichtbar, aber für Tastatur und VoiceOver noch erreichbar, würde
  // „Rückgängig“ sonst noch Minuten später etwas zurücknehmen.
  const ausblenden = () => {
    const maus = matchMedia('(hover: hover)').matches && el.matches(':hover'); // nur echte Maus, nicht ein Tipp auf iOS
    if (aktion && (el.contains(document.activeElement) || maus)) meldungZeit = setTimeout(ausblenden, 1500);
    else {
      el.classList.remove('sichtbar');
      el.querySelector('button')?.remove();
    }
  };
  meldungZeit = setTimeout(ausblenden, aktion ? 5000 : 2400);
}

// Dauerhafter Hinweisbalken oben auf der Seite (z. B. Speicherproblem, neue Version). text = null entfernt ihn.
export function banner(kennung, text, aktion) {
  let el = document.querySelector(`.banner[data-kennung="${kennung}"]`);
  if (!text) return el?.remove();
  if (!el) {
    el = document.createElement('div');
    el.className = 'banner';
    el.dataset.kennung = kennung;
    el.setAttribute('role', 'alert');
    document.querySelector('#banner').append(el);
  }
  el.textContent = '';
  const span = document.createElement('span');
  span.textContent = text;
  el.append(span);
  // aktion: { text, tun } oder eine Liste davon (höchstens zwei, sonst wird es auf dem Handy eng)
  const knoepfe = document.createElement('span');
  knoepfe.className = 'banner-knoepfe';
  for (const a of [aktion].flat().filter(Boolean).slice(0, 2)) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.textContent = a.text;
    knopf.addEventListener('click', a.tun);
    knoepfe.append(knopf);
  }
  if (knoepfe.childElementCount) el.append(knoepfe);
}

export function fehlerText(fehler) {
  return fehler?.art === 'server'
    ? 'Die Kartendatenbank hat gerade ein Problem. Versuch es in ein paar Minuten noch einmal.'
    : navigator.onLine === false
      ? 'Du bist gerade ohne Internet. Deine Sammlung kannst du trotzdem ansehen und ändern.'
      // Das Gerät ist online, aber die Kartendatenbank antwortet nicht: Das liegt dann meist an ihr, nicht am Nutzer.
      : 'Die Kartendatenbank ist gerade nicht erreichbar. Deine Sammlung ist davon nicht betroffen – versuch es später noch einmal.';
}

export function entprellen(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

// Aktualisiert Anzahl-Marken vorhandener Kacheln, ohne die Liste neu zu bauen (kein Bildflackern).
export function kachelnAbgleichen(behaelter, anzahlVon, fehltMarkieren = false) {
  for (const el of behaelter.querySelectorAll('.kachel[data-id]')) {
    const n = anzahlVon(el.dataset.id);
    let marke = el.querySelector('.marke');
    if (n && !marke) {
      marke = document.createElement('span');
      marke.className = 'marke';
      el.querySelector('.kachel-bild').after(marke);
    }
    if (marke) n ? (marke.textContent = n + '×') : marke.remove();
    if (fehltMarkieren) el.classList.toggle('fehlt', !n);
  }
}
