// Sicherung, Wiederherstellung und Infos.
import { holeStand, exportieren, ersetzen } from '../zustand.js';
import { kennzahlen } from '../logik/sammlung.js';
import { esc, melden } from './hilfen.js';

let wurzel = null;
let version = '';

export async function zeigen(el) {
  wurzel = el;
  if (!version) {
    try {
      version = (await (await fetch('version.json', { cache: 'no-store' })).json()).version;
    } catch { /* offline */ }
  }
  zeichnen();
}

function zeichnen() {
  const { stueck } = kennzahlen(holeStand());
  wurzel.innerHTML = `<h1>Mehr</h1>
    <section class="karte-block">
      <h2>Sicherung</h2>
      <p>Deine Sammlung liegt nur auf diesem Gerät. Speichere regelmäßig eine Sicherungsdatei, damit nichts verloren geht.</p>
      <p><button class="knopf" id="export"${stueck ? '' : ' disabled'}>Sicherung speichern</button>
         <label class="knopf zweit">Sicherung einspielen<input type="file" id="import" accept="application/json,.json" hidden></label></p>
    </section>
    <section class="karte-block">
      <h2>Über die App</h2>
      <p>Kartenmappe${version ? ' ' + esc(version) : ''}. Kartendaten und Bilder kommen von <a href="https://tcgdex.dev" target="_blank" rel="noopener">TCGdex</a>, die Preise von Cardmarket (Trendpreis in Euro, täglich aktualisiert).</p>
      <p class="klein">Private, nicht kommerzielle App. Keine Verbindung zu Nintendo, The Pokémon Company oder Cardmarket. Pokémon und alle Kartenbilder sind Eigentum der jeweiligen Rechteinhaber.</p>
    </section>
    <section class="karte-block">
      <h2>Zurücksetzen</h2>
      <p><button class="knopf gefahr" id="leeren"${stueck ? '' : ' disabled'}>Sammlung löschen</button></p>
    </section>`;
  wurzel.querySelector('#export').addEventListener('click', sichern);
  wurzel.querySelector('#import').addEventListener('change', einspielen);
  wurzel.querySelector('#leeren').addEventListener('click', () => {
    if (confirm(`Wirklich alle ${stueck} Karten und den Wertverlauf löschen? Das lässt sich nicht rückgängig machen.`)) {
      ersetzen({});
      melden('Sammlung gelöscht');
    }
  });
}

function sichern() {
  const blob = new Blob([exportieren()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kartenmappe-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function einspielen(e) {
  const datei = e.target.files[0];
  e.target.value = '';
  if (!datei) return;
  let roh;
  try {
    roh = JSON.parse(await datei.text());
  } catch {
    return melden('Das ist keine gültige Sicherungsdatei');
  }
  const anzahlNeu = roh && typeof roh.karten === 'object' && roh.karten ? Object.keys(roh.karten).length : 0;
  if (!anzahlNeu) return melden('In der Datei sind keine Karten');
  const { verschiedene } = kennzahlen(holeStand());
  if (verschiedene && !confirm(`Die Sicherung (${anzahlNeu} verschiedene Karten) ersetzt deine jetzige Sammlung (${verschiedene}). Fortfahren?`)) return;
  ersetzen(roh);
  melden('Sicherung eingespielt');
}

export function aktualisieren() {
  if (wurzel?.isConnected && wurzel.querySelector('#export')) zeichnen();
}
