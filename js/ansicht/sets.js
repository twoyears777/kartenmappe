// Set-Übersicht mit Fortschritt und die Ansicht eines einzelnen Sets.
import * as api from '../daten/api.js';
import { holeStand, schnellHinzu, einsWeniger } from '../zustand.js';
import { anzahl, fortschrittJeSet } from '../logik/sammlung.js';
import { esc, kachel, melden, datumKurz, kachelnAbgleichen, fehlerText } from './hilfen.js';

let wurzel = null;
let alleSets = null;
let filter = '';
let aktuellesSet = null;
let setFilter = 'alle';
let gezeichnet = null;
let anfrage = 0; // zählt Aufrufe, damit eine verspätete Antwort keine neuere Ansicht überschreibt

const balken = (habe, von) => {
  const prozent = von ? Math.min(100, Math.round((habe / von) * 100)) : 0;
  return `<span class="balken" role="img" aria-label="${prozent} Prozent"><span style="width:${prozent}%"></span></span>`;
};

// ---------- Übersicht ----------
export async function zeigen(el) {
  const meine = ++anfrage;
  wurzel = el;
  aktuellesSet = null;
  el.innerHTML = `<h1>Sets</h1>
    <div class="leiste"><input type="search" id="setfilter" placeholder="Set suchen" value="${esc(filter)}" autocomplete="off" aria-label="Set suchen"></div>
    <div id="setliste"><p class="hinweis">Lade Sets …</p></div>`;
  el.querySelector('#setfilter').addEventListener('input', (e) => {
    filter = e.target.value;
    aktualisieren();
  });
  try {
    alleSets = alleSets || (await api.sets());
  } catch (fehler) {
    const ziel = el.querySelector('#setliste');
    if (!ziel || meine !== anfrage) return;
    ziel.innerHTML = `<p class="hinweis">${esc(fehlerText(fehler))}</p><p class="mitte"><button class="knopf zweit" id="nochmal">Noch einmal versuchen</button></p>`;
    ziel.querySelector('#nochmal').addEventListener('click', () => zeigen(el));
    return;
  }
  if (meine !== anfrage || !el.querySelector('#setliste')) return; // inzwischen wurde eine andere Ansicht geöffnet
  aktualisieren();
}

function setZeile(s, habe) {
  const von = Math.max(0, Math.floor(Number(s.cardCount?.total) || 0));
  const bild = s.logo
    ? `<img src="${esc(s.logo)}.webp" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'setlogo-leer'}))">`
    : s.symbol ? `<img class="symbol" src="${esc(s.symbol)}.webp" alt="" loading="lazy" onerror="this.remove()">` : '<span class="setlogo-leer"></span>';
  return `<a class="setzeile" href="#/set/${encodeURIComponent(s.id)}">
    <span class="setlogo">${bild}</span>
    <span class="setinfo"><span class="setname">${esc(s.name)}</span>
      ${balken(habe, von)}
      <span class="klein">${habe} von ${von}${habe && von ? ` · ${Math.floor((habe / von) * 100)} %` : ''}</span></span>
  </a>`;
}

function uebersicht() {
  const el = wurzel.querySelector('#setliste');
  if (!el || !alleSets) return;
  const habe = fortschrittJeSet(holeStand());
  const q = filter.trim().toLowerCase();
  const passend = alleSets.filter((s) => !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  const meine = passend.filter((s) => habe[s.id]);
  const rest = passend.filter((s) => !habe[s.id]);
  el.innerHTML = passend.length
    ? `${meine.length ? `<h2>Angefangen</h2>${meine.map((s) => setZeile(s, habe[s.id])).join('')}<h2>Alle weiteren</h2>` : ''}
       ${rest.map((s) => setZeile(s, 0)).join('')}`
    : `<p class="hinweis">Kein Set passt zu „${esc(filter)}“.</p>`;
}

// ---------- Einzelnes Set ----------
export async function zeigenSet(el, id) {
  const meine = ++anfrage;
  wurzel = el;
  aktuellesSet = null;
  setFilter = 'alle';
  gezeichnet = null;
  el.innerHTML = '<p><a class="zurueck" href="#/sets">‹ Alle Sets</a></p><p class="hinweis">Lade Set …</p>';
  let daten;
  let grund = '';
  try {
    daten = await api.set(id);
  } catch (fehler) {
    daten = undefined;
    grund = fehlerText(fehler);
  }
  if (meine !== anfrage || !el.querySelector('.zurueck')) return; // inzwischen wurde etwas anderes geöffnet
  if (!daten) {
    el.innerHTML = `<p><a class="zurueck" href="#/sets">‹ Alle Sets</a></p><p class="hinweis">${daten === null ? 'Dieses Set gibt es nicht.' : esc(grund)}</p>${daten === null ? '' : '<p class="mitte"><button class="knopf zweit" id="nochmal">Noch einmal versuchen</button></p>'}`;
    el.querySelector('#nochmal')?.addEventListener('click', () => zeigenSet(el, id));
    return;
  }
  aktuellesSet = daten;
  el.innerHTML = `<p><a class="zurueck" href="#/sets">‹ Alle Sets</a></p>
    <section class="kopf setkopf">
      <h1>${esc(daten.name)}</h1>
      <p class="klein">${esc(daten.serie?.name || '')}${daten.releaseDate ? ' · erschienen ' + datumKurz(daten.releaseDate) : ''}</p>
      <div id="setstand"></div>
    </section>
    <div class="wahl" role="group" aria-label="Karten filtern">
      <button data-filter="alle">Alle</button><button data-filter="habe">Vorhanden</button><button data-filter="fehlt">Fehlt</button>
    </div>
    <div class="raster" id="setkarten"></div>`;
  el.querySelector('.wahl').addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]')?.dataset.filter;
    if (!f) return;
    setFilter = f;
    gezeichnet = null;
    aktualisieren();
  });
  el.querySelector('#setkarten').addEventListener('click', (e) => {
    const knopf = e.target.closest('[data-plus]');
    if (!knopf) return;
    const k = aktuellesSet.cards.find((c) => c.id === knopf.dataset.plus);
    if (!k) return;
    const eingetragen = schnellHinzu(k, { id: aktuellesSet.id, name: aktuellesSet.name });
    melden(`${k.name} hinzugefügt`, { text: 'Rückgängig', tun: () => einsWeniger(k.id, eingetragen) });
  });
  aktualisieren();
}

function einzelnesSet() {
  const karten = holeStand().karten;
  const alle = aktuellesSet.cards || [];
  const habe = alle.filter((c) => karten[c.id]).length;
  wurzel.querySelector('#setstand').innerHTML = `${balken(habe, alle.length)}
    <p class="kopf-zahlen">${habe} von ${alle.length} Karten${alle.length ? ` · ${Math.floor((habe / alle.length) * 100)} %` : ''}</p>`;
  for (const b of wurzel.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === setFilter));
  const raster = wurzel.querySelector('#setkarten');
  if (gezeichnet === 'alle' && setFilter === 'alle') return kachelnAbgleichen(raster, (id) => anzahl(karten[id]), true);
  gezeichnet = setFilter;
  const sichtbar = alle.filter((c) => setFilter === 'alle' || (setFilter === 'habe') === Boolean(karten[c.id]));
  wurzel.querySelector('#setkarten').innerHTML = sichtbar.length
    ? sichtbar
        .map((c) => kachel(c, { plus: true, anzahl: anzahl(karten[c.id]), fehlt: !karten[c.id], zeile: `Nr. ${esc(c.localId)}` }))
        .join('')
    : `<p class="hinweis">${setFilter === 'habe' ? 'Aus diesem Set hast du noch keine Karte.' : 'Dieses Set ist vollständig.'}</p>`;
}

export function aktualisieren() {
  if (!wurzel?.isConnected) return;
  if (aktuellesSet && wurzel.querySelector('#setkarten')) einzelnesSet();
  else uebersicht();
}
