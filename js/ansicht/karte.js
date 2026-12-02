// Kartenblatt: Detailansicht einer Karte mit Preis und Anzahl je Variante.
import * as api from '../daten/api.js';
import { holeStand, anzahlSetzen, karteNachgeladen } from '../zustand.js';
import { VARIANTEN_NAMEN, ZUSTAENDE, angeboteneVarianten } from '../logik/sammlung.js';
import { preisAusApi, stueckpreis, kartenwert } from '../logik/preise.js';
import { esc, euro, datumKurz, fehlerText } from './hilfen.js';

let blatt = null;
let offeneId = null;
let geladen = null; // {info, preis, voll}
let schliessen = () => {};
let vorherFokus = null;

export function einrichten(beimSchliessen) {
  schliessen = beimSchliessen;
  blatt = document.querySelector('#blatt');
  blatt.addEventListener('click', (e) => {
    if (e.target === blatt || e.target.closest('[data-zu]')) return schliessen();
    if (e.target.closest('#blatt-nochmal')) {
      const id = offeneId;
      offeneId = null;
      return zeigen(id);
    }
    const knopf = e.target.closest('[data-variante]');
    if (knopf && geladen) {
      const v = knopf.dataset.variante;
      const bisher = holeStand().karten[offeneId]?.varianten[v] || 0;
      anzahlSetzen({ ...geladen.info, preis: geladen.preis }, v, bisher + (knopf.dataset.schritt === '-1' ? -1 : 1));
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && offeneId) schliessen();
  });
}

export async function zeigen(id) {
  if (!id) {
    if (!offeneId && blatt.hidden) return;
    offeneId = null;
    geladen = null;
    blatt.hidden = true;
    blatt.innerHTML = '';
    document.body.classList.remove('blatt-offen');
    if (vorherFokus?.isConnected) vorherFokus.focus({ preventScroll: true });
    vorherFokus = null;
    return;
  }
  if (id === offeneId) return;
  if (!offeneId) vorherFokus = document.activeElement;
  offeneId = id;
  geladen = null;
  blatt.hidden = false;
  document.body.classList.add('blatt-offen');
  const bekannt = holeStand().karten[id];
  blatt.innerHTML = huelle(`<h2>${esc(bekannt?.name || 'Lade Karte …')}</h2><p class="hinweis">Lade …</p>`);
  blatt.querySelector('.blatt-zu').focus({ preventScroll: true });
  let voll;
  let grund = '';
  try {
    voll = await api.karte(id);
  } catch (fehler) {
    voll = undefined;
    grund = fehlerText(fehler);
  }
  if (offeneId !== id) return;
  if (!voll) {
    // Ohne Verbindung lässt sich eine eigene Karte trotzdem ansehen und zählen – mit den gespeicherten Daten.
    if (bekannt && voll === undefined) {
      geladen = { info: { ...bekannt }, preis: bekannt.preis, voll: null, offline: grund };
      return zeichnen();
    }
    blatt.innerHTML = huelle(`<h2>${esc(bekannt?.name || 'Karte')}</h2><p class="hinweis">${voll === null ? 'Diese Karte gibt es in der Kartendatenbank nicht (mehr).' : esc(grund)}</p>
      ${voll === null ? '' : '<p class="mitte"><button class="knopf zweit" id="blatt-nochmal">Noch einmal versuchen</button></p>'}`);
    return;
  }
  const info = api.infoAusApi(voll);
  geladen = { info: { ...info, verfuegbar: info.verfuegbar || [] }, preis: preisAusApi(voll.pricing) || bekannt?.preis || null, voll };
  karteNachgeladen(voll); // hält gespeicherte Karten nebenbei aktuell
  if (offeneId === id) zeichnen();
}

const huelle = (inhalt) => `<div class="blatt-inhalt" role="dialog" aria-modal="true" aria-label="Karte">
  <button class="blatt-zu" data-zu aria-label="Schließen">×</button>${inhalt}</div>`;

export function aktualisieren() {
  if (offeneId && geladen) zeichnen();
}

function merkmalText(m) {
  const teile = [];
  if (m.zustand) teile.push(`Zustand ${ZUSTAENDE[m.zustand]} (${m.zustand})`);
  if (m.erwerb) teile.push(m.erwerb === 'gezogen' ? `gezogen${m.aus ? ' aus ' + m.aus : ''}` : m.erwerb);
  if (m.kaufpreis !== undefined) teile.push(`Kaufpreis ${euro(m.kaufpreis)}`);
  if (m.kaufdatum) teile.push(`am ${datumKurz(m.kaufdatum)}`);
  if (m.notiz) teile.push(m.notiz);
  return teile.join(' · ');
}

function zeichnen() {
  const { info, voll, offline } = geladen;
  const eigene = holeStand().karten[info.id];
  // Der Preis der eigenen Karte ist der frischeste (z. B. nach „Preise aktualisieren“ bei offenem Blatt).
  const preis = eigene?.preis || geladen.preis;
  const bild = api.bildUrl(info.bild, 'high');
  const offiziell = Math.max(0, Math.floor(Number(voll?.set?.cardCount?.official) || 0));
  const varianten = angeboteneVarianten(info.verfuegbar, eigene);
  const ausImport = preis?.quelle === 'import';
  const zeilen = ausImport
    ? [['Wert laut alter App', preis.trend]]
    : [
        ['Trend', preis?.trend],
        ['Ø 30 Tage', preis?.schnitt30],
        ['Ab', preis?.ab],
        ['Reverse Holo (Trend)', varianten.includes('reverse') ? preis?.trendFolie : null],
      ].filter(([, w]) => w);
  const merkmale = eigene?.merkmale || [];
  const inhaltAlt = blatt.querySelector('.blatt-inhalt');
  const alt = inhaltAlt?.scrollTop || 0;
  const fokus = document.activeElement?.closest?.('[data-variante]');
  const fokusWahl = fokus ? `[data-variante="${fokus.dataset.variante}"][data-schritt="${fokus.dataset.schritt}"]` : null;
  blatt.innerHTML = huelle(`
    ${bild
      ? `<div class="blatt-bild"><span>${esc(info.name)}</span><img src="${esc(bild)}" alt="${esc(info.name)}" onerror="this.remove()"></div>`
      : `<div class="blatt-bild ohne"><span>Kein Bild vorhanden</span></div>`}
    <h2>${esc(info.name)}</h2>
    <p class="klein"><a href="#/set/${encodeURIComponent(info.setId)}">${esc(info.setName || info.setId)}</a> · Nr. ${esc(info.nr)}${offiziell ? '/' + offiziell : ''}${info.selten ? ' · ' + esc(info.selten) : ''}</p>
    ${offline ? `<p class="hinweis links">${esc(offline)} Gezeigt werden die gespeicherten Daten.</p>` : ''}
    <h3>In deiner Sammlung</h3>
    <div class="varianten">${varianten
      .map((v) => {
        const n = eigene?.varianten[v] || 0;
        const p = stueckpreis(preis, v);
        return `<div class="variante"><span><b>${VARIANTEN_NAMEN[v]}</b><span class="klein">${p ? euro(p) + ' je Stück' : 'kein Preis'}</span></span>
          <span class="zaehler"><button data-variante="${v}" data-schritt="-1" aria-label="${VARIANTEN_NAMEN[v]} weniger"${n ? '' : ' disabled'}>−</button>
          <output aria-label="Anzahl ${VARIANTEN_NAMEN[v]}">${n}</output><button data-variante="${v}" data-schritt="1" aria-label="${VARIANTEN_NAMEN[v]} mehr"${n >= 999 ? ' disabled' : ''}>+</button></span></div>`;
      })
      .join('')}</div>
    ${eigene ? `<p class="blatt-summe">Wert deiner Exemplare: <b>${euro(kartenwert({ ...eigene, preis }))}</b></p>` : ''}
    ${merkmale.length ? `<h3>Angaben zu einzelnen Exemplaren</h3><ul class="merkmale">${merkmale.map((m) => `<li><b>${VARIANTEN_NAMEN[m.v]}</b> ${esc(merkmalText(m))}</li>`).join('')}</ul>` : ''}
    <h3>${ausImport ? 'Preis' : 'Preise bei Cardmarket'}</h3>
    ${zeilen.length
      ? `<dl class="preise">${zeilen.map(([n, w]) => `<div><dt>${n}</dt><dd>${euro(w)}</dd></div>`).join('')}</dl>
         <p class="klein">${ausImport
           ? 'Für diese Karte liegt bei Cardmarket noch kein Preis vor. Bis dahin gilt der Wert aus deiner alten App.'
           : `${preis.stand ? 'Stand ' + datumKurz(preis.stand) + ' · ' : ''}Preise gelten über alle Sprachen und Zustände hinweg.${preis.produkt ? ` <a href="https://www.cardmarket.com/de/Pokemon/Products?idProduct=${encodeURIComponent(preis.produkt)}" target="_blank" rel="noopener">Bei Cardmarket ansehen</a>` : ''}`}</p>`
      : '<p class="hinweis links">Für diese Karte liegt kein Preis vor.</p>'}
  `);
  blatt.querySelector('.blatt-inhalt').scrollTop = alt;
  const neuFokus = (fokusWahl && blatt.querySelector(fokusWahl + ':not([disabled])')) || (fokusWahl && blatt.querySelector('[data-variante]:not([disabled])'));
  if (neuFokus) neuFokus.focus({ preventScroll: true });
}
