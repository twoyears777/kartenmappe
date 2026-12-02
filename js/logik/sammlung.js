// Sammlung: reine Logik ohne Browser-Abhängigkeiten (in tests/ geprüft).

export const VARIANTEN = ['normal', 'holo', 'reverse', 'firstEdition'];

export const VARIANTEN_NAMEN = {
  normal: 'Normal',
  holo: 'Holo',
  reverse: 'Reverse Holo',
  firstEdition: '1. Edition',
};

export function leererStand() {
  return { version: 1, karten: {}, verlauf: [] };
}

// Macht aus beliebigen gespeicherten/importierten Daten einen gültigen Stand.
export function ergaenzen(roh) {
  const stand = leererStand();
  if (!roh || typeof roh !== 'object') return stand;
  const karten = roh.karten && typeof roh.karten === 'object' ? roh.karten : {};
  for (const [id, k] of Object.entries(karten)) {
    if (!k || typeof k !== 'object') continue;
    const varianten = {};
    for (const v of VARIANTEN) {
      const n = Math.floor(Number(k.varianten?.[v]) || 0);
      if (n > 0) varianten[v] = n;
    }
    if (Object.keys(varianten).length === 0) continue;
    stand.karten[id] = {
      id,
      name: String(k.name || id),
      nr: String(k.nr || ''),
      setId: String(k.setId || setIdAusKartenId(id)),
      setName: String(k.setName || ''),
      bild: k.bild ? String(k.bild) : null,
      selten: k.selten ? String(k.selten) : '',
      verfuegbar: Array.isArray(k.verfuegbar) ? k.verfuegbar.filter((v) => VARIANTEN.includes(v)) : [],
      varianten,
      preis: k.preis && typeof k.preis === 'object' ? k.preis : null,
      seit: Number(k.seit) || 0,
    };
  }
  if (Array.isArray(roh.verlauf)) {
    stand.verlauf = roh.verlauf
      .filter((e) => e && typeof e.datum === 'string' && Number.isFinite(Number(e.wert)))
      .map((e) => ({ datum: e.datum, wert: Number(e.wert), karten: Number(e.karten) || 0 }))
      .sort((a, b) => a.datum.localeCompare(b.datum));
  }
  if (Number(roh.preiseStand) > 0) stand.preiseStand = Number(roh.preiseStand);
  return stand;
}

export function setIdAusKartenId(id) {
  const i = String(id).lastIndexOf('-');
  return i > 0 ? id.slice(0, i) : '';
}

export function anzahl(karte) {
  if (!karte) return 0;
  return VARIANTEN.reduce((s, v) => s + (karte.varianten[v] || 0), 0);
}

// Welche Variante ein schnelles „+“ hinzufügt.
export function standardVariante(verfuegbar) {
  for (const v of ['normal', 'holo', 'reverse', 'firstEdition']) {
    if (verfuegbar?.includes(v)) return v;
  }
  return 'normal';
}

// Setzt die Anzahl einer Variante. info: {id, name, nr, setId, setName, bild, selten, verfuegbar}
export function setzeAnzahl(stand, info, variante, n, jetzt = Date.now()) {
  if (!VARIANTEN.includes(variante)) throw new Error('Unbekannte Variante: ' + variante);
  n = Math.max(0, Math.min(999, Math.floor(Number(n) || 0)));
  let karte = stand.karten[info.id];
  if (!karte) {
    if (n === 0) return stand;
    karte = stand.karten[info.id] = {
      id: info.id,
      name: info.name || info.id,
      nr: info.nr || '',
      setId: info.setId || setIdAusKartenId(info.id),
      setName: info.setName || '',
      bild: info.bild || null,
      selten: info.selten || '',
      verfuegbar: info.verfuegbar || [],
      varianten: {},
      preis: info.preis || null,
      seit: jetzt,
    };
  }
  if (n === 0) delete karte.varianten[variante];
  else karte.varianten[variante] = n;
  if (anzahl(karte) === 0) delete stand.karten[info.id];
  return stand;
}

// Ergänzt Stammdaten/Preis einer vorhandenen Karte (z. B. nach dem Nachladen).
export function aktualisiereKarte(stand, id, info, preis) {
  const karte = stand.karten[id];
  if (!karte) return stand;
  if (info) {
    for (const feld of ['name', 'nr', 'setId', 'setName', 'bild', 'selten', 'verfuegbar']) {
      if (info[feld] !== undefined && info[feld] !== null && info[feld] !== '') karte[feld] = info[feld];
    }
  }
  if (preis !== undefined) karte.preis = preis;
  return stand;
}

export function kennzahlen(stand) {
  let stueck = 0;
  let verschiedene = 0;
  for (const k of Object.values(stand.karten)) {
    verschiedene += 1;
    stueck += anzahl(k);
  }
  return { stueck, verschiedene };
}

// Anzahl verschiedener Karten je Set: { setId: n }
export function fortschrittJeSet(stand) {
  const out = {};
  for (const k of Object.values(stand.karten)) out[k.setId] = (out[k.setId] || 0) + 1;
  return out;
}
