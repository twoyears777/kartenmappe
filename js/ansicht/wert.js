// Ansicht „Wert“: Wertverlauf als Diagramm, Einsatz und Gewinn, Gewinner und Verlierer, wertvollste Karten, Wert je Set.
import { holeStand, preiseAktualisieren, preiseLaufenGerade } from '../zustand.js';
import { anzahl } from '../logik/sammlung.js';
import { gesamtwert, BASEN, datumHeute } from '../logik/preise.js';
import {
  verlaufImZeitraum, achse, tagNr, tagDatum, veraenderungen, preisentwicklung, aufteilung, gewinnerVerlierer, einsatzUndGewinn, wertvollste, setsNachWert,
} from '../logik/wertentwicklung.js';
import * as gedaechtnis from '../daten/preisgedaechtnis.js';
import { preisbasis, preisbasisSetzen } from '../daten/einstellungen.js';
import { esc, euro, euroDiff, prozentDiff, datumKurz, listenzeile, melden, preisStandHtml, balkenHtml } from './hilfen.js';

const merk = (schluessel, wert) => {
  try {
    if (wert === undefined) return localStorage.getItem(schluessel);
    localStorage.setItem(schluessel, wert);
  } catch { /* nur Komfort */ }
  return null;
};

const ZEITRAEUME = [['30', '30 Tage'], ['90', '90 Tage'], ['365', '1 Jahr'], ['alles', 'Alles']];
let zeitraum = ZEITRAEUME.some(([k]) => k === merk('kartenmappe_zeitraum')) ? merk('kartenmappe_zeitraum') : '90';
let bewegung = merk('kartenmappe_bewegung') === '30' ? '30' : 'abruf';
// Was das Diagramm zeigt: 'gesamt' (Wert der Sammlung) oder 'preise' (nur Preisänderungen der Karten, die du schon hattest)
let art = merk('kartenmappe_wertart') === 'preise' ? 'preise' : 'gesamt';
let wurzel = null;
let punkte = []; // die gerade gezeigten Punkte des Diagramms
let gewaehlt = null; // Stelle des Punkts, dessen Wert gerade abgelesen wird
let abmelden = null;

export function zeigen(el) {
  wurzel = el;
  gewaehlt = null;
  abmelden?.();
  // Das Preisgedächtnis lädt im Hintergrund; ist es da, werden Gewinner und Verlierer gezeichnet.
  // Den Kopf braucht es neu, wenn er die Preise zeigt oder das Gedächtnis gerade erst fertig geladen ist (Aufteilung).
  let warGeladen = gedaechtnis.istGeladen();
  abmelden = gedaechtnis.beiAenderung(() => {
    if (!sichtbar()) return;
    if (art === 'preise' || !warGeladen) kopf();
    warGeladen = true;
    bewegungen();
  });
  gedaechtnis.laden();
  el.innerHTML = `<h1>Wert</h1><div id="wert-inhalt"></div>`;
  const inhalt = el.querySelector('#wert-inhalt');
  inhalt.addEventListener('click', klick);
  inhalt.addEventListener('change', (e) => {
    if (e.target.id === 'preisbasis') preisbasisSetzen(e.target.value); // zeichnet über app.js neu
  });
  aufbauen();
}

function klick(e) {
  const z = e.target.closest('[data-zeitraum]');
  if (z) {
    zeitraum = z.dataset.zeitraum;
    merk('kartenmappe_zeitraum', zeitraum);
    gewaehlt = null;
    return kopf();
  }
  const a = e.target.closest('[data-wertart]');
  if (a) {
    art = a.dataset.wertart;
    merk('kartenmappe_wertart', art);
    gewaehlt = null;
    return kopf();
  }
  const b = e.target.closest('[data-bewegung]');
  if (b) {
    bewegung = b.dataset.bewegung;
    merk('kartenmappe_bewegung', bewegung);
    return bewegungen();
  }
  if (e.target.closest('#wert-aktualisieren')) aktualisierenStarten();
}

function aufbauen() {
  const inhalt = wurzel.querySelector('#wert-inhalt');
  if (!Object.keys(holeStand().karten).length) {
    inhalt.innerHTML = `<section class="leer"><h2>Noch keine Karten</h2><p>Sobald Karten in deiner Mappe sind, siehst du hier, was sie wert sind und wie sich der Wert entwickelt.</p>
      <p><a class="knopf" href="#/suche">Karte suchen</a></p></section>`;
    return;
  }
  inhalt.innerHTML = `<section class="kopf" id="w-kopf"></section>
    <section class="karte-block" id="w-einsatz"></section>
    <section class="karte-block" id="w-bewegung"></section>
    <section class="karte-block" id="w-top"></section>
    <section class="karte-block" id="w-sets"></section>
    <section class="karte-block" id="w-basis"></section>`;
  aktualisieren();
}

const sichtbar = () => wurzel?.isConnected && wurzel.dataset.ansicht === 'wert' && wurzel.querySelector('#wert-inhalt');

export function aktualisieren() {
  if (!sichtbar()) return; // eine andere Ansicht ist offen
  const leerAnsicht = !wurzel.querySelector('#w-kopf');
  const leer = !Object.keys(holeStand().karten).length;
  if (leerAnsicht !== leer) return aufbauen();
  if (leer) return;
  kopf();
  einsatz();
  bewegungen();
  wertvollsteKarten();
  wertJeSet();
  basis();
}

// ---------- Kopf mit Diagramm ----------
const ARTEN = [['gesamt', 'Gesamtwert'], ['preise', 'Nur Preise']];
const artWahl = () => `<div class="wahl" role="group" aria-label="Was zeigen">${ARTEN.map(([k, n]) => `<button data-wertart="${k}" aria-pressed="${k === art}">${n}</button>`).join('')}</div>`;
const zeitWahl = () => `<div class="wahl" role="group" aria-label="Zeitraum">${ZEITRAEUME.map(([k, n]) => `<button data-zeitraum="${k}" aria-pressed="${k === zeitraum}">${n}</button>`).join('')}</div>`;
let fortschritt = ''; // „n von m“ des laufenden Preisabrufs, damit Neuzeichnen die Anzeige nicht zurücksetzt
const knopfHtml = () => {
  const laeuft = preiseLaufenGerade();
  return `<button class="knopf zweit" id="wert-aktualisieren"${laeuft ? ' disabled' : ''}>${laeuft ? `Lade Preise …${fortschritt}` : 'Preise aktualisieren'}</button>`;
};

// Bereinigte Entwicklung im gewählten Zeitraum (null: Gedächtnis nicht geladen oder nichts zu vergleichen)
function entwicklung() {
  if (!gedaechtnis.istGeladen()) return null;
  const heute = tagNr(datumHeute());
  return preisentwicklung(holeStand(), gedaechtnis.holen(), { vonTag: zeitraum === 'alles' ? null : heute - Number(zeitraum), heute, basis: preisbasis() });
}

// „davon … durch Preise, … durch Zu- und Abgänge“; seitDatum: nur zeigen, wenn die Aufteilung genau ab diesem Tag gilt
function aufteilungHtml(e, seitDatum = null) {
  if (!e) return '';
  const stand = holeStand();
  const t = aufteilung(stand.verlauf, e.ab, gesamtwert(stand, preisbasis()), e.differenz, preisbasis(), e.stichtag);
  if (!t || (seitDatum && t.seit !== seitDatum)) return '';
  const teil = (x) => `<b class="${x > 0 ? 'steigt' : x < 0 ? 'faellt' : ''}">${euroDiff(x)}</b>`;
  return `<p class="klein aufteilung">${seitDatum ? 'Davon' : `Gesamtwert seit ${esc(datumKurz(t.seit))}: ${teil(t.gesamt)}, davon`} ${teil(t.preise)} durch Preise und ${teil(t.bestand)} durch neue, entfernte oder weitere Exemplare.</p>`;
}

// Beim Neuzeichnen bleibt die Ablese-Markierung am selben Tag (nicht an derselben Stelle der Liste).
const gewaehltesDatum = () => (gewaehlt !== null ? punkte[gewaehlt]?.datum ?? null : null);
function gewaehltWiederfinden(datum) {
  const i = datum ? punkte.findIndex((p) => p.datum === datum) : -1;
  gewaehlt = i >= 0 ? i : null;
}

function kopf() {
  const el = sichtbar() && wurzel.querySelector('#w-kopf');
  if (!el) return;
  if (art === 'preise') return kopfPreise(el);
  const stand = holeStand();
  const b = preisbasis();
  const tage = zeitraum === 'alles' ? 'alles' : Number(zeitraum);
  const datumVorher = gewaehltesDatum();
  punkte = verlaufImZeitraum(stand.verlauf, tage, datumHeute(), b);
  // Das Diagramm endet immer beim Wert von jetzt (der heutige Eintrag kann älter sein, z. B. nach einem Abgleich).
  const jetzt = { datum: datumHeute(), wert: gesamtwert(stand, b), karten: Object.values(stand.karten).reduce((n, k) => n + anzahl(k), 0) };
  if (punkte.length && punkte[punkte.length - 1].datum === jetzt.datum) punkte[punkte.length - 1] = jetzt;
  else punkte.push(jetzt);
  gewaehltWiederfinden(datumVorher);
  const erster = punkte[0];
  const letzter = punkte[punkte.length - 1];
  const diff = punkte.length > 1 ? letzter.wert - erster.wert : null;
  el.innerHTML = `${artWahl()}<p class="kopf-titel">Wert deiner Sammlung · ${esc(BASEN[b])}</p>
    <p class="kopf-wert">${euro(gesamtwert(stand, b))}</p>
    ${diff !== null && Math.abs(diff) >= 0.005
      ? `<p class="kopf-aenderung ${diff > 0 ? 'steigt' : 'faellt'}">${euroDiff(diff)}${erster.wert > 0 ? ` (${prozentDiff((diff / erster.wert) * 100)})` : ''} seit ${datumKurz(erster.datum)}</p>`
      : ''}
    ${diff !== null && Math.abs(diff) >= 0.005 ? aufteilungHtml(entwicklung(), erster.datum) : ''}
    ${zeitWahl()}
    <div class="diagramm" id="diagramm"></div>
    ${punkte.length > 1 ? '<p class="klein">Der Verlauf enthält auch Karten, die du in dieser Zeit eingetragen oder entfernt hast („Nur Preise“ rechnet sie heraus). Tippe ins Diagramm, um Werte abzulesen.</p>' : ''}
    ${tabelleHtml()}
    ${preisStandHtml(stand.preiseStand)}
    ${knopfHtml()}`;
  const tabelle = el.querySelector('#w-tabelle');
  if (tabelle?.open) tabelleFuellen(tabelle);
  diagramm();
}

// Nur Preise: Wie hat sich der Wert der Karten entwickelt, die du schon hattest?
function kopfPreise(el) {
  const stand = holeStand();
  const b = preisbasis();
  const e = entwicklung();
  const datumVorher = gewaehltesDatum();
  punkte = e ? e.verlauf.map((v) => ({ datum: tagDatum(v.tag), wert: v.wert })) : [];
  gewaehltWiederfinden(datumVorher);
  let inhalt;
  if (!gedaechtnis.istGeladen()) inhalt = '<p class="klein">Lade frühere Preise …</p>';
  else if (!e) inhalt = '<p class="hinweis">Die App merkt sich bei jedem Preisabruf die Preise deiner Karten (auf diesem Gerät). Ab dem nächsten Abruf an einem anderen Tag siehst du hier, wie sich der Wert deiner Karten durch die Preise verändert.</p>';
  else {
    const heute = tagNr(datumHeute());
    const gewuenscht = zeitraum === 'alles' ? null : heute - Number(zeitraum);
    const spaeter = gewuenscht !== null && e.ab > gewuenscht;
    inhalt = `<p class="kopf-wert ${e.differenz > 0 ? 'steigt' : e.differenz < 0 ? 'faellt' : ''}">${euroDiff(e.differenz)}</p>
      <p class="kopf-aenderung">${e.prozent !== null ? `${prozentDiff(e.prozent)} · ` : ''}seit ${esc(datumKurz(tagDatum(e.ab)))} · ${euro(e.vorher)} → ${euro(e.jetzt)}</p>
      ${aufteilungHtml(e)}`;
    if (punkte.length > 1 || spaeter) {
      inhalt += `${zeitWahl()}<div class="diagramm" id="diagramm"></div>
        <p class="klein">Nur Preisänderungen deiner Karten: Neu eingetragene Karten zählen erst ab dem Tag, an dem sie dazukamen. Gerechnet mit deiner heutigen Anzahl; entfernte Karten zählen nicht mit.${spaeter || zeitraum === 'alles' ? ` Frühere Preise merkt sich die App auf diesem Gerät seit dem ${esc(datumKurz(tagDatum(e.ab)))}.` : ''}</p>
        ${tabelleHtml()}`;
    } else inhalt += zeitWahl() + '<div class="diagramm" id="diagramm"></div>';
  }
  el.innerHTML = `${artWahl()}<p class="kopf-titel">Preisentwicklung deiner Karten · ${esc(BASEN[b])}</p>
    ${inhalt}
    ${preisStandHtml(stand.preiseStand)}
    ${knopfHtml()}`;
  const tabelle = el.querySelector('#w-tabelle');
  if (tabelle?.open) tabelleFuellen(tabelle);
  if (el.querySelector('#diagramm')) diagramm();
}

// Die Werte des Diagramms auch als Tabelle (neueste zuerst). Gebaut wird sie erst beim Öffnen.
let tabelleOffen = false;
function tabelleHtml() {
  if (punkte.length < 2) return '';
  return `<details class="tabelle-auf" id="w-tabelle"${tabelleOffen ? ' open' : ''}><summary>Werte als Tabelle</summary><div></div></details>`;
}

function tabelleFuellen(details) {
  tabelleOffen = details.open;
  const ziel = details.querySelector('div');
  if (!details.open || ziel.childElementCount) return;
  ziel.innerHTML = art === 'preise'
    ? `<table class="werte"><thead><tr><th>Tag</th><th>Veränderung</th></tr></thead><tbody>${[...punkte].reverse()
      .map((p) => `<tr><td>${datumKurz(p.datum)}</td><td>${euroDiff(p.wert)}</td></tr>`).join('')}</tbody></table>`
    : `<table class="werte"><thead><tr><th>Tag</th><th>Wert</th><th>Karten</th></tr></thead><tbody>${[...punkte].reverse()
      .map((p) => `<tr><td>${datumKurz(p.datum)}</td><td>${euro(p.wert)}</td><td>${p.karten}</td></tr>`).join('')}</tbody></table>`;
}

const kurzDatum = (datum) => new Date(datum + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const achsenEuro = (x, schritt) => x.toLocaleString('de-DE', { maximumFractionDigits: schritt < 1 ? 2 : 0, minimumFractionDigits: schritt < 1 ? 2 : 0 }) + ' €';

function diagramm() {
  const el = wurzel.querySelector('#diagramm');
  if (!el) return;
  if (punkte.length === 0) {
    el.innerHTML = '<p class="hinweis">Für diesen Zeitraum gibt es noch keine Werte.</p>';
    return;
  }
  if (punkte.length === 1) {
    el.innerHTML = art === 'preise'
      ? '<p class="hinweis">In diesem Zeitraum gibt es bisher nur Preise von einem Tag. Ab dem nächsten Abruf an einem anderen Tag siehst du hier eine Linie.</p>'
      : '<p class="hinweis">In diesem Zeitraum gibt es bisher nur den heutigen Wert. Ab dem nächsten Tag siehst du hier eine Linie.</p>';
    return;
  }
  const nurPreise = art === 'preise';
  const B = Math.max(260, Math.round(el.clientWidth || 340));
  const H = 190;
  const L = 8; // links
  const R = 8; // rechts (die Beschriftung der Werte steht links über den Linien)
  const O = 24; // oben (Platz für die oberste Beschriftung)
  const U = 26; // unten (Datum)
  const werte = punkte.map((p) => p.wert);
  // Nur Preise: Die Linie beginnt bei 0, die Null-Linie steht immer im Bild.
  const a = nurPreise ? achse(Math.min(0, ...werte), Math.max(0, ...werte), 3) : achse(Math.min(...werte), Math.max(...werte), 3);
  const schritt = a.schritte.length > 1 ? a.schritte[1] - a.schritte[0] : 1;
  const t0 = tagNr(punkte[0].datum);
  const t1 = tagNr(punkte[punkte.length - 1].datum);
  const x = (datum) => L + ((tagNr(datum) - t0) / Math.max(1, t1 - t0)) * (B - L - R);
  const y = (w) => O + (1 - (w - a.von) / (a.bis - a.von || 1)) * (H - O - U);
  const linie = punkte.map((p, i) => `${i ? 'L' : 'M'}${x(p.datum).toFixed(1)} ${y(p.wert).toFixed(1)}`).join(' ');
  const gitter = a.schritte.map((w) => `<line x1="${L}" x2="${B - R}" y1="${y(w).toFixed(1)}" y2="${y(w).toFixed(1)}" class="gitter${nurPreise && w === 0 ? ' null-linie' : ''}"/>
      <text x="${L}" y="${(y(w) - 4).toFixed(1)}" class="achse">${esc(nurPreise && w > 0 ? '+' + achsenEuro(w, schritt) : achsenEuro(w, schritt))}</text>`).join('');
  // Datum: Anfang, Ende und – wenn Platz ist – die Mitte
  const tage = [punkte[0].datum, punkte[punkte.length - 1].datum];
  if (B > 420 && t1 - t0 > 6) tage.splice(1, 0, tagDatum(Math.round((t0 + t1) / 2)));
  const daten = tage.map((d, i) => `<text x="${(i === 0 ? L : i === tage.length - 1 ? B - R : x(d)).toFixed(1)}" y="${H - 8}" class="achse" text-anchor="${i === 0 ? 'start' : i === tage.length - 1 ? 'end' : 'middle'}">${esc(kurzDatum(d))}</text>`).join('');
  el.innerHTML = `<svg width="${B}" height="${H}" viewBox="0 0 ${B} ${H}" role="img" tabindex="0"
      aria-label="${nurPreise
    ? `Preisentwicklung deiner Karten vom ${esc(datumKurz(punkte[0].datum))} bis ${esc(datumKurz(punkte[punkte.length - 1].datum))}: ${esc(euroDiff(punkte[punkte.length - 1].wert))}`
    : `Wertverlauf vom ${esc(datumKurz(punkte[0].datum))} (${esc(euro(punkte[0].wert))}) bis ${esc(datumKurz(punkte[punkte.length - 1].datum))} (${esc(euro(punkte[punkte.length - 1].wert))})`}. Mit den Pfeiltasten ablesen.">
      ${gitter}
      ${nurPreise ? '' : `<path d="${linie} L${x(punkte[punkte.length - 1].datum).toFixed(1)} ${(H - U).toFixed(1)} L${L} ${(H - U).toFixed(1)} Z" class="verlauf-flaeche"/>`}
      <path d="${linie}" class="verlauf-linie"/>
      <line class="fadenkreuz" y1="${O}" y2="${H - U}" hidden/>
      <circle class="punkt" r="5" hidden/>
      ${daten}
    </svg><div class="ablesen" hidden></div>`;
  const svg = el.querySelector('svg');
  const lage = punkte.map((p) => [x(p.datum), y(p.wert)]);
  const waehlen = (i) => {
    gewaehlt = i;
    ablesen(el, lage, B);
  };
  const naechster = (clientX) => {
    const px = clientX - svg.getBoundingClientRect().left;
    let beste = 0;
    for (let i = 1; i < lage.length; i++) if (Math.abs(lage[i][0] - px) < Math.abs(lage[beste][0] - px)) beste = i;
    return beste;
  };
  svg.addEventListener('pointerdown', (e) => {
    e.preventDefault(); // Antippen soll das Diagramm nicht fokussieren (kein Rahmen); Tastatur geht weiter über Tab
    waehlen(naechster(e.clientX));
  });
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons) waehlen(naechster(e.clientX));
  });
  svg.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') waehlen(null);
  });
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Escape') return waehlen(null);
    const start = gewaehlt ?? (e.key === 'ArrowLeft' ? lage.length : -1);
    waehlen(Math.max(0, Math.min(lage.length - 1, start + (e.key === 'ArrowLeft' ? -1 : 1))));
  });
  ablesen(el, lage, B);
}

// Zeigt den gewählten Punkt: Linie, Kreis und ein Schild mit Tag und Wert.
function ablesen(el, lage, B) {
  const linie = el.querySelector('.fadenkreuz');
  const kreis = el.querySelector('.punkt');
  const schild = el.querySelector('.ablesen');
  if (!linie) return;
  const i = gewaehlt;
  const an = i !== null && lage[i];
  for (const x of [linie, kreis, schild]) x.toggleAttribute('hidden', !an);
  if (!an) return;
  const [px, py] = lage[i];
  linie.setAttribute('x1', px);
  linie.setAttribute('x2', px);
  kreis.setAttribute('cx', px);
  kreis.setAttribute('cy', py);
  const p = punkte[i];
  const vorher = punkte[i - 1];
  schild.innerHTML = `<b>${art === 'preise' ? euroDiff(p.wert) : euro(p.wert)}</b><span>${esc(datumKurz(p.datum))}${art === 'preise' ? ' · seit Beginn' : ` · ${p.karten} ${p.karten === 1 ? 'Karte' : 'Karten'}`}</span>${vorher
    ? `<span class="${p.wert >= vorher.wert ? 'steigt' : 'faellt'}">${euroDiff(p.wert - vorher.wert)} ${art === 'preise' ? `seit ${esc(kurzDatum(vorher.datum))}` : 'zum Vortag'}</span>` : ''}`;
  const breite = schild.offsetWidth || 150;
  schild.style.left = Math.max(0, Math.min(B - breite, px - breite / 2)) + 'px';
  schild.setAttribute('aria-live', 'polite');
}

// ---------- Einsatz und Gewinn ----------
function einsatz() {
  const el = wurzel.querySelector('#w-einsatz');
  const e = einsatzUndGewinn(holeStand(), preisbasis());
  if (!e.exemplare) {
    el.innerHTML = `<h2>Einsatz und Gewinn</h2>
      <p class="klein">Trag im Kartenblatt unter „Angaben zu einzelnen Exemplaren“ ein, was du für eine Karte bezahlt hast. Dann siehst du hier, was deine gekauften Karten heute wert sind.</p>`;
    return;
  }
  el.innerHTML = `<h2>Einsatz und Gewinn</h2>
    <dl class="zahlen">
      <div><dt>Bezahlt</dt><dd>${euro(e.einsatz)}</dd></div>
      <div><dt>Heute wert</dt><dd>${euro(e.wert)}</dd></div>
      <div><dt>${e.gewinn >= 0 ? 'Gewinn' : 'Verlust'}</dt><dd class="${e.gewinn > 0 ? 'steigt' : e.gewinn < 0 ? 'faellt' : ''}">${euroDiff(e.gewinn)}${e.prozent !== null ? `<span class="klein"> ${prozentDiff(e.prozent)}</span>` : ''}</dd></div>
    </dl>
    <p class="klein">Gerechnet für ${e.exemplare} von ${e.exemplareGesamt} Exemplaren, für die ein Kaufpreis eingetragen ist${e.ohneWert ? `; für ${e.ohneWert} davon gibt es heute keinen Preis (zählen mit 0 €)` : ''}.</p>`;
}

// ---------- Gewinner und Verlierer ----------
function bewegungen() {
  const el = sichtbar() && wurzel.querySelector('#w-bewegung');
  if (!el) return;
  const kopfHtml = `<h2>Gewinner und Verlierer</h2>
    <div class="wahl" role="group" aria-label="Vergleich"><button data-bewegung="abruf" aria-pressed="${bewegung === 'abruf'}">Seit letztem Abruf</button><button data-bewegung="30" aria-pressed="${bewegung === '30'}">30 Tage</button></div>`;
  if (!gedaechtnis.istGeladen()) {
    el.innerHTML = kopfHtml + '<p class="klein">Lade frühere Preise …</p>';
    return;
  }
  const stand = holeStand();
  const heute = tagNr(datumHeute());
  const liste = veraenderungen(stand, gedaechtnis.holen(), { zeitraum: bewegung === '30' ? 30 : 'abruf', heute, basis: preisbasis() });
  const { gewinner, verlierer } = gewinnerVerlierer(liste, 5);
  if (!gewinner.length && !verlierer.length) {
    let erster = null;
    for (const [id, p] of gedaechtnis.holen()) if (stand.karten[id] && p.length && (erster === null || p[0][0] < erster)) erster = p[0][0];
    const text = erster === null
      ? 'Die App merkt sich ab jetzt bei jedem Preisabruf die Preise deiner Karten. Ab dem nächsten Abruf an einem anderen Tag siehst du hier, welche Karten gestiegen oder gefallen sind.'
      : bewegung === '30' && erster > heute - 30
        ? `Die App merkt sich Preise seit dem ${datumKurz(tagDatum(erster))}. Ein Vergleich über 30 Tage ist ab dem ${datumKurz(tagDatum(erster + 30))} möglich.`
        : bewegung === '30' ? 'In den letzten 30 Tagen hat sich kein Preis deiner Karten verändert.' : 'Beim letzten Preisabruf hat sich kein Preis deiner Karten verändert.';
    el.innerHTML = kopfHtml + `<p class="klein">${text}</p>`;
    return;
  }
  const zeile = (e) => listenzeile(e.karte, {
    zeile: `${euro(e.vorher)} → ${euro(e.jetzt)}${bewegung === 'abruf' ? ` · seit ${esc(kurzDatum(e.seit))}` : ''}`,
    rechts: `<b class="${e.differenz > 0 ? 'steigt' : 'faellt'}">${euroDiff(e.differenz)}</b><span class="klein">${prozentDiff(e.prozent)}</span>`,
  });
  el.innerHTML = kopfHtml
    + (gewinner.length ? `<h3>Gestiegen</h3><div class="zeilen">${gewinner.map(zeile).join('')}</div>` : '')
    + (verlierer.length ? `<h3>Gefallen</h3><div class="zeilen">${verlierer.map(zeile).join('')}</div>` : '')
    + `<p class="klein">Wertänderung deiner Exemplare durch geänderte Preise${anzahlHinweis(liste)}.</p>`;
}
const anzahlHinweis = (liste) => (liste.length > 10 ? ` · insgesamt ${liste.length} Karten mit Änderung` : '');

// ---------- Wertvollste Karten ----------
function wertvollsteKarten() {
  const el = wurzel.querySelector('#w-top');
  const liste = wertvollste(holeStand(), preisbasis(), 10);
  el.innerHTML = `<h2>Wertvollste Karten</h2>${liste.length
    ? `<div class="zeilen">${liste.map(({ karte, wert }, i) => listenzeile(karte, {
      zeile: `${i + 1}. · ${esc(karte.setName)}${anzahl(karte) > 1 ? ` · ${anzahl(karte)} Exemplare` : ''}`,
      rechts: `<b>${euro(wert)}</b>`,
    })).join('')}</div>`
    : '<p class="klein">Für deine Karten liegt noch kein Preis vor.</p>'}`;
}

// ---------- Wert je Set ----------
const SETS_ANFANG = 8;
let alleSetsZeigen = false;
function wertJeSet() {
  const el = wurzel.querySelector('#w-sets');
  const sets = setsNachWert(holeStand(), preisbasis());
  const zeigen = alleSetsZeigen ? sets : sets.slice(0, SETS_ANFANG);
  const max = sets[0]?.wert || 0;
  el.innerHTML = `<h2>Wert je Set</h2>
    <div class="setwerte">${zeigen.map((s) => `<a class="setwert" href="#/set/${encodeURIComponent(s.setId)}">
      <span class="setwert-name">${esc(s.setName)}</span><b>${euro(s.wert)}</b>
      ${balkenHtml(max > 0 ? Math.max(1, Math.round((s.wert / max) * 100)) : 0)}
      <span class="klein">${s.karten} ${s.karten === 1 ? 'Karte' : 'Karten'} · ${s.anteil > 0 && s.anteil < 0.01 ? 'unter 1' : Math.round(s.anteil * 100)} % vom Gesamtwert</span></a>`).join('')}</div>
    ${sets.length > SETS_ANFANG ? `<p><button class="textknopf" id="sets-alle">${alleSetsZeigen ? 'Weniger zeigen' : `Alle ${sets.length} Sets zeigen`}</button></p>` : ''}`;
  el.querySelector('#sets-alle')?.addEventListener('click', () => {
    alleSetsZeigen = !alleSetsZeigen;
    wertJeSet();
  });
}

// ---------- Preisbasis ----------
function basis() {
  const el = wurzel.querySelector('#w-basis');
  if (el.contains(document.activeElement)) return; // Auswahl ist gerade offen
  const b = preisbasis();
  el.innerHTML = `<h2>Preisbasis</h2>
    <label class="feld">Werte berechnen mit
      <select id="preisbasis">${Object.entries(BASEN).map(([k, n]) => `<option value="${k}"${k === b ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <p class="klein">Der Trend folgt dem aktuellen Marktgeschehen bei Cardmarket. Der 30-Tage-Schnitt schwankt weniger. Fehlt für eine Karte der gewählte Wert, zählt der andere. Die Einstellung gilt für die ganze App auf diesem Gerät.</p>`;
}

// ---------- Preise aktualisieren ----------
async function aktualisierenStarten() {
  if (preiseLaufenGerade()) return;
  const lauf = preiseAktualisieren((n, von) => {
    const knopf = wurzel?.querySelector('#wert-aktualisieren');
    fortschritt = ` ${n} von ${von}`;
    if (knopf) knopf.textContent = `Lade Preise …${fortschritt}`;
  });
  kopf();
  const { gesamt, fehler, abgebrochen } = await lauf;
  fortschritt = '';
  if (abgebrochen) melden('Kartendatenbank nicht erreichbar – Preise nicht aktualisiert');
  else if (fehler) melden(`${gesamt - fehler} von ${gesamt} Preisen aktualisiert`);
  else melden('Preise sind aktuell');
  aktualisieren();
}

// Tabelle erst beim Öffnen bauen; Diagramm an neue Breite anpassen (Drehen des Handys).
document.addEventListener('toggle', (e) => {
  if (e.target.id === 'w-tabelle') tabelleFuellen(e.target);
}, true);
let breite = 0;
window.addEventListener('resize', () => {
  if (!sichtbar() || !wurzel.querySelector('#diagramm')) return;
  const neu = wurzel.querySelector('#diagramm').clientWidth;
  if (Math.abs(neu - breite) < 2) return;
  breite = neu;
  diagramm();
});
