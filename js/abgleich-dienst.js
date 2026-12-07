// Abgleich-Dienst: hält die Sammlung des Geräts und die im Konto von selbst auf demselben Stand.
// Die Regeln stehen in js/logik/abgleich.js und abgleich-ablauf.js; hier steht nur, WANN abgeglichen wird
// und was die Oberfläche darüber erfährt.
import { erstelleKonto } from './daten/konto.js';
import { erstelleWolke } from './daten/wolke.js';
import { abgleichen, ersteBegegnung } from './logik/abgleich-ablauf.js';
import { zusammenfuehren } from './logik/abgleich.js';
import { kennzahlen, kenntEtiketten } from './logik/sammlung.js';
import { holeStand, holeLager, holeSpeicherProblem, uebernehmen, uebernehmenMitRueckweg, ersetzen, vorErsterBegegnungVorbereiten, beiAenderung as beiSammlungsAenderung, holeAusloeser } from './zustand.js';

const GEHOERT = 'kartenmappe_geraet_konto'; // zu welchem Konto die Sammlung dieses Geräts gehört
const NACH_AENDERUNG = 4000;   // so lange nach der letzten Änderung warten, dann sichern
const REGELMAESSIG = 5 * 60 * 1000;

const lager = holeLager();
export const konto = erstelleKonto({ speicher: lager });
const wolke = erstelleWolke(konto);
const hoerer = new Set();

// art: 'aus' (nicht angemeldet) | 'bereit' (gesichert) | 'offen' (Änderungen warten) | 'laeuft' | 'offline' | 'fehler'
//      | 'klaeren' (Nutzer muss entscheiden, siehe frage) | 'abgelaufen' (neu anmelden)
let status = { art: konto.sitzung() ? 'offen' : 'aus', zeit: 0, text: '' };
let frage = null;      // { karten, imKonto } bei art 'klaeren'
let uhr = null;
let laeuft = null;
let fehlversuche = 0;
let nachgeaendert = false; // während eines laufenden Abgleichs hat der Nutzer etwas geändert
let pausiert = false;      // Sammlung zu groß fürs Konto: erst nach der nächsten Änderung wieder versuchen
let absichtlich = false; // gerade meldet sich der Nutzer selbst ab (kein „abgelaufen“ melden)

export const holeStatus = () => ({ ...status, frage, name: konto.sitzung()?.name || '' });
export function beiStatus(h) {
  hoerer.add(h);
  return () => hoerer.delete(h);
}
// grund: 'veraltet', wenn es an einer zu alten App-Version liegt (die Wache bietet dann die neue zum Laden an)
function setze(art, text = '', grund = '') {
  status = { art, zeit: art === 'bereit' ? Date.now() : status.zeit, text, grund };
  for (const h of hoerer) {
    try {
      h(holeStatus());
    } catch (fehler) {
      console.error(fehler);
    }
  }
}

const gehoert = () => {
  try {
    return lager.getItem(GEHOERT);
  } catch {
    return null;
  }
};
const gehoertSetzen = (nutzer) => {
  try {
    if (nutzer) lager.setItem(GEHOERT, nutzer);
    else lager.removeItem(GEHOERT);
  } catch { /* dann wird beim nächsten Start noch einmal gefragt */ }
};

const geraet = { lesen: holeStand, uebernehmen: (stand) => uebernehmen(stand, 'abgleich') };

function planen(ms) {
  clearTimeout(uhr);
  if (!konto.sitzung() || status.art === 'klaeren' || pausiert) return;
  uhr = setTimeout(jetztAbgleichen, ms);
}

// Führt einen Abgleich aus (nie zwei gleichzeitig). Rückgabe: true bei Erfolg.
export function jetztAbgleichen() {
  if (laeuft) return laeuft;
  clearTimeout(uhr);
  const sitzung = konto.sitzung();
  if (!sitzung) return Promise.resolve(false);
  // Gilt das Ergebnis noch? Nicht, wenn inzwischen abgemeldet oder ein anderes Konto angemeldet wurde.
  const nochDieselbe = () => konto.sitzung()?.nutzer === sitzung.nutzer;
  nachgeaendert = false;
  // Im Gerätespeicher liegt ein Stand aus einer neueren App-Version (zweites Fenster): Was dieses Fenster zeigt, ist
  // unvollständig und darf nicht ins Konto.
  if (holeSpeicherProblem() === 'neuer') {
    setze('fehler', 'Erst die App neu laden: Die Sammlung wurde mit einer neueren Version gespeichert.', 'veraltet');
    return Promise.resolve(false);
  }
  laeuft = (async () => {
    setze('laeuft');
    try {
      // Erste Begegnung dieses Geräts mit diesem Konto: nichts ungefragt vermischen.
      if (gehoert() !== sitzung.nutzer) {
        const fern = await wolke.holen();
        if (!nochDieselbe()) return false;
        const lokal = holeStand();
        if (ersteBegegnung(lokal, fern, gehoert(), sitzung.nutzer) === 'fragen') {
          frage = { karten: kennzahlen(lokal).stueck, imKonto: fern ? kennzahlen(zusammenfuehren(fern.daten, null)).stueck : 0 };
          setze('klaeren');
          return false;
        }
        // Löschvermerke beider Seiten dürfen beim ersten Mal nichts von der anderen Seite löschen.
        vorErsterBegegnungVorbereiten(fern?.daten);
        gehoertSetzen(sitzung.nutzer);
      }
      await abgleichen(geraet, wolke);
      if (!nochDieselbe()) return false;
      fehlversuche = 0;
      if (nachgeaendert) {
        // Während des Laufs kam eine Änderung dazu: Sie ist noch nicht im Konto.
        setze('offen');
        planen(NACH_AENDERUNG);
      } else setze('bereit');
      return true;
    } catch (fehler) {
      if (!nochDieselbe() && fehler.art !== 'abgelaufen') return false;
      fehlversuche += 1;
      if (fehler.art === 'abgelaufen') {
        if (!absichtlich && status.art !== 'aus') setze('abgelaufen', fehler.message);
      } else if (fehler.art === 'offline') setze('offline', 'Wartet auf Internet');
      else setze('fehler', fehler.message || 'Abgleich fehlgeschlagen', fehler.art === 'veraltet' ? 'veraltet' : '');
      if (fehler.art === 'zu_gross') pausiert = true;
      // Zu alte App-Version: Das ändert sich erst mit dem Neuladen – bis dahin in Ruhe nachfragen.
      else if (fehler.art === 'veraltet') planen(REGELMAESSIG);
      // Erneut versuchen: erst schnell, dann mit wachsendem Abstand (höchstens alle 5 Minuten).
      else if (fehler.art !== 'abgelaufen') planen(fehler.art === 'beschaeftigt' ? 5000 : Math.min(REGELMAESSIG, 15000 * 2 ** Math.min(fehlversuche - 1, 5)));
      return false;
    } finally {
      laeuft = null;
    }
  })();
  return laeuft;
}

// Antwort auf die Frage bei der ersten Begegnung.
//   'zusammen' – beide Sammlungen zusammenführen     'konto' – die Sammlung aus dem Konto nehmen (die des Geräts lässt sich zurückholen)
export async function klaeren(wahl) {
  const sitzung = konto.sitzung();
  if (!sitzung || status.art !== 'klaeren') return false;
  setze('laeuft');
  try {
    const fern = await wolke.holen();
    if (wahl === 'konto') uebernehmenMitRueckweg(zusammenfuehren(fern?.daten, null), 'Sammlung aus dem Konto übernommen');
    // „Zusammenführen“ heißt: jede Karte beider Seiten bleibt. Löschvermerke beider Seiten löschen beim ersten Mal nichts.
    vorErsterBegegnungVorbereiten(fern?.daten);
  } catch (fehler) {
    setze('klaeren', fehler.message);
    return false;
  }
  gehoertSetzen(sitzung.nutzer);
  frage = null;
  status = { ...status, art: 'offen' };
  return jetztAbgleichen();
}

export async function anmelden(name, passwort, neu) {
  // Ein noch laufender Abgleich (etwa des vorigen Kontos) soll erst zu Ende sein.
  if (laeuft) await laeuft.catch(() => {});
  await (neu ? konto.registrieren(name, passwort) : konto.anmelden(name, passwort));
  pausiert = false;
  frage = null;
  status = { ...status, art: 'offen' };
  return jetztAbgleichen();
}

export async function abmelden() {
  clearTimeout(uhr);
  absichtlich = true;
  try {
    await konto.abmelden();
  } finally {
    absichtlich = false;
  }
  // Nach dem Abmelden gehört die Sammlung des Geräts zu keinem Konto mehr: Beim nächsten Anmelden wird neu geprüft
  // (und bei abweichender Sammlung gefragt), statt ungesehen abzugleichen.
  gehoertSetzen(null);
  frage = null;
  setze('aus');
}

export async function kontoLoeschen() {
  clearTimeout(uhr);
  absichtlich = true;
  try {
    await konto.loeschen();
  } catch (fehler) {
    // Anmeldung dabei abgelaufen: Das Konto besteht noch; deutlich sagen, dass neu angemeldet werden muss.
    if (fehler.art === 'abgelaufen') setze('abgelaufen', fehler.message);
    throw fehler;
  } finally {
    absichtlich = false;
  }
  gehoertSetzen(null);
  frage = null;
  setze('aus');
}

// Frühere Tagesstände aus dem Konto: [{ tag, karten, verschiedene, daten }]
export async function fruehereStaende() {
  return (await wolke.staende()).map((z) => {
    const stand = zusammenfuehren(z.daten, null);
    // ohneEtiketten: Stand von vor 0.9.0 – beim Zurückholen behalten Karten, die bleiben, ihre Etiketten.
    return { tag: z.tag, ...kennzahlen(stand), daten: stand, ohneEtiketten: !kenntEtiketten(z.daten) };
  });
}

// Holt einen früheren Stand zurück: Er ersetzt die Sammlung (lässt sich unter „Mehr“ zurücknehmen) und gilt als neueste Änderung.
export function standZurueckholen(daten, tag, ohneEtiketten = false) {
  const rueckholbar = ersetzen(daten, `Stand vom ${tag} zurückgeholt`, { ohneEtiketten });
  planen(500);
  return rueckholbar;
}

export function starten() {
  // Änderungen an der Sammlung: kurz warten (mehrere Tipps sammeln), dann sichern.
  beiSammlungsAenderung(() => {
    if (!konto.sitzung() || holeAusloeser() === 'abgleich') return;
    pausiert = false;
    if (laeuft) nachgeaendert = true;
    if (status.art === 'bereit') setze('offen');
    planen(NACH_AENDERUNG);
  });
  konto.beiAenderung((sitzung) => {
    if (!sitzung && !absichtlich && status.art !== 'aus' && status.art !== 'abgelaufen') setze('abgelaufen', 'Die Anmeldung ist abgelaufen. Bitte melde dich neu an.');
  });
  window.addEventListener('storage', (e) => {
    if (e.key === 'kartenmappe_konto' || e.key === null) {
      konto.neuLesen();
      if (konto.sitzung() && status.art === 'aus') planen(0);
      if (!konto.sitzung() && status.art !== 'aus') setze('aus');
    }
  });
  window.addEventListener('online', () => planen(0));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (Date.now() - status.zeit > 60000) planen(0);
    } else if (status.art === 'offen' || (laeuft && nachgeaendert)) {
      // App wird verlassen: Ausstehendes sofort sichern (nach einem laufenden Abgleich gleich noch einmal).
      Promise.resolve(laeuft).catch(() => {}).then(() => jetztAbgleichen());
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible' && konto.sitzung() && !laeuft && !pausiert) planen(0);
  }, REGELMAESSIG);
  if (konto.sitzung()) planen(300);
}
