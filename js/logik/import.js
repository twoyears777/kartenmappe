// Import aus anderen Apps: CSV lesen und in Karten der Sammlung übersetzen. Reine Logik, in tests/ geprüft.
import { VARIANTEN, ZUSTAENDE, setIdAusKartenId, merkmalPruefen } from './sammlung.js';

const UNSICHTBAR = /[​-‏⁠﻿­]/g;
const sauber = (x) => String(x ?? '').replace(UNSICHTBAR, '').trim();

// Liest CSV-Text in ein Feld von Zeilen (jeweils Feld von Zellen). Erkennt ; , oder Tab als Trenner,
// versteht Anführungszeichen ("" = ein Anführungszeichen), Zeilenumbrüche in Zellen und ein BOM am Anfang.
export function leseCsv(roh) {
  const text = String(roh ?? '').replace(/^﻿/, '');
  const ersteZeile = text.split(/\r?\n/, 1)[0] || '';
  const zaehle = (z) => ersteZeile.split(z).length - 1;
  const trenner = [';', ',', '\t'].reduce((a, b) => (zaehle(b) > zaehle(a) ? b : a));
  const zeilen = [];
  let zeile = [];
  let zelle = '';
  let inAnfuehrung = false;
  for (let i = 0; i < text.length; i++) {
    const z = text[i];
    if (inAnfuehrung) {
      if (z === '"') {
        if (text[i + 1] === '"') {
          zelle += '"';
          i++;
        } else inAnfuehrung = false;
      } else zelle += z;
    } else if (z === '"' && zelle === '') {
      inAnfuehrung = true;
    } else if (z === trenner) {
      zeile.push(zelle);
      zelle = '';
    } else if (z === '\n' || z === '\r') {
      if (z === '\r' && text[i + 1] === '\n') i++;
      zeile.push(zelle);
      zelle = '';
      zeilen.push(zeile);
      zeile = [];
    } else zelle += z;
  }
  if (zelle !== '' || zeile.length) {
    zeile.push(zelle);
    zeilen.push(zeile);
  }
  return zeilen.filter((z) => z.some((c) => c.trim() !== ''));
}

// Arca hängt in der Kopfzeile eine leere Spalte zu viel an; dadurch sind die Daten gegenüber dem Kopf verschoben.
// Sind die Datenzeilen genau um die Zahl der namenlosen Kopfspalten kürzer, werden diese Kopfspalten entfernt.
export function kopfReparieren(kopf, datenzeilen) {
  const namen = kopf.map(sauber);
  const leere = namen.filter((n) => n === '').length;
  if (!leere || !datenzeilen.length) return namen;
  const laengen = new Map();
  for (const z of datenzeilen) laengen.set(z.length, (laengen.get(z.length) || 0) + 1);
  const haeufigste = [...laengen.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return haeufigste === namen.length - leere ? namen.filter((n) => n !== '') : namen;
}

const FINISH = [
  [/^(1st|first|1\.)\s*ed/i, 'firstEdition'],
  [/reverse/i, 'reverse'],
  [/holo|foil/i, 'holo'],
  [/^(normal|non[- ]?holo|regular|standard)?$/i, 'normal'],
];
export function varianteAusFinish(finish) {
  const f = sauber(finish);
  for (const [muster, variante] of FINISH) if (muster.test(f)) return variante;
  return null;
}

const ZUSTAND_NAMEN = { MINT: 'MT', M: 'MT', 'NEAR MINT': 'NM', EXCELLENT: 'EX', GOOD: 'GD', 'LIGHT PLAYED': 'LP', 'LIGHTLY PLAYED': 'LP', PLAYED: 'PL', POOR: 'PO' };
function zustandLesen(x) {
  const z = sauber(x).toUpperCase();
  return Object.hasOwn(ZUSTAENDE, z) ? z : (Object.hasOwn(ZUSTAND_NAMEN, z) ? ZUSTAND_NAMEN[z] : null);
}

// "20.10.2026" oder "2026-10-20" → "2026-10-20"; sonst null.
export function datumLesen(x) {
  const t = sauber(x);
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  if (m) return pruefeDatum(m[3], m[2], m[1]);
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? pruefeDatum(m[1], m[2], m[3]) : null;
}
function pruefeDatum(j, m, t) {
  const d = new Date(Date.UTC(Number(j), Number(m) - 1, Number(t)));
  if (d.getUTCFullYear() !== Number(j) || d.getUTCMonth() !== Number(m) - 1 || d.getUTCDate() !== Number(t)) return null;
  return `${j}-${String(m).padStart(2, '0')}-${String(t).padStart(2, '0')}`;
}

// "1.234,56" / "1234.56" / "0,03" → Zahl; leer oder Unsinn → null.
export function zahlLesen(x) {
  let t = sauber(x).replace(/[€$\s]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const mittagLokal = (iso) => {
  const [j, m, t] = iso.split('-').map(Number);
  return new Date(j, m - 1, t, 12).getTime();
};

export function istArcaExport(kopf) {
  const namen = kopf.map(sauber);
  return namen.includes('Name') && namen.includes('TCGdex-ID') && namen.includes('Menge');
}

// Übersetzt einen Arca-Export in Karten für die Sammlung.
// Rückgabe: { karten: {id: Karte}, bericht: { zeilen, exemplare, verschiedene, sets[], uebersprungen[], hinweise[] } }
export function arcaLesen(csvText) {
  const alle = leseCsv(csvText);
  if (alle.length < 2) throw new Error('Die Datei enthält keine Karten.');
  const daten = alle.slice(1);
  const kopf = kopfReparieren(alle[0], daten);
  if (!istArcaExport(kopf)) {
    throw new Error('Dieses Dateiformat kenne ich noch nicht. Erwartet wird ein Sammlungs-Export aus Arca (CSV mit den Spalten Menge, Name und TCGdex-ID).');
  }
  const spalte = Object.fromEntries(kopf.map((n, i) => [n, i]));
  const karten = {};
  const bericht = { zeilen: daten.length, exemplare: 0, verschiedene: 0, sets: [], uebersprungen: [], hinweise: [] };
  const sets = new Map();

  daten.forEach((z, index) => {
    const feld = (name) => (spalte[name] === undefined ? '' : sauber(z[spalte[name]]));
    const zeileNr = index + 2;
    const name = feld('Name');
    const auslassen = (grund) => bericht.uebersprungen.push({ zeile: zeileNr, name: name || '(ohne Name)', grund });

    const typ = feld('Typ').toLowerCase();
    if (typ && typ !== 'card') return auslassen('kein Einzelkarten-Eintrag (z. B. Booster oder Display)');
    const id = feld('TCGdex-ID');
    if (!id) return auslassen('keine Karten-Kennung in der Datei');
    // TCGdex-Kennungen haben die Form „Set-Nummer“; die Nummer darf auch Zeichen wie ? oder ! enthalten (z. B. „ex10-?“).
    if (id.length > 40 || !/^[A-Za-z0-9.]+(-[A-Za-z0-9.]+)*-[^\s<>"'&\/\\]+$/.test(id)) return auslassen(`unbekannte Karten-Kennung „${id.slice(0, 30)}“`);
    const mengeRoh = feld('Menge');
    const menge = mengeRoh === '' ? 1 : Math.floor(Number(mengeRoh.replace(',', '.')));
    if (!Number.isFinite(menge) || menge < 1) return auslassen(`Menge „${mengeRoh}“ ist keine Zahl ab 1`);
    let variante = varianteAusFinish(feld('Finish'));
    if (!variante) {
      bericht.hinweise.push(`Zeile ${zeileNr} (${name}): Ausführung „${feld('Finish')}“ unbekannt, als Normal übernommen.`);
      variante = 'normal';
    }

    const nr = feld('Nummer').split(/\s+/).pop() || '';
    const setName = feld('Set');
    const hinzugefuegt = datumLesen(feld('Hinzugefügt am'));
    const marktwert = zahlLesen(feld('Marktwert'));
    let karte = karten[id];
    if (!karte) {
      karte = karten[id] = {
        id,
        name: name || id,
        nr,
        setId: setIdAusKartenId(id),
        setName,
        bild: null,
        selten: '',
        verfuegbar: [],
        varianten: {},
        merkmale: [],
        // Vorläufiger Preis aus der alten App, bis die App selbst einen holt.
        preis: marktwert ? { trend: marktwert, quelle: 'import', stand: datumLesen(feld('Letzter Preis-Check')) } : null,
        seit: hinzugefuegt ? mittagLokal(hinzugefuegt) : 0,
      };
    } else if (hinzugefuegt && (!karte.seit || mittagLokal(hinzugefuegt) < karte.seit)) {
      karte.seit = mittagLokal(hinzugefuegt);
    }
    karte.varianten[variante] = Math.min(999, (karte.varianten[variante] || 0) + menge);
    if (!sets.has(karte.setId)) sets.set(karte.setId, { id: karte.setId, name: setName, karten: new Set() });
    sets.get(karte.setId).karten.add(id);

    const zustand = zustandLesen(feld('Zustand'));
    const erwerb = feld('Erwerbsart').toLowerCase();
    const benotet = /^(ja|yes|true|1)$/i.test(feld('Graded'));
    const notizen = [feld('Notizen'), benotet ? `Bewertet: ${[feld('Grader'), feld('Grade')].filter(Boolean).join(' ')}`.trim() : ''].filter(Boolean).join(' · ');
    const merkmal = merkmalPruefen({
      v: variante,
      zustand: zustand && zustand !== 'NM' ? zustand : undefined, // Near Mint ist die Annahme ohne Angabe
      kaufpreis: zahlLesen(feld('Kaufpreis')) ?? undefined,
      kaufdatum: datumLesen(feld('Kaufdatum')) ?? undefined,
      erwerb: erwerb || undefined,
      aus: feld('Gezogen aus') || undefined,
      notiz: notizen || undefined,
    });
    // Nur „gezogen aus Booster“ ohne weitere Angabe ist der Normalfall und wird nicht einzeln festgehalten.
    const nurStandard = merkmal && Object.keys(merkmal).every((k) => ['v', 'erwerb', 'aus'].includes(k)) && erwerb === 'gezogen';
    if (merkmal && !nurStandard) for (let i = 0; i < menge; i++) karte.merkmale.push({ ...merkmal });
    bericht.exemplare += menge;
  });

  bericht.verschiedene = Object.keys(karten).length;
  bericht.sets = [...sets.values()].map((s) => ({ id: s.id, name: s.name, karten: s.karten.size })).sort((a, b) => b.karten - a.karten);
  if (!bericht.verschiedene) throw new Error('In der Datei wurde keine übernehmbare Karte gefunden.');
  return { karten, bericht };
}

export { VARIANTEN };
