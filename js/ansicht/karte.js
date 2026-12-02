// Kartenblatt: Detailansicht einer Karte mit Preis und Anzahl je Variante.
import * as api from '../daten/api.js';
import { holeStand, anzahlSetzen, karteNachgeladen } from '../zustand.js';
import { VARIANTEN_NAMEN } from '../logik/sammlung.js';
import { preisAusApi, stueckpreis, kartenwert } from '../logik/preise.js';
import { esc, euro, datumKurz } from './hilfen.js';

let blatt = null;
let offeneId = null;
let geladen = null; // {info, preis, voll}
let schliessen = () => {};

export function einrichten(beimSchliessen) {
  schliessen = beimSchliessen;
  blatt = document.querySelector('#blatt');
  blatt.addEventListener('click', (e) => {
    if (e.target === blatt || e.target.closest('[data-zu]')) return schliessen();
    const knopf = e.target.closest('[data-variante]');
    if (knopf && geladen) {
      const v = knopf.dataset.variante;
      const bisher = holeStand().karten[offeneId]?.varianten[v] || 0;
      anzahlSetzen({ ...geladen.info, preis: geladen.preis }, v, bisher + Number(knopf.dataset.schritt));
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && offeneId) schliessen();
  });
}

export async function zeigen(id) {
  if (!id) {
    offeneId = null;
    geladen = null;
    blatt.hidden = true;
    document.body.classList.remove('blatt-offen');
    return;
  }
  if (id === offeneId) return;
  offeneId = id;
  geladen = null;
  blatt.hidden = false;
  document.body.classList.add('blatt-offen');
  const bekannt = holeStand().karten[id];
  blatt.innerHTML = huelle(`<h2>${esc(bekannt?.name || 'Lade Karte …')}</h2>`);
  let voll;
  try {
    voll = await api.karte(id);
  } catch {
    voll = undefined;
  }
  if (offeneId !== id) return;
  if (!voll) {
    blatt.innerHTML = huelle(`<h2>${esc(bekannt?.name || 'Karte')}</h2><p class="hinweis">${voll === null ? 'Diese Karte gibt es nicht.' : 'Die Karte konnte nicht geladen werden. Prüfe deine Verbindung.'}</p>`);
    return;
  }
  geladen = { info: api.infoAusApi(voll), preis: preisAusApi(voll.pricing), voll };
  karteNachgeladen(voll); // hält gespeicherte Karten nebenbei aktuell
  zeichnen();
}

const huelle = (inhalt) => `<div class="blatt-inhalt" role="dialog" aria-modal="true">
  <button class="blatt-zu" data-zu aria-label="Schließen">×</button>${inhalt}</div>`;

export function aktualisieren() {
  if (offeneId && geladen) zeichnen();
}

function zeichnen() {
  const { info, preis, voll } = geladen;
  const eigene = holeStand().karten[info.id];
  const bild = api.bildUrl(info.bild, 'high');
  const offiziell = voll.set?.cardCount?.official;
  const zeilen = [
    ['Trend', preis?.trend],
    ['Ø 30 Tage', preis?.schnitt30],
    ['Ab', preis?.ab],
    ['Reverse Holo (Trend)', info.verfuegbar.includes('reverse') ? preis?.trendFolie : null],
  ].filter(([, w]) => w);
  const alt = blatt.querySelector('.blatt-inhalt')?.scrollTop || 0;
  blatt.innerHTML = huelle(`
    ${bild ? `<img class="blatt-bild" src="${esc(bild)}" alt="${esc(info.name)}">` : '<div class="blatt-bild ohne">Kein Bild vorhanden</div>'}
    <h2>${esc(info.name)}</h2>
    <p class="klein"><a href="#/set/${encodeURIComponent(info.setId)}">${esc(info.setName)}</a> · Nr. ${esc(info.nr)}${offiziell ? '/' + offiziell : ''}${info.selten ? ' · ' + esc(info.selten) : ''}</p>
    <h3>In deiner Sammlung</h3>
    <div class="varianten">${info.verfuegbar
      .map((v) => {
        const n = eigene?.varianten[v] || 0;
        const p = stueckpreis(preis, v);
        return `<div class="variante"><span><b>${VARIANTEN_NAMEN[v]}</b><span class="klein">${p ? euro(p) + ' je Stück' : 'kein Preis'}</span></span>
          <span class="zaehler"><button data-variante="${v}" data-schritt="-1" aria-label="${VARIANTEN_NAMEN[v]} weniger"${n ? '' : ' disabled'}>−</button>
          <output>${n}</output><button data-variante="${v}" data-schritt="1" aria-label="${VARIANTEN_NAMEN[v]} mehr">+</button></span></div>`;
      })
      .join('')}</div>
    ${eigene ? `<p class="blatt-summe">Wert deiner Exemplare: <b>${euro(kartenwert({ ...eigene, preis }))}</b></p>` : ''}
    <h3>Preise bei Cardmarket</h3>
    ${zeilen.length
      ? `<dl class="preise">${zeilen.map(([n, w]) => `<div><dt>${n}</dt><dd>${euro(w)}</dd></div>`).join('')}</dl>
         <p class="klein">Stand ${datumKurz(preis.stand)} · Preise gelten über alle Sprachen und Zustände hinweg.${preis.produkt ? ` <a href="https://www.cardmarket.com/de/Pokemon/Products?idProduct=${preis.produkt}" target="_blank" rel="noopener">Bei Cardmarket ansehen</a>` : ''}</p>`
      : '<p class="hinweis">Für diese Karte liegt kein Preis vor.</p>'}
  `);
  blatt.querySelector('.blatt-inhalt').scrollTop = alt;
}
