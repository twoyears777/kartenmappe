// Abgleich zweier Stände derselben Sammlung (z. B. Handy und Konto). Reine Logik, in tests/ geprüft.
//
// Regel je Karte: Die jüngste Handlung gilt – entweder die jüngere Änderung (geaendert) oder das jüngere Entfernen (entfernt).
// Das Ergebnis hängt nicht von der Reihenfolge ab: zusammenfuehren(a, b) und zusammenfuehren(b, a) ergeben dieselbe Sammlung.
import { ergaenzen, leererStand, anzahl } from './sammlung.js';

const JAHR = 365 * 24 * 60 * 60 * 1000;

// Bei exakt gleicher Änderungszeit entscheidet ein fester, von der Reihenfolge unabhängiger Vergleich:
// mehr Exemplare gewinnen (lieber eine Karte zu viel als eine verloren), danach der Textvergleich.
function vorrang(x, y) {
  if (x.geaendert !== y.geaendert) return x.geaendert > y.geaendert ? x : y;
  const nx = anzahl(x);
  const ny = anzahl(y);
  if (nx !== ny) return nx > ny ? x : y;
  const tx = JSON.stringify([x.varianten, x.merkmale]);
  const ty = JSON.stringify([y.varianten, y.merkmale]);
  return tx >= ty ? x : y;
}

// Etiketten (seit 0.9.0) gelten unabhängig davon, welche Seite bei den Mengen gewinnt: Es zählt, wo sie zuletzt gesetzt
// wurden (etikettenZeit). Die Liste gilt als Ganzes: Vergeben zwei Geräte gleichzeitig (ohne Abgleich dazwischen)
// verschiedene Etiketten für dieselbe Karte, bleibt die später gesetzte Liste. Eine Seite ohne Zeit hat nie Etiketten gesetzt – oder ist eine ältere App-Version, die das
// Feld nicht kennt und wegwirft – und überstimmt deshalb nie eine echte Angabe. Gleichstand: mehr Etiketten, dann Text.
function etikettenVorrang(x, y) {
  const zx = x.etikettenZeit || 0;
  const zy = y.etikettenZeit || 0;
  if (zx !== zy) return zx > zy ? x : y;
  const ex = x.etiketten || [];
  const ey = y.etiketten || [];
  if (ex.length !== ey.length) return ex.length > ey.length ? x : y;
  return JSON.stringify(ex) >= JSON.stringify(ey) ? x : y;
}

const preisZeit = (k) => (k.preis && k.preis.quelle !== 'import' ? Date.parse(k.preis.stand || '') || 1 : k.preis ? 0.5 : 0);

export function zusammenfuehren(einer, anderer, jetzt = Date.now()) {
  const a = ergaenzen(einer);
  const b = ergaenzen(anderer);
  const aus = leererStand();
  const ids = new Set([...Object.keys(a.karten), ...Object.keys(b.karten), ...Object.keys(a.entfernt), ...Object.keys(b.entfernt)]);
  for (const id of ids) {
    const ka = a.karten[id];
    const kb = b.karten[id];
    const entfernt = Math.max(a.entfernt[id] || 0, b.entfernt[id] || 0);
    const karte = ka && kb ? vorrang(ka, kb) : ka || kb;
    // Entfernen gewinnt nur, wenn es echt jünger ist als die letzte Handlung an der Karte – das ist die letzte
    // Änderung der Mengen und Angaben oder das letzte Setzen der Etiketten, auf welcher Seite auch immer.
    const zuletzt = Math.max(ka?.geaendert || 0, kb?.geaendert || 0, ka?.etikettenZeit || 0, kb?.etikettenZeit || 0);
    if (!karte || entfernt > zuletzt) {
      if (entfernt && jetzt - entfernt < JAHR) aus.entfernt[id] = entfernt;
      continue;
    }
    const andere = karte === ka ? kb : ka;
    const neu = { ...karte, varianten: { ...karte.varianten }, merkmale: karte.merkmale.map((m) => ({ ...m })), verfuegbar: [...karte.verfuegbar] };
    const mitEtiketten = andere ? etikettenVorrang(karte, andere) : karte;
    delete neu.etiketten;
    delete neu.etikettenZeit;
    if (mitEtiketten.etiketten?.length) neu.etiketten = [...mitEtiketten.etiketten];
    if (mitEtiketten.etikettenZeit) neu.etikettenZeit = mitEtiketten.etikettenZeit;
    if (andere) {
      // Angaben, die nicht vom Nutzer stammen, kommen von der Seite mit den frischeren Daten.
      if (preisZeit(andere) > preisZeit(neu)) neu.preis = andere.preis;
      if (!neu.bild && andere.bild) neu.bild = andere.bild;
      if (!neu.selten && andere.selten) neu.selten = andere.selten;
      if (!neu.setName && andere.setName) neu.setName = andere.setName;
      if (!neu.verfuegbar.length && andere.verfuegbar.length) {
        neu.verfuegbar = [...andere.verfuegbar];
        if (!neu.geraten || neu.verfuegbar.includes(neu.geraten)) delete neu.geraten;
      }
      if (andere.seit && (!neu.seit || andere.seit < neu.seit)) neu.seit = andere.seit;
    }
    aus.karten[id] = neu;
  }
  // Verlauf: je Tag ein Eintrag; gibt es den Tag auf beiden Seiten, gilt der mit mehr Karten, sonst der höhere Wert.
  const tage = new Map();
  for (const e of [...a.verlauf, ...b.verlauf]) {
    const alt = tage.get(e.datum);
    if (!alt || e.karten > alt.karten || (e.karten === alt.karten && e.wert > alt.wert)) {
      const neu = { ...e };
      // Gleicher Tag, gleiche Werte, aber nur eine Seite kennt den 30-Tage-Wert (z. B. ein Gerät mit älterer Version):
      // den Wert nicht verlieren.
      if (alt && !Number.isFinite(neu.schnitt) && Number.isFinite(alt.schnitt) && alt.wert === neu.wert && alt.karten === neu.karten) neu.schnitt = alt.schnitt;
      tage.set(e.datum, neu);
    } else if (!Number.isFinite(alt.schnitt) && Number.isFinite(e.schnitt) && alt.wert === e.wert && alt.karten === e.karten) {
      alt.schnitt = e.schnitt;
    }
  }
  aus.verlauf = [...tage.values()].sort((x, y) => x.datum.localeCompare(y.datum)).slice(-730);
  const preiseStand = Math.max(a.preiseStand || 0, b.preiseStand || 0);
  if (preiseStand) aus.preiseStand = preiseStand;
  return aus;
}

// Nur der Teil eines Stands, den der Nutzer bestimmt – zum Vergleichen, ob zwei Stände dieselbe Sammlung sind.
// jetzt (beim Abgleich): Löschvermerke kurz vor dem Verfall (siehe JAHR oben) zählen dann nicht mehr mit. Sonst
// schrieben zwei Geräte, deren Uhren etwas auseinandergehen, das Konto abwechselnd mit und ohne den Vermerk, bis
// beide Uhren über die Grenze sind.
const WOCHE = 7 * 24 * 60 * 60 * 1000;
export function fingerabdruck(stand, jetzt = 0) {
  const s = ergaenzen(stand);
  const karten = Object.keys(s.karten).sort().map((id) => [id, s.karten[id].varianten, s.karten[id].merkmale, s.karten[id].geaendert, s.karten[id].etiketten || [], s.karten[id].etikettenZeit || 0]);
  const entfernt = Object.keys(s.entfernt).filter((id) => !jetzt || jetzt - s.entfernt[id] < JAHR - WOCHE).sort().map((id) => [id, s.entfernt[id]]);
  return JSON.stringify([karten, entfernt]);
}
