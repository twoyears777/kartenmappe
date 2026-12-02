// Kartensuche nach Name.
import * as api from '../daten/api.js';
import { holeStand, schnellHinzu } from '../zustand.js';
import { anzahl, setIdAusKartenId } from '../logik/sammlung.js';
import { esc, kachel, melden, entprellen, kachelnAbgleichen } from './hilfen.js';

let wurzel = null;
let begriff = '';
let treffer = null; // null = noch nicht gesucht
let namen = {};
let laufend = 0;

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
  wurzel.querySelector('#treffer').innerHTML = '<p class="hinweis">Suche …</p>';
  try {
    const liste = await api.suche(text);
    if (nr !== laufend) return;
    // Karten mit Bild zuerst, sonst wie geliefert.
    treffer = [...liste].sort((a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0));
  } catch {
    if (nr !== laufend) return;
    treffer = 'fehler';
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
    el.innerHTML = '<p class="hinweis">Die Kartendatenbank ist gerade nicht erreichbar. Prüfe deine Verbindung und versuch es noch einmal.</p>';
  } else if (treffer.length === 0) {
    el.innerHTML = `<p class="hinweis">Keine Karte mit „${esc(begriff)}“ gefunden.</p>`;
  } else {
    const karten = holeStand().karten;
    el.innerHTML = `<p class="klein">${treffer.length}${treffer.length >= 120 ? '+' : ''} Treffer</p><div class="raster">${treffer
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
  const k = treffer.find((t) => t.id === knopf.dataset.plus);
  if (!k) return;
  const setId = setIdAusKartenId(k.id);
  schnellHinzu(k, { id: setId, name: namen[setId] || '' });
  melden(`${k.name} hinzugefügt`);
}
