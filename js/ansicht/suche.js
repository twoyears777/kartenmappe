// Kartensuche nach Name.
import * as api from '../daten/api.js';
import { holeStand, schnellHinzu, einsWeniger } from '../zustand.js';
import { anzahl, setIdAusKartenId } from '../logik/sammlung.js';
import { esc, kachel, melden, entprellen, kachelnAbgleichen, fehlerText } from './hilfen.js';

let wurzel = null;
let begriff = '';
let treffer = null; // null = noch nicht gesucht
let namen = {};
let laufend = 0;
let fehlerGrund = '';

export function zeigen(el) {
  wurzel = el;
  el.innerHTML = `<h1>Karte suchen</h1>
    <div class="leiste"><input type="search" id="suchfeld" placeholder="Name, z. B. Glurak" value="${esc(begriff)}" autocomplete="off" autocapitalize="off" aria-label="Kartenname"></div>
    <div id="treffer"></div>`;
  const feld = el.querySelector('#suchfeld');
  feld.addEventListener('input', entprellen(() => suchen(feld.value), 300));
  el.querySelector('#treffer').addEventListener('click', plusKlick);
  gezeichnet = null;
  api.setNamen().then((n) => {
    namen = n;
    gezeichnet = null;
    aktualisieren();
  }).catch(() => {});
  aktualisieren();
  if (!begriff) feld.focus();
}

async function suchen(text) {
  begriff = text;
  const nr = ++laufend;
  if (text.trim().length < 2) {
    treffer = null;
    return aktualisieren();
  }
  const ziel = wurzel?.querySelector('#treffer');
  if (!ziel) return; // die Suche wurde inzwischen verlassen
  ziel.innerHTML = '<p class="hinweis">Suche …</p>';
  try {
    const liste = await api.suche(text);
    if (nr !== laufend) return;
    // Karten mit Bild zuerst, sonst wie geliefert.
    treffer = [...liste].sort((a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0));
  } catch (fehler) {
    if (nr !== laufend) return;
    treffer = 'fehler';
    fehlerGrund = fehlerText(fehler);
  }
  aktualisieren();
}

let gezeichnet = null;

// Bei Änderungen an der Sammlung nur die Marken anpassen, sonst neu zeichnen.
export function aktualisieren() {
  const el = wurzel?.querySelector('#treffer');
  if (!el) return;
  if (gezeichnet === treffer && Array.isArray(treffer) && el.querySelector('.raster')) {
    const karten = holeStand().karten;
    return kachelnAbgleichen(el, (id) => anzahl(karten[id]));
  }
  zeichnen(el);
  gezeichnet = treffer;
}

function zeichnen(el) {
  if (treffer === null) {
    el.innerHTML = '<p class="hinweis">Tippe mindestens zwei Buchstaben. Gesucht wird im deutschen Kartennamen.</p>';
  } else if (treffer === 'fehler') {
    el.innerHTML = `<p class="hinweis">${esc(fehlerGrund)}</p><p class="mitte"><button class="knopf zweit" id="nochmal">Noch einmal versuchen</button></p>`;
    el.querySelector('#nochmal').addEventListener('click', () => suchen(begriff));
  } else if (treffer.length === 0) {
    el.innerHTML = `<p class="hinweis">Keine Karte mit „${esc(begriff)}“ gefunden.</p>`;
  } else {
    const karten = holeStand().karten;
    el.innerHTML = `<p class="klein">${treffer.length >= api.SUCH_GRENZE ? `Die ersten ${api.SUCH_GRENZE} Treffer – tippe mehr Buchstaben, um einzugrenzen` : `${treffer.length} Treffer`}</p><div class="raster">${treffer
      .map((k) => kachel(k, {
        plus: true,
        anzahl: anzahl(karten[k.id]),
        zeile: `${esc(namen[setIdAusKartenId(k.id)] || '')} · ${esc(k.localId)}`,
      }))
      .join('')}</div>`;
  }
}

function plusKlick(e) {
  const knopf = e.target.closest('[data-plus]');
  if (!knopf) return;
  const k = Array.isArray(treffer) && treffer.find((t) => t.id === knopf.dataset.plus);
  if (!k) return;
  const setId = setIdAusKartenId(k.id);
  const eingetragen = schnellHinzu(k, { id: setId, name: namen[setId] || '' });
  melden(`${k.name} hinzugefügt`, { text: 'Rückgängig', tun: () => einsWeniger(k.id, eingetragen) });
}
