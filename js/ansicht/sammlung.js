// Startseite: Wert, Verlauf und alle eigenen Karten.
import { holeStand, preiseAktualisieren, preiseLaufenGerade } from '../zustand.js';
import { anzahl, kennzahlen } from '../logik/sammlung.js';
import { gesamtwert, kartenwert, veraenderung, ohnePreis } from '../logik/preise.js';
import { esc, euro, kachel, melden, datumKurz } from './hilfen.js';

let wurzel = null;
let sortierung = merkeLesen() || 'neu';
let filter = '';
let gezeichnet = ''; // Reihenfolge der gezeigten Karten, um unnötiges Neuzeichnen zu vermeiden
const AUTO_ALTER = 20 * 60 * 60 * 1000; // Preise älter als 20 Stunden werden beim Öffnen von selbst erneuert

function merkeLesen() {
  try {
    return localStorage.getItem('kartenmappe_sortierung');
  } catch {
    return null;
  }
}

const SORTIERUNGEN = {
  neu: ['Neueste zuerst', (a, b) => b.seit - a.seit || a.id.localeCompare(b.id)],
  wert: ['Höchster Wert', (a, b) => kartenwert(b) - kartenwert(a) || a.name.localeCompare(b.name, 'de')],
  name: ['Name', (a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id)],
  set: ['Set und Nummer', (a, b) => a.setName.localeCompare(b.setName, 'de') || a.nr.localeCompare(b.nr, 'de', { numeric: true })],
};

export function zeigen(el) {
  wurzel = el;
  gezeichnet = '';
  const stand = holeStand();
  if (Object.keys(stand.karten).length === 0) {
    el.innerHTML = `<section class="leer">
      <h1>Deine Mappe ist noch leer</h1>
      <p>Such deine erste Karte oder blättere durch ein Set und tippe auf das Plus.</p>
      <p><a class="knopf" href="#/suche">Karte suchen</a> <a class="knopf zweit" href="#/sets">Sets ansehen</a></p>
      <p class="klein">Du hast schon eine Sammlung in einer anderen App? Unter <a href="#/mehr">Mehr</a> kannst du sie übernehmen.</p>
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
    try {
      localStorage.setItem('kartenmappe_sortierung', sortierung);
    } catch { /* nur Komfort */ }
    liste();
  });
  el.querySelector('#kopf').addEventListener('click', (e) => {
    if (e.target.closest('#aktualisieren')) aktualisierenStarten(true);
  });
  aktualisieren();
  // Preise von selbst erneuern, wenn sie alt sind (höchstens einmal je Öffnen der Ansicht).
  if (navigator.onLine !== false && Date.now() - (stand.preiseStand || 0) > AUTO_ALTER) aktualisierenStarten(false);
}

export function aktualisieren() {
  if (!wurzel?.isConnected) return;
  const leerAnsicht = !wurzel.querySelector('#kopf');
  const leer = Object.keys(holeStand().karten).length === 0;
  if (leerAnsicht !== leer) return zeigen(wurzel);
  if (leer) return;
  kopf();
  liste();
}

function kopf() {
  const stand = holeStand();
  const { stueck, verschiedene } = kennzahlen(stand);
  const aenderung = veraenderung(stand);
  const fehlend = ohnePreis(stand);
  const laeuft = preiseLaufenGerade();
  const el = wurzel.querySelector('#kopf');
  el.innerHTML = `<p class="kopf-titel">Wert deiner Sammlung</p>
    <p class="kopf-wert">${euro(gesamtwert(stand))}</p>
    ${aenderung && aenderung.differenz !== 0
      ? `<p class="kopf-aenderung ${aenderung.differenz > 0 ? 'plus' : 'minus'}">${aenderung.differenz > 0 ? '+' : '−'}${euro(Math.abs(aenderung.differenz))} seit ${datumKurz(aenderung.datum)}</p>`
      : ''}
    ${verlaufsBild(stand.verlauf)}
    <p class="kopf-zahlen">${stueck} ${stueck === 1 ? 'Karte' : 'Karten'} · ${verschiedene} verschiedene${fehlend ? ` · ${fehlend} ohne Preis` : ''}</p>
    <button class="knopf zweit" id="aktualisieren"${laeuft ? ' disabled' : ''}>${laeuft ? 'Lade Preise …' : 'Preise aktualisieren'}</button>
    <p class="klein">${stand.preiseStand ? `Preise zuletzt aktualisiert am ${datumKurz(stand.preiseStand)} · ` : ''}Quelle: Cardmarket-Trend</p>`;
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

// Der Preis steht vorn, damit er bei langen Set-Namen nie abgeschnitten wird.
const zeile = (k) => `<b>${k.preis ? euro(kartenwert(k)) : 'kein Preis'}</b> · ${esc(k.setName)}`;

function liste() {
  const stand = holeStand();
  const q = filter.trim().toLowerCase();
  const karten = Object.values(stand.karten)
    .filter((k) => !q || k.name.toLowerCase().includes(q) || k.setName.toLowerCase().includes(q) || k.nr.toLowerCase() === q)
    .sort(SORTIERUNGEN[sortierung]?.[1] || SORTIERUNGEN.neu[1]);
  const el = wurzel.querySelector('#liste');
  // Bilder gehören zur Reihenfolge: kommt ein Bild neu dazu, wird neu gezeichnet.
  const reihenfolge = karten.map((k) => k.id + (k.bild ? '+' : '-')).join('|') + '#' + q;
  if (reihenfolge === gezeichnet && karten.length) {
    // Gleiche Karten in gleicher Reihenfolge: nur Zahlen und Preise anpassen (kein Flackern der Bilder).
    const kacheln = el.querySelectorAll('.kachel');
    karten.forEach((k, i) => {
      const marke = kacheln[i]?.querySelector('.marke');
      const text = kacheln[i]?.querySelector('.kachel-zeile');
      if (marke) marke.textContent = anzahl(k) + '×';
      if (text) text.innerHTML = zeile(k);
    });
    return;
  }
  gezeichnet = reihenfolge;
  el.innerHTML = karten.length
    ? karten.map((k) => kachel(k, { anzahl: anzahl(k), zeile: zeile(k) })).join('')
    : `<p class="hinweis">Keine Karte passt zu „${esc(filter)}“.</p>`;
}

async function aktualisierenStarten(vonHand) {
  if (preiseLaufenGerade()) return;
  const lauf = preiseAktualisieren((n, von) => {
    const knopf = wurzel?.querySelector('#aktualisieren');
    if (knopf) knopf.textContent = `Lade Preise … ${n} von ${von}`;
  });
  if (wurzel?.isConnected && wurzel.querySelector('#kopf')) kopf();
  const { gesamt, fehler, abgebrochen } = await lauf;
  if (abgebrochen) {
    if (vonHand) melden('Kartendatenbank nicht erreichbar – Preise nicht aktualisiert');
  } else if (fehler) {
    melden(`${gesamt - fehler} von ${gesamt} Preisen aktualisiert`);
  } else if (vonHand) {
    melden('Preise sind aktuell');
  }
  aktualisieren();
}
