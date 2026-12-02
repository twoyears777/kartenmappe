// Startseite: Wert, Verlauf und alle eigenen Karten.
import { holeStand, preiseAktualisieren } from '../zustand.js';
import { anzahl, kennzahlen } from '../logik/sammlung.js';
import { gesamtwert, kartenwert, veraenderung, ohnePreis } from '../logik/preise.js';
import { esc, euro, kachel, melden, datumKurz } from './hilfen.js';

let wurzel = null;
let sortierung = localStorage.getItem('kartenmappe_sortierung') || 'neu';
let filter = '';
let laeuft = false;

const SORTIERUNGEN = {
  neu: ['Neueste zuerst', (a, b) => b.seit - a.seit],
  wert: ['Höchster Wert', (a, b) => kartenwert(b) - kartenwert(a)],
  name: ['Name', (a, b) => a.name.localeCompare(b.name, 'de')],
  set: ['Set und Nummer', (a, b) => a.setName.localeCompare(b.setName, 'de') || a.nr.localeCompare(b.nr, 'de', { numeric: true })],
};

export function zeigen(el) {
  wurzel = el;
  const stand = holeStand();
  if (Object.keys(stand.karten).length === 0) {
    el.innerHTML = `<section class="leer">
      <h1>Deine Mappe ist noch leer</h1>
      <p>Such deine erste Karte oder blättere durch ein Set und tippe auf das Plus.</p>
      <p><a class="knopf" href="#/suche">Karte suchen</a> <a class="knopf zweit" href="#/sets">Sets ansehen</a></p>
    </section>`;
    return;
  }
  el.innerHTML = `<section class="kopf" id="kopf"></section>
    <div class="leiste">
      <input type="search" id="filter" placeholder="Filtern" value="${esc(filter)}" autocomplete="off" aria-label="In der Sammlung filtern">
      <select id="sortierung" aria-label="Sortierung">${Object.entries(SORTIERUNGEN)
        .map(([k, [name]]) => `<option value="${k}"${k === sortierung ? ' selected' : ''}>${name}</option>`)
        .join('')}</select>
    </div>
    <div class="raster" id="liste"></div>`;
  el.querySelector('#filter').addEventListener('input', (e) => {
    filter = e.target.value;
    liste();
  });
  el.querySelector('#sortierung').addEventListener('change', (e) => {
    sortierung = e.target.value;
    localStorage.setItem('kartenmappe_sortierung', sortierung);
    liste();
  });
  el.querySelector('#kopf').addEventListener('click', (e) => {
    if (e.target.closest('#aktualisieren')) aktualisierenStarten();
  });
  aktualisieren();
}

export function aktualisieren() {
  if (!wurzel?.isConnected) return;
  const leerAnsicht = !wurzel.querySelector('#kopf');
  if (leerAnsicht || Object.keys(holeStand().karten).length === 0) return zeigen(wurzel);
  kopf();
  liste();
}

function kopf(fortschritt) {
  const stand = holeStand();
  const { stueck, verschiedene } = kennzahlen(stand);
  const aenderung = veraenderung(stand);
  const fehlend = ohnePreis(stand);
  const el = wurzel.querySelector('#kopf');
  el.innerHTML = `<p class="kopf-titel">Wert deiner Sammlung</p>
    <p class="kopf-wert">${euro(gesamtwert(stand))}</p>
    ${aenderung && aenderung.differenz !== 0
      ? `<p class="kopf-aenderung ${aenderung.differenz > 0 ? 'plus' : 'minus'}">${aenderung.differenz > 0 ? '+' : '−'}${euro(Math.abs(aenderung.differenz))} seit ${datumKurz(aenderung.datum)}</p>`
      : ''}
    ${verlaufsBild(stand.verlauf)}
    <p class="kopf-zahlen">${stueck} ${stueck === 1 ? 'Karte' : 'Karten'} · ${verschiedene} verschiedene${fehlend ? ` · ${fehlend} ohne Preis` : ''}</p>
    <button class="knopf zweit" id="aktualisieren"${laeuft ? ' disabled' : ''}>${fortschritt || 'Preise aktualisieren'}</button>
    ${stand.preiseStand ? `<p class="klein">Preise zuletzt aktualisiert am ${datumKurz(stand.preiseStand)} · Quelle: Cardmarket-Trend</p>` : '<p class="klein">Quelle: Cardmarket-Trend</p>'}`;
}

function verlaufsBild(verlauf) {
  if (verlauf.length < 2) return '';
  const punkte = verlauf.slice(-90);
  const werte = punkte.map((p) => p.wert);
  const min = Math.min(...werte);
  const max = Math.max(...werte);
  const spanne = max - min || 1;
  const B = 320;
  const H = 56;
  const koord = punkte.map((p, i) => [
    (i / (punkte.length - 1)) * B,
    H - 4 - ((p.wert - min) / spanne) * (H - 8),
  ]);
  const linie = koord.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return `<svg class="verlauf" viewBox="0 0 ${B} ${H}" preserveAspectRatio="none" role="img" aria-label="Wertverlauf seit ${datumKurz(punkte[0].datum)}">
    <path d="${linie} L${B} ${H} L0 ${H} Z" class="verlauf-flaeche"/><path d="${linie}" class="verlauf-linie"/></svg>`;
}

function liste() {
  const stand = holeStand();
  const q = filter.trim().toLowerCase();
  const karten = Object.values(stand.karten)
    .filter((k) => !q || k.name.toLowerCase().includes(q) || k.setName.toLowerCase().includes(q))
    .sort(SORTIERUNGEN[sortierung]?.[1] || SORTIERUNGEN.neu[1]);
  const el = wurzel.querySelector('#liste');
  el.innerHTML = karten.length
    ? karten
        .map((k) => kachel(k, { anzahl: anzahl(k), zeile: `${esc(k.setName)} · <b>${k.preis ? euro(kartenwert(k)) : 'kein Preis'}</b>` }))
        .join('')
    : `<p class="hinweis">Keine Karte passt zu „${esc(filter)}“.</p>`;
}

async function aktualisierenStarten() {
  if (laeuft) return;
  laeuft = true;
  kopf('Lade Preise …');
  try {
    const { gesamt, fehler } = await preiseAktualisieren((n, von) => {
      const knopf = wurzel.querySelector('#aktualisieren');
      if (knopf) knopf.textContent = `Lade Preise … ${n} von ${von}`;
    });
    melden(fehler ? `${gesamt - fehler} von ${gesamt} Preisen aktualisiert` : 'Preise sind aktuell');
  } catch {
    melden('Preise konnten nicht geladen werden');
  }
  laeuft = false;
  aktualisieren();
}
