// Ablauf des Abgleichs zwischen Gerät und Konto. Reine Logik: Gerät und Konto werden übergeben, dadurch ohne Browser prüfbar.
//
// Ein Durchgang:
//   1. Stand aus dem Konto holen.
//   2. Mit dem Stand des Geräts zusammenführen (Regeln in abgleich.js – verlustfrei, Reihenfolge egal).
//   3. Hat sich für das Gerät etwas ergeben: dort übernehmen.
//   4. Hat sich für das Konto etwas ergeben: dort speichern – aber nur, wenn im Konto noch die Fassung aus Schritt 1 liegt.
//      Hat ein anderes Gerät dazwischen gespeichert, beginnt der Durchgang von vorn (höchstens einige Male).
import { zusammenfuehren, fingerabdruck } from './abgleich.js';
import { kennzahlen, istNeuer } from './sammlung.js';

const MAX_ANLAEUFE = 4;

// Was im Konto gespeichert wird: die Sammlung ohne Dinge, die nur dieses Gerät betreffen.
export function fuersKonto(stand) {
  return { version: stand.version, karten: stand.karten, entfernt: stand.entfernt, verlauf: stand.verlauf, ...(stand.preiseStand ? { preiseStand: stand.preiseStand } : {}) };
}

// Lohnt es, das Konto zu aktualisieren, obwohl die Sammlung selbst gleich ist? (neue Preise oder neue Verlaufstage)
function nebendatenNeuer(lokal, fern) {
  return (lokal.preiseStand || 0) - (fern?.preiseStand || 0) > 6 * 60 * 60 * 1000
    || (lokal.verlauf?.length || 0) > (Array.isArray(fern?.verlauf) ? fern.verlauf.length : 0);
}

// Der Stand im Konto stammt aus einer neueren App-Version: nicht einlesen (Felder gingen verloren) und nicht überschreiben.
export const VERALTET_TEXT = 'Im Konto liegt ein Stand aus einer neueren Version der App. Lade die App neu, dann geht der Abgleich weiter.';
export const veraltet = () => Object.assign(new Error(VERALTET_TEXT), { art: 'veraltet' });

// geraet: { lesen(): Stand, uebernehmen(stand) }   wolke: { holen(), anlegen(stand), aendern(stand, fassung) }
// Rückgabe: { geraetGeaendert, kontoGeaendert, karten } – Fehler der Wolke werden durchgereicht.
export async function abgleichen(geraet, wolke, jetzt = () => Date.now()) {
  let geraetGeaendert = false;
  for (let anlauf = 1; anlauf <= MAX_ANLAEUFE; anlauf++) {
    const fern = await wolke.holen();
    if (istNeuer(fern?.daten)) throw veraltet();
    // Erst NACH dem Holen den Stand des Geräts lesen: Was der Nutzer inzwischen geändert hat, ist so mit dabei.
    const lokal = geraet.lesen();
    const t = jetzt();
    const gemeinsam = zusammenfuehren(lokal, fern?.daten, t);
    const abdruck = fingerabdruck(gemeinsam, t);
    // Übernehmen, wenn sich die Sammlung unterscheidet – oder wenn im Konto Verlaufstage liegen, die dem Gerät fehlen.
    if (abdruck !== fingerabdruck(lokal, t) || gemeinsam.verlauf.length > (lokal.verlauf?.length || 0)) {
      geraet.uebernehmen(gemeinsam);
      geraetGeaendert = geraetGeaendert || abdruck !== fingerabdruck(lokal, t);
    }
    const fuerKonto = fuersKonto(gemeinsam);
    const kontoBrauchtEs = !fern || abdruck !== fingerabdruck(fern.daten, t) || nebendatenNeuer(fuerKonto, fern.daten);
    if (!kontoBrauchtEs) return { geraetGeaendert, kontoGeaendert: false, karten: kennzahlen(gemeinsam).stueck };
    const fassung = fern ? await wolke.aendern(fuerKonto, fern.fassung) : await wolke.anlegen(fuerKonto);
    if (fassung !== null) return { geraetGeaendert, kontoGeaendert: true, karten: kennzahlen(gemeinsam).stueck };
    // Ein anderes Gerät war schneller: noch einmal von vorn, mit dessen Stand.
  }
  throw Object.assign(new Error('Der Abgleich kam nicht zum Abschluss, weil gleichzeitig ein anderes Gerät speichert. Er wird gleich wiederholt.'), { art: 'beschaeftigt' });
}

// Was beim Anmelden zu klären ist, bevor zum ersten Mal abgeglichen wird.
//   'hochladen'     – Konto ist leer: die Sammlung des Geräts kommt ins Konto
//   'herunterladen' – Gerät ist leer: die Sammlung aus dem Konto kommt aufs Gerät
//   'gleich'        – beide haben schon dieselbe Sammlung, oder das Gerät gehörte schon zu diesem Konto: einfach abgleichen
//   'fragen'        – beide Seiten haben Karten und das Gerät gehörte bisher nicht zu diesem Konto: der Nutzer entscheidet
export function ersteBegegnung(lokal, fern, geraetGehoert, nutzer) {
  const lokalLeer = kennzahlen(lokal).verschiedene === 0;
  const fernLeer = !fern || kennzahlen(zusammenfuehren(fern.daten, null)).verschiedene === 0;
  if (fernLeer && lokalLeer) return 'gleich';
  if (fernLeer) return geraetGehoert && geraetGehoert !== nutzer ? 'fragen' : 'hochladen';
  if (lokalLeer) return 'herunterladen';
  if (geraetGehoert === nutzer) return 'gleich';
  if (fingerabdruck(lokal) === fingerabdruck(fern.daten)) return 'gleich';
  return 'fragen';
}

// Vor dem ersten Abgleich eines Geräts mit einem Konto: Was vor der Anmeldung auf dem Gerät entfernt wurde, darf im
// Konto nichts löschen – und umgekehrt darf ein Löschvermerk aus dem Konto (etwa „Sammlung löschen“ auf einem anderen
// Gerät) keine Karte dieses Geräts verschwinden lassen, die beim Zusammenführen ja erhalten bleiben soll.
// Darum: die Vermerke des Geräts vergessen und betroffene Karten des Geräts als gerade bestätigt stempeln.
// Rückgabe: der neue Stand (der übergebene bleibt unverändert) oder null, wenn nichts zu tun ist.
export function vorErsterBegegnung(lokal, fernDaten, jetzt = Date.now()) {
  const fernEntfernt = fernDaten?.entfernt && typeof fernDaten.entfernt === 'object' ? fernDaten.entfernt : {};
  const betroffen = Object.keys(lokal.karten).filter((id) => Number(fernEntfernt[id]) >= lokal.karten[id].geaendert);
  if (!betroffen.length && !Object.keys(lokal.entfernt).length) return null;
  const neu = { ...lokal, entfernt: {}, karten: { ...lokal.karten } };
  for (const id of betroffen) neu.karten[id] = { ...lokal.karten[id], geaendert: Math.max(jetzt, Math.floor(Number(fernEntfernt[id])) + 1) };
  return neu;
}
