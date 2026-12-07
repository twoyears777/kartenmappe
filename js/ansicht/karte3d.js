// 3D-Ansicht einer Karte (seit 0.9.0): Karte groß, mit dem Finger neigen und schwenken, Antippen dreht sie um.
// Nur Finger oder Maus – der Bewegungssensor des Geräts wird bewusst nicht benutzt (Wunsch Lukas, 7.12.2026).
// Der Lichtreflex wandert mit der Neigung; bei Holo und Reverse Holo glitzert die Karte. Die Rückseite ist ein
// eigenes Design der Kartenmappe (die echte Kartenrückseite ist geschützt und wird nicht nachgebaut).
// Eigene Ebene über dem Kartenblatt, damit dessen häufiges Neuzeichnen sie nicht stört. Nur CSS, keine Bibliothek.
import { VARIANTEN, VARIANTEN_NAMEN } from '../logik/sammlung.js';
import { neigung, istTipp, lichtreflex, folienArt, startVariante } from '../logik/karte3d.js';
import { esc } from './hilfen.js';

let ebene = null;
let offen = null;      // { name, selten, varianten, variante, zurueck } solange die Ansicht offen ist
let hinten = false;    // Rückseite liegt oben
let griff = null;      // { id, x, y, zeit, breite, hoehe, aufKarte } während ein Finger auf der Bühne liegt
let neig = { x: 0, y: 0 };
let bild = 0;          // angefordertes Zeichnen (requestAnimationFrame)

// Rückseite: eigenes Motiv aus dem App-Zeichen (Kartenstapel) – erinnert an nichts Geschütztes.
const RUECKSEITE = `<svg viewBox="0 0 630 880" aria-hidden="true" preserveAspectRatio="none">
  <rect width="630" height="880" fill="#7d1f19"/>
  <rect x="26" y="26" width="578" height="828" rx="30" fill="none" stroke="#e8c9a0" stroke-width="5"/>
  <rect x="44" y="44" width="542" height="792" rx="22" fill="#b4322a"/>
  <g fill="none" stroke="#7d1f19" stroke-width="3" opacity="0.55">
    <path d="M44 240 L586 44M44 440 L586 244M44 640 L586 444M44 836 L586 640M240 836 L586 716"/>
    <path d="M586 240 L44 44M586 440 L44 244M586 640 L44 444M586 836 L44 640M390 836 L44 716"/>
  </g>
  <g transform="translate(315 410) scale(1.05)">
    <rect x="-96" y="-134" width="192" height="268" rx="20" fill="#7d1f19" transform="rotate(-13) translate(-34 6)"/>
    <rect x="-96" y="-134" width="192" height="268" rx="20" fill="#e8c9a0" transform="rotate(9) translate(30 2)"/>
    <rect x="-96" y="-134" width="192" height="268" rx="20" fill="#fffdf8"/>
    <rect x="-74" y="-112" width="148" height="112" rx="10" fill="#f0c84b"/>
    <rect x="-74" y="22" width="148" height="14" rx="7" fill="#dfd9ca"/>
    <rect x="-74" y="50" width="104" height="14" rx="7" fill="#dfd9ca"/>
    <rect x="-74" y="90" width="60" height="20" rx="10" fill="#b4322a"/>
  </g>
  <text x="315" y="712" text-anchor="middle" font-family="ui-serif, Georgia, serif" font-weight="700" font-size="54" fill="#fffdf8">Kartenmappe</text>
</svg>`;

export const istOffen = () => Boolean(offen);

// Einmal aufrufen. Legt die Ebene an und hängt die Bedienung an.
export function einrichten() {
  if (ebene) return;
  document.body.insertAdjacentHTML('beforeend', '<div id="karte3d" class="karte3d" hidden></div>');
  ebene = document.querySelector('#karte3d');
  ebene.addEventListener('click', (e) => {
    if (e.target.closest('[data-zu]')) return schliessen();
    if (e.target.closest('[data-drehen]')) return umdrehen();
    const wahl = e.target.closest('[data-variante]');
    if (wahl && offen) {
      offen.variante = wahl.dataset.variante;
      for (const k of ebene.querySelectorAll('[data-variante]')) k.setAttribute('aria-pressed', String(k === wahl));
      folieSetzen();
    }
  });
  ebene.addEventListener('pointerdown', (e) => {
    const buehne = e.target.closest('.k3-buehne');
    // Ein zweiter Finger ändert nichts. Ein neuer erster Finger (isPrimary) aber heißt: Der alte Griff ist vorbei –
    // auch wenn der Browser sein Loslassen nie gemeldet hat (sonst ließe sich die Karte nicht mehr bewegen).
    if (!buehne || (griff && !e.isPrimary) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const karte = ebene.querySelector('.k3-karte').getBoundingClientRect();
    // Neigen lässt sich die Karte von überall auf der Bühne aus; umdrehen nur durch Antippen der Karte selbst.
    griff = { id: e.pointerId, x: e.clientX, y: e.clientY, zeit: e.timeStamp, breite: karte.width, hoehe: karte.height, aufKarte: Boolean(e.target.closest('.k3-karte')) };
    try {
      buehne.setPointerCapture(e.pointerId); // der Finger darf die Bühne verlassen, ohne dass die Karte hängen bleibt
    } catch { /* geht auch ohne */ }
    ebene.querySelector('.k3-karte').classList.remove('k3-ruhe');
  });
  ebene.addEventListener('pointermove', (e) => {
    if (!griff || e.pointerId !== griff.id) return;
    neig = neigung(e.clientX - griff.x, e.clientY - griff.y, griff.breite, griff.hoehe);
    zeichnenPlanen();
  });
  const loslassen = (e) => {
    if (!griff || e.pointerId !== griff.id) return;
    const tipp = e.type === 'pointerup' && griff.aufKarte && istTipp(e.clientX - griff.x, e.clientY - griff.y, e.timeStamp - griff.zeit);
    griff = null;
    neig = { x: 0, y: 0 };
    // Zurück in die Ruhelage gleitet die Karte (Übergang per CSS; bei „Bewegung reduzieren“ springt sie).
    ebene.querySelector('.k3-karte')?.classList.add('k3-ruhe');
    if (tipp) umdrehen();
    else zeichnenPlanen();
  };
  ebene.addEventListener('pointerup', loslassen);
  ebene.addEventListener('pointercancel', loslassen);
  // App gewechselt oder Fenster verlassen, während ein Finger auf der Karte lag: zurück in die Ruhelage.
  const griffLoesen = () => {
    if (!griff || !offen) return;
    griff = null;
    neig = { x: 0, y: 0 };
    ebene.querySelector('.k3-karte')?.classList.add('k3-ruhe');
    zeichnenPlanen();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') griffLoesen();
  });
  window.addEventListener('blur', griffLoesen);
  // Lädt das Bild nicht, kommt das nächste aus der Kette; gibt es keins mehr, bleibt der Name der Karte stehen
  // (data-bei-fehler am Bild, siehe bildFehlerEinrichten in hilfen.js).
  ebene.addEventListener('dragstart', (e) => e.preventDefault()); // das Bild soll sich nicht „herausziehen“ lassen
  window.addEventListener('hashchange', schliessen);
}

// Öffnet die Ansicht.
//   name, selten: von der Karte · bilder: Adressen in der Reihenfolge, in der sie versucht werden
//   varianten: Ausführungen, die zur Wahl stehen · eigene: { normal: 2, … } (was man besitzt)
//   zurueck(): liefert das Element, das nach dem Schließen den Fokus bekommt
export function oeffnen({ name, selten, bilder, varianten, eigene, zurueck }) {
  if (!ebene || !bilder?.length) return;
  const wahl = VARIANTEN.filter((v) => (varianten || []).includes(v));
  offen = { name, selten, varianten: wahl, variante: startVariante(wahl, eigene), zurueck };
  hinten = false;
  griff = null;
  neig = { x: 0, y: 0 };
  ebene.setAttribute('role', 'dialog');
  ebene.setAttribute('aria-modal', 'true');
  ebene.setAttribute('aria-label', `${name} ansehen`);
  ebene.innerHTML = `<button class="blatt-zu k3-zu" data-zu aria-label="Schließen">×</button>
    <div class="k3-buehne">
      <div class="k3-karte k3-ruhe">
        <div class="k3-seite k3-vorn"><span>${esc(name)}</span><img src="${esc(bilder[0])}"${bilder.length > 1 ? ` data-ersatz="${esc(bilder.slice(1).join(' '))}"` : ''} alt="${esc(name)}" draggable="false" data-bei-fehler="kette"><i class="k3-folie"></i><i class="k3-licht"></i></div>
        <div class="k3-seite k3-hinten">${RUECKSEITE}<i class="k3-licht"></i></div>
      </div>
    </div>
    <div class="k3-leiste">
      <p class="k3-hilfe" id="k3-hilfe">Mit dem Finger neigen · Antippen dreht die Karte um</p>
      ${wahl.length > 1 ? `<div class="wahl k3-wahl" role="group" aria-label="Ausführung zeigen">${wahl.map((v) => `<button data-variante="${v}" aria-pressed="${v === offen.variante}">${VARIANTEN_NAMEN[v]}</button>`).join('')}</div>` : ''}
      <p><button class="knopf zweit" data-drehen aria-pressed="false">Umdrehen</button></p>
      <p class="k3-status" role="status"></p>
    </div>`;
  // Alles unter der Ansicht ist für Tastatur und VoiceOver nicht erreichbar, solange sie offen ist.
  const blatt = document.querySelector('#blatt');
  if (blatt) blatt.inert = true;
  ebene.hidden = false;
  folieSetzen();
  zeichnen();
  ebene.querySelector('[data-zu]').focus({ preventScroll: true });
}

export function schliessen() {
  if (!offen) return;
  const { zurueck } = offen;
  offen = null;
  griff = null;
  cancelAnimationFrame(bild);
  bild = 0;
  ebene.hidden = true;
  ebene.innerHTML = '';
  const blatt = document.querySelector('#blatt');
  if (blatt) blatt.inert = false;
  const ziel = zurueck?.();
  if (ziel?.isConnected) ziel.focus({ preventScroll: true });
}

function umdrehen() {
  if (!offen) return;
  hinten = !hinten;
  neig = { x: 0, y: 0 };
  ebene.querySelector('.k3-karte').classList.add('k3-ruhe');
  ebene.querySelector('[data-drehen]').setAttribute('aria-pressed', String(hinten));
  ebene.querySelector('.k3-status').textContent = hinten ? 'Rückseite' : 'Vorderseite';
  zeichnen();
}

function folieSetzen() {
  ebene.querySelector('.k3-karte').dataset.folie = folienArt(offen.variante, offen.selten);
}

function zeichnenPlanen() {
  if (bild) return;
  bild = requestAnimationFrame(() => {
    bild = 0;
    zeichnen();
  });
}

function zeichnen() {
  if (!offen) return;
  const karte = ebene.querySelector('.k3-karte');
  const licht = lichtreflex(neig);
  karte.style.setProperty('--kx', `${neig.x}deg`);
  karte.style.setProperty('--ky', `${neig.y + (hinten ? 180 : 0)}deg`);
  karte.style.setProperty('--lx', `${licht.x}%`);
  karte.style.setProperty('--ly', `${licht.y}%`);
  karte.style.setProperty('--ls', String(licht.staerke));
}
