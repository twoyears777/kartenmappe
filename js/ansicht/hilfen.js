// Gemeinsame Helfer für alle Ansichten.
import { bildUrl } from '../daten/api.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (z) => ESC[z]);

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n === null || n === undefined ? '–' : euroFormat.format(n));

export function datumKurz(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function kartenLink(id) {
  const basis = location.hash.replace(/\/karte\/.*$/, '') || '#/sammlung';
  return basis + '/karte/' + encodeURIComponent(id);
}

// Eine Kartenkachel. opt: {anzahl, zeile, fehlt, plus}
export function kachel(k, opt = {}) {
  const url = bildUrl(k.image ?? k.bild);
  // Der Namens-Platzhalter liegt immer darunter: sichtbar, solange das Bild lädt oder falls es fehlt.
  const bild = `<span class="kachel-ersatz"><b>${esc(k.localId ?? k.nr ?? '')}</b>${esc(k.name)}</span>${
    url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}`;
  return `<div class="kachel${opt.fehlt ? ' fehlt' : ''}" data-id="${esc(k.id)}">
    <a class="kachel-bild" href="${esc(kartenLink(k.id))}" aria-label="${esc(k.name)}">${bild}</a>
    ${opt.anzahl ? `<span class="marke">${opt.anzahl}×</span>` : ''}
    ${opt.plus ? `<button class="plus" data-plus="${esc(k.id)}" aria-label="${esc(k.name)} hinzufügen">+</button>` : ''}
    <div class="kachel-text"><span class="kachel-name">${esc(k.name)}</span>${opt.zeile ? `<span class="kachel-zeile">${opt.zeile}</span>` : ''}</div>
  </div>`;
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
      aktion.tun();
    });
    el.append(knopf);
  }
  el.classList.add('sichtbar');
  clearTimeout(meldungZeit);
  meldungZeit = setTimeout(() => el.classList.remove('sichtbar'), aktion ? 5000 : 2400);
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
  if (aktion) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.textContent = aktion.text;
    knopf.addEventListener('click', aktion.tun);
    el.append(knopf);
  }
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
