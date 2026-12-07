// Zentraler Zustand: Sammlung laden, ändern, speichern, Ansichten benachrichtigen.
import { merkmalSetzen, etikettHinzu, etikettWeg, karteWiederherstellen, sicherungFaellig, kennzahlen, ergaenzen, setzeAnzahl, aktualisiereKarte, standardVariante, einfuegen, leererStand, unvollstaendige, veralteteNormale, ersetzeStand } from './logik/sammlung.js';
import { zusammenfuehren } from './logik/abgleich.js';
import { vorErsterBegegnung } from './logik/abgleich-ablauf.js';
import { preisAusApi, verlaufEintragen, datumHeute } from './logik/preise.js';
import * as speicher from './daten/speicher.js';
import * as api from './daten/api.js';
import * as gedaechtnis from './daten/preisgedaechtnis.js';

const hoerer = new Set();
const lager = speicherHolen();
const geladen = speicher.lesen(lager);
let stand = geladen.stand;
let speicherProblem = geladen.zustand === 'neuer' ? 'neuer' : null; // 'voll' | 'gesperrt' | 'neuer' (siehe speicher.schreiben) | null
export const startZustand = geladen.zustand; // 'ok' | 'neu' | 'wiederhergestellt' | 'defekt' | 'neuer'

// localStorage kann (z. B. im privaten Modus mancher Browser) schon beim Zugriff werfen.
function speicherHolen() {
  try {
    const l = window.localStorage;
    l.getItem('kartenmappe_probe');
    return l;
  } catch {
    const ersatz = new Map();
    return {
      getItem: (k) => (ersatz.has(k) ? ersatz.get(k) : null),
      setItem: (k, v) => ersatz.set(k, String(v)),
      removeItem: (k) => ersatz.delete(k),
      fluechtig: true,
    };
  }
}

// Rückgabe: was beim Speichern für Platz geopfert werden musste (Schlüssel), sonst [].
function sichern() {
  verlaufEintragen(stand, datumHeute());
  const ergebnis = speicher.schreiben(lager, stand, datumHeute());
  speicherProblem = ergebnis.ok ? (lager.fluechtig ? 'gesperrt' : null) : ergebnis.grund;
  melden();
  return ergebnis.geopfert || [];
}

// Frisch aus der Kartendatenbank geholte Preise ins Preisgedächtnis (für Gewinner und Verlierer).
// Nur echte Abrufe zählen: gespeicherte, abgeglichene oder aus einer Sicherung eingespielte Preise sagen nichts
// darüber, was ein Preis heute ist. Ein Fehler dort darf das Speichern der Sammlung nie stören.
function gedaechtnisFuettern(abrufe) {
  if (!abrufe.length) return;
  try {
    gedaechtnis.eintragen(abrufe.filter(([id]) => stand.karten[id]), datumHeute());
  } catch (fehler) {
    console.error(fehler);
  }
}

function melden() {
  for (const h of hoerer) {
    try {
      h(stand);
    } catch (fehler) {
      console.error(fehler);
    }
  }
}

export const holeStand = () => stand;
export const holeSpeicherProblem = () => speicherProblem || (lager.fluechtig ? 'gesperrt' : null);
export function beiAenderung(h) {
  hoerer.add(h);
  return () => hoerer.delete(h);
}

// Ein anderer Tab/ein anderes Fenster hat gespeichert: dessen Stand übernehmen, statt ihn zu überschreiben.
window.addEventListener('storage', (e) => {
  if (e.storageArea !== lager || (e.key !== null && e.key !== speicher.SCHLUESSEL.stand)) return;
  const neu = speicher.lesen(lager);
  if (neu.zustand === 'ok' || neu.zustand === 'neu' || neu.zustand === 'neuer') {
    // 'neuer': Das andere Fenster läuft schon mit einer neueren Version. Hier nur noch ansehen (Speichern lehnt
    // speicher.schreiben ab), bis dieses Fenster neu geladen ist.
    if (neu.zustand === 'neuer') speicherProblem = 'neuer';
    if (neu.zustand === 'ok' && speicher.vonAeltererVersion(lager)) {
      // Das andere Fenster läuft noch mit einer älteren Version (seit vor dem Update offen). Sie kennt z. B. keine
      // Etiketten und hat sie beim Speichern weggelassen. Darum nicht einfach übernehmen, sondern zusammenführen –
      // wie beim Abgleich zweier Geräte: Seine Änderungen gelten, und was nur diese Version kennt, bleibt.
      stand = zusammenfuehren(stand, neu.stand);
      sichern();
      return;
    }
    stand = neu.stand;
    melden();
  }
});

export function anzahlSetzen(info, variante, n) {
  setzeAnzahl(stand, info, variante, n);
  sichern();
}

// Schnelles „+“: sofort eintragen; Preis und Details werden im Hintergrund nachgeladen.
// Gibt die eingetragene Variante zurück.
export function schnellHinzu(kurz, setInfo) {
  const vorhanden = stand.karten[kurz.id];
  const info = vorhanden || api.infoAusApi(kurz, setInfo);
  // Noch nicht nachgeladen: die mitgelieferte Tabelle kennt die Ausführungen oft schon (ex-Karte → gleich Holo).
  const bekannt = vorhanden?.verfuegbar?.length ? vorhanden.verfuegbar : api.tabellenVarianten(kurz.id);
  const variante = vorhanden?.geraten || standardVariante(bekannt);
  setzeAnzahl(stand, info, variante, (vorhanden?.varianten[variante] || 0) + 1);
  const karte = stand.karten[kurz.id];
  if (!karte.verfuegbar.length) karte.geraten = variante;
  sichern();
  vervollstaendigen();
  return variante;
}

// Eine bestimmte Ausführung eintragen (Auswahl nach langem Drücken auf das Plus). Gibt die Variante zurück.
export function hinzuMitVariante(kurz, setInfo, variante) {
  const vorhanden = stand.karten[kurz.id];
  setzeAnzahl(stand, vorhanden || api.infoAusApi(kurz, setInfo), variante, (vorhanden?.varianten[variante] || 0) + 1);
  sichern();
  vervollstaendigen();
  return variante;
}

// Etikett an eine Karte hängen. Rückgabe wie etikettHinzu in logik/sammlung.js ('ok' | 'leer' | 'vorhanden' | 'voll' | 'fehlt').
export function etikettDazu(id, name) {
  const ergebnis = etikettHinzu(stand, id, name);
  if (ergebnis === 'ok') sichern();
  return ergebnis;
}

export function etikettEntfernen(id, name) {
  if (!etikettWeg(stand, id, name)) return false;
  sichern();
  return true;
}

// Angaben zu einem Exemplar setzen (index null = neu, daten null = entfernen). Rückgabe: true, wenn gespeichert.
export function merkmalAendern(id, index, daten) {
  if (!merkmalSetzen(stand, id, index, daten)) return false;
  sichern();
  return true;
}

// Für „Rückgängig“: eine Kopie der Karte, wie sie jetzt ist (null, wenn es sie nicht gibt) …
export const karteMerken = (id) => (stand.karten[id] ? JSON.parse(JSON.stringify(stand.karten[id])) : null);
// … und der Weg zurück dorthin. Rückgabe: true, wenn etwas wiederhergestellt wurde.
export function karteZurueck(schnappschuss) {
  if (!schnappschuss || !karteWiederherstellen(stand, schnappschuss)) return false;
  sichern();
  return true;
}

const NACHLADE_PAUSE = 150; // Millisekunden zwischen zwei Gruppen von (höchstens vier) Kartenabrufen
let vervollstaendigenLaeuft = false;
let vervollstaendigenNochmal = false; // während eines Durchgangs kam ein neuer Anlass dazu
// Lädt für Karten, die noch nie bestätigt wurden, Stammdaten und Preis nach. Läuft nie doppelt;
// was diesmal nicht klappt (kein Netz), wird beim nächsten Anlass erneut versucht.
// Kommt der nächste Anlass, während ein Durchgang noch läuft, folgt danach genau ein weiterer Durchgang: Sonst bliebe
// eine eben eingetragene Karte unbestätigt, wenn der laufende Durchgang gerade an einer anderen Karte scheitert und
// deshalb aufhört („offenbar kein Netz“).
export async function vervollstaendigen() {
  if (vervollstaendigenLaeuft) {
    vervollstaendigenNochmal = true;
    return;
  }
  vervollstaendigenLaeuft = true;
  try {
    do {
      vervollstaendigenNochmal = false;
      await vervollstaendigenDurchgang();
    } while (vervollstaendigenNochmal);
  } finally {
    vervollstaendigenLaeuft = false;
  }
}

async function vervollstaendigenDurchgang() {
  // Ein laufender Preisabruf kennt neu eingetragene Karten nicht: erst abwarten, dann nachholen.
  while (preiseLaufen) await preiseLaufen.catch(() => {});
  await altlastNachladen(); // vor der Schleife: was währenddessen eingetragen wird, holt die Schleife danach nach
  const versucht = new Set();
  for (;;) {
    const offen = unvollstaendige(stand).filter((id) => !versucht.has(id)).slice(0, 4);
    if (!offen.length) break;
    offen.forEach((id) => versucht.add(id));
    const ergebnisse = await Promise.allSettled(offen.map((id) => api.karte(id)));
    let geaendert = false;
    let fehler = 0;
    const abrufe = [];
    ergebnisse.forEach((e, i) => {
      if (e.status === 'rejected') return void (fehler += 1);
      if (!stand.karten[offen[i]]) return;
      // Karte, die es in der Datenbank nicht gibt: als bestätigt behandeln, damit nicht endlos gefragt wird.
      const preis = e.value ? preisAusApi(e.value.pricing) : null;
      aktualisiereKarte(stand, offen[i], e.value ? api.infoAusApi(e.value) : { verfuegbar: Object.keys(stand.karten[offen[i]].varianten) }, preis);
      if (preis) abrufe.push([offen[i], preis]);
      geaendert = true;
    });
    if (geaendert) sichern();
    gedaechtnisFuettern(abrufe);
    if (fehler === offen.length) break; // offenbar kein Netz: später erneut
    // Nach einem großen Import sind das hunderte Abrufe hintereinander: zwischen den Gruppen kurz Luft lassen
    // (die Kartendatenbank ist ein freies Gemeinschaftsprojekt).
    await new Promise((weiter) => setTimeout(weiter, NACHLADE_PAUSE));
  }
}
window.addEventListener('online', () => vervollstaendigen());

// Delta-Herrschaft-Karten, die noch bei „Normal“ stehen, obwohl es sie so nicht gibt (siehe veralteteNormale):
// einmal je Start nachladen, damit aktualisiereKarte sie umbucht. Meist sind es nur ein paar Karten; höchstens 40,
// je zwei gleichzeitig (freie Kartendatenbank). Scheitert alles (kein Netz), beim nächsten Anlass erneut.
let altlastErledigt = false;
async function altlastNachladen() {
  if (altlastErledigt) return;
  const ids = veralteteNormale(stand, api.tabellenVarianten).slice(0, 40);
  let fehler = 0;
  let antworten = 0;
  const abrufe = [];
  let geaendert = false;
  for (let i = 0; i < ids.length; i += 2) {
    const teil = ids.slice(i, i + 2);
    const ergebnisse = await Promise.allSettled(teil.map((id) => api.karte(id)));
    ergebnisse.forEach((e, j) => {
      if (e.status === 'rejected') return void (fehler += 1);
      antworten += 1;
      if (!stand.karten[teil[j]]) return;
      if (!e.value) {
        // Kennt die Kartendatenbank nicht (404): mit dem, was bekannt ist, abschließen – sonst bei jedem Start gefragt
        aktualisiereKarte(stand, teil[j], { verfuegbar: api.variantenErgaenzt(teil[j], stand.karten[teil[j]].verfuegbar) }, null);
        geaendert = true;
        return;
      }
      const preis = preisAusApi(e.value.pricing);
      aktualisiereKarte(stand, teil[j], api.infoAusApi(e.value), preis);
      if (preis) abrufe.push([teil[j], preis]);
      geaendert = true;
    });
    if (fehler && fehler === i + teil.length) break; // offenbar kein Netz
  }
  if (geaendert) sichern();
  gedaechtnisFuettern(abrufe);
  if (!ids.length || antworten > 0) altlastErledigt = true;
}

// Nimmt ein schnelles „+“ zurück: ein Exemplar weniger, bevorzugt von der genannten Variante.
export function einsWeniger(id, variante) {
  const karte = stand.karten[id];
  if (!karte) return;
  const v = karte.varianten[variante]
    ? variante
    : [standardVariante(karte.verfuegbar), ...Object.keys(karte.varianten)].find((x) => karte.varianten[x]);
  if (!v) return;
  setzeAnzahl(stand, karte, v, karte.varianten[v] - 1);
  sichern();
}

export function karteNachgeladen(voll) {
  const karte = stand.karten[voll.id];
  if (!karte) return;
  const vorher = JSON.stringify([karte.preis, karte.bild, karte.verfuegbar, karte.name, karte.selten, karte.varianten]);
  const preis = preisAusApi(voll.pricing);
  aktualisiereKarte(stand, voll.id, api.infoAusApi(voll), preis);
  if (preis) gedaechtnisFuettern([[voll.id, preis]]);
  if (JSON.stringify([karte.preis, karte.bild, karte.verfuegbar, karte.name, karte.selten, karte.varianten]) !== vorher) sichern();
}

let preiseLaufen = null;
export const preiseLaufenGerade = () => Boolean(preiseLaufen);

// Holt für alle Karten frische Preise. fortschritt(erledigt, gesamt). Läuft nie doppelt.
export function preiseAktualisieren(fortschritt) {
  if (preiseLaufen) return preiseLaufen;
  preiseLaufen = (async () => {
    const ids = Object.keys(stand.karten);
    let erledigt = 0;
    let fehler = 0;
    const abrufe = [];
    const schlange = [...ids];
    async function arbeiter() {
      while (schlange.length) {
        const id = schlange.shift();
        try {
          const voll = await api.karte(id, { frisch: true });
          if (voll) {
            const preis = preisAusApi(voll.pricing);
            aktualisiereKarte(stand, id, api.infoAusApi(voll), preis);
            if (preis) abrufe.push([id, preis]);
          }
        } catch {
          fehler += 1;
          // Ohne Verbindung nicht hunderte Anfragen ins Leere schicken.
          if (fehler >= 8 && fehler === erledigt + 1) schlange.length = 0;
        }
        erledigt += 1;
        fortschritt?.(erledigt, ids.length);
      }
    }
    // Höchstens drei Anfragen gleichzeitig: schont die freie Kartendatenbank und das Mobilfunknetz.
    await Promise.all(Array.from({ length: Math.min(3, ids.length) }, arbeiter));
    // Abgebrochen (kein Netz) oder alles gescheitert (Kartendatenbank gestört): gilt als „nicht erreichbar“.
    const abgebrochen = erledigt < ids.length || (ids.length > 0 && fehler === ids.length);
    if (!abgebrochen && fehler < ids.length) stand.preiseStand = Date.now();
    preiseLaufen = null; // vor dem Speichern, damit die Ansichten den Lauf schon als beendet sehen
    gedaechtnisFuettern(abrufe);
    sichern();
    return { gesamt: ids.length, fehler: abgebrochen ? ids.length : fehler, abgebrochen };
  })();
  const lauf = preiseLaufen;
  lauf.catch(() => {}).finally(() => {
    if (preiseLaufen === lauf) preiseLaufen = null;
    vervollstaendigen(); // Karten, die während des Laufs dazukamen
  });
  return lauf;
}

// Wie preiseAktualisieren, aber garantiert mit allen jetzt vorhandenen Karten:
// ein schon laufender Abruf wird erst abgewartet, dann beginnt ein neuer.
export async function preiseNeuAbrufen(fortschritt) {
  while (preiseLaufen) await preiseLaufen.catch(() => {});
  return preiseAktualisieren(fortschritt);
}

// Großer Eingriff: vorher den jetzigen Stand merken, damit er sich zurückholen lässt.
// Rückgabe: true, wenn sich der Eingriff zurücknehmen lässt (oder es nichts zum Aufheben gab).
function grosserEingriff(grund, aendern) {
  // Läuft dieses Fenster mit einer älteren App-Version als der gespeicherte Stand, wird nichts angefasst: weder die
  // Sammlung noch die aufgehobenen Stände (die Ansicht fragt vorher mit istNurZumAnsehen() und erklärt es).
  if (istNurZumAnsehen()) return false;
  const gemerkt = speicher.vorherMerken(lager, grund, Date.now());
  aendern();
  const geopfert = sichern();
  // Musste der eben gemerkte Stand beim Speichern Platz machen, lässt sich nichts mehr zurückholen.
  return gemerkt !== 'fehler' && !geopfert.includes(speicher.SCHLUESSEL.vorher) && !speicherProblem;
}

export function importieren(karten, modus) {
  return grosserEingriff(modus === 'ersetzen' ? 'Import (Sammlung ersetzt)' : 'Import (hinzugefügt)', () => {
    einfuegen(stand, karten, modus);
  });
}

// Ersetzt die Sammlung (Sicherung eingespielt, früherer Stand, gelöscht). Zeitstempel: siehe ersetzeStand.
// ohneEtiketten: „neu“ stammt aus einer Version vor den Etiketten – Karten, die bleiben, behalten ihre.
export function ersetzen(neu, grund = 'Sicherung eingespielt', { ohneEtiketten = false } = {}) {
  return grosserEingriff(grund, () => {
    stand = ersetzeStand(stand, neu, Date.now(), { ohneEtiketten });
  });
}

export function leeren() {
  return ersetzen(leererStand(), 'Sammlung gelöscht');
}

export const holeVorher = () => speicher.vorherLesen(lager);
// Alle aufgehobenen Stände dieses Geräts, der jüngste zuerst (höchstens drei), und der Stand vom Tagesbeginn.
export const holeVorherListe = () => speicher.vorherListe(lager);
export const holeTagesstand = () => speicher.tagLesen(lager);
export const holeLager = () => lager;
// Im Speicher liegt ein Stand aus einer neueren App-Version: Dieses Fenster darf nur noch ansehen.
export const istNurZumAnsehen = () => speicherProblem === 'neuer';

// Übernimmt einen fertig zusammengeführten Stand aus dem Abgleich – ohne Änderungszeiten anzufassen.
// kennung: wer die Änderung auslöst; Beobachter bekommen sie mit und können eigene Änderungen erkennen.
let ausloeser = null;
export const holeAusloeser = () => ausloeser;
export function uebernehmen(neu, kennung = 'abgleich') {
  stand = ergaenzen(neu);
  ausloeser = kennung;
  let geopfert;
  try {
    geopfert = sichern();
  } finally {
    ausloeser = null;
  }
  vervollstaendigen();
  return geopfert;
}

// Wie uebernehmen, hebt aber vorher den jetzigen Stand zum Zurückholen auf (z. B. „Sammlung aus dem Konto nehmen“).
export function uebernehmenMitRueckweg(neu, grund = AUS_KONTO) {
  if (istNurZumAnsehen()) return false;
  const gemerkt = speicher.vorherMerken(lager, grund, Date.now());
  const geopfert = uebernehmen(neu);
  return gemerkt !== 'fehler' && !geopfert.includes(speicher.SCHLUESSEL.vorher) && !speicherProblem;
}

export const AUS_KONTO = 'Sammlung aus dem Konto übernommen';

// Holt einen aufgehobenen Stand zurück. welcher: 1–3 (Platz in holeVorherListe) oder 'tag' (Stand vom Tagesbeginn).
// Das Zurückholen ist selbst ein großer Schritt: Der jetzige Stand wird vorher aufgehoben und lässt sich wiederholen.
// Rückgabe: false, wenn es den Stand nicht (mehr) gibt oder gerade nichts geändert werden darf.
export function zurueckholen(welcher = 1) {
  if (istNurZumAnsehen()) return false;
  const quelle = welcher === 'tag' ? speicher.tagLesen(lager) : speicher.vorherListe(lager).find((v) => v.nr === welcher);
  if (!quelle) return false;
  const grund = welcher === 'tag' ? 'Stand vom Tagesbeginn zurückgeholt' : 'Früheren Stand zurückgeholt';
  const gemerkt = speicher.vorherMerken(lager, grund, Date.now());
  if (welcher !== 'tag' && quelle.grund === AUS_KONTO) {
    // Sonderfall: Das Gerät hatte beim Anmelden die Sammlung aus dem Konto genommen. „Zurückholen“ darf die
    // Sammlung im Konto nicht verdrängen – die frühere Sammlung des Geräts kommt deshalb DAZU (ohne etwas zu entfernen).
    stand = zusammenfuehren({ ...quelle.stand, entfernt: {} }, stand);
  } else {
    stand = ersetzeStand(stand, quelle.stand, Date.now(), { ohneEtiketten: quelle.ohneEtiketten });
  }
  sichern();
  // Den zurückgeholten Stand erst aus der Liste nehmen, wenn er wirklich gespeichert ist. Er ist durch das Aufheben
  // des jetzigen Stands einen Platz weitergerückt (war er der dritte, ist er dabei schon herausgefallen).
  if (!speicherProblem && welcher !== 'tag') {
    const jetztNr = gemerkt === 'ok' ? welcher + 1 : welcher;
    const nochDa = speicher.vorherListe(lager).find((v) => v.nr === jetztNr);
    if (nochDa && nochDa.zeit === quelle.zeit && nochDa.grund === quelle.grund) {
      speicher.vorherVergessen(lager, jetztNr);
      melden(); // die Liste der früheren Stände hat sich noch einmal geändert
    }
  }
  return true;
}

// Vor dem ersten Abgleich mit einem Konto (Regeln: vorErsterBegegnung in logik/abgleich-ablauf.js).
// fernDaten: Stand im Konto (oder null).
export function vorErsterBegegnungVorbereiten(fernDaten) {
  const neu = vorErsterBegegnung(stand, fernDaten);
  if (!neu) return;
  stand = neu;
  ausloeser = 'abgleich';
  try {
    sichern();
  } finally {
    ausloeser = null;
  }
}

// Sicherungsdatei. Nicht, solange dieses Fenster nur ansehen darf: Die Datei enthielte dann nur, was diese ältere
// Version vom neueren Stand versteht, und sähe trotzdem wie eine vollständige Sicherung aus.
export function exportieren() {
  if (istNurZumAnsehen()) return null;
  return JSON.stringify({ app: 'kartenmappe', exportiert: new Date().toISOString(), ...stand }, null, 1);
}

// Kleine Merkzettel fürs Erinnern an eine Sicherungsdatei (nur dieses Gerät, keine Sammlungsdaten).
const MERK = { gesichert: 'kartenmappe_export_zeit', beginn: 'kartenmappe_ohne_sicherung_seit', erinnert: 'kartenmappe_erinnert' };
function merkLesen(name) {
  try {
    return Number(lager.getItem(MERK[name])) || 0;
  } catch {
    return 0;
  }
}
function merkSetzen(name, wert = Date.now()) {
  try {
    lager.setItem(MERK[name], String(wert));
  } catch { /* nur eine Erinnerungshilfe */ }
}

export function sicherungGespeichert() {
  merkSetzen('gesichert');
  melden(); // der Hinweis „lange nicht gesichert“ kann weg
}
export const letzteSicherung = () => merkLesen('gesichert');

// Soll an eine Sicherungsdatei erinnert werden? Beim ersten Mal mit Karten beginnt die Frist (30 Tage) zu laufen.
export function erinnerungFaellig(angemeldet, jetzt = Date.now()) {
  const { stueck } = kennzahlen(stand);
  if (!stueck || istNurZumAnsehen()) return false;
  if (!merkLesen('beginn')) merkSetzen('beginn', jetzt);
  return sicherungFaellig({ stueck, angemeldet, gesichert: merkLesen('gesichert'), beginn: merkLesen('beginn'), erinnert: merkLesen('erinnert'), jetzt });
}
export function erinnerungSpaeter() {
  merkSetzen('erinnert');
  melden();
}

export const speicherBelegung = () => speicher.belegung(lager);
