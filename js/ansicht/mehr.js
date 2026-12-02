// Übernahme aus anderen Apps, Sicherung, Wiederherstellung, Diagnose.
import { holeStand, exportieren, ersetzen, leeren, importieren, holeVorher, zurueckholen, preiseAktualisieren,
  sicherungGespeichert, letzteSicherung, holeSpeicherProblem, speicherBelegung, startZustand } from '../zustand.js';
import { kennzahlen } from '../logik/sammlung.js';
import { arcaLesen } from '../logik/import.js';
import { esc, melden, datumKurz } from './hilfen.js';
import { fehlerProtokoll, geladeneVersion } from '../wache.js';

let wurzel = null;
let vorschau = null; // { karten, bericht, dateiname }

export function zeigen(el) {
  wurzel = el;
  vorschau = null;
  zeichnen();
}

function zeichnen() {
  const stand = holeStand();
  const { stueck, verschiedene } = kennzahlen(stand);
  const vorher = holeVorher();
  const vorherZahl = vorher ? kennzahlen(vorher.stand).stueck : 0;
  const gesichert = letzteSicherung();
  const tage = gesichert ? Math.floor((Date.now() - gesichert) / 86400000) : null;
  wurzel.innerHTML = `<h1>Mehr</h1>
    <section class="karte-block" id="import-block">
      <h2>Sammlung aus Arca übernehmen</h2>
      ${vorschau ? vorschauHtml(verschiedene) : `<p>Exportiere in Arca deine Sammlung als CSV-Datei und wähle sie hier aus. Vor dem Übernehmen siehst du, was in der Datei steckt.</p>
      <p><label class="knopf">CSV-Datei auswählen<input type="file" id="csv" accept=".csv,text/csv,text/plain" hidden></label></p>`}
    </section>
    ${vorher ? `<section class="karte-block">
      <h2>Letzten großen Schritt zurücknehmen</h2>
      <p>${esc(vorher.grund)} am ${datumKurz(vorher.zeit)}. Davor hattest du ${vorherZahl} ${vorherZahl === 1 ? 'Karte' : 'Karten'}.</p>
      <p><button class="knopf zweit" id="zurueck">Stand von davor zurückholen</button></p>
    </section>` : ''}
    <section class="karte-block">
      <h2>Sicherung</h2>
      <p>Deine Sammlung liegt nur auf diesem Gerät. Speichere regelmäßig eine Sicherungsdatei, damit nichts verloren geht.</p>
      <p class="klein">${stueck ? (gesichert ? `Letzte Sicherungsdatei: ${tage === 0 ? 'heute' : tage === 1 ? 'gestern' : 'vor ' + tage + ' Tagen'}.` : 'Du hast noch keine Sicherungsdatei gespeichert.') : ''}</p>
      <p><button class="knopf" id="export"${stueck ? '' : ' disabled'}>Sicherung speichern</button>
         <label class="knopf zweit">Sicherung einspielen<input type="file" id="import" accept="application/json,.json" hidden></label></p>
    </section>
    <section class="karte-block">
      <h2>Über die App</h2>
      <p>Kartenmappe${geladeneVersion() ? ' ' + esc(geladeneVersion()) : ''}. Kartendaten und Bilder kommen von <a href="https://tcgdex.dev" target="_blank" rel="noopener">TCGdex</a>, die Preise von Cardmarket (Trendpreis in Euro, täglich aktualisiert).</p>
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
  const beim = (wahl, ereignis, tun) => wurzel.querySelector(wahl)?.addEventListener(ereignis, tun);
  beim('#csv', 'change', csvGewaehlt);
  beim('#uebernehmen-ersetzen', 'click', () => uebernehmen('ersetzen'));
  beim('#uebernehmen-hinzu', 'click', () => uebernehmen('hinzu'));
  beim('#vorschau-abbrechen', 'click', () => {
    vorschau = null;
    zeichnen();
  });
  beim('#zurueck', 'click', () => {
    if (!confirm('Den Stand von davor zurückholen? Alles, was du seitdem geändert hast, geht dabei verloren.')) return;
    melden(zurueckholen() ? 'Stand zurückgeholt' : 'Es gibt keinen früheren Stand mehr');
  });
  beim('#export', 'click', sichern);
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
    if (confirm(`Wirklich alle ${stueck} Karten und den Wertverlauf löschen?`)) {
      leeren();
      melden('Sammlung gelöscht – unter „Mehr“ lässt sie sich zurückholen');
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
    ${verschiedeneBisher ? `<p class="klein">Du hast schon ${verschiedeneBisher} verschiedene Karten. „Ersetzen“ tauscht sie gegen die Datei aus, „Hinzufügen“ zählt die Mengen aus der Datei dazu. Beides lässt sich danach hier zurücknehmen.</p>` : ''}`;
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

async function uebernehmen(modus) {
  if (!vorschau) return;
  const { karten, bericht } = vorschau;
  vorschau = null;
  importieren(karten, modus);
  melden(`${bericht.exemplare} Karten übernommen – Bilder und Preise werden geladen`);
  location.hash = '#/sammlung';
  // Bilder, Seltenheit und aktuelle Preise nachladen.
  const { fehler, gesamt, abgebrochen } = await preiseAktualisieren();
  if (abgebrochen) melden('Keine Verbindung – Bilder und Preise kommen beim nächsten Aktualisieren');
  else melden(fehler ? `${gesamt - fehler} von ${gesamt} Karten vervollständigt` : 'Alle Karten vervollständigt');
}

function diagnose() {
  const stand = holeStand();
  const { stueck, verschiedene } = kennzahlen(stand);
  const fehler = fehlerProtokoll();
  return [
    `Kartenmappe ${geladeneVersion() || '?'}`,
    `Karten: ${stueck} (${verschiedene} verschiedene), Verlaufstage: ${stand.verlauf.length}`,
    `Speicher: ${Math.round(speicherBelegung() / 1024)} KB, Start: ${startZustand}, Problem: ${holeSpeicherProblem() || 'keins'}`,
    `Preise zuletzt: ${stand.preiseStand ? new Date(stand.preiseStand).toISOString() : 'nie'}`,
    `Als App installiert: ${matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'ja' : 'nein'}, online: ${navigator.onLine}`,
    `Gerät: ${navigator.userAgent}`,
    `Fehler seit dem Öffnen: ${fehler.length ? '\n' + fehler.join('\n') : 'keine'}`,
  ].join('\n');
}

function sichern() {
  const blob = new Blob([exportieren()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kartenmappe-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  sicherungGespeichert();
  zeichnen();
}

async function einspielen(e) {
  const datei = e.target.files[0];
  e.target.value = '';
  if (!datei) return;
  let roh;
  try {
    roh = JSON.parse(await datei.text());
  } catch {
    return alert('Das ist keine Sicherungsdatei der Kartenmappe. Für einen Export aus Arca nimm oben „CSV-Datei auswählen“.');
  }
  const anzahlNeu = roh && typeof roh.karten === 'object' && roh.karten ? Object.keys(roh.karten).length : 0;
  if (!anzahlNeu) return alert('In der Datei sind keine Karten.');
  const { verschiedene } = kennzahlen(holeStand());
  if (verschiedene && !confirm(`Die Sicherung (${anzahlNeu} verschiedene Karten) ersetzt deine jetzige Sammlung (${verschiedene}). Fortfahren?`)) return;
  ersetzen(roh);
  melden('Sicherung eingespielt');
}

export function aktualisieren() {
  if (wurzel?.isConnected && wurzel.querySelector('#export') && !vorschau) zeichnen();
}
