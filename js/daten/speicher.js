// Dauerhaftes Speichern der Sammlung im Browser – so gebaut, dass nichts still verloren geht.
// Alle Funktionen bekommen den Speicher (localStorage) übergeben und sind damit ohne Browser prüfbar.
import { ergaenzen, leererStand, istNeuer, kenntEtiketten, FORMAT } from '../logik/sammlung.js';

export const SCHLUESSEL = {
  stand: 'kartenmappe_stand',          // die Sammlung
  tag: 'kartenmappe_sicherung_tag',    // Stand vom Beginn des heutigen Tages (wird einmal täglich erneuert)
  tagDatum: 'kartenmappe_sicherung_datum',
  vorher: 'kartenmappe_vorher',        // Stand vor dem letzten großen Eingriff (Import, Ersetzen, Löschen, Zurückholen)
  vorher2: 'kartenmappe_vorher_2',     // … vor dem vorletzten
  vorher3: 'kartenmappe_vorher_3',     // … und dem davor (seit 0.9.0: drei statt einem)
  defekt: 'kartenmappe_defekt',        // unlesbarer Rohtext, falls je einer gefunden wird
};

function roh(speicher, schluessel) {
  try {
    return speicher.getItem(schluessel);
  } catch {
    return null;
  }
}

// mitNeueren: auch Stände aus einer neueren App-Version liefern (dann mit dem, was diese Version davon versteht).
// Für Hilfskopien (Tagessicherung, Vorher-Stand) gilt das nicht: Die würden beim Zurückholen unvollständig.
function alsStand(rohtext, mitNeueren = false) {
  if (!rohtext) return null;
  try {
    const daten = JSON.parse(rohtext);
    if (!daten || typeof daten !== 'object' || !daten.karten || typeof daten.karten !== 'object') return null;
    if (istNeuer(daten) && !mitNeueren) return null;
    return ergaenzen(daten);
  } catch {
    return null;
  }
}

// Steht in diesem gespeicherten Text ein Stand aus einer neueren App-Version? Die App schreibt „version“ immer als
// erstes Feld (leererStand); so genügt meist ein Blick auf den Anfang, statt bei jedem Speichern alles zu lesen.
function versionImText(rohtext) {
  if (!rohtext) return null;
  const kopf = /^\s*\{\s*"version"\s*:\s*(\d+)\s*[,}]/.exec(rohtext.slice(0, 60));
  if (kopf) return Number(kopf[1]);
  try {
    const v = Number(JSON.parse(rohtext)?.version);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return null;
  }
}
const istNeuererText = (rohtext) => istNeuer({ version: versionImText(rohtext) ?? 0 });

// Hat eine ÄLTERE App-Version den Stand zuletzt gespeichert (z. B. ein Fenster, das seit vor dem Update offen ist)?
// Was sie nicht kennt, hat sie dabei weggelassen – wer den Stand übernimmt, muss das Eigene dazunehmen (siehe zustand.js).
export function vonAeltererVersion(speicher) {
  const v = versionImText(roh(speicher, SCHLUESSEL.stand));
  return v !== null && v < FORMAT;
}

// Liest die Sammlung. Rückgabe: { stand, zustand } mit zustand:
//   'ok' | 'neu' (noch nichts gespeichert) | 'wiederhergestellt' (aus der Tagessicherung) | 'defekt' (nicht lesbar, leer gestartet)
//   | 'neuer' (von einer neueren App-Version gespeichert: nur ansehen, nicht überschreiben – siehe schreiben)
export function lesen(speicher) {
  const text = roh(speicher, SCHLUESSEL.stand);
  if (text === null || text === '') return { stand: leererStand(), zustand: 'neu' };
  const stand = alsStand(text, true);
  if (stand) return { stand, zustand: istNeuererText(text) ? 'neuer' : 'ok' };
  // Unlesbar: Rohtext aufheben, damit er nicht überschrieben wird, dann die Tagessicherung versuchen.
  try {
    speicher.setItem(SCHLUESSEL.defekt, text);
  } catch { /* dann eben ohne Kopie */ }
  const sicherung = alsStand(roh(speicher, SCHLUESSEL.tag)) || vorherLesen(speicher)?.stand;
  if (sicherung) return { stand: sicherung, zustand: 'wiederhergestellt' };
  return { stand: leererStand(), zustand: 'defekt' };
}

// Schreibt die Sammlung. Vor dem ersten Schreiben eines Tages wird der bisherige Stand als Tagessicherung abgelegt.
// Rückgabe: { ok: true } (bei vollem Speicher mit geopfert: [Schlüssel]) oder { ok: false, grund: 'voll' | 'gesperrt' | 'neuer' }
// 'neuer': Im Speicher liegt ein Stand aus einer neueren App-Version (z. B. aus einem zweiten Fenster, das schon
// aktualisiert ist). Diese Version kennt nicht alle seine Felder und würde sie beim Überschreiben löschen.
export function schreiben(speicher, stand, heute) {
  let text;
  try {
    text = JSON.stringify(stand);
  } catch {
    return { ok: false, grund: 'gesperrt' };
  }
  try {
    if (istNeuererText(roh(speicher, SCHLUESSEL.stand))) return { ok: false, grund: 'neuer' };
    if (roh(speicher, SCHLUESSEL.tagDatum) !== heute) {
      const bisher = roh(speicher, SCHLUESSEL.stand);
      if (alsStand(bisher)) {
        try {
          speicher.setItem(SCHLUESSEL.tag, bisher);
          speicher.setItem(SCHLUESSEL.tagDatum, heute);
        } catch {
          // Kein Platz für die Sicherung: lieber die alte Sicherung opfern als die eigentliche Sammlung nicht zu speichern.
          entfernen(speicher, SCHLUESSEL.tag);
          entfernen(speicher, SCHLUESSEL.defekt);
        }
      } else {
        speicher.setItem(SCHLUESSEL.tagDatum, heute);
      }
    }
    speicher.setItem(SCHLUESSEL.stand, text);
    // Gegenprobe: steht wirklich drin, was drinstehen soll?
    if (speicher.getItem(SCHLUESSEL.stand) !== text) return { ok: false, grund: 'gesperrt' };
    return { ok: true };
  } catch (fehler) {
    const voll = fehler && (fehler.name === 'QuotaExceededError' || fehler.code === 22 || /quota/i.test(String(fehler.message)));
    if (voll) {
      // Platz schaffen: erst die Hilfskopien opfern, notfalls auch die Tagessicherung. Die Sammlung selbst geht vor
      // einer Kopie von gestern (bleibt die Tagessicherung stehen, wären die heutigen Änderungen verloren).
      // geopfert: was dafür entfernt wurde (der Aufrufer muss z. B. wissen, ob sich ein Eingriff noch zurückholen lässt).
      const geopfert = [];
      for (const opfer of [[SCHLUESSEL.defekt, SCHLUESSEL.vorher3, SCHLUESSEL.vorher2], [SCHLUESSEL.vorher], [SCHLUESSEL.tag]]) {
        for (const s of opfer) {
          if (roh(speicher, s) !== null) geopfert.push(s);
          entfernen(speicher, s);
        }
        try {
          speicher.setItem(SCHLUESSEL.stand, text);
          // Ohne Tagessicherung bleibt das Datum stehen: sonst würde der schon geänderte Stand beim nächsten
          // Schreiben als „Stand vom Tagesbeginn“ abgelegt.
          if (geopfert.includes(SCHLUESSEL.tag)) {
            try { speicher.setItem(SCHLUESSEL.tagDatum, heute); } catch { /* egal */ }
          }
          return { ok: true, geopfert };
        } catch { /* nächste Stufe */ }
      }
      return { ok: false, grund: 'voll' };
    }
    return { ok: false, grund: 'gesperrt' };
  }
}

function entfernen(speicher, schluessel) {
  try {
    speicher.removeItem(schluessel);
  } catch { /* egal */ }
}

// Hält den jetzigen Stand fest, bevor etwas Großes passiert (Import, Ersetzen, Löschen, Zurückholen). Es gibt drei
// Plätze: Der neue Stand kommt auf den ersten, die bisherigen rücken eins weiter, der dritte fällt weg.
// Rückgabe: 'ok' | 'nichts' (es gibt noch keinen Stand zum Aufheben) | 'fehler' (kein Platz, oder im Speicher liegt
// ein Stand aus einer neueren App-Version – dann bleibt alles, wie es ist).
const VORHER = [SCHLUESSEL.vorher, SCHLUESSEL.vorher2, SCHLUESSEL.vorher3];
export function vorherMerken(speicher, grund, jetzt) {
  const bisher = roh(speicher, SCHLUESSEL.stand);
  if (istNeuererText(bisher)) return 'fehler';
  const stand = alsStand(bisher);
  if (!stand || Object.keys(stand.karten).length === 0) return 'nichts'; // nichts aufzuheben; frühere Stände bleiben
  let text;
  try {
    text = JSON.stringify({ grund, zeit: jetzt, stand: JSON.parse(bisher) });
  } catch {
    return 'fehler';
  }
  const alte = [roh(speicher, VORHER[0]), roh(speicher, VORHER[1])];
  // Erst die älteren weiterrücken, dann den neuen ablegen. Fehlt der Platz, weichen die ältesten zuerst.
  for (const behalten of [2, 1, 0]) {
    try {
      for (let i = 2; i >= 1; i--) {
        if (i <= behalten && alte[i - 1]) speicher.setItem(VORHER[i], alte[i - 1]);
        else entfernen(speicher, VORHER[i]);
      }
      speicher.setItem(VORHER[0], text);
      return 'ok';
    } catch { /* mit weniger älteren Ständen noch einmal */ }
  }
  // Nicht einmal der eine passt: Der bisherige erste Platz bleibt, wie er war (er ist dann der jüngste verfügbare).
  try {
    if (alte[0]) speicher.setItem(VORHER[0], alte[0]);
    else entfernen(speicher, VORHER[0]);
  } catch {
    entfernen(speicher, VORHER[0]);
  }
  return 'fehler';
}

// Liest einen der aufgehobenen Stände. Unlesbares und Stände aus einer neueren App-Version gelten als nicht vorhanden.
// ohneEtiketten: Der Stand stammt aus einer Version vor den Etiketten (siehe ersetzeStand).
function vorherAus(speicher, schluessel) {
  try {
    const daten = JSON.parse(roh(speicher, schluessel));
    if (!daten || typeof daten !== 'object' || !daten.stand || typeof daten.stand !== 'object' || istNeuer(daten.stand)) return null;
    return { grund: String(daten.grund || ''), zeit: Number(daten.zeit) || 0, stand: ergaenzen(daten.stand), ohneEtiketten: !kenntEtiketten(daten.stand) };
  } catch {
    return null;
  }
}

// Der Stand vor dem letzten großen Eingriff: { grund, zeit, stand, ohneEtiketten } oder null.
export const vorherLesen = (speicher) => vorherAus(speicher, VORHER[0]);

// Alle aufgehobenen Stände, der jüngste zuerst: [{ nr (1–3), grund, zeit, stand, ohneEtiketten }]
export function vorherListe(speicher) {
  return VORHER.map((schluessel, i) => {
    const eintrag = vorherAus(speicher, schluessel);
    return eintrag && { nr: i + 1, ...eintrag };
  }).filter(Boolean);
}

// Entfernt einen aufgehobenen Stand (nr 1–3); die älteren rücken auf.
export function vorherVergessen(speicher, nr = 1) {
  const rest = VORHER.map((s) => roh(speicher, s)).filter((_, i) => i !== nr - 1);
  VORHER.forEach((schluessel, i) => {
    try {
      if (rest[i]) speicher.setItem(schluessel, rest[i]);
      else speicher.removeItem(schluessel);
    } catch { /* beim Aufrücken wird nichts größer; scheitert es trotzdem, bleibt der Platz, wie er ist */ }
  });
}

// Die Tagessicherung: der Stand, wie er vor der ersten Änderung des Tages „datum“ war. { datum, stand, ohneEtiketten } oder null.
export function tagLesen(speicher) {
  const text = roh(speicher, SCHLUESSEL.tag);
  const stand = alsStand(text);
  if (!stand) return null;
  let ohneEtiketten = true;
  try {
    ohneEtiketten = !kenntEtiketten(JSON.parse(text));
  } catch { /* alsStand hat es gelesen */ }
  return { datum: roh(speicher, SCHLUESSEL.tagDatum) || '', stand, ohneEtiketten };
}

// Ungefährer Platzbedarf der App-Daten in Bytes (für die Diagnose).
export function belegung(speicher) {
  let summe = 0;
  for (const s of Object.values(SCHLUESSEL)) summe += (roh(speicher, s) || '').length * 2;
  return summe;
}
