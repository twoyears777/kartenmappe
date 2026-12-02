// Startseite: Wert, Verlauf und alle eigenen Karten – filterbar, als Raster oder Liste.
import * as api from '../daten/api.js';
import { holeStand, preiseAktualisieren, preiseLaufenGerade } from '../zustand.js';
import { anzahl, kennzahlen, VARIANTEN, VARIANTEN_NAMEN } from '../logik/sammlung.js';
import { gesamtwert, kartenwert, veraenderung, ohnePreis, verlaufsWert, BASEN } from '../logik/preise.js';
import { preisbasis } from '../daten/einstellungen.js';
import { filtern, filterAuswahl, auswertung } from '../logik/filter.js';
import { esc, euro, kachel, listenzeile, melden, datumKurz, preisStandHtml } from './hilfen.js';

const merk = (schluessel, wert) => {
  try {
    if (wert === undefined) return localStorage.getItem(schluessel);
    localStorage.setItem(schluessel, wert);
  } catch { /* nur Komfort */ }
  return null;
};

let wurzel = null;
let sortierung = merk('kartenmappe_sortierung') || 'neu';
let darstellung = merk('kartenmappe_darstellung') === 'liste' ? 'liste' : 'raster';
const filter = { text: '', setId: '', selten: '', nur: '' };
const BLOCK = 120; // so viele Karten werden auf einmal gezeichnet (durch 2, 3, 4 und 5 teilbar: volle Reihen)
let beobachter = null; // meldet, wenn das Ende der gezeichneten Karten in Sicht kommt
let gezeichnet = ''; // Reihenfolge der gezeigten Karten, um unnötiges Neuzeichnen zu vermeiden
const AUTO_ALTER = 20 * 60 * 60 * 1000; // Preise älter als 20 Stunden werden beim Öffnen von selbst erneuert

const SORTIERUNGEN = {
  neu: ['Neueste zuerst', (a, b) => b.seit - a.seit || a.id.localeCompare(b.id)],
  wert: ['Höchster Wert', (a, b) => kartenwert(b, preisbasis()) - kartenwert(a, preisbasis()) || a.name.localeCompare(b.name, 'de')],
  name: ['Name', (a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id)],
  set: ['Set und Nummer', (a, b) => a.setName.localeCompare(b.setName, 'de') || a.nr.localeCompare(b.nr, 'de', { numeric: true })],
  anzahl: ['Meiste Exemplare', (a, b) => anzahl(b) - anzahl(a) || a.name.localeCompare(b.name, 'de')],
};
const NUR = { '': 'Alle Karten', mehrfach: 'Mehrfach', ohnePreis: 'Ohne Preis', mitAngaben: 'Mit Angaben' };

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
      <input type="search" id="filter" placeholder="Filtern" value="${esc(filter.text)}" autocomplete="off" aria-label="In der Sammlung filtern">
      <button class="ansichtknopf" id="darstellung" aria-label="Zwischen Raster und Liste wechseln"></button>
    </div>
    <div class="leiste filterleiste" id="filterleiste"></div>
    <p class="klein" id="auswahl"></p>
    <div id="liste"></div>`;
  el.querySelector('#filter').addEventListener('input', (e) => {
    filter.text = e.target.value;
    liste();
  });
  el.querySelector('#filterleiste').addEventListener('change', (e) => {
    const feld = e.target.dataset.filter;
    if (feld === 'sortierung') {
      sortierung = e.target.value;
      merk('kartenmappe_sortierung', sortierung);
    } else if (feld) filter[feld] = e.target.value;
    liste();
  });
  el.querySelector('#darstellung').addEventListener('click', () => {
    darstellung = darstellung === 'raster' ? 'liste' : 'raster';
    merk('kartenmappe_darstellung', darstellung);
    gezeichnet = '';
    liste();
  });
  el.querySelector('#auswahl').addEventListener('click', (e) => {
    if (!e.target.closest('#filter-zurueck')) return;
    Object.assign(filter, { text: '', setId: '', selten: '', nur: '' });
    el.querySelector('#filter').value = '';
    document.activeElement?.blur?.(); // ein noch fokussiertes Auswahlfeld soll den Neuaufbau nicht verhindern
    delete el.querySelector('#filterleiste').dataset.kennung;
    liste();
  });
  el.querySelector('#kopf').addEventListener('click', (e) => {
    if (e.target.closest('#aktualisieren')) aktualisierenStarten(true);
  });
  aktualisieren();
  // Set-Verzeichnis für Ersatzbilder (Karten ohne deutsches Bild); danach einmal neu zeichnen.
  if (!Object.keys(api.holeVerzeichnis()).length) {
    api.setVerzeichnis().then(() => {
      gezeichnet = '';
      if (wurzel?.querySelector('#liste')) liste();
    }).catch(() => {});
  }
  // Preise von selbst erneuern, wenn sie alt sind (höchstens einmal je Öffnen der Ansicht).
  if (navigator.onLine !== false && Date.now() - (stand.preiseStand || 0) > AUTO_ALTER) aktualisierenStarten(false);
}

export function aktualisieren() {
  if (!wurzel?.isConnected || wurzel.dataset.ansicht !== 'sammlung') return; // eine andere Ansicht ist offen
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
  const basis = preisbasis();
  const aenderung = veraenderung(stand, basis);
  const fehlend = ohnePreis(stand);
  const laeuft = preiseLaufenGerade();
  const el = wurzel.querySelector('#kopf');
  el.innerHTML = `<h1 class="kopf-titel">Wert deiner Sammlung</h1>
    <p class="kopf-wert">${euro(gesamtwert(stand, basis))}</p>
    ${aenderung && aenderung.differenz !== 0
      ? `<p class="kopf-aenderung ${aenderung.differenz > 0 ? 'steigt' : 'faellt'}">${aenderung.differenz > 0 ? '+' : '−'}${euro(Math.abs(aenderung.differenz))} seit ${datumKurz(aenderung.datum)}</p>`
      : ''}
    ${verlaufsBild(stand.verlauf, basis)}
    <p class="kopf-zahlen">${stueck} ${stueck === 1 ? 'Karte' : 'Karten'} · ${verschiedene} verschiedene${fehlend ? ` · ${fehlend} ohne Preis` : ''}</p>
    <button class="knopf zweit" id="aktualisieren"${laeuft ? ' disabled' : ''}>${laeuft ? 'Lade Preise …' : 'Preise aktualisieren'}</button>
    ${preisStandHtml(stand.preiseStand)}
    <p class="klein">Quelle: ${esc(BASEN[basis])} bei Cardmarket · <a href="#/wert">Wertentwicklung ansehen</a></p>`;
}

function verlaufsBild(verlauf, basis) {
  const punkte = verlauf.filter((p) => verlaufsWert(p, basis) !== null).slice(-90).map((p) => ({ datum: p.datum, wert: verlaufsWert(p, basis) }));
  if (punkte.length < 2) return '';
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
  return `<a href="#/wert" class="verlauf-link" aria-label="Wertverlauf seit ${datumKurz(punkte[0].datum)} – Wertentwicklung ansehen"><svg class="verlauf" viewBox="0 0 ${B} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${linie} L${B} ${H} L0 ${H} Z" class="verlauf-flaeche"/><path d="${linie}" class="verlauf-linie"/></svg></a>`;
}

// Der Preis steht vorn, damit er bei langen Set-Namen nie abgeschnitten wird.
const zeile = (k) => `<b>${k.preis ? euro(kartenwert(k, preisbasis())) : 'kein Preis'}</b> · ${esc(k.setName)}`;
const varianten = (k) => VARIANTEN.filter((v) => k.varianten[v]).map((v) => `${k.varianten[v]}× ${VARIANTEN_NAMEN[v]}`).join(', ');

// Die Auswahlfelder zeigen nur, was in der Sammlung vorkommt; gewählte Werte bleiben erhalten.
function filterleiste(alle) {
  const el = wurzel.querySelector('#filterleiste');
  const auswahl = filterAuswahl(alle);
  if (filter.setId && !auswahl.sets.some((s) => s.id === filter.setId)) filter.setId = '';
  if (filter.selten && !auswahl.selten.some((s) => s.name === filter.selten)) filter.selten = '';
  const kennung = JSON.stringify([auswahl, filter.setId, filter.selten, filter.nur, sortierung]);
  if (el.dataset.kennung === kennung) return;
  // Nicht neu aufbauen, während eines der Auswahlfelder gerade offen ist (würde es schließen).
  if (el.contains(document.activeElement) && el.dataset.kennung) return;
  el.dataset.kennung = kennung;
  const wahl = (feld, text, optionen, aktuell) => `<select data-filter="${feld}" aria-label="${text}">${optionen
    .map(([wert, name]) => `<option value="${esc(wert)}"${wert === aktuell ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`;
  el.innerHTML = wahl('setId', 'Set', [['', 'Alle Sets'], ...auswahl.sets.map((s) => [s.id, `${s.name} (${s.zahl})`])], filter.setId)
    + wahl('selten', 'Seltenheit', [['', 'Jede Seltenheit'], ...auswahl.selten.map((s) => [s.name, `${s.name} (${s.zahl})`])], filter.selten)
    + wahl('nur', 'Auswahl', Object.entries(NUR), filter.nur)
    + wahl('sortierung', 'Sortierung', Object.entries(SORTIERUNGEN).map(([k, [name]]) => [k, name]), sortierung);
}

function liste() {
  const stand = holeStand();
  const alle = Object.values(stand.karten);
  filterleiste(alle);
  const karten = filtern(alle, filter).sort(SORTIERUNGEN[sortierung]?.[1] || SORTIERUNGEN.neu[1]);
  const gefiltert = karten.length !== alle.length;
  const a = auswertung(karten, preisbasis());
  wurzel.querySelector('#auswahl').innerHTML = gefiltert
    ? `Auswahl: ${a.stueck} ${a.stueck === 1 ? 'Karte' : 'Karten'} (${a.verschiedene} verschiedene) · ${euro(a.wert)}${a.doppelte ? ` · ${a.doppelte} doppelt` : ''} · <button class="textknopf" id="filter-zurueck">Filter zurücksetzen</button>`
    : (a.doppelte ? `${a.doppelte} Exemplare hast du doppelt.` : '');
  const knopf = wurzel.querySelector('#darstellung');
  knopf.textContent = darstellung === 'raster' ? 'Liste' : 'Raster';
  const el = wurzel.querySelector('#liste');
  el.className = darstellung === 'raster' ? 'raster' : 'zeilen';
  // Bilder gehören zur Reihenfolge: kommt ein Bild neu dazu, wird neu gezeichnet.
  const reihenfolge = darstellung + '#' + karten.map((k) => k.id + (k.bild ? '+' : '-')).join('|');
  if (reihenfolge === gezeichnet && karten.length) {
    // Gleiche Karten in gleicher Reihenfolge: nur Zahlen und Preise anpassen (kein Flackern der Bilder).
    const elemente = el.querySelectorAll(':scope > [data-id]');
    karten.forEach((k, i) => {
      const e = elemente[i];
      if (!e) return; // noch nicht gezeichnet (großer Bestand): bekommt beim Zeichnen die aktuellen Werte
      if (darstellung === 'raster') {
        const marke = e.querySelector('.marke');
        if (marke) marke.textContent = anzahl(k) + '×';
        const text = e.querySelector('.kachel-zeile');
        if (text) text.innerHTML = zeile(k);
      } else {
        e.querySelector('.kachel-zeile').innerHTML = `${esc(k.setName)} · Nr. ${esc(k.nr)} · ${varianten(k)}`;
        e.querySelector('.zeile-rechts').innerHTML = `<b>${k.preis ? euro(kartenwert(k, preisbasis())) : '–'}</b><span class="klein">${anzahl(k)}×</span>`;
      }
    });
    return;
  }
  const erstmals = gezeichnet === ''; // Ansicht frisch geöffnet: oben beginnen
  gezeichnet = reihenfolge;
  beobachter?.disconnect();
  beobachter = null;
  if (!karten.length) {
    el.innerHTML = '<p class="hinweis">Keine Karte passt zu dieser Auswahl.</p>';
    return;
  }
  // Große Sammlungen: erst ein Block, weitere, sobald man in ihre Nähe scrollt (alle auf einmal kostet bei
  // 3000 Karten mehrere Sekunden). Die Liste bleibt dieselbe, nur das Zeichnen ist verteilt.
  // Beim Zeichnen wird jede Karte frisch nachgeschlagen: Ein Abgleich kann den Stand inzwischen ersetzt haben.
  const elemente = (von) => karten.slice(von, von + BLOCK).map((alt) => {
    const k = holeStand().karten[alt.id] || alt;
    return darstellung === 'raster'
      ? kachel(k, { anzahl: anzahl(k), zeile: zeile(k) })
      : listenzeile(k, { anzahl: anzahl(k), zeile: `${esc(k.setName)} · Nr. ${esc(k.nr)} · ${varianten(k)}`, rechts: `<b>${k.preis ? euro(kartenwert(k, preisbasis())) : '–'}</b>` });
  }).join('');
  // Neu aufgebaut wird auch, wenn sich nur die Reihenfolge ändert (neue Preise, +/−). Wer weit unten war,
  // soll dort bleiben: so viele Blöcke zeichnen, dass die alte Stelle wieder erreicht ist.
  const altY = erstmals ? 0 : window.scrollY;
  el.innerHTML = '';
  let gezeigt = 0;
  const eigener = 'IntersectionObserver' in window
    ? new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && weiter(), { rootMargin: '1200px 0px' })
    : null;
  beobachter = eigener;
  function weiter() {
    if (gezeichnet !== reihenfolge || !el.isConnected) return eigener?.disconnect();
    el.querySelector(':scope > .weitere')?.remove();
    el.insertAdjacentHTML('beforeend', elemente(gezeigt));
    gezeigt = Math.min(karten.length, gezeigt + BLOCK);
    if (gezeigt >= karten.length) return eigener?.disconnect();
    el.insertAdjacentHTML('beforeend', `<p class="weitere klein mitte">${karten.length - gezeigt} weitere Karten …</p>`);
    eigener?.observe(el.querySelector(':scope > .weitere'));
  }
  weiter();
  if (!eigener) while (gezeigt < karten.length) weiter(); // sehr alter Browser: alles auf einmal
  while (gezeigt < karten.length && el.getBoundingClientRect().bottom + window.scrollY < altY + window.innerHeight) weiter();
  if (altY && window.scrollY !== altY) window.scrollTo(0, altY);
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
