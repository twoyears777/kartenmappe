// Set-Übersicht (nach Serien, mit Fortschritt und Wert) und die Ansicht eines einzelnen Sets.
import * as api from '../daten/api.js';
import { holeStand, schnellHinzu, hinzuMitVariante, einsWeniger } from '../zustand.js';
import { anzahl, fortschrittJeSet } from '../logik/sammlung.js';
import { nachSerien, istPocket, setAbzeichen } from '../logik/suche.js';
import { SET_KUERZEL } from '../daten/kuerzel.js';
import { wertJeSet } from '../logik/filter.js';
import { preisbasis } from '../daten/einstellungen.js';
import { esc, euro, kachel, melden, datumKurz, kachelnAbgleichen, fehlerText, plusBedienung } from './hilfen.js';

let wurzel = null;
let alleSets = null;
let filter = '';
let reihenfolge = 'neu'; // Sortierung der angefangenen Sets: 'neu' | 'fortschritt'
let aktuellesSet = null;
let setFilter = 'alle';
let gezeichnet = null;
let anfrage = 0; // zählt Aufrufe, damit eine verspätete Antwort keine neuere Ansicht überschreibt

const zahl = (x) => Math.max(0, Math.floor(Number(x) || 0));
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
  el.querySelector('#setliste').addEventListener('change', (e) => {
    if (e.target.id !== 'setreihenfolge') return;
    reihenfolge = e.target.value;
    aktualisieren();
  });
  try {
    alleSets = alleSets || (await api.sets()).filter((s) => !istPocket(s)); // Karten aus dem Handyspiel gibt es nicht gedruckt
    // Kürzel von Sets, die neuer sind als die Tabelle (ohne Logo stünde sonst die Kennung da): nachladen, dann neu zeichnen.
    api.kuerzelNachladen().then((neu) => {
      if (neu && wurzel?.querySelector('#setliste')) aktualisieren();
    }).catch(() => {});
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

function setZeile(s, habe, wert) {
  const von = zahl(s.cardCount?.total);
  const z = setAbzeichen(s, api.holeVerzeichnis()[s.id]?.kuerzel || SET_KUERZEL[s.id]);
  // Lädt das Bild nicht, tritt das Kürzel an seine Stelle (textContent: kein HTML aus den Daten).
  const ersatz = "this.replaceWith(Object.assign(document.createElement('span'),{className:'setkuerzel',textContent:this.dataset.ersatz}))";
  const bild = z.bild
    ? `<img${z.art === 'symbol' ? ' class="symbol"' : ''} src="${esc(z.bild)}.webp" alt="" loading="lazy" data-ersatz="${esc(z.text)}" onerror="${ersatz}">`
    : `<span class="setkuerzel">${esc(z.text)}</span>`;
  return `<a class="setzeile" href="#/set/${encodeURIComponent(s.id)}">
    <span class="setlogo">${bild}</span>
    <span class="setinfo"><span class="setname">${esc(s.name)}</span>
      ${balken(habe, von)}
      <span class="klein">${habe} von ${von}${habe && von ? ` · ${Math.floor((habe / von) * 100)} %` : ''}${habe ? ` · ${euro(wert || 0)}` : ''}</span></span>
  </a>`;
}

function uebersicht() {
  const el = wurzel.querySelector('#setliste');
  if (!el || !alleSets) return;
  const stand = holeStand();
  const habe = fortschrittJeSet(stand);
  const wert = wertJeSet(stand, preisbasis());
  const q = filter.trim().toLowerCase();
  const passend = alleSets.filter((s) => !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  const anteil = (s) => habe[s.id] / (zahl(s.cardCount?.total) || 1);
  const meine = passend.filter((s) => habe[s.id]);
  if (reihenfolge === 'fortschritt') meine.sort((a, b) => anteil(b) - anteil(a));
  const rest = passend.filter((s) => !habe[s.id]);
  if (!passend.length) return void (el.innerHTML = `<p class="hinweis">Kein Set passt zu „${esc(filter)}“.</p>`);
  el.innerHTML = `${meine.length ? `<div class="gruppenkopf"><h2>Angefangen</h2>${meine.length > 1 ? `<select id="setreihenfolge" aria-label="Reihenfolge der angefangenen Sets">
        <option value="neu"${reihenfolge === 'neu' ? ' selected' : ''}>Neueste zuerst</option>
        <option value="fortschritt"${reihenfolge === 'fortschritt' ? ' selected' : ''}>Fast vollständig zuerst</option></select>` : ''}</div>
      ${meine.map((s) => setZeile(s, habe[s.id], wert[s.id])).join('')}` : ''}
    ${nachSerien(rest).map((g) => `<h2>${esc(g.name)}</h2>${g.sets.map((s) => setZeile(s, 0, 0)).join('')}`).join('')}`;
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
    // Das Set-Verzeichnis (für englische Ersatzbilder) wird nicht abgewartet; kommt es später, wird neu gezeichnet.
    if (!Object.keys(api.holeVerzeichnis()).length) {
      api.setVerzeichnis().then(() => {
        if (meine !== anfrage || !aktuellesSet) return;
        gezeichnet = null;
        aktualisieren();
      }).catch(() => {});
    }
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
  const eintragen = (kartenId, variante) => {
    const k = aktuellesSet?.cards?.find((c) => c.id === kartenId);
    if (!k) return;
    const setInfo = { id: aktuellesSet.id, name: aktuellesSet.name };
    const eingetragen = variante ? hinzuMitVariante(k, setInfo, variante) : schnellHinzu(k, setInfo);
    melden(`${k.name} hinzugefügt`, { text: 'Rückgängig', tun: () => einsWeniger(k.id, eingetragen) });
  };
  plusBedienung(el.querySelector('#setkarten'), {
    beimTipp: (kartenId) => eintragen(kartenId),
    beiWahl: (kartenId, variante) => eintragen(kartenId, variante),
    variantenVon: (kartenId) => api.karte(kartenId).then((k) => (k ? api.infoAusApi(k).verfuegbar : null), () => api.tabellenVarianten(kartenId) || null),
  });
  aktualisieren();
}

function einzelnesSet() {
  const stand = holeStand();
  const karten = stand.karten;
  const alle = aktuellesSet.cards || [];
  const habe = alle.filter((c) => karten[c.id]).length;
  const wert = wertJeSet(stand, preisbasis())[aktuellesSet.id] || 0;
  wurzel.querySelector('#setstand').innerHTML = `${balken(habe, alle.length)}
    <p class="kopf-zahlen">${habe} von ${alle.length} Karten${alle.length ? ` · ${Math.floor((habe / alle.length) * 100)} %` : ''}${habe ? ` · Wert deiner Karten: <b>${euro(wert)}</b>` : ''}</p>`;
  for (const b of wurzel.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === setFilter));
  const raster = wurzel.querySelector('#setkarten');
  if (gezeichnet === 'alle' && setFilter === 'alle') return kachelnAbgleichen(raster, (id) => anzahl(karten[id]), true);
  gezeichnet = setFilter;
  const sichtbar = alle.filter((c) => setFilter === 'alle' || (setFilter === 'habe') === Boolean(karten[c.id]));
  raster.innerHTML = sichtbar.length
    ? sichtbar
        .map((c) => kachel({ ...c, setId: aktuellesSet.id }, { plus: true, anzahl: anzahl(karten[c.id]), fehlt: !karten[c.id], zeile: `Nr. ${esc(c.localId)}` }))
        .join('')
    : `<p class="hinweis">${setFilter === 'habe' ? 'Aus diesem Set hast du noch keine Karte.' : 'Dieses Set ist vollständig.'}</p>`;
}

export function aktualisieren() {
  if (!wurzel?.isConnected) return;
  if (aktuellesSet && wurzel.querySelector('#setkarten')) einzelnesSet();
  else uebersicht();
}
