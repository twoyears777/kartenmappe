// Kartensuche: nach Name, zusätzlich eingrenzbar durch Nummer („Glurak 006“, „006/165“) und Set („Paradoxrift Morpeko“),
// oder nach Set-Kürzel und Nummer wie auf der Karte („DLR 024“, „dlr24“).
import * as api from '../daten/api.js';
import { holeStand, schnellHinzu, hinzuMitVariante, einsWeniger } from '../zustand.js';
import { anzahl, setIdAusKartenId } from '../logik/sammlung.js';
import { anfrageZerlegen, trefferEingrenzen, setsMitGesamt, setsMitKuerzel, kartenMitNummer } from '../logik/suche.js';
import { esc, kachel, melden, entprellen, kachelnAbgleichen, fehlerText, plusBedienung } from './hilfen.js';
import * as scan from './scan.js';

let wurzel = null;
let begriff = '';
let treffer = null; // null = noch nicht gesucht | 'fehler' | 'nurNummer' | Liste
let abgeschnitten = false;
let setFilter = '';  // Eingrenzung über die Set-Knöpfe
let alleSets = [];
let laufend = 0;
let fehlerGrund = '';
let gezeichnet = null;

const setVon = (id) => api.holeVerzeichnis()[id];

export function zeigen(el) {
  wurzel = el;
  gezeichnet = null;
  el.innerHTML = `<h1>Karte suchen</h1>
    <div class="leiste"><input type="search" id="suchfeld" placeholder="Name, z. B. Glurak oder Glurak 006" value="${esc(begriff)}" autocomplete="off" autocapitalize="off" aria-label="Kartenname, optional mit Nummer oder Set">${scan.knopfHtml()}</div>
    <div id="setwahl" class="wahl rollbar" role="group" aria-label="Auf ein Set eingrenzen"></div>
    <div id="treffer"></div>`;
  const feld = el.querySelector('#suchfeld');
  feld.addEventListener('input', entprellen(() => suchen(feld.value), 300));
  // Foto-Scan: Was er abgelesen, aber nicht gefunden hat, lässt sich hier von Hand weitersuchen.
  scan.einrichten({
    beimWeitersuchen: (text) => {
      const ziel = wurzel?.querySelector('#suchfeld');
      if (!ziel) return;
      ziel.value = text;
      suchen(text);
      ziel.focus();
    },
  });
  el.querySelector('#setwahl').addEventListener('click', (e) => {
    const id = e.target.closest('[data-set]')?.dataset.set;
    if (id === undefined) return;
    setFilter = setFilter === id ? '' : id;
    gezeichnet = null;
    aktualisieren();
  });
  plusBedienung(el.querySelector('#treffer'), {
    beimTipp: (id) => eintragen(id),
    beiWahl: (id, variante) => eintragen(id, variante),
    variantenVon: (id) => api.karte(id).then((k) => (k ? api.infoAusApi(k).verfuegbar : null), () => api.tabellenVarianten(id) || null),
  });
  // Set-Namen und Serien werden für Trefferzeilen, Eingrenzung und Ersatzbilder gebraucht.
  Promise.all([api.sets(), api.setVerzeichnis()]).then(([liste]) => {
    alleSets = liste;
    gezeichnet = null;
    // Mit Set-Wissen noch einmal suchen – auch wenn die erste Suche noch läuft (sie wusste nichts von Sets).
    if (begriff.trim()) suchen(begriff);
    else aktualisieren();
    // Kürzel ganz neuer Sets (noch nicht in der Tabelle): nachladen und dann noch einmal suchen.
    return api.kuerzelNachladen().then((neu) => {
      if (neu && begriff.trim() && wurzel?.isConnected) suchen(begriff);
    });
  }).catch(() => {});
  aktualisieren();
  if (!begriff) feld.focus();
}

// Karten zu Set-Kürzel und Nummer („DLR 024“): höchstens vier Sets mit diesem Kürzel.
async function nachKuerzel(anfrage) {
  const ids = setsMitKuerzel(Object.values(api.holeVerzeichnis()), anfrage.kuerzelSuche).slice(0, 4);
  let fehler = null;
  const sets = await Promise.all(ids.map((id) => api.set(id).catch((f) => { fehler = f; return null; })));
  // Nur ein Fehler, wenn kein Set geladen werden konnte (ein fehlendes Set, 404, ist kein Verbindungsproblem).
  if (fehler && sets.every((s) => !s)) throw fehler;
  return sets.flatMap((s) => kartenMitNummer(s, anfrage.nummer, anfrage.gesamt));
}

// Karten eines Sets mit bestimmter Nummer (für die Suche „006/165“ ohne Namen).
async function nachNummer(anfrage) {
  const ids = setsMitGesamt(alleSets, anfrage.gesamt).filter((id) => !setVon(id)?.pocket).slice(0, 8);
  const sets = await Promise.all(ids.map((id) => api.set(id).catch(() => null)));
  return sets.flatMap((s) => kartenMitNummer(s, anfrage.nummer, anfrage.gesamt));
}

async function suchen(text) {
  begriff = text;
  setFilter = '';
  const nr = ++laufend;
  const ziel = wurzel?.querySelector('#treffer');
  if (!ziel) return; // die Suche wurde inzwischen verlassen
  const verzeichnis = Object.values(api.holeVerzeichnis());
  const anfrage = anfrageZerlegen(text, verzeichnis.length ? verzeichnis : alleSets);
  if (anfrage.name.trim().length < 2 && !anfrage.nummer) {
    treffer = null;
    return aktualisieren();
  }
  ziel.innerHTML = '<p class="hinweis">Suche …</p>';
  try {
    let liste = [];
    abgeschnitten = false;
    // Set-Kürzel mit Nummer („DLR 024“): die Karte direkt aus dem Set. Ohne Verbindung zählt das nur als Fehler,
    // wenn sonst nichts gesucht wird.
    // Läuft parallel zur Namenssuche.
    let kuerzelFehler = null;
    const ueberKuerzel = anfrage.kuerzelSuche ? nachKuerzel(anfrage).catch((f) => { kuerzelFehler = f; return []; }) : Promise.resolve([]);
    // Kürzel direkt an der Zahl („dlr24“) ist eindeutig: diese Treffer zuerst. Als eigenes Wort („Mew 25“, „PAR 24“)
    // kann es auch ein Name sein: dann zuerst die Namenstreffer.
    const kuerzelZuerst = Boolean(anfrage.kuerzel);
    if (anfrage.name.trim().length < 2) {
      liste = await ueberKuerzel;
      if (kuerzelFehler) throw kuerzelFehler;
      if (!anfrage.kuerzelSuche) {
        // nur eine Nummer: mit „/Gesamt“ lässt sich das Set bestimmen, sonst wäre die Auswahl riesig
        if (!anfrage.gesamt) {
          if (nr !== laufend) return;
          treffer = 'nurNummer';
          return aktualisieren();
        }
        liste = await nachNummer(anfrage);
      }
    } else {
      let vorab = [];
      const eingrenzen = (roh, a) => trefferEingrenzen(roh, a, setIdAusKartenId, (id) => setVon(id));
      try {
        // 1. Alle Wörter als Kartenname („Pikachu & Zekrom“) – das gilt immer.
        const [ganz, ausKuerzel] = await Promise.all([api.suche(anfrage.ganzerName), ueberKuerzel]);
        vorab = ausKuerzel;
        abgeschnitten = ganz.length >= api.SUCH_GRENZE;
        liste = eingrenzen(ganz, { ...anfrage, setWoerter: [] });
        const bekannt = new Set(liste.map((k) => k.id));
        const dazu = vorab.filter((k) => !bekannt.has(k.id));
        liste = kuerzelZuerst ? [...dazu, ...liste] : [...liste, ...dazu];
        // 2. Zusätzlich die Vermutung „ein Teil der Wörter meint das Set“ („Paradoxrift Morpeko“).
        if (anfrage.setWoerter.length && anfrage.name !== anfrage.ganzerName) {
          const teil = await api.suche(anfrage.name);
          abgeschnitten = abgeschnitten || teil.length >= api.SUCH_GRENZE;
          const schon = new Set(liste.map((k) => k.id));
          liste = [...liste, ...eingrenzen(teil, anfrage).filter((k) => !schon.has(k.id))];
        }
      } catch (fehler) {
        // Die Namenssuche scheitert, über Kürzel und Nummer wurde aber schon etwas gefunden (Set aus dem Cache).
        vorab = await ueberKuerzel;
        if (!vorab.length) throw fehler;
        liste = vorab;
      }
    }
    if (nr !== laufend) return;
    // Karten aus dem Handyspiel „Pocket“ gibt es nicht gedruckt. Karten mit Bild zuerst.
    treffer = liste.filter((k) => !setVon(setIdAusKartenId(k.id))?.pocket)
      .sort((a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0));
  } catch (fehler) {
    if (nr !== laufend) return;
    treffer = 'fehler';
    fehlerGrund = fehlerText(fehler);
  }
  gezeichnet = null;
  aktualisieren();
}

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

function setKnoepfe() {
  const el = wurzel.querySelector('#setwahl');
  if (!Array.isArray(treffer) || treffer.length < 2) return void (el.innerHTML = '');
  const zahl = new Map();
  for (const k of treffer) zahl.set(setIdAusKartenId(k.id), (zahl.get(setIdAusKartenId(k.id)) || 0) + 1);
  if (zahl.size < 2) return void (el.innerHTML = '');
  const liste = [...zahl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  el.innerHTML = liste.map(([id, n]) => `<button data-set="${esc(id)}" aria-pressed="${id === setFilter}">${esc(setVon(id)?.name || id)} <span class="klein">${n}</span></button>`).join('');
}

function zeichnen(el) {
  setKnoepfe();
  if (treffer === null) {
    el.innerHTML = '<p class="hinweis">Tippe mindestens zwei Buchstaben des deutschen Kartennamens.<br>Zum Eingrenzen: Nummer dazu („Glurak 006“ oder „006/165“) oder Set („Paradoxrift Morpeko“).<br>Oder Set-Kürzel und Nummer wie unten links auf der Karte („DLR 024“).<br>Mit dem Kamera-Knopf fotografierst du eine Karte, und die App erkennt sie (braucht ein Konto).</p>';
  } else if (treffer === 'nurNummer') {
    el.innerHTML = '<p class="hinweis">Eine Nummer allein passt auf sehr viele Karten. Schreib den Namen dazu („Glurak 006“), die Nummer so, wie sie auf der Karte steht („006/165“), oder das Set-Kürzel davor („DLR 024“).</p>';
  } else if (treffer === 'fehler') {
    el.innerHTML = `<p class="hinweis">${esc(fehlerGrund)}</p><p class="mitte"><button class="knopf zweit" id="nochmal">Noch einmal versuchen</button></p>`;
    el.querySelector('#nochmal').addEventListener('click', () => suchen(begriff));
  } else if (treffer.length === 0) {
    el.innerHTML = `<p class="hinweis">Keine Karte zu „${esc(begriff)}“ gefunden.${abgeschnitten ? ' Der Name allein hat sehr viele Treffer – tippe mehr Buchstaben.' : ''}</p>`;
  } else {
    const karten = holeStand().karten;
    const sichtbar = setFilter ? treffer.filter((k) => setIdAusKartenId(k.id) === setFilter) : treffer;
    el.innerHTML = `<p class="klein">${abgeschnitten ? `Die ersten ${api.SUCH_GRENZE} Namenstreffer wurden durchsucht – tippe mehr Buchstaben, um sicher alles zu finden. ` : ''}${sichtbar.length} Treffer</p><div class="raster">${sichtbar
      .map((k) => kachel(k, {
        plus: true,
        anzahl: anzahl(karten[k.id]),
        zeile: `${esc(setVon(setIdAusKartenId(k.id))?.name || '')} · ${esc(k.localId)}`,
      }))
      .join('')}</div>`;
  }
}

function eintragen(id, variante) {
  const k = Array.isArray(treffer) && treffer.find((t) => t.id === id);
  if (!k) return;
  const setId = setIdAusKartenId(k.id);
  const setInfo = { id: setId, name: setVon(setId)?.name || '' };
  const eingetragen = variante ? hinzuMitVariante(k, setInfo, variante) : schnellHinzu(k, setInfo);
  melden(`${k.name} hinzugefügt`, { text: 'Rückgängig', tun: () => einsWeniger(k.id, eingetragen) });
}
