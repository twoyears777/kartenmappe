// Sammlung als Tabelle (CSV) für Excel, Numbers oder Google Sheets. Reine Logik, in tests/ geprüft.
//
// Eine Zeile je Karte und Ausführung. Gibt es Angaben zu einzelnen Exemplaren (Zustand, Kaufpreis, Notiz …),
// bekommt jedes davon eine eigene Zeile mit Anzahl 1; die übrigen Exemplare stehen in einer Zeile ohne Angaben.
// So ergibt die Summe der Spalte „Anzahl“ immer die Zahl der Karten, und Kaufpreise gehören zum richtigen Exemplar.
// Etiketten gehören zur Karte und stehen deshalb in jeder ihrer Zeilen (durch Komma getrennt) – so lässt sich danach filtern.
//
// Format für deutsche Tabellenprogramme: Semikolon als Trenner, Komma als Dezimalzeichen, UTF-8 mit BOM
// (sonst zeigt Excel Umlaute falsch), Zeilenende CRLF. Preise ohne „€“, damit sich mit ihnen rechnen lässt.
import { VARIANTEN, VARIANTEN_NAMEN, ZUSTAENDE } from './sammlung.js';
import { stueckpreis, runden } from './preise.js';

export const SPALTEN = [
  'Name', 'Set', 'Kürzel', 'Nummer', 'Kürzel + Nr.', 'Ausführung', 'Anzahl', 'Seltenheit', 'Stückpreis (€)', 'Wert (€)',
  'Zustand', 'Kaufpreis (€)', 'Kaufdatum', 'Erwerb', 'Notiz', 'Etiketten', 'Eingetragen am', 'TCGdex-ID',
];

const zahl = (x) => (Number.isFinite(x) ? String(runden(x)).replace('.', ',') : '');
const datum = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('.') : '');
const lokalDatum = (ms) => {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};
// „DLR 001“ wie unten links auf der Karte. Tabellenprogramme machen aus „001“ in der Spalte „Nummer“ die Zahl 1
// (praktisch zum Sortieren); diese Spalte bleibt Text, mit führenden Nullen. Ohne Kürzel steht die Set-Kennung davor.
const kennung = (vorne, nr) => (nr ? `${vorne || ''} ${nr}`.trim() : '');
const erwerbText = (m) => (m.erwerb === 'gezogen' && m.aus ? `gezogen aus ${m.aus}` : m.erwerb || '');

// Eine Zelle: Anführungszeichen, wenn nötig. Text, der mit = + - @ beginnt, würde ein Tabellenprogramm als Formel
// ausführen (z. B. aus einer fremden Notiz): davor kommt ein Apostroph. Auch mit Leerzeichen oder Zeilenumbruch davor
// (manche Programme schneiden die beim Einlesen ab) und mit den breiten Formen dieser Zeichen (＝ ＋ － ＠).
export function zelle(wert) {
  let t = String(wert ?? '').replace(/\r\n?/g, '\n');
  if (/^(\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|\t)/.test(t)) t = "'" + t;
  return /[";\n]/.test(t) || /^\s|\s$/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

// Zeilen (ohne Kopf) als Felder von Texten. kuerzel: (setId) => „DLR“ oder ''. basis: Preisbasis wie in den Einstellungen.
export function tabellenZeilen(stand, { basis = 'trend', kuerzel = () => '' } = {}) {
  const karten = Object.values(stand?.karten || {}).sort((a, b) =>
    (a.setName || a.setId || '').localeCompare(b.setName || b.setId || '', 'de')
    || String(a.nr || '').localeCompare(String(b.nr || ''), 'de', { numeric: true })
    || (a.name || '').localeCompare(b.name || '', 'de'));
  const zeilen = [];
  for (const k of karten) {
    for (const v of VARIANTEN) {
      const n = k.varianten?.[v] || 0;
      if (n <= 0) continue;
      const preis = stueckpreis(k.preis, v, basis);
      const kz = kuerzel(k.setId) || '';
      const basisZeile = (anzahl, m) => [
        k.name || k.id, k.setName || k.setId || '', kz, k.nr || '', kennung(kz || k.setId, k.nr), VARIANTEN_NAMEN[v], String(anzahl),
        k.selten || '', zahl(preis), preis == null ? '' : zahl(preis * anzahl),
        m?.zustand ? `${m.zustand} (${ZUSTAENDE[m.zustand]})` : '', zahl(m?.kaufpreis), datum(m?.kaufdatum), m ? erwerbText(m) : '',
        m?.notiz || '', (k.etiketten || []).join(', '), lokalDatum(k.seit), k.id,
      ];
      // Nie mehr Angaben als Exemplare (ergaenzen() sorgt schon dafür; hier nur zur Sicherheit)
      const angaben = (k.merkmale || []).filter((m) => m.v === v).slice(0, n);
      for (const m of angaben) zeilen.push(basisZeile(1, m));
      if (n > angaben.length) zeilen.push(basisZeile(n - angaben.length, null));
    }
  }
  return zeilen;
}

// Der ganze Dateiinhalt (mit BOM).
export function alsCsv(stand, optionen) {
  const zeilen = [SPALTEN, ...tabellenZeilen(stand, optionen)];
  return '﻿' + zeilen.map((z) => z.map(zelle).join(';')).join('\r\n') + '\r\n';
}
