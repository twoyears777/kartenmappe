// Konto-Bereich unter „Mehr“: anmelden, Zustand der Sicherung, frühere Stände, abmelden.
// Der Bereich ist ein eigenes, dauerhaftes Element, damit Eingaben beim Neuzeichnen der Seite nicht verloren gehen.
import * as dienst from '../abgleich-dienst.js';
import { esc, melden, datumKurz } from './hilfen.js';
import { scanQuote } from '../daten/einstellungen.js';

const el = document.createElement('section');
el.className = 'karte-block';
el.id = 'konto-block';

let ansicht = 'haupt';   // 'haupt' | 'passwort' | 'staende'
let beschaeftigt = false;
let meldung = '';        // Fehlertext im Formular
let staende = null;      // geladene frühere Stände
let eingabe = { name: '', passwort: '' };
let neuesPasswort = '';  // Eingabe im Formular „Passwort ändern“, bleibt nach einem Fehler stehen
let letzterKnopf = null; // zuletzt gedrückter Absende-Knopf (ältere iPhones nennen ihn beim Absenden nicht) // zuletzt abgeschickte Anmeldedaten, damit sie nach einem Fehler stehen bleiben

export const element = () => el;
export const wirdBenutzt = () => el.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);

function uhrzeit(ms) {
  const d = new Date(ms);
  const heute = new Date().toDateString() === d.toDateString();
  return (heute ? '' : datumKurz(ms) + ', ') + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr';
}

function statusZeile(s) {
  switch (s.art) {
    case 'bereit': return `<span class="punkt gut"></span>Gesichert um ${esc(uhrzeit(s.zeit))}`;
    case 'offen': return '<span class="punkt"></span>Änderungen werden gleich gesichert …';
    case 'laeuft': return '<span class="punkt"></span>Gleiche ab …';
    case 'offline': return `<span class="punkt warn"></span>Wartet auf Internet. Deine Änderungen bleiben auf dem Gerät und werden nachgereicht.${s.zeit ? ' Zuletzt gesichert um ' + esc(uhrzeit(s.zeit)) + '.' : ''}`;
    case 'fehler': return `<span class="punkt warn"></span>${esc(s.text)} Es wird von selbst erneut versucht.`;
    default: return '';
  }
}

// Foto-Scan: wie oft die vorgeschlagene Ausführung (Normal, Holo, Reverse) gleich stimmte – Stand des letzten Scans.
function scanZeile() {
  const q = scanQuote(dienst.konto.sitzung()?.nutzer);
  if (!q) return '';
  return `<p class="klein" id="scan-quote">Foto-Scan: Bei ${q.treffer} von ${q.faelle} ${q.faelle === 1 ? 'Karte' : 'Karten'} mit mehreren Ausführungen stimmte der Vorschlag gleich. Aus deinen Korrekturen lernt die App dazu.</p>`;
}

export function zeichnen() {
  const s = dienst.holeStatus();
  const gesperrt = beschaeftigt ? ' disabled' : '';
  const fehler = meldung ? `<p class="formfehler" role="alert">${esc(meldung)}</p>` : '';

  if (s.art === 'aus' || s.art === 'abgelaufen') {
    el.innerHTML = `<h2>Konto</h2>
      <p>${s.art === 'abgelaufen' ? esc(s.text || 'Bitte melde dich neu an.') : 'Mit einem Konto wird deine Sammlung von selbst gesichert und ist auf all deinen Geräten gleich. Ohne Konto bleibt sie nur auf diesem Gerät.'}</p>
      <form id="konto-form" novalidate>
        <label>Nutzername<input name="name" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="24" required></label>
        <label>Passwort<input name="passwort" type="password" autocomplete="current-password" maxlength="72" required></label>
        ${fehler}
        <p><button class="knopf" type="submit" data-art="anmelden"${gesperrt}>${beschaeftigt ? 'Einen Moment …' : 'Anmelden'}</button>
           <button class="knopf zweit" type="submit" data-art="neu"${gesperrt}>Neues Konto anlegen</button></p>
      </form>
      <p class="klein">Das Konto braucht keine E-Mail-Adresse. Deshalb lässt sich ein vergessenes Passwort nicht zurücksetzen – speichere es am besten im Passwortmanager deines Geräts.</p>`;
    // Werte als Eigenschaft setzen (nicht ins HTML schreiben), damit das Passwort nie im Seitentext steht.
    el.querySelector('[name="name"]').value = eingabe.name;
    el.querySelector('[name="passwort"]').value = eingabe.passwort;
    return;
  }

  if (s.art === 'klaeren') {
    el.innerHTML = `<h2>Konto</h2>
      <p>Angemeldet als <b>${esc(s.name)}</b>.</p>
      <p>${s.frage.imKonto
        ? `Auf diesem Gerät liegen ${s.frage.karten} Karten, im Konto ${s.frage.imKonto}. Was soll passieren?`
        : `Auf diesem Gerät liegen ${s.frage.karten} Karten, die bisher zu einem anderen Konto gehörten. Sollen sie in dieses Konto?`}</p>
      ${s.text ? `<p class="formfehler" role="alert">${esc(s.text)}</p>` : ''}
      <p><button class="knopf" data-klaeren="zusammen"${gesperrt}>${s.frage.imKonto ? 'Beide zusammenführen' : 'Ja, in dieses Konto'}</button>
         ${s.frage.imKonto ? `<button class="knopf zweit" data-klaeren="konto"${gesperrt}>Sammlung aus dem Konto nehmen</button>` : ''}
         <button class="knopf zweit" data-tun="abmelden"${gesperrt}>Abmelden</button></p>
      <p class="klein">${s.frage.imKonto ? 'Beim Zusammenführen bleibt jede Karte erhalten; gibt es eine Karte auf beiden Seiten, gilt die zuletzt geänderte Anzahl. Nimmst du die Sammlung aus dem Konto, lässt sich die des Geräts weiter unten zurückholen.' : 'Bis du dich entscheidest, wird nichts übertragen.'}</p>`;
    return;
  }

  if (ansicht === 'passwort') {
    el.innerHTML = `<h2>Passwort ändern</h2>
      <form id="passwort-form" novalidate>
        <label>Neues Passwort<input name="neu" type="password" autocomplete="new-password" maxlength="72" required></label>
        ${fehler}
        <p><button class="knopf" type="submit"${gesperrt}>Speichern</button> <button class="knopf zweit" type="button" data-tun="zurueck"${gesperrt}>Abbrechen</button></p>
      </form>`;
    el.querySelector('[name="neu"]').value = neuesPasswort;
    return;
  }

  if (ansicht === 'staende') {
    el.innerHTML = `<h2>Frühere Stände</h2>
      ${staende === null ? '<p class="hinweis links">Lade …</p>' : staende.length
        ? `<p>Im Konto liegt der letzte Stand jedes Tages (bis zu 7 Tage). Zurückholen ersetzt deine jetzige Sammlung; das lässt sich danach weiter unten zurücknehmen.</p>
           <ul class="staende">${staende.map((z, i) => `<li><span><b>${esc(datumKurz(z.tag))}</b><span class="klein">${z.stueck} Karten, ${z.verschiedene} verschiedene</span></span>
             <button class="knopf zweit" data-stand="${i}"${gesperrt}>Zurückholen</button></li>`).join('')}</ul>`
        : '<p>Noch keine früheren Stände vorhanden.</p>'}
      ${fehler}
      <p><button class="knopf zweit" data-tun="zurueck">Zurück</button></p>`;
    return;
  }

  el.innerHTML = `<h2>Konto</h2>
    <p>Angemeldet als <b>${esc(s.name)}</b>.</p>
    <p class="status" aria-live="polite">${statusZeile(s)}</p>
    ${scanZeile()}
    ${fehler}
    <p><button class="knopf zweit" data-tun="abgleichen"${s.art === 'laeuft' || beschaeftigt ? ' disabled' : ''}>Jetzt abgleichen</button>
       <button class="knopf zweit" data-tun="staende"${gesperrt}>Frühere Stände</button></p>
    <details><summary>Konto verwalten</summary>
      <p><button class="knopf zweit" data-tun="passwort"${gesperrt}>Passwort ändern</button>
         <button class="knopf zweit" data-tun="abmelden"${gesperrt}>Abmelden</button>
         <button class="knopf gefahr" data-tun="loeschen"${gesperrt}>Konto löschen</button></p>
      <p class="klein">Beim Abmelden bleibt die Sammlung auf diesem Gerät. „Konto löschen“ entfernt das Konto und die dort gesicherte Sammlung; die Sammlung auf diesem Gerät bleibt.</p>
    </details>`;
}

// Führt eine Aktion aus und zeigt währenddessen „beschäftigt“ sowie danach einen etwaigen Fehler.
async function tun(aktion) {
  if (beschaeftigt) return;
  beschaeftigt = true;
  meldung = '';
  const offen = el.querySelector('details')?.open;
  // Gemerkte Passwörter nicht länger als nötig behalten: beim Verlassen der App verwerfen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    eingabe = { name: eingabe.name, passwort: '' };
    neuesPasswort = '';
  }
});
zeichnen();
  try {
    await aktion();
  } catch (fehler) {
    meldung = fehler?.message || 'Das hat nicht geklappt.';
  }
  beschaeftigt = false;
  zeichnen();
  if (offen && el.querySelector('details')) el.querySelector('details').open = true;
}

el.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.id === 'konto-form') {
    const neu = (e.submitter?.dataset.art || letzterKnopf || 'anmelden') === 'neu';
    letzterKnopf = null;
    eingabe = { name: form.elements.name.value, passwort: form.elements.passwort.value };
    tun(async () => {
      await dienst.anmelden(eingabe.name, eingabe.passwort, neu);
      eingabe = { name: '', passwort: '' }; // nach Erfolg nicht länger aufheben
    });
  } else if (form.id === 'passwort-form') {
    neuesPasswort = form.elements.neu.value;
    tun(async () => {
      await dienst.konto.passwortAendern(neuesPasswort);
      neuesPasswort = '';
      ansicht = 'haupt';
      melden('Passwort geändert');
    });
  }
});

el.addEventListener('click', (e) => {
  const knopf = e.target.closest('button');
  if (knopf?.dataset.art) letzterKnopf = knopf.dataset.art;
  if (!knopf || (knopf.form && knopf.type === 'submit')) return; // Absende-Knöpfe der Formulare behandelt „submit“
  const wahl = knopf.dataset.klaeren;
  if (wahl) return tun(() => dienst.klaeren(wahl));
  if (knopf.dataset.stand !== undefined) {
    const z = staende?.[Number(knopf.dataset.stand)];
    if (!z || !confirm(`Den Stand vom ${datumKurz(z.tag)} (${z.stueck} Karten) zurückholen? Er ersetzt deine jetzige Sammlung.`)) return;
    const rueckholbar = dienst.standZurueckholen(z.daten, datumKurz(z.tag));
    ansicht = 'haupt';
    melden('Stand zurückgeholt.' + (rueckholbar ? '' : ' Achtung: Der Stand von davor ließ sich nicht aufheben (Speicher voll).'));
    return zeichnen();
  }
  switch (knopf.dataset.tun) {
    case 'abgleichen':
      return tun(async () => {
        if (!(await dienst.jetztAbgleichen())) return;
        melden('Abgeglichen');
      });
    case 'staende':
      ansicht = 'staende';
      staende = null;
      meldung = '';
      zeichnen();
      return dienst.fruehereStaende().then((liste) => {
        staende = liste;
      }).catch((fehler) => {
        staende = [];
        meldung = fehler.message;
      }).finally(zeichnen);
    case 'passwort':
      ansicht = 'passwort';
      meldung = '';
      return zeichnen();
    case 'zurueck':
      ansicht = 'haupt';
      meldung = '';
      neuesPasswort = '';
      return zeichnen();
    case 'abmelden':
      ansicht = 'haupt';
      return tun(() => dienst.abmelden());
    case 'loeschen':
      if (!confirm('Konto und die dort gesicherte Sammlung endgültig löschen? Die Sammlung auf diesem Gerät bleibt erhalten.')) return;
      return tun(async () => {
        await dienst.kontoLoeschen();
        melden('Konto gelöscht');
      });
    default:
  }
});

// Statuswechsel neu zeichnen – aber nicht, während jemand im Formular tippt.
let aussen = () => {};
export const beiWechsel = (h) => { aussen = h; }; // die Seite „Mehr“ passt ihre Texte an (angemeldet / nicht angemeldet)
let warAngemeldet = !['aus', 'abgelaufen'].includes(dienst.holeStatus().art);
dienst.beiStatus((s) => {
  const angemeldet = !['aus', 'abgelaufen'].includes(s.art);
  if (!angemeldet) {
    // Abgemeldet (auch erzwungen): Unteransichten und gemerkte Passwörter verwerfen.
    ansicht = 'haupt';
    neuesPasswort = '';
  }
  // Ein Formular mit Eingaben nicht wegen eines bloßen Statuswechsels neu zeichnen.
  const formularOffen = angemeldet && ansicht === 'passwort';
  if (!wirdBenutzt() && !beschaeftigt && !formularOffen) zeichnen();
  if (angemeldet !== warAngemeldet) {
    warAngemeldet = angemeldet;
    aussen();
  }
});
// Gemerkte Passwörter nicht länger als nötig behalten: beim Verlassen der App verwerfen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    eingabe = { name: eingabe.name, passwort: '' };
    neuesPasswort = '';
  }
});
zeichnen();
