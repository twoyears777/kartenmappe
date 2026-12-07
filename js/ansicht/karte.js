// Kartenblatt: Detailansicht einer Karte mit Preis und Anzahl je Variante.
import * as api from '../daten/api.js';
import { holeStand, anzahlSetzen, karteNachgeladen, merkmalAendern, etikettDazu, etikettEntfernen, karteMerken, karteZurueck } from '../zustand.js';
import { VARIANTEN, VARIANTEN_NAMEN, ZUSTAENDE, ETIKETT_LAENGE, ETIKETTEN_JE_KARTE, angeboteneVarianten, weitereVarianten, freieVarianten, etikettVorschlaege } from '../logik/sammlung.js';
import { preisAusApi, stueckpreis, preisWieNormal, kartenwert } from '../logik/preise.js';
import { preisbasis } from '../daten/einstellungen.js';
import { esc, euro, datumKurz, fehlerText, melden } from './hilfen.js';
import * as ansicht3d from './karte3d.js';

let blatt = null;
let offeneId = null;
let geladen = null; // {info, preis, voll}
let schliessen = () => {};
let vorherFokus = null;
let bearbeite = null; // null | 'neu' | Stelle der Angabe, die gerade bearbeitet wird
let alleAusfuehrungen = false; // „Andere Ausführung“ geöffnet: auch Varianten zeigen, die es laut Datenbank nicht gibt
let bearbeiteZahl = 0; // Zahl der Angaben, als das Bearbeiten begann (ändert sie sich, stimmt die Stelle nicht mehr)

export function einrichten(beimSchliessen) {
  schliessen = beimSchliessen;
  blatt = document.querySelector('#blatt');
  ansicht3d.einrichten();
  blatt.addEventListener('click', (e) => {
    if (e.target === blatt || e.target.closest('[data-zu]')) return schliessen();
    if (e.target.closest('[data-3d]') && geladen) return grossZeigen();
    if (e.target.closest('#blatt-nochmal')) {
      const id = offeneId;
      offeneId = null;
      return zeigen(id);
    }
    if (e.target.closest('#andere-ausfuehrung') && geladen) {
      alleAusfuehrungen = true;
      zeichnen();
      return blatt.querySelector('.variante.weitere [data-schritt="1"]')?.focus({ preventScroll: true });
    }
    const angabe = e.target.closest('[data-angabe]');
    if (angabe && geladen) {
      bearbeite = angabe.dataset.angabe === 'neu' ? 'neu' : angabe.dataset.angabe === 'zu' ? null : Number(angabe.dataset.angabe);
      bearbeiteZahl = holeStand().karten[offeneId]?.merkmale.length || 0;
      blatt.querySelector('#angabe-form')?.remove(); // Eingaben eines anderen, gerade offenen Formulars nicht übernehmen
      return zeichnen();
    }
    if (e.target.closest('[data-angabe-weg]') && geladen) {
      const stelle = Number(e.target.closest('[data-angabe-weg]').dataset.angabeWeg);
      bearbeite = null;
      blatt.querySelector('#angabe-form')?.remove();
      const vorher = karteMerken(offeneId);
      if (merkmalAendern(offeneId, stelle, null)) rueckwegAnbieten('Angabe entfernt', vorher);
      return zeichnen();
    }
    // Etiketten und Vorschläge rücken nach einem Tipp nach: Ein Doppeltipp träfe sonst gleich das nächste.
    const etikettWeg = e.target.closest('[data-etikett-weg]');
    const etikettVorschlag = e.target.closest('[data-etikett-dazu]');
    if ((etikettWeg || etikettVorschlag) && geladen) {
      if (performance.now() < etikettSperre) return;
      etikettSperre = performance.now() + DOPPELTIPP;
      return etikettWeg ? etikettNehmen(etikettWeg) : etikettSetzen(etikettVorschlag.dataset.etikettDazu, false);
    }
    const knopf = e.target.closest('[data-variante]');
    if (knopf && geladen) {
      const v = knopf.dataset.variante;
      const bisher = holeStand().karten[offeneId]?.varianten[v] || 0;
      const weniger = knopf.dataset.schritt === '-1';
      const vorher = weniger ? karteMerken(offeneId) : null;
      anzahlSetzen({ ...geladen.info, preis: geladen.preis }, v, bisher + (weniger ? -1 : 1));
      // Ein „−“ kann mehr mitnehmen als ein Exemplar: die Angaben dazu (Kaufpreis, Notiz) und, beim letzten, die
      // Etiketten der Karte. Darum lässt es sich kurz zurücknehmen.
      if (vorher) {
        const jetzt = holeStand().karten[offeneId];
        const mitAngabe = (jetzt?.merkmale.length || 0) < vorher.merkmale.length;
        rueckwegAnbieten(jetzt ? `1 × ${VARIANTEN_NAMEN[v]} entfernt${mitAngabe ? ' (samt Angaben)' : ''}` : `${vorher.name} entfernt`, vorher);
      }
    }
  });
  // Beim Tippen eines Etiketts nur die Vorschläge erneuern, nicht das ganze Blatt.
  blatt.addEventListener('input', (e) => {
    if (e.target.id !== 'etikett-neu' || !offeneId) return;
    const ziel = blatt.querySelector('#etikett-vorschlaege');
    if (ziel) ziel.innerHTML = vorschlaegeHtml(e.target.value);
  });
  blatt.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'etikett-form' && geladen) return etikettSetzen(e.target.elements.etikett.value, true);
    if (e.target.id !== 'angabe-form' || !geladen) return;
    const f = e.target.elements;
    const preis = f.kaufpreis.value.trim().replace(',', '.');
    if (preis && !(Number(preis) >= 0)) return melden('Der Kaufpreis ist keine Zahl');
    const daten = {
      v: f.v.value,
      zustand: f.zustand.value || undefined,
      kaufpreis: preis === '' ? undefined : Number(preis),
      kaufdatum: f.kaufdatum.value || undefined,
      erwerb: f.erwerb.value || undefined,
      notiz: f.notiz.value.trim() || undefined,
    };
    const eigene = holeStand().karten[offeneId];
    // Herkunft („aus Booster“) aus einer vorhandenen Angabe behalten, wenn die Erwerbsart gleich bleibt.
    const alt = bearbeite === 'neu' ? null : eigene?.merkmale[bearbeite];
    if (alt?.aus && alt.erwerb === daten.erwerb) daten.aus = alt.aus;
    const leer = !daten.zustand && daten.kaufpreis === undefined && !daten.kaufdatum && !daten.erwerb && !daten.notiz;
    if (leer && bearbeite === 'neu') return melden('Trag mindestens eine Angabe ein');
    const ok = merkmalAendern(offeneId, bearbeite === 'neu' ? null : bearbeite, daten);
    if (!ok && !leer && JSON.stringify(alt) !== JSON.stringify({ ...alt, ...daten })) return melden('Für diese Ausführung gibt es schon zu jedem Exemplar eine Angabe');
    bearbeite = null;
    blatt.querySelector('#angabe-form')?.remove(); // gespeichert: die Eingaben nicht ins nächste Formular tragen
    zeichnen();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !offeneId) return;
    // Liegt die 3D-Ansicht über dem Blatt, schließt „Escape“ nur sie.
    if (ansicht3d.istOffen()) ansicht3d.schliessen();
    else schliessen();
  });
}

export async function zeigen(id) {
  if (!id) {
    if (!offeneId && blatt.hidden) return;
    ansicht3d.schliessen();
    offeneId = null;
    geladen = null;
    bearbeite = null;
    blatt.hidden = true;
    blatt.innerHTML = '';
    document.body.classList.remove('blatt-offen');
    hintergrundSperren(false);
    if (vorherFokus?.isConnected) vorherFokus.focus({ preventScroll: true });
    vorherFokus = null;
    return;
  }
  if (id === offeneId) return;
  if (!offeneId) vorherFokus = document.activeElement;
  offeneId = id;
  geladen = null;
  bearbeite = null;
  alleAusfuehrungen = false;
  blatt.hidden = false;
  document.body.classList.add('blatt-offen');
  hintergrundSperren(true);
  const bekannt = holeStand().karten[id];
  blatt.innerHTML = huelle(`<h2>${esc(bekannt?.name || 'Lade Karte …')}</h2><p class="hinweis">Lade …</p>`);
  blatt.querySelector('.blatt-zu').focus({ preventScroll: true });
  let voll;
  let grund = '';
  try {
    voll = await api.karte(id);
  } catch (fehler) {
    voll = undefined;
    grund = fehlerText(fehler);
  }
  if (offeneId !== id) return;
  if (!voll) {
    // Ohne Verbindung lässt sich eine eigene Karte trotzdem ansehen und zählen – mit den gespeicherten Daten.
    // Ebenso eine eigene Karte, die die Kartendatenbank nicht (mehr) kennt: Sie muss sich zählen und entfernen lassen.
    if (bekannt) {
      if (voll === null) grund = 'Diese Karte gibt es in der Kartendatenbank nicht (mehr).';
      geladen = { info: { ...bekannt, verfuegbar: api.variantenErgaenzt(id, bekannt.verfuegbar) || [] }, preis: bekannt.preis, voll: null, offline: grund };
      return zeichnen();
    }
    blatt.innerHTML = huelle(`<h2>${esc(bekannt?.name || 'Karte')}</h2><p class="hinweis">${voll === null ? 'Diese Karte gibt es in der Kartendatenbank nicht (mehr).' : esc(grund)}</p>
      ${voll === null ? '' : '<p class="mitte"><button class="knopf zweit" id="blatt-nochmal">Noch einmal versuchen</button></p>'}`);
    return;
  }
  const info = api.infoAusApi(voll);
  geladen = { info: { ...info, verfuegbar: info.verfuegbar || [] }, preis: preisAusApi(voll.pricing) || bekannt?.preis || null, voll };
  karteNachgeladen(voll); // hält gespeicherte Karten nebenbei aktuell
  if (offeneId === id) zeichnen();
}

// Solange das Blatt offen ist, ist der Rest der Seite für Tastatur und VoiceOver nicht erreichbar (wie bei einem Dialog).
function hintergrundSperren(an) {
  for (const el of document.querySelectorAll('#haupt, .tabs')) el.inert = an;
}

const huelle = (inhalt) => `<div class="blatt-inhalt" role="dialog" aria-modal="true" aria-label="Karte">
  <button class="blatt-zu" data-zu aria-label="Schließen">×</button>${inhalt}</div>`;

export function aktualisieren() {
  if (offeneId && geladen) zeichnen();
}

// Kurze Meldung mit „Rückgängig“: stellt die Karte so wieder her, wie sie vor dem Schritt war.
function rueckwegAnbieten(text, vorher) {
  if (!vorher) return;
  melden(text, { text: 'Rückgängig', tun: () => melden(karteZurueck(vorher) ? 'Wiederhergestellt' : 'Das ließ sich nicht mehr zurücknehmen') });
}

function merkmalText(m) {
  const teile = [];
  if (m.zustand) teile.push(`Zustand ${ZUSTAENDE[m.zustand]} (${m.zustand})`);
  if (m.erwerb) teile.push(m.erwerb === 'gezogen' ? `gezogen${m.aus ? ' aus ' + m.aus : ''}` : m.erwerb);
  if (m.kaufpreis !== undefined) teile.push(`Kaufpreis ${euro(m.kaufpreis)}`);
  if (m.kaufdatum) teile.push(`am ${datumKurz(m.kaufdatum)}`);
  if (m.notiz) teile.push(m.notiz);
  return teile.join(' · ');
}

// Etikett hinzufügen (getippt oder aus den Vorschlägen). Das Eingabefeld wird danach geleert (was dort stand, war
// das Etikett selbst oder der Anfang des gewählten Vorschlags). ausFeld: Das Feld bleibt im Fokus, damit sich
// mehrere nacheinander eintragen lassen.
const DOPPELTIPP = 400; // Millisekunden
let etikettSperre = 0;
function etikettSetzen(name, ausFeld) {
  const ergebnis = etikettDazu(offeneId, name);
  if (ergebnis === 'leer') return ausFeld ? melden('Gib ein Etikett ein, zum Beispiel „Tausch“') : undefined;
  if (ergebnis === 'vorhanden') return melden('Dieses Etikett hat die Karte schon');
  if (ergebnis === 'voll') return melden(`Mehr als ${ETIKETTEN_JE_KARTE} Etiketten je Karte gehen nicht`);
  if (ergebnis !== 'ok') return melden('Die Karte ist nicht mehr in deiner Sammlung');
  // Gespeichert (das Blatt ist dadurch schon neu gezeichnet): Eingabe leeren, Vorschläge erneuern.
  const feld = blatt.querySelector('#etikett-neu');
  if (!feld) {
    // Das war das letzte mögliche Etikett: Das Feld gibt es nicht mehr. Fokus (Tastatur, VoiceOver) nicht ins Leere fallen lassen.
    if (!blatt.contains(document.activeElement)) [...blatt.querySelectorAll('[data-etikett-weg]')].at(-1)?.focus({ preventScroll: true });
    return;
  }
  feld.value = '';
  blatt.querySelector('#etikett-vorschlaege').innerHTML = vorschlaegeHtml('');
  // Kam das Etikett aus einem Vorschlag, ist dessen Knopf jetzt weg: Fokus nicht ins Leere fallen lassen. Aber nur
  // für Tastatur und VoiceOver – auf dem iPhone würde ein Fokus im Feld bei jedem Tipp die Tastatur aufklappen.
  if (ausFeld) feld.focus({ preventScroll: true });
  else if (!blatt.contains(document.activeElement)) (blatt.querySelector('[data-etikett-dazu]') || blatt.querySelector('#etikett-form button')).focus({ preventScroll: true });
}

function etikettNehmen(knopf) {
  const hatteFokus = document.activeElement === knopf;
  const stelle = [...blatt.querySelectorAll('[data-etikett-weg]')].indexOf(knopf);
  if (!etikettEntfernen(offeneId, knopf.dataset.etikettWeg)) return;
  if (!hatteFokus) return;
  const uebrig = blatt.querySelectorAll('[data-etikett-weg]');
  (uebrig[Math.min(stelle, uebrig.length - 1)] || blatt.querySelector('#etikett-form button'))?.focus({ preventScroll: true });
}

const vorschlaegeHtml = (getippt) => etikettVorschlaege(holeStand(), offeneId, getippt, 8)
  .map((name) => `<button type="button" data-etikett-dazu="${esc(name)}" aria-label="Etikett ${esc(name)} hinzufügen">+ ${esc(name)}</button>`).join('');

// Abschnitt „Etiketten“: eigene Schlagworte der Karte, Eingabefeld, Vorschläge aus den bisher vergebenen.
function etikettenHtml(eigene, getippt) {
  const liste = eigene.etiketten || [];
  const voll = liste.length >= ETIKETTEN_JE_KARTE;
  return `<h3 id="etiketten-titel">Etiketten</h3>
    ${liste.length
      ? `<ul class="etiketten" aria-labelledby="etiketten-titel">${liste.map((name) => `<li><span>${esc(name)}</span><button type="button" data-etikett-weg="${esc(name)}" aria-label="Etikett ${esc(name)} entfernen">×</button></li>`).join('')}</ul>`
      : '<p class="klein">Eigene Schlagworte für diese Karte, zum Beispiel „Tausch“ oder „Mappe 1“.</p>'}
    ${voll ? `<p class="klein">Mehr als ${ETIKETTEN_JE_KARTE} Etiketten je Karte gehen nicht.</p>` : `<form id="etikett-form" class="etikett-form" novalidate>
      <input id="etikett-neu" name="etikett" type="text" maxlength="${ETIKETT_LAENGE}" autocomplete="off" enterkeyhint="done" aria-label="Neues Etikett" placeholder="Neues Etikett" value="${esc(getippt)}">
      <button class="knopf zweit klein-knopf" type="submit">Hinzufügen</button>
    </form>
    <div class="wahl etikett-vorschlaege" id="etikett-vorschlaege" role="group" aria-label="Vorschläge aus deinen Etiketten">${vorschlaegeHtml(getippt)}</div>`}`;
}

// Abschnitt „Angaben zu einzelnen Exemplaren“: Liste, Bearbeiten, Hinzufügen.
function angabenHtml(eigene, merkmale) {
  const frei = freieVarianten(eigene);
  const liste = merkmale.map((m, i) => (bearbeite === i
    ? `<li>${angabeForm(eigene, m, i)}</li>`
    : `<li><span><b>${VARIANTEN_NAMEN[m.v]}</b> ${esc(merkmalText(m))}</span><button class="textknopf" data-angabe="${i}">Ändern</button></li>`)).join('');
  return `<h3>Angaben zu einzelnen Exemplaren</h3>
    ${merkmale.length ? `<ul class="merkmale">${liste}</ul>` : '<p class="klein">Zustand, Kaufpreis oder Notiz zu einem einzelnen Exemplar festhalten.</p>'}
    ${bearbeite === 'neu' ? angabeForm(eigene, { v: frei[0] }, 'neu')
      : frei.length && bearbeite === null ? '<p><button class="knopf zweit klein-knopf" data-angabe="neu">Angabe hinzufügen</button></p>' : ''}`;
}

function angabeForm(eigene, m, stelle) {
  // wählbar: Varianten mit freiem Platz, dazu die Variante dieser Angabe selbst
  const wahl = [...new Set([...(stelle === 'neu' ? [] : [m.v]), ...freieVarianten(eigene)])];
  const opt = (wert, name, aktuell) => `<option value="${esc(wert)}"${wert === (aktuell ?? '') ? ' selected' : ''}>${esc(name)}</option>`;
  return `<form id="angabe-form" class="angabe-form" novalidate>
    <label>Ausführung<select name="v">${wahl.map((v) => opt(v, VARIANTEN_NAMEN[v], m.v)).join('')}</select></label>
    <label>Zustand<select name="zustand">${opt('', 'keine Angabe', m.zustand)}${Object.entries(ZUSTAENDE).map(([k, n]) => opt(k, `${n} (${k})`, m.zustand)).join('')}</select></label>
    <label>Erwerb<select name="erwerb">${opt('', 'keine Angabe', m.erwerb)}${opt('gezogen', 'gezogen', m.erwerb)}${opt('gekauft', 'gekauft', m.erwerb)}${opt('getauscht', 'getauscht', m.erwerb)}${opt('geschenkt', 'geschenkt', m.erwerb)}${m.erwerb && !['gezogen', 'gekauft', 'getauscht', 'geschenkt'].includes(m.erwerb) ? opt(m.erwerb, m.erwerb, m.erwerb) : ''}</select></label>
    <label>Kaufpreis in €<input name="kaufpreis" type="text" inputmode="decimal" value="${m.kaufpreis === undefined ? '' : esc(String(m.kaufpreis).replace('.', ','))}"></label>
    <label>Datum<input name="kaufdatum" type="date" value="${esc(m.kaufdatum || '')}"></label>
    <label class="breit">Notiz<input name="notiz" type="text" maxlength="500" value="${esc(m.notiz || '')}"></label>
    <p class="breit"><button class="knopf" type="submit">Speichern</button> <button class="knopf zweit" type="button" data-angabe="zu">Abbrechen</button>
      ${stelle === 'neu' ? '' : `<button class="knopf gefahr" type="button" data-angabe-weg="${stelle}">Angabe entfernen</button>`}</p>
  </form>`;
}

// Hinweis unter „Andere Ausführung“: was die Kartendatenbank kennt (falls bekannt) und dass das nicht alles sein muss.
function weitereHinweis(verfuegbar) {
  const namen = VARIANTEN.filter((v) => verfuegbar?.includes(v)).map((v) => VARIANTEN_NAMEN[v]);
  const bitte = 'hast du eine andere Ausführung, trag sie hier ein.';
  if (!namen.length) return 'Welche Ausführungen es von dieser Karte gibt, weiß die App noch nicht – ' + bitte;
  const liste = namen.length > 1 ? namen.slice(0, -1).join(', ') + ' und ' + namen.at(-1) : namen[0];
  return `Die Kartendatenbank kennt diese Karte nur als ${liste}. Ihre Angaben sind aber nicht immer vollständig – ${bitte}`;
}

// Bilder der Karte in der Reihenfolge, in der sie versucht werden: großes deutsches Bild, kleines deutsches (liegt
// für eigene Karten auf dem Gerät, hilft also auch bei gestörter Kartendatenbank), dann dasselbe auf Englisch.
// Lädt nichts davon, bleibt der Name stehen.
function bilderKette(info) {
  const ersatzId = api.ersatzBildFuer(info.setId, info.nr);
  return [api.bildUrl(info.bild, 'high'), api.bildUrl(info.bild, 'low'), api.bildUrl(ersatzId, 'high'), api.bildUrl(ersatzId, 'low')].filter(Boolean);
}

// Was es von der Karte gibt. Noch nie nachgeladen (z. B. ohne Netz eingetragen): Für die Anzeige hilft die mitgelieferte
// Tabelle. Nur für die Anzeige – gespeichert wird sie so nicht, sonst gälte die Karte als nachgeladen und bekäme keinen Preis.
const bekannteVarianten = (info) => (info.verfuegbar?.length ? info.verfuegbar : api.tabellenVarianten(info.id) || []);

// Karte groß ansehen, neigen und umdrehen (3D-Ansicht).
function grossZeigen() {
  const { info } = geladen;
  const eigene = holeStand().karten[info.id];
  ansicht3d.oeffnen({
    name: info.name,
    selten: info.selten,
    bilder: bilderKette(info),
    varianten: angeboteneVarianten(bekannteVarianten(info), eigene),
    eigene: eigene?.varianten,
    zurueck: () => blatt.querySelector('[data-3d]') || blatt.querySelector('.blatt-zu'),
  });
}

function zeichnen() {
  const { info, voll, offline } = geladen;
  const eigene = holeStand().karten[info.id];
  // Der Preis der eigenen Karte ist der frischeste (z. B. nach „Preise aktualisieren“ bei offenem Blatt).
  const preis = eigene?.preis || geladen.preis;
  const deutsch = api.bildUrl(info.bild, 'high');
  const kette = bilderKette(info);
  const bild = kette[0];
  const englisch = !deutsch && kette.length > 0;
  const offiziell = Math.max(0, Math.floor(Number(voll?.set?.cardCount?.official) || 0));
  const bekannt = bekannteVarianten(info);
  const angeboten = angeboteneVarianten(bekannt, eigene);
  const weitere = weitereVarianten(bekannt, eigene, info.setId);
  // Feste Reihenfolge, damit nichts springt, wenn eine weitere Ausführung eingetragen wird.
  const varianten = alleAusfuehrungen ? VARIANTEN.filter((v) => angeboten.includes(v) || weitere.includes(v)) : angeboten;
  const ausImport = preis?.quelle === 'import';
  const zeilen = ausImport
    ? [['Wert laut alter App', preis.trend]]
    : [
        ['Trend', preis?.trend],
        ['Ø 30 Tage', preis?.schnitt30],
        ['Ab', preis?.ab],
        ['Reverse Holo (Trend)', angeboten.includes('reverse') ? preis?.trendFolie : null],
      ].filter(([, w]) => w);
  const merkmale = eigene?.merkmale || [];
  // Die Liste der Angaben hat sich von außen geändert (Exemplar weniger, Abgleich): Die gemerkte Stelle stimmt nicht mehr.
  if (bearbeite !== null && (!eigene || merkmale.length !== bearbeiteZahl || (bearbeite !== 'neu' && !merkmale[bearbeite]))) bearbeite = null;
  // Das Blatt wird bei jeder Änderung der Sammlung neu gezeichnet (Preise, Abgleich, +/−).
  // Was gerade im Formular steht, darf dabei nicht verloren gehen.
  const formAlt = blatt.querySelector('#angabe-form');
  const getippt = formAlt && bearbeite !== null ? Object.fromEntries([...formAlt.elements].filter((f) => f.name).map((f) => [f.name, f.value])) : null;
  const imFeld = formAlt?.contains(document.activeElement) ? document.activeElement.name : null;
  // Ebenso ein halb getipptes Etikett (samt Schreibmarke).
  const etikettAlt = blatt.querySelector('#etikett-neu');
  const etikettGetippt = etikettAlt?.value || '';
  const etikettMarke = etikettAlt && document.activeElement === etikettAlt ? [etikettAlt.selectionStart, etikettAlt.selectionEnd] : null;
  const inhaltAlt = blatt.querySelector('.blatt-inhalt');
  const alt = inhaltAlt?.scrollTop || 0;
  // Nur ein Zähler dieses Blatts: Auch der Foto-Scan und die 3D-Ansicht haben Knöpfe mit data-variante.
  const fokus = blatt.contains(document.activeElement) ? document.activeElement.closest('[data-variante]') : null;
  const fokusWahl = fokus ? `[data-variante="${fokus.dataset.variante}"][data-schritt="${fokus.dataset.schritt}"]` : null;
  blatt.innerHTML = huelle(`
    ${bild
      ? `<button class="blatt-bild" data-3d aria-label="${esc(info.name)} groß ansehen, neigen und umdrehen"><span>${esc(info.name)}</span><img src="${esc(bild)}"${kette.length > 1 ? ` data-ersatz="${esc(kette.slice(1).join(' '))}"` : ''} alt="" data-bei-fehler="kette"><span class="bild-ansehen" aria-hidden="true">Ansehen</span></button>${englisch ? '<p class="klein mitte">Englisches Bild – ein deutsches liegt für diese Karte nicht vor.</p>' : ''}`
      : `<div class="blatt-bild ohne"><span>Kein Bild vorhanden</span></div>`}
    <h2>${esc(info.name)}</h2>
    <p class="klein"><a href="#/set/${encodeURIComponent(info.setId)}">${esc(info.setName || info.setId)}</a> · Nr. ${esc(info.nr)}${offiziell ? '/' + offiziell : ''}${info.selten ? ' · ' + esc(info.selten) : ''}</p>
    ${offline ? `<p class="hinweis links">${esc(offline)} Gezeigt werden die gespeicherten Daten.</p>` : ''}
    <h3>In deiner Sammlung</h3>
    <div class="varianten">${varianten
      .map((v) => {
        const n = eigene?.varianten[v] || 0;
        const p = stueckpreis(preis, v, preisbasis());
        const wieNormal = p && preisWieNormal(preis, v, preisbasis());
        return `<div class="variante${weitere.includes(v) ? ' weitere' : ''}"><span><b>${VARIANTEN_NAMEN[v]}</b><span class="klein">${p ? euro(p) + ' je Stück' + (wieNormal ? ' (wie Normal, kein Reverse-Preis bekannt)' : '') : 'kein Preis'}</span></span>
          <span class="zaehler"><button data-variante="${v}" data-schritt="-1" aria-label="${VARIANTEN_NAMEN[v]} weniger"${n ? '' : ' disabled'}>−</button>
          <output aria-label="Anzahl ${VARIANTEN_NAMEN[v]}">${n}</output><button data-variante="${v}" data-schritt="1" aria-label="${VARIANTEN_NAMEN[v]} mehr"${n >= 999 ? ' disabled' : ''}>+</button></span></div>`;
      })
      .join('')}</div>
    ${!weitere.length ? ''
      : alleAusfuehrungen
        ? `<p class="klein">${esc(weitereHinweis(info.verfuegbar?.length ? info.verfuegbar : null))}</p>`
        : '<p><button class="textknopf" id="andere-ausfuehrung">Andere Ausführung eintragen</button></p>'}
    ${eigene ? `<p class="blatt-summe">Wert deiner Exemplare: <b>${euro(kartenwert({ ...eigene, preis }, preisbasis()))}</b></p>` : ''}
    ${eigene ? angabenHtml(eigene, merkmale) : ''}
    ${eigene ? etikettenHtml(eigene, etikettGetippt) : ''}
    <h3>${ausImport ? 'Preis' : 'Preise bei Cardmarket'}</h3>
    ${zeilen.length
      ? `<dl class="preise">${zeilen.map(([n, w]) => `<div><dt>${n}</dt><dd>${euro(w)}</dd></div>`).join('')}</dl>
         <p class="klein">${ausImport
           ? 'Für diese Karte liegt bei Cardmarket noch kein Preis vor. Bis dahin gilt der Wert aus deiner alten App.'
           : `${preis.stand ? 'Stand ' + datumKurz(preis.stand) + ' · ' : ''}Preise gelten über alle Sprachen und Zustände hinweg.${preis.produkt ? ` <a href="https://www.cardmarket.com/de/Pokemon/Products?idProduct=${encodeURIComponent(preis.produkt)}" target="_blank" rel="noopener">Bei Cardmarket ansehen</a>` : ''}`}</p>`
      : '<p class="hinweis links">Für diese Karte liegt kein Preis vor.</p>'}
  `);
  const formNeu = blatt.querySelector('#angabe-form');
  if (formNeu && getippt) {
    for (const [name, wert] of Object.entries(getippt)) {
      const feld = formNeu.elements[name];
      // Auswahlfelder nur setzen, wenn es den Wert dort (noch) gibt.
      if (feld && (feld.tagName !== 'SELECT' || [...feld.options].some((o) => o.value === wert))) feld.value = wert;
    }
    if (imFeld && formNeu.elements[imFeld]) formNeu.elements[imFeld].focus({ preventScroll: true });
  }
  if (etikettMarke) {
    const feld = blatt.querySelector('#etikett-neu');
    if (feld) {
      feld.focus({ preventScroll: true });
      try { feld.setSelectionRange(etikettMarke[0], etikettMarke[1]); } catch { /* manche Browser erlauben das hier nicht */ }
    }
  }
  blatt.querySelector('.blatt-inhalt').scrollTop = alt;
  const neuFokus = (fokusWahl && blatt.querySelector(fokusWahl + ':not([disabled])')) || (fokusWahl && blatt.querySelector('[data-variante]:not([disabled])'));
  if (neuFokus) neuFokus.focus({ preventScroll: true });
}
