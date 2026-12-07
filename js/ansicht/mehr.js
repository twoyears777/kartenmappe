// Übernahme aus anderen Apps, Sicherung, Wiederherstellung, Diagnose.
import { holeStand, exportieren, ersetzen, leeren, importieren, holeVorherListe, holeTagesstand, zurueckholen, preiseNeuAbrufen, AUS_KONTO,
  sicherungGespeichert, letzteSicherung, holeSpeicherProblem, speicherBelegung, startZustand, istNurZumAnsehen } from '../zustand.js';
import { kennzahlen, ergaenzen, unvollstaendige, istNeuer, kenntEtiketten, inhalt } from '../logik/sammlung.js';
import { arcaLesen } from '../logik/import.js';
import { esc, melden, datumKurz } from './hilfen.js';
import { fehlerProtokoll, geladeneVersion, speicherDauerhaft, beiDauerhaft } from '../wache.js';
import * as kontoBereich from './konto.js';
import { holeStatus } from '../abgleich-dienst.js';
import { groesse as gedaechtnisGroesse } from '../daten/preisgedaechtnis.js';
import { anzahl as bilderImLager } from '../daten/bildlager.js';
import { preisbasis } from '../daten/einstellungen.js';
import { holeVerzeichnis } from '../daten/api.js';
import { SET_KUERZEL } from '../daten/kuerzel.js';
import { alsCsv } from '../logik/tabelle.js';
import { BASEN } from '../logik/preise.js';

let lagerZahl = null; // Bilder der eigenen Karten auf dem Gerät (wird beim Öffnen ermittelt)

let wurzel = null;
let vorschau = null; // { karten, bericht, dateiname }

export function zeigen(el) {
  wurzel = el;
  vorschau = null;
  zeichnen();
  bilderImLager().then((n) => {
    lagerZahl = n;
    const pre = wurzel?.isConnected && wurzel.querySelector('#diagnose');
    if (pre) pre.textContent = diagnose();
  });
}

function zeichnen() {
  const stand = holeStand();
  const { stueck, verschiedene } = kennzahlen(stand);
  const fruehere = fruehereStaende(stand);
  const gesichert = letzteSicherung();
  const tage = gesichert ? Math.floor((Date.now() - gesichert) / 86400000) : null;
  const angemeldet = !['aus', 'abgelaufen'].includes(holeStatus().art);
  wurzel.innerHTML = `<h1>Mehr</h1>
    <div id="konto-platz"></div>
    <section class="karte-block" id="import-block">
      <h2>Sammlung aus Arca übernehmen</h2>
      ${vorschau ? vorschauHtml(verschiedene) : `<p>Exportiere in Arca deine Sammlung als CSV-Datei und wähle sie hier aus. Vor dem Übernehmen siehst du, was in der Datei steckt.</p>
      <p><label class="knopf">CSV-Datei auswählen<input type="file" id="csv" accept=".csv,text/csv,text/plain" hidden></label></p>`}
    </section>
    ${fruehere.length ? `<section class="karte-block" id="fruehere">
      <h2>Frühere Stände auf diesem Gerät</h2>
      <p>Vor jedem großen Schritt (Import, Sicherung einspielen, Löschen, Zurückholen) hebt die App den Stand von davor auf – die letzten drei – und dazu den Stand vom Beginn des Tages.</p>
      <ul class="staende">${fruehere.map((f, i) => `<li><span><b>${esc(f.titel)}</b><span class="klein">${esc(f.zeile)}</span></span>
        <button class="knopf zweit" data-zurueck="${i}"${f.welcher === 1 ? ' id="zurueck"' : ''} aria-label="${esc(f.titel)}: zurückholen">Zurückholen</button></li>`).join('')}</ul>
    </section>` : ''}
    <section class="karte-block">
      <h2>Sicherungsdatei</h2>
      <p>${angemeldet ? 'Deine Sammlung wird im Konto gesichert. Eine Sicherungsdatei ist zusätzlich möglich, z. B. zum Aufheben außerhalb der App.' : 'Deine Sammlung liegt nur auf diesem Gerät. Melde dich oben an oder speichere regelmäßig eine Sicherungsdatei, damit nichts verloren geht.'}</p>
      <p class="klein">${stueck ? (gesichert ? `Zuletzt als Datei exportiert: ${tage === 0 ? 'heute' : tage === 1 ? 'gestern' : 'vor ' + tage + ' Tagen'}.` : 'Du hast noch keine Sicherungsdatei gespeichert.') : ''}</p>
      ${!angemeldet && stueck && speicherDauerhaft() === 'nein' ? `<p class="klein" id="nicht-dauerhaft">Dieser Browser sagt nicht zu, die Daten dauerhaft zu behalten: Er darf sie von selbst löschen, etwa wenn der Platz knapp wird oder du die Seite länger nicht öffnest. Sicherer ist es, die App zum Home-Bildschirm hinzuzufügen, dich anzumelden oder regelmäßig eine Sicherungsdatei zu speichern.</p>` : ''}
      <p><button class="knopf" id="export"${stueck ? '' : ' disabled'}>Sicherung speichern</button>
         <label class="knopf zweit">Sicherung einspielen<input type="file" id="import" accept="application/json,.json" hidden></label></p>
    </section>
    <section class="karte-block">
      <h2>Sammlung als Tabelle</h2>
      <p>Alle Karten mit Ausführung, Anzahl, Preis (${esc(BASEN[preisbasis()])}), Wert, deinen Etiketten und deinen Angaben zu einzelnen Exemplaren, zum Öffnen in Excel, Numbers oder Google Sheets.</p>
      <p><button class="knopf zweit" id="tabelle"${stueck ? '' : ' disabled'}>Als Tabelle speichern (CSV)</button></p>
    </section>
    <section class="karte-block">
      <h2>Über die App</h2>
      <p>Kartenmappe${geladeneVersion() ? ' ' + esc(geladeneVersion()) : ''}. Kartendaten und Bilder kommen von <a href="https://tcgdex.dev" target="_blank" rel="noopener">TCGdex</a>, die Preise von Cardmarket (Trendpreis in Euro, täglich aktualisiert).</p>
      <p class="klein">Wo deine Daten liegen: Die Sammlung liegt auf diesem Gerät und, wenn du angemeldet bist, in deinem Konto. Beim Foto-Scan (nur mit Konto) geht das Foto zum Erkennen über den Konto-Server an Anthropic (Anbieter des KI-Modells Claude, USA); die Kartenmappe speichert es nicht. Im Konto gemerkt wird dabei nur, welche Ausführung vorgeschlagen und welche eingetragen wurde.</p>
      <p class="klein">Private, nicht kommerzielle App. Keine Verbindung zu Nintendo, The Pokémon Company oder Cardmarket. Pokémon und alle Kartenbilder sind Eigentum der jeweiligen Rechteinhaber.</p>
      <details><summary>Diagnose</summary>
        <pre id="diagnose">${esc(diagnose())}</pre>
        <p><button class="knopf zweit" id="diagnose-kopieren">Diagnose kopieren</button></p>
      </details>
    </section>
    <section class="karte-block">
      <h2>Zurücksetzen</h2>
      <p><button class="knopf gefahr" id="leeren"${stueck ? '' : ' disabled'}>Sammlung löschen</button></p>
    </section>`;
  wurzel.querySelector('#konto-platz').replaceWith(kontoBereich.element());
  const beim = (wahl, ereignis, tun) => wurzel.querySelector(wahl)?.addEventListener(ereignis, tun);
  beim('#csv', 'change', csvGewaehlt);
  beim('#uebernehmen-ersetzen', 'click', () => uebernehmen('ersetzen'));
  beim('#uebernehmen-hinzu', 'click', () => uebernehmen('hinzu'));
  beim('#vorschau-abbrechen', 'click', () => {
    vorschau = null;
    zeichnen();
  });
  for (const knopf of wurzel.querySelectorAll('[data-zurueck]')) {
    knopf.addEventListener('click', () => {
      const f = fruehere[Number(knopf.dataset.zurueck)];
      if (!f || nurAnsehen()) return;
      const frage = f.dazu
        ? 'Die frühere Sammlung dieses Geräts zurückholen? Sie kommt zu deiner jetzigen Sammlung dazu; es wird nichts entfernt.'
        : `Diesen Stand (${f.karten}) zurückholen? Er ersetzt deine jetzige Sammlung; die wird vorher aufgehoben und steht danach hier in der Liste.` + (angemeldet ? ' Das gilt dann auch im Konto und auf deinen anderen Geräten.' : '');
      if (!confirm(frage)) return;
      melden(zurueckholen(f.welcher) ? 'Stand zurückgeholt' : 'Diesen Stand gibt es nicht mehr');
    });
  }
  beim('#export', 'click', sichern);
  beim('#export-vorher', 'click', sichern);
  beim('#tabelle', 'click', tabelleSpeichern);
  beim('#import', 'change', einspielen);
  beim('#diagnose-kopieren', 'click', async () => {
    try {
      await navigator.clipboard.writeText(diagnose());
      melden('Diagnose kopiert');
    } catch {
      melden('Kopieren nicht möglich – bitte den Text markieren');
    }
  });
  beim('#leeren', 'click', () => {
    if (nurAnsehen()) return;
    if (confirm(`Wirklich alle ${stueck} Karten und den Wertverlauf löschen?${angemeldet ? ' Du bist angemeldet: Die Sammlung wird damit auch im Konto und auf deinen anderen Geräten gelöscht.' : ''}`)) {
      melden(leeren() ? 'Sammlung gelöscht – unter „Mehr“ lässt sie sich zurückholen' : 'Sammlung gelöscht.' + OHNE_RUECKWEG);
    }
  });
}

function vorschauHtml(verschiedeneBisher) {
  const b = vorschau.bericht;
  return `<p><b>${esc(vorschau.dateiname)}</b></p>
    <ul class="bericht">
      <li><b>${b.exemplare}</b> ${b.exemplare === 1 ? 'Karte' : 'Karten'} (${b.verschiedene} verschiedene) aus ${b.sets.length} ${b.sets.length === 1 ? 'Set' : 'Sets'}</li>
      ${b.sets.slice(0, 8).map((s) => `<li class="ein">${esc(s.name || s.id)}: ${s.karten}</li>`).join('')}
      ${b.sets.length > 8 ? `<li class="ein">… und ${b.sets.length - 8} weitere Sets</li>` : ''}
      ${b.uebersprungen.length ? `<li class="warn"><b>${b.uebersprungen.length}</b> ${b.uebersprungen.length === 1 ? 'Zeile wird' : 'Zeilen werden'} nicht übernommen:</li>
        ${b.uebersprungen.slice(0, 10).map((u) => `<li class="ein">Zeile ${u.zeile}, ${esc(u.name)}: ${esc(u.grund)}</li>`).join('')}
        ${b.uebersprungen.length > 10 ? `<li class="ein">… und ${b.uebersprungen.length - 10} weitere</li>` : ''}` : '<li>Alle Zeilen der Datei werden übernommen.</li>'}
      ${b.hinweise.slice(0, 5).map((h) => `<li class="ein">${esc(h)}</li>`).join('')}
    </ul>
    <p>${verschiedeneBisher
      ? `<button class="knopf" id="uebernehmen-ersetzen">Sammlung damit ersetzen</button><button class="knopf zweit" id="uebernehmen-hinzu">Zur Sammlung hinzufügen</button>`
      : `<button class="knopf" id="uebernehmen-ersetzen">Übernehmen</button>`}
      <button class="knopf zweit" id="vorschau-abbrechen">Abbrechen</button></p>
    ${verschiedeneBisher ? `<p class="klein">Du hast schon ${verschiedeneBisher} verschiedene Karten. „Ersetzen“ tauscht sie gegen die Datei aus, „Hinzufügen“ zählt die Mengen aus der Datei dazu. Beides lässt sich danach hier zurücknehmen.${['aus', 'abgelaufen'].includes(holeStatus().art) ? '' : ' Du bist angemeldet: Die Änderung gilt auch im Konto und auf deinen anderen Geräten.'}</p>
    ${['aus', 'abgelaufen'].includes(holeStatus().art) ? `<p class="klein">Deine jetzige Sammlung liegt nur auf diesem Gerät. <button class="knopf zweit" id="export-vorher">Vorher Sicherung speichern</button></p>` : ''}` : ''}`;
}

async function csvGewaehlt(e) {
  const datei = e.target.files[0];
  e.target.value = '';
  if (!datei) return;
  if (datei.size > 20 * 1024 * 1024) return melden('Die Datei ist zu groß für einen Sammlungs-Export');
  try {
    const { karten, bericht } = arcaLesen(await datei.text());
    vorschau = { karten, bericht, dateiname: datei.name };
    zeichnen();
    wurzel.querySelector('#import-block').scrollIntoView({ block: 'start' });
  } catch (fehler) {
    alert(fehler.message || 'Die Datei konnte nicht gelesen werden.');
  }
}

const OHNE_RUECKWEG = ' Achtung: Der Stand von davor ließ sich nicht aufheben (Speicher voll).';

// Dieses Fenster läuft mit einer älteren App-Version als der gespeicherte Stand (oben steht dazu ein Hinweis mit
// „Jetzt laden“): Große Schritte und Sicherungsdateien gibt es erst nach dem Neuladen wieder.
function nurAnsehen() {
  if (!istNurZumAnsehen()) return false;
  alert('Deine Sammlung wurde mit einer neueren Version der App gespeichert. Lade die App neu (oben „Jetzt laden“), dann geht das wieder. Bis dahin bleibt alles unverändert.');
  return true;
}

// Was sich auf diesem Gerät zurückholen lässt: die aufgehobenen Stände (jüngster zuerst) und der Stand vom Tagesbeginn.
// Stände, die der jetzigen Sammlung gleichen, stehen nicht in der Liste.
function fruehereStaende(stand) {
  const jetzt = inhalt(stand);
  const zahl = (s) => {
    const { stueck, verschiedene } = kennzahlen(s);
    return `${stueck} ${stueck === 1 ? 'Karte' : 'Karten'}, ${verschiedene} verschiedene`;
  };
  const uhr = (zeit) => new Date(zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const liste = [];
  for (const v of holeVorherListe()) {
    if (inhalt(v.stand) === jetzt) continue;
    liste.push({ welcher: v.nr, dazu: v.grund === AUS_KONTO, karten: zahl(v.stand), titel: `Vor: ${v.grund || 'großem Schritt'}`, zeile: `${datumKurz(v.zeit)}, ${uhr(v.zeit)} Uhr · ${zahl(v.stand)}` });
  }
  const tag = holeTagesstand();
  if (tag && Object.keys(tag.stand.karten).length && inhalt(tag.stand) !== jetzt) {
    liste.push({ welcher: 'tag', dazu: false, karten: zahl(tag.stand), titel: 'Beginn des Tages', zeile: `${tag.datum ? datumKurz(tag.datum) + ' · ' : ''}${zahl(tag.stand)}` });
  }
  return liste;
}

async function uebernehmen(modus) {
  if (!vorschau) return;
  if (nurAnsehen()) return;
  const { karten, bericht } = vorschau;
  vorschau = null;
  const rueckholbar = importieren(karten, modus);
  melden(`${bericht.exemplare} Karten übernommen – Bilder und Preise werden geladen.${rueckholbar ? '' : OHNE_RUECKWEG}`);
  location.hash = '#/sammlung';
  // Bilder, Seltenheit und aktuelle Preise nachladen – mit allen eben übernommenen Karten.
  const { abgebrochen } = await preiseNeuAbrufen();
  const offen = unvollstaendige(holeStand()).length;
  if (abgebrochen) melden('Kartendatenbank nicht erreichbar – Bilder und Preise werden nachgeholt');
  else melden(offen ? `${offen} Karten konnten noch nicht vervollständigt werden – das wird nachgeholt` : 'Alle Karten vervollständigt');
}

function diagnose() {
  const stand = holeStand();
  const { stueck, verschiedene } = kennzahlen(stand);
  const fehler = fehlerProtokoll();
  return [
    `Kartenmappe ${geladeneVersion() || '?'}`,
    `Karten: ${stueck} (${verschiedene} verschiedene), Verlaufstage: ${stand.verlauf.length}`,
    `Speicher: ${Math.round(speicherBelegung() / 1024)} KB, Start: ${startZustand}, Problem: ${holeSpeicherProblem() || 'keins'}`,
    `Konto: ${holeStatus().art}${holeStatus().text ? ' (' + holeStatus().text + ')' : ''}`,
    `Preise zuletzt: ${stand.preiseStand ? new Date(stand.preiseStand).toISOString() : 'nie'}, Basis: ${preisbasis()}`,
    `Preisgedächtnis: ${gedaechtnisGroesse().karten} Karten, ${gedaechtnisGroesse().punkte} Punkte · Bilder auf dem Gerät: ${lagerZahl ?? '?'}`,
    `Als App installiert: ${matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'ja' : 'nein'}, online: ${navigator.onLine}, Speicher dauerhaft: ${speicherDauerhaft()}`,
    `Gerät: ${navigator.userAgent}`,
    `Fehler seit dem Öffnen: ${fehler.length ? '\n' + fehler.join('\n') : 'keine'}`,
  ].join('\n');
}

// Bietet eine Datei zum Speichern an. Als Homebildschirm-App auf dem iPhone ist ein normaler Download unzuverlässig:
// dort über „Teilen“ (→ „In Dateien sichern“). Rückgabe: false, wenn abgebrochen wurde (nichts gespeichert).
async function dateiAnbieten(text, name, typ, titel) {
  if (navigator.standalone === true && navigator.canShare) {
    try {
      const datei = new File([text], name, { type: typ });
      if (navigator.canShare({ files: [datei] })) {
        await navigator.share({ files: [datei], title: titel });
        return true;
      }
    } catch (fehler) {
      if (fehler?.name === 'AbortError') return false; // abgebrochen: nichts gespeichert
      // sonst: auf dem normalen Weg versuchen
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: typ }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); // spät freigeben: der Browser fragt evtl. erst nach
  return true;
}

// Datum im Dateinamen nach Ortszeit (toISOString wäre UTC: nach Mitternacht stünde dort noch der Vortag)
const heute = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function sichern() {
  if (nurAnsehen()) return;
  if (!(await dateiAnbieten(exportieren(), `kartenmappe-${heute()}.json`, 'application/json', 'Kartenmappe-Sicherung'))) return;
  sicherungGespeichert();
  zeichnen();
}

// Sammlung als Tabelle (CSV) für Excel, Numbers oder Google Sheets. Zählt nicht als Sicherung (lässt sich nicht einspielen).
async function tabelleSpeichern() {
  const kuerzel = (setId) => holeVerzeichnis()[setId]?.kuerzel || SET_KUERZEL[setId] || '';
  const text = alsCsv(holeStand(), { basis: preisbasis(), kuerzel });
  if (await dateiAnbieten(text, `kartenmappe-${heute()}.csv`, 'text/csv', 'Kartenmappe-Tabelle')) melden('Tabelle gespeichert');
}

async function einspielen(e) {
  const datei = e.target.files[0];
  e.target.value = '';
  if (!datei || nurAnsehen()) return;
  // Eine Sicherung mit einigen tausend Karten hat 1–2 MB. Größeres ist keine Sicherung der Kartenmappe und würde das
  // Gerät beim Einlesen nur ausbremsen.
  if (datei.size > 20 * 1024 * 1024) return alert('Die Datei ist zu groß für eine Sicherung der Kartenmappe. Deine Sammlung bleibt unverändert.');
  let neu;
  let zuNeu = false;
  let ohneEtiketten = false;
  try {
    const roh = JSON.parse(await datei.text());
    if (!roh || typeof roh !== 'object' || !roh.karten) throw new Error('fremd');
    zuNeu = istNeuer(roh);
    ohneEtiketten = !kenntEtiketten(roh); // Sicherung von vor 0.9.0: Karten, die bleiben, behalten ihre Etiketten
    neu = ergaenzen(roh);
  } catch {
    return alert('Das ist keine Sicherungsdatei der Kartenmappe. Für einen Export aus Arca nimm oben „CSV-Datei auswählen“.');
  }
  // Aus einer neueren Version der App: Beim Einspielen ginge verloren, was diese Version noch nicht kennt.
  if (zuNeu) return alert('Diese Sicherung stammt aus einer neueren Version der App. Lade die App neu (oben erscheint dann „Jetzt laden“) und spiele sie danach ein. Deine Sammlung bleibt unverändert.');
  // Gezählt wird, was nach der Prüfung wirklich übrig bleibt – nicht, was in der Datei zu stehen scheint.
  const anzahlNeu = kennzahlen(neu).verschiedene;
  if (!anzahlNeu) return alert('In der Datei sind keine lesbaren Karten. Deine Sammlung bleibt unverändert.');
  const { verschiedene } = kennzahlen(holeStand());
  const imKonto = ['aus', 'abgelaufen'].includes(holeStatus().art) ? '' : ' Du bist angemeldet: Das gilt dann auch im Konto und auf deinen anderen Geräten.';
  if (verschiedene && !confirm(`Die Sicherung (${anzahlNeu} verschiedene Karten) ersetzt deine jetzige Sammlung (${verschiedene}).${imKonto} Fortfahren?`)) return;
  const rueckholbar = ersetzen(neu, undefined, { ohneEtiketten });
  melden('Sicherung eingespielt.' + (rueckholbar ? '' : OHNE_RUECKWEG));
}

kontoBereich.beiWechsel(() => aktualisieren());
beiDauerhaft(() => aktualisieren()); // die Antwort des Browsers kommt erst kurz nach dem Start

export function aktualisieren() {
  // Nicht neu zeichnen, während eine Import-Vorschau offen ist oder jemand im Konto-Formular tippt.
  if (wurzel?.isConnected && wurzel.querySelector('#export') && !vorschau && !kontoBereich.wirdBenutzt()) zeichnen();
}
