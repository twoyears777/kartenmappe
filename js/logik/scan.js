// Foto-Scan: reine Logik ohne Browser (in tests/scan.test.mjs geprüft).
// Der Konto-Server liest vom Foto nur ab, was auf der Karte gedruckt steht (Name, Set-Kürzel, Nummer). Welche Karte
// der Kartendatenbank das ist, entscheidet die App hier: Kandidaten sammeln, bewerten, ordnen.
import { nummerGleich } from './suche.js';
import { setIdAusKartenId } from './sammlung.js';

const norm = (t) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
// Für den Namensvergleich zählen nur Buchstaben und Ziffern: „Glurak ex“ (gedruckt) = „Glurak-ex“ (Kartendatenbank).
const kern = (t) => norm(t).replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

const SPRACHEN = ['de', 'en', 'andere', 'unklar'];
const SICHER = ['hoch', 'mittel', 'niedrig'];
export const PROBLEME = ['keins', 'unscharf', 'abgeschnitten', 'spiegelung', 'zu_dunkel', 'zu_klein', 'mehrere_karten', 'verdeckt'];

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
//   { istKarte, name, kuerzel, nummer, gesamt (Zahl, 0 = unbekannt), sprache, sicher, problem }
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
  };
  if (!aus.istKarte) return { ...aus, name: '', kuerzel: '', nummer: '', gesamt: 0 };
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
