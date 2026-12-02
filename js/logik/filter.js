// Filtern und Auswerten der eigenen Sammlung. Reine Logik, in tests/ geprüft.
import { anzahl } from './sammlung.js';
import { kartenwert, stueckpreis, runden } from './preise.js';

// filter: { text, setId, selten, nur }   nur: '' | 'mehrfach' | 'ohnePreis' | 'mitAngaben'
export function filtern(karten, filter = {}) {
  const q = String(filter.text ?? '').trim().toLowerCase();
  return karten.filter((k) => {
    if (filter.setId && k.setId !== filter.setId) return false;
    if (filter.selten && k.selten !== filter.selten) return false;
    if (filter.nur === 'mehrfach' && anzahl(k) < 2) return false;
    if (filter.nur === 'ohnePreis' && stueckpreis(k.preis, 'normal') !== null) return false;
    if (filter.nur === 'mitAngaben' && !k.merkmale.length) return false;
    if (q && !(k.name.toLowerCase().includes(q) || k.setName.toLowerCase().includes(q) || k.nr.toLowerCase() === q)) return false;
    return true;
  });
}

// Auswahlmöglichkeiten für die Filter: Sets und Seltenheiten, die in der Sammlung vorkommen, mit Anzahl.
export function filterAuswahl(karten) {
  const sets = new Map();
  const selten = new Map();
  for (const k of karten) {
    const s = sets.get(k.setId) || { id: k.setId, name: k.setName || k.setId, zahl: 0 };
    s.zahl += 1;
    if (!s.name || s.name === s.id) s.name = k.setName || s.id;
    sets.set(k.setId, s);
    if (k.selten) selten.set(k.selten, (selten.get(k.selten) || 0) + 1);
  }
  return {
    sets: [...sets.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
    selten: [...selten.entries()].map(([name, zahl]) => ({ name, zahl })).sort((a, b) => b.zahl - a.zahl || a.name.localeCompare(b.name, 'de')),
  };
}

// Zusammenfassung einer gefilterten Auswahl: Stück, Wert und wie viele Exemplare „übrig“ sind (über das erste hinaus).
export function auswertung(karten, basis = 'trend') {
  let stueck = 0;
  let wert = 0;
  let doppelte = 0;
  for (const k of karten) {
    const n = anzahl(k);
    stueck += n;
    doppelte += Math.max(0, n - 1);
    wert += kartenwert(k, basis);
  }
  return { verschiedene: karten.length, stueck, doppelte, wert: runden(wert) };
}

// Wert der vorhandenen Karten je Set: { setId: wert }
export function wertJeSet(stand, basis = 'trend') {
  const aus = {};
  for (const k of Object.values(stand.karten)) aus[k.setId] = runden((aus[k.setId] || 0) + kartenwert(k, basis));
  return aus;
}
