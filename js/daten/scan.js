// Foto-Scan: Foto verkleinern, an den Konto-Server schicken (Edge-Funktion karte-erkennen) und zu dem, was dort
// abgelesen wurde, die passenden Karten aus der Kartendatenbank holen.
// Das Foto verlässt das Gerät nur für die Erkennung und wird nirgends gespeichert (siehe supabase/functions/karte-erkennen).
import { erkanntPruefen, erfahrungPruefen, kandidatenOrdnen, suchwort, zielGroesse } from '../logik/scan.js';
import { setsMitKuerzel, setsMitGesamt, kartenMitNummer } from '../logik/suche.js';

// Fehler mit Art, damit die Oberfläche passend reagieren kann:
// 'offline' | 'abgelaufen' (neu anmelden) | 'grenze_konto' | 'grenze_gesamt' | 'guthaben' | 'einrichtung'
// | 'ueberlastet' | 'foto' (Foto nicht lesbar oder zu groß) | 'server'
export class ScanFehler extends Error {
  constructor(art, nachricht) {
    super(nachricht);
    this.name = 'ScanFehler';
    this.art = art;
  }
}

const TEXTE = {
  offline: 'Keine Verbindung zum Konto-Server. Prüfe dein Internet und versuch es noch einmal.',
  abgelaufen: 'Die Anmeldung ist abgelaufen. Melde dich unter „Mehr“ neu an, dann geht der Foto-Scan wieder.',
  grenze_konto: 'Für heute sind die Foto-Scans dieses Kontos aufgebraucht (200 am Tag). Morgen geht es weiter – oder such die Karte über die Suche.',
  grenze_gesamt: 'Für heute sind die Foto-Scans aufgebraucht. Morgen geht es weiter – oder such die Karte über die Suche.',
  guthaben: 'Das Guthaben für den Foto-Scan ist in diesem Monat aufgebraucht. Die Suche funktioniert wie gewohnt.',
  einrichtung: 'Der Foto-Scan ist auf dem Konto-Server nicht richtig eingerichtet. Die Suche funktioniert wie gewohnt.',
  ueberlastet: 'Die Erkennung ist gerade überlastet. Versuch es gleich noch einmal.',
  foto: 'Dieses Foto konnte nicht verarbeitet werden. Mach ein neues.',
  server: 'Der Konto-Server hat gerade ein Problem. Versuch es später noch einmal.',
};
export const scanFehler = (art) => new ScanFehler(TEXTE[art] ? art : 'server', TEXTE[art] || TEXTE.server);
// Bei diesen Fehlern lohnt es, dasselbe Foto noch einmal zu schicken.
export const WIEDERHOLBAR = ['offline', 'ueberlastet', 'server'];

const ZEITLIMIT = 45000; // Hochladen im Mobilfunknetz und Erkennen brauchen zusammen länger als andere Anfragen

// konto: Ergebnis von erstelleKonto (liefert angemeldete Anfragen).
export function erstelleScan(konto) {
  return {
    // Schickt ein Foto (JPEG als Base64) zum Erkennen.
    // Rückgabe: { erkannt, rest, erfahrung } – erkannt wie in erkanntPruefen oder null, wenn nichts abgelesen werden
    // konnte; rest: wie viele Scans das Konto heute noch hat (oder null); erfahrung: wie in erfahrungPruefen.
    async erkennen(bild) {
      let antwort;
      try {
        antwort = await konto.mitZugang('/functions/v1/karte-erkennen', { koerper: { bild }, zeitlimit: ZEITLIMIT });
      } catch (fehler) {
        throw scanFehler(fehler?.art === 'abgelaufen' ? 'abgelaufen' : fehler?.art === 'offline' ? 'offline' : 'server');
      }
      const { status, daten } = antwort;
      if (status === 200 && daten?.ok) {
        const rest = Number.isFinite(Number(daten.rest)) && daten.rest !== null ? Math.max(0, Math.floor(Number(daten.rest))) : null;
        return { erkannt: erkanntPruefen(daten.erkannt), rest, erfahrung: erfahrungPruefen(daten.erfahrung) };
      }
      const art = daten?.fehler;
      if (art === 'zu_gross' || art === 'eingabe' || status === 413) throw scanFehler('foto');
      if (['grenze_konto', 'grenze_gesamt', 'guthaben', 'einrichtung', 'ueberlastet'].includes(art)) throw scanFehler(art);
      throw scanFehler('server');
    },

    // Hält fest, welche Ausführung vorgeschlagen und welche eingetragen wurde (zeile aus erfahrungsZeile, nur Text).
    // Das ist eine Zugabe: Scheitert es, merkt der Nutzer nichts davon. Rückgabe: true, wenn gespeichert.
    async rueckmelden(zeile) {
      if (!zeile || !konto.sitzung()) return false;
      try {
        const { status } = await konto.mitZugang('/rest/v1/scan_erfahrungen', { koerper: zeile, kopf: { prefer: 'return=minimal' } });
        return status === 201;
      } catch {
        return false;
      }
    },
  };
}

// Sucht in der Kartendatenbank die Karten, die zum Abgelesenen passen. api: js/daten/api.js (für Tests austauschbar).
// Reihenfolge – jeweils nur, wenn es davor noch keinen eindeutigen Treffer gab:
//   1. Set-Kürzel und Nummer („PAR 024“): die Karte direkt aus dem Set (höchstens vier Sets mit diesem Kürzel)
//   2. Nummer und Gesamtzahl („018/172“): Sets mit dieser Kartenzahl (höchstens acht)
//   3. Name: Namenssuche mit dem längsten Wort (die Kartendatenbank findet nur wörtliche Namensteile: „Glurak ex“
//      fände „Glurak-ex“ nicht), bei abgeschnittener Trefferliste zusätzlich mit dem ganzen Namen
// Rückgabe wie kandidatenOrdnen. Wirft den Fehler der Kartendatenbank nur, wenn dadurch gar nichts gefunden wurde.
export async function kandidatenFinden(erkannt, api) {
  let fehler = null;
  const merken = (f) => {
    fehler = fehler || f;
    return null;
  };
  const alle = (await api.sets().catch(merken)) || [];
  await api.setVerzeichnis().catch(merken);
  // Ganz neue Sets bringen ihr Kürzel erst im einzelnen Set mit (siehe kuerzelNachladen).
  if (erkannt.kuerzel) await api.kuerzelNachladen().catch(() => {});
  const verzeichnis = api.holeVerzeichnis();
  const setVon = (id) => verzeichnis[id];
  const karten = [];
  const ausSets = async (ids, gesamt) => {
    const sets = await Promise.all(ids.map((id) => api.set(id).catch(merken)));
    for (const s of sets) karten.push(...kartenMitNummer(s, erkannt.nummer, gesamt));
  };
  if (erkannt.nummer && erkannt.kuerzel) {
    // Die Gesamtzahl wird hier nicht verlangt: Das Kürzel sagt schon, welches Set es ist, und eine verlesene
    // Gesamtzahl soll die Karte nicht verstecken (sie zählt nur bei der Bewertung).
    await ausSets(setsMitKuerzel(Object.values(verzeichnis), erkannt.kuerzel).slice(0, 4), 0);
    const ergebnis = kandidatenOrdnen(erkannt, karten, setVon);
    if (ergebnis.eindeutig) return ergebnis;
  }
  if (erkannt.nummer && erkannt.gesamt) {
    await ausSets(setsMitGesamt(alle, erkannt.gesamt).filter((id) => !setVon(id)?.pocket).slice(0, 8), erkannt.gesamt);
    const ergebnis = kandidatenOrdnen(erkannt, karten, setVon);
    if (ergebnis.eindeutig) return ergebnis;
  }
  const wort = suchwort(erkannt.name);
  if (wort) {
    const treffer = (await api.suche(wort).catch(merken)) || [];
    karten.push(...treffer);
    // Sehr häufiges Wort („Professor“): Die Liste ist abgeschnitten, die gesuchte Karte fehlt vielleicht.
    // Dann zusätzlich mit dem ganzen Namen suchen.
    if (treffer.length >= (api.SUCH_GRENZE || 120) && erkannt.name.trim() !== wort) karten.push(...((await api.suche(erkannt.name).catch(merken)) || []));
  }
  const ergebnis = kandidatenOrdnen(erkannt, karten, setVon);
  if (!ergebnis.liste.length && fehler) throw fehler;
  return ergebnis;
}

// Macht aus der gewählten Bilddatei ein verkleinertes JPEG. Rückgabe: { base64, vorschau } – vorschau ist eine
// Adresse nur für dieses Gerät (mit URL.revokeObjectURL wieder freigeben). Wirft ScanFehler('foto'), wenn sich die
// Datei nicht als Bild lesen lässt. Nur im Browser benutzbar.
export const BILD_MAX = 1400000; // Base64-Zeichen; der Konto-Server erlaubt 1,5 Millionen
export async function fotoVorbereiten(datei, qualitaet = 0.82) {
  const quelle = URL.createObjectURL(datei);
  try {
    const bild = new Image();
    bild.decoding = 'async';
    await new Promise((fertig, fehler) => {
      bild.onload = fertig;
      bild.onerror = () => fehler(new Error('kein Bild'));
      bild.src = quelle;
    });
    const ziel = zielGroesse(bild.naturalWidth, bild.naturalHeight);
    if (!ziel) throw new Error('leeres Bild');
    const flaeche = document.createElement('canvas');
    flaeche.width = ziel.breite;
    flaeche.height = ziel.hoehe;
    const stift = flaeche.getContext('2d');
    // Weißer Grund: durchsichtige Stellen (PNG) würden im JPEG sonst schwarz.
    stift.fillStyle = '#fff';
    stift.fillRect(0, 0, ziel.breite, ziel.hoehe);
    stift.drawImage(bild, 0, 0, ziel.breite, ziel.hoehe);
    // Der Konto-Server nimmt höchstens BILD_MAX Zeichen an. Ein sehr unruhiges Foto wird dafür stärker gepackt.
    let blob = null;
    let base64 = '';
    for (const q of [qualitaet, 0.7, 0.55]) {
      blob = await new Promise((fertig) => flaeche.toBlob(fertig, 'image/jpeg', q));
      if (!blob || blob.size < 1500) throw new Error('kein JPEG');
      base64 = await new Promise((fertig, fehler) => {
        const leser = new FileReader();
        leser.onload = () => fertig(String(leser.result).split(',')[1] || '');
        leser.onerror = () => fehler(new Error('nicht lesbar'));
        leser.readAsDataURL(blob);
      });
      if (base64.length <= BILD_MAX) break;
    }
    flaeche.width = flaeche.height = 0; // gibt den Bildspeicher gleich frei (iOS geizt damit)
    if (!base64 || base64.length > BILD_MAX) throw new Error('zu groß');
    return { base64, vorschau: URL.createObjectURL(blob) };
  } catch {
    throw scanFehler('foto');
  } finally {
    URL.revokeObjectURL(quelle);
  }
}
