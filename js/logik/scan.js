// Foto-Scan: reine Logik ohne Browser (in tests/scan.test.mjs geprüft).
// Der Konto-Server liest vom Foto nur ab, was auf der Karte gedruckt steht (Name, Set-Kürzel, Nummer). Welche Karte
// der Kartendatenbank das ist, entscheidet die App hier: Kandidaten sammeln, bewerten, ordnen.
import { nummerGleich } from './suche.js';
import { setIdAusKartenId, standardVariante, VARIANTEN } from './sammlung.js';
import { kodieren } from './varianten.js';

const norm = (t) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
// Für den Namensvergleich zählen nur Buchstaben und Ziffern: „Glurak ex“ (gedruckt) = „Glurak-ex“ (Kartendatenbank).
const kern = (t) => norm(t).replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

const SPRACHEN = ['de', 'en', 'andere', 'unklar'];
const SICHER = ['hoch', 'mittel', 'niedrig'];
export const PROBLEME = ['keins', 'unscharf', 'abgeschnitten', 'spiegelung', 'zu_dunkel', 'zu_klein', 'mehrere_karten', 'verdeckt'];
// Ausführung, wie das Modell sie auf dem Foto einschätzt, und wo es Folienglanz gesehen hat (siehe ausfuehrungVorschlag).
const GESEHEN = ['normal', 'holo', 'reverse', 'unklar'];
const GLANZ = ['ja', 'nein', 'unklar'];

// Längste Kante des Fotos, das zum Erkennen verschickt wird. Bei dieser Größe ist die kleine Schrift unten auf der
// Karte (Kürzel und Nummer) noch gut lesbar, und das Foto bleibt klein genug fürs Mobilfunknetz.
export const FOTO_KANTE = 1792;

// Zielgröße beim Verkleinern: längste Kante höchstens `kante`, Seitenverhältnis bleibt, nie vergrößern.
export function zielGroesse(breite, hoehe, kante = FOTO_KANTE) {
  const b = Math.floor(Number(breite) || 0);
  const h = Math.floor(Number(hoehe) || 0);
  if (b < 1 || h < 1) return null;
  const faktor = Math.min(1, kante / Math.max(b, h));
  return { breite: Math.max(1, Math.round(b * faktor)), hoehe: Math.max(1, Math.round(h * faktor)) };
}

// Bringt die Antwort des Konto-Servers in gültige Form. Alles, was nicht passt, wird leer – die Antwort stammt von
// einem Sprachmodell und wird wie jede fremde Eingabe behandelt. Rückgabe: null, wenn gar nichts Brauchbares da ist.
//   { istKarte, name, kuerzel, nummer, gesamt (Zahl, 0 = unbekannt), sprache, sicher, problem,
//     ausfuehrung ('normal' | 'holo' | 'reverse' | 'unklar'), glanzBild, glanzRest ('ja' | 'nein' | 'unklar') }
export function erkanntPruefen(roh) {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const text = (x, max) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  // Kürzel: nur Buchstaben und Ziffern („PAR“, „SV1“). Ein mitgelesenes Sprachkürzel („PAR DE“) fällt weg.
  const kuerzel = text(roh.setKuerzel, 20).split(' ')[0].replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  // Nummer: wie gedruckt, aber nur der Teil vor einem Schrägstrich und ohne Leerzeichen („TG12“, „024“).
  const [vorne, hinten = ''] = text(roh.nummer, 24).split('/');
  const nummer = vorne.replace(/[^A-Za-z0-9]/g, '');
  // Gesamtzahl nur als reine Zahl („182“): „TG30“ sagt nichts über die Größe des Sets.
  const gesamtText = (text(roh.gesamt, 12) || hinten).trim();
  const gesamt = /^\d{1,4}$/.test(gesamtText) ? Number(gesamtText) : 0;
  const aus = {
    istKarte: roh.istKarte === true,
    name: text(roh.name, 80),
    kuerzel: kuerzel.length >= 2 && kuerzel.length <= 6 ? kuerzel : '',
    nummer: nummer.length <= 10 && /\d/.test(nummer) ? nummer : '',
    gesamt: gesamt > 0 && gesamt < 2000 ? gesamt : 0,
    sprache: SPRACHEN.includes(roh.sprache) ? roh.sprache : 'unklar',
    sicher: SICHER.includes(roh.sicher) ? roh.sicher : 'niedrig',
    problem: PROBLEME.includes(roh.problem) ? roh.problem : 'keins',
    ausfuehrung: GESEHEN.includes(roh.ausfuehrung) ? roh.ausfuehrung : 'unklar',
    glanzBild: GLANZ.includes(roh.glanzBild) ? roh.glanzBild : 'unklar',
    glanzRest: GLANZ.includes(roh.glanzRest) ? roh.glanzRest : 'unklar',
  };
  if (!aus.istKarte) return { ...aus, name: '', kuerzel: '', nummer: '', gesamt: 0, ausfuehrung: 'unklar', glanzBild: 'unklar', glanzRest: 'unklar' };
  return aus;
}

// Reicht das Abgelesene, um nach der Karte zu suchen?
export const suchbar = (erkannt) => Boolean(erkannt?.istKarte && (kern(erkannt.name).length >= 2 || erkannt.nummer));

// Wort für die Namenssuche in der Kartendatenbank. Sie findet nur zusammenhängende Namensteile; gedruckt steht aber
// „Glurak ex“, in der Datenbank „Glurak-ex“. Darum wird mit dem längsten Wort gesucht und danach selbst verglichen.
export function suchwort(name) {
  const worte = String(name ?? '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
  return worte.reduce((bestes, w) => (w.length > bestes.length ? w : bestes), '');
}

// Abstand zweier Texte (Zahl der Änderungen), abgebrochen bei mehr als `grenze`.
function abstand(a, b, grenze) {
  if (Math.abs(a.length - b.length) > grenze) return grenze + 1;
  let vor = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const zeile = [i];
    let klein = i;
    for (let j = 1; j <= b.length; j++) {
      zeile[j] = Math.min(vor[j] + 1, zeile[j - 1] + 1, vor[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      klein = Math.min(klein, zeile[j]);
    }
    if (klein > grenze) return grenze + 1;
    vor = zeile;
  }
  return vor[b.length];
}

// Wie gut passt der abgelesene Name zum Namen in der Kartendatenbank?
//   3 = gleich (ohne Satzzeichen und Groß-/Kleinschreibung) · 2 = fast gleich (ein, zwei Buchstaben verlesen)
//   1 = der eine steckt im anderen („Glurak“ in „Glurak-ex“: verwandt, aber eine andere Karte) · 0 = passt nicht
export function nameAehnlich(gelesen, inDatenbank) {
  const a = kern(gelesen);
  const b = kern(inDatenbank);
  if (!a || !b) return 0;
  if (a === b) return 3;
  const erlaubt = Math.floor(Math.max(a.length, b.length) / 6); // ab 6 Zeichen ein Fehler, ab 12 zwei
  if (erlaubt > 0 && abstand(a, b, Math.min(erlaubt, 2)) <= Math.min(erlaubt, 2)) return 2;
  if (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a))) return 1;
  return 0;
}

export const HOECHSTENS = 6; // so viele Karten werden höchstens zur Auswahl gestellt

// Bewertet und ordnet Kandidaten. karten: [{id, localId, name, image}] (aus Set-Listen und Namenssuche, auch doppelt),
// setVon(setId) → { kuerzel, offiziell, pocket } oder undefined.
// Punkte: Nummer passt 4 · Set-Kürzel passt 3 · Gesamtzahl passt 2 · Name 0–3.
// Aufgenommen wird nur, was mehr als die Nummer gemeinsam hat (eine Nummer allein passt auf hunderte Karten)
// oder im Namen (fast) gleich ist.
// eindeutig: Die beste Karte passt in Nummer und Set (oder Name) und liegt klar vor der zweiten. Bei einer deutschen
// Karte muss auch der Name passen – sonst könnte eine verlesene Nummer still eine falsche Karte liefern.
// Rückgabe: { liste: [{ karte, punkte, nr, kz, ges, name }], eindeutig }
export function kandidatenOrdnen(erkannt, karten, setVon) {
  const gesehen = new Set();
  const liste = [];
  for (const k of karten || []) {
    if (!k?.id || gesehen.has(k.id)) continue;
    gesehen.add(k.id);
    const set = setVon(setIdAusKartenId(k.id)) || {};
    if (set.pocket) continue;
    const nr = Boolean(erkannt.nummer) && nummerGleich(k.localId, erkannt.nummer);
    const kz = Boolean(erkannt.kuerzel) && Boolean(set.kuerzel) && kern(set.kuerzel) === kern(erkannt.kuerzel);
    const ges = erkannt.gesamt > 0 && set.offiziell === erkannt.gesamt;
    const name = nameAehnlich(erkannt.name, k.name);
    if (!(nr && (kz || ges || name >= 1)) && name < 2) continue;
    liste.push({ karte: k, punkte: (nr ? 4 : 0) + (kz ? 3 : 0) + (ges ? 2 : 0) + name, nr, kz, ges, name });
  }
  // Bei gleicher Punktzahl: Karten mit Bild zuerst, sonst bleibt die Reihenfolge der Quelle.
  liste.sort((a, b) => b.punkte - a.punkte || (b.karte.image ? 1 : 0) - (a.karte.image ? 1 : 0));
  const [erste, zweite] = liste;
  const nameReicht = !kern(erkannt.name) || erkannt.sprache !== 'de' || (erste && erste.name >= 2);
  const eindeutig = Boolean(erste && erste.nr && (erste.kz || erste.ges || erste.name >= 2) && nameReicht && (!zweite || erste.punkte - zweite.punkte >= 2));
  return { liste: liste.slice(0, HOECHSTENS), eindeutig };
}

// Was abgelesen wurde, als kurze Zeile für die Anzeige: „Glurak ex · MEW 006/165“.
export function gelesenText(erkannt) {
  if (!erkannt) return '';
  const nummer = erkannt.nummer ? erkannt.nummer + (erkannt.gesamt ? '/' + erkannt.gesamt : '') : '';
  return [erkannt.name, [erkannt.kuerzel, nummer].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
}

// Text für „In der Suche weitersuchen“: ein Wort des Namens (siehe suchwort) und die Nummer.
export function suchtext(erkannt) {
  if (!erkannt) return '';
  return [suchwort(erkannt.name) || erkannt.name, erkannt.nummer].filter(Boolean).join(' ').trim();
}

// ---------- Ausführung (Normal, Holo, Reverse) ----------
// Welche Ausführung auf dem Foto liegt, lässt sich nur am Folienglanz erkennen – und der ist je nach Licht nicht zu
// sehen. Darum zählt zuerst, was es von der Karte überhaupt gibt; das Foto entscheidet nur zwischen dem, was übrig
// bleibt. Und die App merkt sich je Konto, was am Ende wirklich eingetragen wurde (Erfahrungen, nur Text): Hat das
// Modell in derselben Lage oft danebengelegen, gilt beim nächsten Mal die Erfahrung.

// Was das Modell gesehen hat, als drei Zeichen: Einschätzung (n/h/r/u), Glanz im Bild (j/n/u), Glanz um das Bild (j/n/u).
export function gesehenKode(erkannt) {
  const a = { normal: 'n', holo: 'h', reverse: 'r' }[erkannt?.ausfuehrung] || 'u';
  const glanz = (x) => ({ ja: 'j', nein: 'n' }[x] || 'u');
  return a + glanz(erkannt?.glanzBild) + glanz(erkannt?.glanzRest);
}

// Erfahrungen, wie der Konto-Server sie mitschickt, in gültige Form bringen (fremde Eingabe).
//   { gruppen: [{ v, g, r, n }], faelle, treffer }
//   v = was zur Wahl stand („nr“), g = was das Modell gesehen hat („unj“), r = was eingetragen wurde, n = wie oft.
//   faelle/treffer: bei wie vielen Scans mit Wahl der Vorschlag gleich stimmte.
export function erfahrungPruefen(roh) {
  const leer = { gruppen: [], faelle: 0, treffer: 0 };
  if (!roh || typeof roh !== 'object' || !Array.isArray(roh.gruppen)) return leer;
  const zahl = (x) => (Number.isInteger(x) && x > 0 && x <= 1000 ? x : 0);
  const gruppen = [];
  for (const e of roh.gruppen.slice(0, 300)) {
    if (!e || typeof e !== 'object') continue;
    if (!/^[nhre]{2,4}$/.test(e.v) || !/^[nhru][jnu][jnu]$/.test(e.g) || !VARIANTEN.includes(e.r) || !zahl(e.n)) continue;
    gruppen.push({ v: e.v, g: e.g, r: e.r, n: e.n });
  }
  const faelle = zahl(roh.faelle);
  return { gruppen, faelle, treffer: Math.min(faelle, zahl(roh.treffer)) };
}

// Ab wann eine Erfahrung gilt: genug Fälle und eine klare Mehrheit. Mit wenigen Fällen wäre es Zufall.
const ERFAHRUNG_GENAU = 3; // gleiche Auswahl, gleiche Beobachtung
const ERFAHRUNG_GROB = 6;  // gleiche Auswahl, gleiche Einschätzung (Glanz-Angaben egal)
const MEHRHEIT = 0.7;

function ausErfahrung(gruppen, angeboten, passt, mindestens) {
  const zaehler = new Map();
  let alle = 0;
  for (const e of gruppen) {
    if (!passt(e)) continue;
    zaehler.set(e.r, (zaehler.get(e.r) || 0) + e.n);
    alle += e.n;
  }
  if (alle < mindestens) return null;
  const [variante, n] = [...zaehler].sort((a, b) => b[1] - a[1])[0];
  return n / alle >= MEHRHEIT && angeboten.includes(variante) ? variante : null;
}

// Welche Ausführung die App nach einem Foto vorschlägt.
//   angeboten: was zur Wahl steht (aus angeboteneVarianten) · erkannt: aus erkanntPruefen · erfahrung: aus erfahrungPruefen
//   bekannt: was es laut Kartendatenbank gibt (leer = unbekannt) – bestimmt die übliche Ausführung
// Rückgabe { variante, grund }:
//   'einzige'   – es gibt nur eine, nichts zu entscheiden
//   'erfahrung' – in derselben Lage wurde bisher meist diese eingetragen
//   'gesehen'   – Einschätzung des Modells
//   'glanz'     – aus den Glanz-Angaben abgeleitet (die Einschätzung passte zu keiner angebotenen Ausführung)
//   'standard'  – auf dem Foto nicht zu erkennen: die übliche Ausführung
export function ausfuehrungVorschlag(angeboten, erkannt, erfahrung, bekannt) {
  const wahl = VARIANTEN.filter((v) => (angeboten || []).includes(v));
  if (wahl.length <= 1) return { variante: wahl[0] || 'normal', grund: 'einzige' };
  const v = kodieren(wahl);
  const g = gesehenKode(erkannt);
  const gruppen = erfahrung?.gruppen || [];
  const gelernt = ausErfahrung(gruppen, wahl, (e) => e.v === v && e.g === g, ERFAHRUNG_GENAU)
    || ausErfahrung(gruppen, wahl, (e) => e.v === v && e.g[0] === g[0], ERFAHRUNG_GROB);
  if (gelernt) return { variante: gelernt, grund: 'erfahrung' };
  if (wahl.includes(erkannt?.ausfuehrung)) return { variante: erkannt.ausfuehrung, grund: 'gesehen' };
  const bild = erkannt?.glanzBild;
  const rest = erkannt?.glanzRest;
  if (rest === 'ja' && wahl.includes('reverse')) return { variante: 'reverse', grund: 'glanz' };
  if (bild === 'ja' && rest === 'nein' && wahl.includes('holo')) return { variante: 'holo', grund: 'glanz' };
  if (bild === 'nein' && rest === 'nein' && wahl.includes('normal')) return { variante: 'normal', grund: 'glanz' };
  const ueblich = wahl.filter((x) => (bekannt || []).includes(x));
  return { variante: standardVariante(ueblich.length ? ueblich : wahl), grund: 'standard' };
}

// Die Zeile, die nach dem Eintragen als Erfahrung festgehalten wird – oder null, wenn es nichts zu lernen gibt
// (nur eine Ausführung zur Wahl, oder nicht bekannt, was es von der Karte gibt).
//   bekannt: Ausführungen laut Kartendatenbank/Tabelle (leer = unbekannt) · vorschlag: aus ausfuehrungVorschlag
export function erfahrungsZeile({ karteId, selten, bekannt, angeboten, erkannt, vorschlag, richtig }) {
  if (!Array.isArray(bekannt) || !bekannt.length || !erkannt || !vorschlag || vorschlag.grund === 'einzige') return null;
  const wahl = VARIANTEN.filter((x) => (angeboten || []).includes(x));
  if (wahl.length < 2 || !wahl.includes(richtig) || !wahl.includes(vorschlag.variante)) return null;
  if (!/^[A-Za-z0-9.-]{3,40}$/.test(String(karteId ?? ''))) return null;
  return {
    karte: String(karteId),
    selten: String(selten ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    verfuegbar: kodieren(wahl),
    gesehen: gesehenKode(erkannt),
    vorschlag: vorschlag.variante,
    grund: vorschlag.grund,
    richtig,
  };
}
