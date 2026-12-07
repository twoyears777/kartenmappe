// Foto-Scan: eine Karte fotografieren, den Treffer ansehen und bestätigen, eintragen.
// Ablauf: Foto → verkleinern → Konto-Server liest Name, Set-Kürzel und Nummer ab → passende Karte aus der
// Kartendatenbank → Blatt mit Bild, Name und Ausführung. Eingetragen wird erst nach „Eintragen“.
// Das Blatt ist ein eigenes Element neben dem Kartenblatt (#blatt), sieht aber gleich aus.
import * as api from '../daten/api.js';
import { konto } from '../abgleich-dienst.js';
import { erstelleScan, fotoVorbereiten, kandidatenFinden, WIEDERHOLBAR } from '../daten/scan.js';
import { scanHinweisGesehen, scanHinweisMerken, scanQuoteMerken } from '../daten/einstellungen.js';
import { holeStand, anzahlSetzen, hinzuMitVariante, einsWeniger, karteNachgeladen, vervollstaendigen } from '../zustand.js';
import { anzahl, setIdAusKartenId, angeboteneVarianten, VARIANTEN_NAMEN } from '../logik/sammlung.js';
import { suchbar, gelesenText, suchtext, ausfuehrungVorschlag, erfahrungsZeile } from '../logik/scan.js';
import { preisAusApi } from '../logik/preise.js';
import { esc, bildHtml, fehlerText } from './hilfen.js';

const scan = erstelleScan(konto);
let blatt = null;
let lauf = 0;          // zählt hoch, sobald ein neues Foto kommt oder das Blatt schließt: ältere Antworten gelten dann nicht mehr
let foto = null;       // { base64, vorschau } des letzten Fotos (für „Noch einmal versuchen“), nur solange das Blatt offen ist
let z = { art: 'zu' }; // Zustand des Blatts, siehe zeichnen()
let weitersuchen = () => {};
let offen = null;      // Erfahrung zur zuletzt eingetragenen Karte (vorgeschlagene und gewählte Ausführung), noch nicht gemeldet
let vorherFokus = null;

const KAMERA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.6"/></svg>`;

// Knöpfe, die die Kamera öffnen, sind Etiketten des Dateifelds: So öffnet sie der Browser selbst – das klappt auf
// dem iPhone zuverlässiger als ein Aufruf aus dem Programm heraus.
const fotoKnopf = (text, klasse = 'knopf') => `<label class="${klasse}" for="scan-kamera" role="button" tabindex="0" data-foto>${text}</label>`;
const MEDIATHEK = '<label class="textknopf" for="scan-mediathek" role="button" tabindex="0" data-foto>Foto aus der Mediathek wählen</label>';

// Der Knopf für die Suchleiste.
export const knopfHtml = () => `<label class="scanknopf" for="scan-kamera" role="button" tabindex="0" data-scan-start aria-label="Karte fotografieren und erkennen" title="Karte fotografieren">${KAMERA}</label>`;

// Einmal aufrufen, bevor der Knopf benutzt wird. beimWeitersuchen(text): „In der Suche weitersuchen“.
export function einrichten({ beimWeitersuchen } = {}) {
  if (beimWeitersuchen) weitersuchen = beimWeitersuchen;
  if (blatt) return;
  document.body.insertAdjacentHTML('beforeend', `<input type="file" id="scan-kamera" accept="image/*" capture="environment" hidden>
    <input type="file" id="scan-mediathek" accept="image/*" hidden>
    <div id="scanblatt" class="blatt" hidden></div>`);
  blatt = document.querySelector('#scanblatt');
  for (const feld of document.querySelectorAll('#scan-kamera, #scan-mediathek')) {
    feld.addEventListener('change', () => {
      const datei = feld.files?.[0];
      feld.value = ''; // dieselbe Datei soll sich noch einmal wählen lassen
      if (datei) verarbeiten(datei);
    });
    // Kamera ohne Foto wieder geschlossen: Der einmalige Hinweis ist bestätigt und hat nichts mehr zu sagen.
    feld.addEventListener('cancel', () => {
      if (z.art === 'hinweis' && scanHinweisGesehen()) schliessen();
    });
  }
  // Start-Knopf (Suchleiste): ohne Konto oder vor dem ersten Mal erst das Blatt, sonst gleich die Kamera.
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-scan-start]')) return;
    if (!konto.sitzung()) {
      e.preventDefault();
      oeffnen({ art: 'ohneKonto' });
    } else if (!scanHinweisGesehen()) {
      e.preventDefault();
      oeffnen({ art: 'hinweis' });
    }
  });
  // Etiketten lassen sich mit der Tastatur nicht auslösen: Eingabetaste und Leertaste nachrüsten.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && z.art !== 'zu') return schliessen();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('label[role="button"]')) {
      e.preventDefault();
      e.target.click();
    }
  });
  blatt.addEventListener('click', (e) => {
    if (e.target === blatt || e.target.closest('[data-zu]')) return schliessen();
    if (e.target.closest('[data-hinweis-ok]')) return scanHinweisMerken(); // die Kamera öffnet der Browser (Etikett)
    if (e.target.closest('[data-nochmal]')) return erkennenUndSuchen(++lauf);
    if (e.target.closest('[data-weitersuchen]')) {
      const text = suchtext(z.erkannt);
      schliessen();
      return weitersuchen(text);
    }
    if (e.target.closest('[data-eintragen]')) return eintragen();
    if (e.target.closest('[data-rueckgaengig]')) return zuruecknehmen();
    if (e.target.closest('[data-andere]')) {
      return setze(z.liste.length > 1 ? { ...z, art: 'auswahl' } : { art: 'nichts', grund: 'falsch', erkannt: z.erkannt });
    }
    const wahl = e.target.closest('[data-wahl]');
    if (wahl && z.art === 'auswahl') return waehlen(Number(wahl.dataset.wahl));
    const variante = e.target.closest('[data-variante]');
    if (variante && z.art === 'ergebnis') return setze({ ...z, variante: variante.dataset.variante });
  });
  blatt.addEventListener('pointerdown', () => {
    gedrueckt = true;
  });
  for (const ende of ['pointerup', 'pointercancel']) window.addEventListener(ende, beimLoslassen);
  // Großes Kartenbild: lädt es nicht, das nächste aus der Kette versuchen (deutsch groß, deutsch klein, englisch).
  blatt.addEventListener('error', (e) => {
    const bild = e.target;
    if (bild.tagName !== 'IMG' || !bild.closest('.blatt-bild')) return;
    const rest = (bild.dataset.ersatz || '').split(' ').filter(Boolean);
    if (!rest.length) return bild.remove();
    bild.dataset.ersatz = rest.slice(1).join(' ');
    bild.src = rest[0];
  }, true);
  // App verlassen, während „Eingetragen“ noch dasteht: Die Erfahrung trotzdem melden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') erfahrungMelden();
  });
  // „Zurück“ oder ein Seitenwechsel schließt das Blatt.
  window.addEventListener('hashchange', () => {
    if (z.art !== 'zu') schliessen();
  });
}

// Solange das Blatt offen ist, ist der Rest der Seite für Tastatur und VoiceOver nicht erreichbar (wie beim Kartenblatt).
function sperren(an) {
  // Ist (nach einem Seitenwechsel) das Kartenblatt offen, gehört die Sperre ihm.
  if (!an && !document.querySelector('#blatt')?.hidden) return;
  for (const el of document.querySelectorAll('#haupt, .tabs')) el.inert = an;
  document.body.classList.toggle('blatt-offen', an);
}

function oeffnen(neu) {
  if (blatt.hidden) {
    vorherFokus = document.activeElement;
    blatt.hidden = false;
    sperren(true);
  }
  setze(neu);
}

function schliessen() {
  lauf += 1;
  erfahrungMelden();
  if (foto) URL.revokeObjectURL(foto.vorschau);
  foto = null;
  z = { art: 'zu' };
  gedrueckt = false;
  zeichnenOffen = false;
  if (!blatt || blatt.hidden) return;
  blatt.hidden = true;
  blatt.innerHTML = '';
  sperren(false);
  if (vorherFokus?.isConnected) vorherFokus.focus({ preventScroll: true });
  vorherFokus = null;
}

function setze(neu) {
  z = neu;
  zeichnen();
}

// ---------- Ablauf ----------

async function verarbeiten(datei) {
  const nr = ++lauf;
  erfahrungMelden();
  if (foto) URL.revokeObjectURL(foto.vorschau);
  foto = null;
  // Inzwischen abgemeldet (z. B. in einem anderen Fenster): ohne Konto gibt es nichts zu erkennen.
  if (!konto.sitzung()) return oeffnen({ art: 'ohneKonto' });
  oeffnen({ art: 'laeuft', schritt: 'foto' });
  let neu;
  try {
    neu = await fotoVorbereiten(datei);
  } catch (fehler) {
    if (nr === lauf) setze({ art: 'fehler', text: fehler.message, nochmal: false });
    return;
  }
  if (nr !== lauf) return void URL.revokeObjectURL(neu.vorschau);
  foto = neu;
  await erkennenUndSuchen(nr);
}

async function erkennenUndSuchen(nr) {
  if (!foto) return;
  setze({ art: 'laeuft', schritt: 'lesen' });
  let antwort;
  try {
    antwort = await scan.erkennen(foto.base64);
  } catch (fehler) {
    if (nr === lauf) setze({ art: 'fehler', text: fehler.message, nochmal: WIEDERHOLBAR.includes(fehler.art), konto: fehler.art === 'abgelaufen' });
    return;
  }
  if (nr !== lauf) return;
  const { erkannt, rest, erfahrung } = antwort;
  scanQuoteMerken(konto.sitzung()?.nutzer, erfahrung);
  if (!erkannt || !erkannt.istKarte) return setze({ art: 'nichts', grund: 'keineKarte', erkannt, rest });
  if (!suchbar(erkannt)) return setze({ art: 'nichts', grund: 'unlesbar', erkannt, rest });
  setze({ art: 'laeuft', schritt: 'suchen', erkannt });
  let ergebnis;
  try {
    ergebnis = await kandidatenFinden(erkannt, api);
  } catch (fehler) {
    if (nr === lauf) setze({ art: 'nichts', grund: 'datenbank', text: fehlerText(fehler), erkannt, rest });
    return;
  }
  if (nr !== lauf) return;
  if (!ergebnis.liste.length) return setze({ art: 'nichts', grund: 'nichtGefunden', erkannt, rest });
  z = { art: 'auswahl', erkannt, rest, erfahrung, liste: ergebnis.liste };
  if (ergebnis.eindeutig) return waehlen(0);
  zeichnen();
}

// Eine Karte aus der Liste zeigen; ihre vollen Daten (Ausführungen, Preis) kommen nach.
async function waehlen(i) {
  if (!z.liste?.[i]) return;
  const nr = lauf;
  const basis = { art: 'ergebnis', erkannt: z.erkannt, rest: z.rest, erfahrung: z.erfahrung, liste: z.liste, wahl: i };
  setze({ ...basis, voll: null, laedt: true, variante: null });
  let voll = null;
  try {
    voll = await api.karte(z.liste[i].karte.id);
  } catch { /* ohne Kartendatenbank geht es mit dem weiter, was bekannt ist */ }
  if (nr !== lauf || z.art !== 'ergebnis' || z.wahl !== i) return;
  setze({ ...z, voll, laedt: false });
}

// Was es von der gezeigten Karte gibt (soweit bekannt), welche Ausführung die App vorschlägt und welche gewählt ist.
// Gibt es mehrere, entscheidet das Foto – oder die Erfahrung aus früheren Scans (siehe ausfuehrungVorschlag).
function ausfuehrungen() {
  const k = z.liste[z.wahl].karte;
  const eigene = holeStand().karten[k.id];
  const bekannt = (z.voll && api.infoAusApi(z.voll).verfuegbar) || (eigene?.verfuegbar?.length ? eigene.verfuegbar : api.tabellenVarianten(k.id)) || [];
  const angeboten = angeboteneVarianten(bekannt, eigene);
  const vorschlag = ausfuehrungVorschlag(angeboten, z.erkannt, z.erfahrung, bekannt);
  const gewaehlt = angeboten.includes(z.variante) ? z.variante : vorschlag.variante;
  return { bekannt, angeboten, vorschlag, gewaehlt, eigene };
}

// Meldet dem Konto-Server, welche Ausführung vorgeschlagen und welche eingetragen wurde (nur Text, kein Foto).
// Erst wenn feststeht, dass der Eintrag bleibt: beim Schließen, beim nächsten Foto oder beim Verlassen der App –
// nach „Rückgängig“ gibt es nichts zu melden. (Wer die App verlässt, zurückkommt und dann erst „Rückgängig“ wählt,
// hinterlässt eine Zeile zu viel. Das ist selten und fällt gegen die Mehrheit der übrigen nicht ins Gewicht.)
function erfahrungMelden() {
  if (!offen) return;
  const zeile = offen;
  offen = null;
  scan.rueckmelden(zeile); // scheitert still, es ist nur eine Zugabe
}

function eintragen() {
  if (z.art !== 'ergebnis' || z.laedt) return;
  const k = z.liste[z.wahl].karte;
  const { bekannt, angeboten, vorschlag, gewaehlt, eigene } = ausfuehrungen();
  const bisher = eigene?.varianten[gewaehlt] || 0;
  if (bisher >= 999) return;
  offen = erfahrungsZeile({ karteId: k.id, selten: z.voll?.rarity, bekannt, angeboten, erkannt: z.erkannt, vorschlag, richtig: gewaehlt });
  if (z.voll) {
    anzahlSetzen({ ...api.infoAusApi(z.voll), preis: preisAusApi(z.voll.pricing) }, gewaehlt, bisher + 1);
    karteNachgeladen(z.voll); // Preis ins Preisgedächtnis, Stammdaten einer schon vorhandenen Karte auffrischen
    vervollstaendigen();
  } else {
    const setId = setIdAusKartenId(k.id);
    hinzuMitVariante(k, { id: setId, name: api.holeVerzeichnis()[setId]?.name || '' }, gewaehlt);
  }
  const jetzt = holeStand().karten[k.id];
  setze({ ...z, art: 'eingetragen', variante: gewaehlt, name: jetzt?.name || k.name, stueck: anzahl(jetzt) });
}

// „Rückgängig“ nach dem Eintragen: ein Exemplar weniger und zurück zur Karte (z. B. um die Ausführung zu ändern).
function zuruecknehmen() {
  if (z.art !== 'eingetragen') return;
  offen = null;
  einsWeniger(z.liste[z.wahl].karte.id, z.variante);
  setze({ ...z, art: 'ergebnis' });
}

// ---------- Anzeige ----------

const huelle = (inhalt) => `<div class="blatt-inhalt scan" role="dialog" aria-modal="true" aria-label="Foto-Scan">
  <button class="blatt-zu" data-zu aria-label="Schließen">×</button>${inhalt}</div>`;
const titel = (text, status = false) => `<h2 tabindex="-1"${status ? ' role="status"' : ''}>${text}</h2>`;

const TIPPS = {
  unscharf: 'Das Foto war unscharf. Halte das Gerät ruhig und tippe zum Scharfstellen auf die Karte.',
  abgeschnitten: 'Die Karte war nicht ganz im Bild. Der Name oben und die Nummer unten müssen zu sehen sein.',
  spiegelung: 'Eine Spiegelung hat die Schrift verdeckt.',
  zu_dunkel: 'Das Foto war zu dunkel.',
  zu_klein: 'Die Karte war zu klein im Bild. Geh näher heran.',
  mehrere_karten: 'Es waren mehrere Karten im Bild. Fotografiere eine Karte allein.',
  verdeckt: 'Ein Teil der Karte war verdeckt.',
};
const SCHRITTE = { foto: 'Bereite das Foto vor …', lesen: 'Lese die Karte …', suchen: 'Suche die Karte …' };

const gelesenZeile = () => {
  const text = gelesenText(z.erkannt);
  const rest = Number.isInteger(z.rest) && z.rest <= 20 ? `Heute noch ${z.rest} Foto-${z.rest === 1 ? 'Scan' : 'Scans'}.` : '';
  return text || rest ? `<p class="klein">${text ? `Abgelesen: ${esc(text)}. ` : ''}${rest}</p>` : '';
};
const setName = (k) => api.holeVerzeichnis()[setIdAusKartenId(k.id)]?.name || '';
const weiterKnopf = (klasse = 'knopf zweit') => (suchtext(z.erkannt) ? `<button class="${klasse}" data-weitersuchen>In der Suche weitersuchen</button>` : '');

function grossesBild(k, voll) {
  const setId = setIdAusKartenId(k.id);
  const ersatz = api.ersatzBildFuer(setId, k.localId);
  const deutsch = voll?.image || k.image;
  const kette = [api.bildUrl(deutsch, 'high'), api.bildUrl(deutsch, 'low'), api.bildUrl(ersatz, 'high'), api.bildUrl(ersatz, 'low')].filter(Boolean);
  if (!kette.length) return `<div class="blatt-bild ohne"><span>${esc(k.name)}<br>Kein Bild vorhanden</span></div>`;
  return `<div class="blatt-bild"><span>${esc(k.name)}</span><img src="${esc(kette[0])}"${kette.length > 1 ? ` data-ersatz="${esc(kette.slice(1).join(' '))}"` : ''} alt="${esc(k.name)}"></div>`;
}

function inhalt() {
  switch (z.art) {
    case 'ohneKonto':
      return `${titel('Der Foto-Scan braucht ein Konto')}
        <p>Das Erkennen läuft über den Konto-Server der Kartenmappe. Melde dich unter „Mehr“ an oder lege dort ein Konto an – danach kannst du Karten fotografieren.</p>
        <p><a class="knopf" href="#/mehr">Zum Konto</a> <button class="knopf zweit" data-zu>Schließen</button></p>`;
    case 'hinweis':
      return `${titel('Karte per Foto erkennen')}
        <p>Fotografiere eine Karte von vorn – möglichst gerade und so, dass die ganze Karte im Bild ist. Die App liest Name und Nummer ab und zeigt dir die passende Karte. Eingetragen wird erst, wenn du bestätigst.</p>
        <p class="klein">Wohin das Foto geht: Zum Erkennen wird es über den Konto-Server der Kartenmappe an Anthropic geschickt (Anbieter des KI-Modells Claude, USA). Die Kartenmappe speichert das Foto nicht. Fotografiere deshalb nur die Karte. Im Konto gemerkt wird nur, welche Ausführung (Normal, Holo, Reverse) vorgeschlagen und welche eingetragen wurde – daraus lernt der Vorschlag.</p>
        <p><label class="knopf" for="scan-kamera" role="button" tabindex="0" data-foto data-hinweis-ok>Verstanden – Foto machen</label> <button class="knopf zweit" data-zu>Abbrechen</button></p>`;
    case 'laeuft':
      return `${titel(SCHRITTE[z.schritt], true)}
        <div class="scan-foto">${foto ? `<img src="${esc(foto.vorschau)}" alt="Dein Foto">` : ''}<span class="dreher"></span></div>
        <p class="mitte"><button class="knopf zweit" data-zu>Abbrechen</button></p>`;
    case 'ergebnis': {
      const k = z.liste[z.wahl].karte;
      const { angeboten, vorschlag, gewaehlt, eigene } = ausfuehrungen();
      const vorgeschlagen = VARIANTEN_NAMEN[vorschlag.variante];
      const warum = {
        gesehen: `Nach dem Foto vorgeschlagen: ${vorgeschlagen}. Stimmt das nicht, tippe die richtige an.`,
        glanz: `Nach dem Foto vorgeschlagen: ${vorgeschlagen}. Stimmt das nicht, tippe die richtige an.`,
        erfahrung: `Nach deinen bisherigen Scans vorgeschlagen: ${vorgeschlagen}. Stimmt das nicht, tippe die richtige an.`,
        standard: 'Die Ausführung war auf dem Foto nicht zu erkennen. Bitte prüfen.',
      }[vorschlag.grund] || '';
      const name = z.voll?.name || k.name;
      const offiziell = api.holeVerzeichnis()[setIdAusKartenId(k.id)]?.offiziell || 0;
      const voll999 = (eigene?.varianten[gewaehlt] || 0) >= 999;
      return `${grossesBild(k, z.voll)}
        ${titel(esc(name))}
        <p class="klein">${esc(z.voll?.set?.name || setName(k))} · Nr. ${esc(k.localId)}${offiziell ? '/' + offiziell : ''}${z.voll?.rarity ? ' · ' + esc(z.voll.rarity) : ''}</p>
        ${eigene ? `<p class="klein">Schon in deiner Sammlung: ${anzahl(eigene)}×</p>` : ''}
        ${z.laedt ? '<p class="klein">Lade Ausführungen …</p>' : `<h3 id="scan-ausfuehrung">Ausführung</h3>
        <div class="wahl" role="group" aria-labelledby="scan-ausfuehrung"${warum ? ' aria-describedby="scan-warum"' : ''}>${angeboten.map((v) => `<button data-variante="${v}" aria-pressed="${v === gewaehlt}">${VARIANTEN_NAMEN[v]}</button>`).join('')}</div>
        ${warum ? `<p class="klein" id="scan-warum">${warum}</p>` : ''}`}
        <p><button class="knopf" data-eintragen${z.laedt || voll999 ? ' disabled' : ''}>Eintragen</button> ${fotoKnopf('Neues Foto', 'knopf zweit')}</p>
        <p><button class="textknopf" data-andere>Das ist eine andere Karte</button></p>
        ${gelesenZeile()}`;
    }
    case 'auswahl':
      return `${titel('Welche Karte ist es?')}
        ${gelesenZeile()}
        <div class="raster scan-raster">${z.liste.map(({ karte: k }, i) => `<button class="scan-wahl" data-wahl="${i}">
          <span class="kachel-bild${bildHtml(k).englisch ? ' englisch' : ''}">${bildHtml(k).html}</span>
          <span class="kachel-text"><span class="kachel-name">${esc(k.name)}</span><span class="kachel-zeile">${esc(setName(k))} · ${esc(k.localId)}</span></span>
        </button>`).join('')}</div>
        <p>${fotoKnopf('Neues Foto', 'knopf zweit')} ${weiterKnopf()}</p>`;
    case 'eingetragen':
      return `${titel('Eingetragen')}
        <p><b>${esc(z.name)}</b> · ${VARIANTEN_NAMEN[z.variante]} – jetzt ${z.stueck}× in deiner Sammlung.</p>
        <p>${fotoKnopf('Nächste Karte')} <button class="knopf zweit" data-zu>Fertig</button></p>
        <p><button class="textknopf" data-rueckgaengig>Rückgängig</button></p>`;
    case 'nichts': {
      const gelesen = gelesenText(z.erkannt);
      const tipp = TIPPS[z.erkannt?.problem] || '';
      const texte = {
        keineKarte: `Auf dem Foto war keine Pokémon-Karte von vorn zu erkennen. ${tipp}`,
        unlesbar: `Name und Nummer der Karte waren nicht zu lesen. ${tipp || 'Versuch es mit einem neuen Foto.'}`,
        nichtGefunden: `Zu „${esc(gelesen)}“ gibt es in der Kartendatenbank keine passende Karte. ${tipp}`,
        datenbank: `${esc(z.text || '')}${gelesen ? ` Abgelesen wurde: ${esc(gelesen)}.` : ''}`,
        falsch: 'Dann such die Karte von Hand – oder versuch es mit einem neuen Foto.',
      };
      return `${titel(z.grund === 'falsch' ? 'Andere Karte' : z.grund === 'datenbank' ? 'Karte gelesen, aber nicht gefunden' : 'Nicht erkannt')}
        <p>${texte[z.grund]}</p>
        <p>${fotoKnopf('Neues Foto')} ${weiterKnopf()}</p>
        <p>${MEDIATHEK}</p>`;
    }
    case 'fehler':
      return `${titel('Das hat nicht geklappt')}
        <p>${esc(z.text)}</p>
        <p>${z.nochmal && foto ? '<button class="knopf" data-nochmal>Noch einmal versuchen</button> ' : ''}${z.konto ? '<a class="knopf" href="#/mehr">Zum Konto</a> ' : fotoKnopf('Neues Foto', z.nochmal && foto ? 'knopf zweit' : 'knopf')} <button class="knopf zweit" data-zu>Schließen</button></p>`;
    default:
      return '';
  }
}

// Liegt gerade ein Finger (oder die Maustaste) auf dem Blatt, wartet das Neuzeichnen bis zum Loslassen: Sonst
// verschwände der Knopf unter dem Finger, und der Tipp ginge verloren (z. B. wenn in dem Moment die Kartendaten ankommen).
let gedrueckt = false;
let zeichnenOffen = false;
let notUhr = null;
function beimLoslassen() {
  if (!gedrueckt) return;
  gedrueckt = false;
  // erst nach dem Klick, der auf das Loslassen folgt
  setTimeout(() => {
    if (zeichnenOffen && !gedrueckt) zeichnen();
  }, 0);
}

function zeichnen() {
  if (!blatt || z.art === 'zu') return;
  if (gedrueckt) {
    zeichnenOffen = true;
    // Sicherheitsnetz: Meldet der Browser das Loslassen einmal nicht, darf das Blatt nicht stehen bleiben.
    notUhr = notUhr || setTimeout(() => {
      notUhr = null;
      gedrueckt = false;
      if (zeichnenOffen) zeichnen();
    }, 800);
    return;
  }
  clearTimeout(notUhr);
  notUhr = null;
  zeichnenOffen = false;
  // Wer gerade eine Ausführung gewählt hat, bleibt auf diesem Knopf.
  const variante = blatt.contains(document.activeElement) ? document.activeElement.dataset?.variante : null;
  blatt.innerHTML = huelle(inhalt());
  // Sonst bekommt die Überschrift den Fokus: VoiceOver liest den neuen Stand vor, die Tastatur beginnt oben im Blatt.
  (blatt.querySelector(variante ? `[data-variante="${variante}"]` : 'h2') || blatt.querySelector('h2'))?.focus({ preventScroll: true });
}
