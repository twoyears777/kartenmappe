// Konto: registrieren, anmelden, angemeldet bleiben, abmelden. Spricht mit dem Konto-Server (Supabase Auth).
// erstelleKonto bekommt Speicher, fetch und Uhr übergeben und ist damit ohne Browser prüfbar.
import { SERVER } from './konfig.js';

const SCHLUESSEL = 'kartenmappe_konto';

// Fehler mit Art, damit die Oberfläche passend reagieren kann:
// 'offline' | 'eingabe' (Name/Passwort passen nicht zu den Regeln) | 'vergeben' | 'falsch' (Name oder Passwort stimmt nicht)
// | 'zu_oft' | 'voll' | 'abgelaufen' (neu anmelden nötig) | 'server'
export class KontoFehler extends Error {
  constructor(art, nachricht) {
    super(nachricht);
    this.name = 'KontoFehler';
    this.art = art;
  }
}

const TEXTE = {
  offline: 'Keine Verbindung zum Konto-Server. Prüfe dein Internet.',
  name: 'Der Nutzername braucht 3 bis 24 Zeichen: Buchstaben (ohne Umlaute), Ziffern, Punkt, Binde- oder Unterstrich. Er beginnt mit einem Buchstaben oder einer Ziffer und endet nicht mit einem Punkt.',
  passwort: 'Das Passwort braucht mindestens 8 Zeichen.',
  passwort_schwach: 'Dieses Passwort ist zu leicht zu erraten. Nimm ein anderes.',
  vergeben: 'Diesen Nutzernamen gibt es schon. Wenn es deiner ist, melde dich an.',
  falsch: 'Nutzername oder Passwort stimmt nicht.',
  zu_oft: 'Zu viele Versuche. Warte eine Stunde und versuch es dann noch einmal.',
  voll: 'Im Moment können keine neuen Konten angelegt werden.',
  gleich: 'Das neue Passwort ist dasselbe wie das alte.',
  abgelaufen: 'Die Anmeldung ist abgelaufen. Bitte melde dich neu an.',
  server: 'Der Konto-Server hat gerade ein Problem. Versuch es später noch einmal.',
};
const fehler = (art, schluessel = art) => new KontoFehler(art, TEXTE[schluessel] || TEXTE.server);

export const nameSaeubern = (name) => String(name ?? '').trim().toLowerCase();
// Kein Punkt am Ende und keine zwei Punkte hintereinander: Der Name wird intern Teil einer Adresse.
export const nameGueltig = (name) => {
  const n = nameSaeubern(name);
  return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(n) && !n.includes('..') && !n.endsWith('.');
};

export function erstelleKonto({ speicher, holen = (...a) => fetch(...a), jetzt = () => Date.now(), server = SERVER }) {
  const hoerer = new Set();
  let sitzung = lesen();
  let erneuerung = null;

  function lesen() {
    try {
      const s = JSON.parse(speicher.getItem(SCHLUESSEL));
      return s && s.zugang && s.erneuern && s.nutzer ? s : null;
    } catch {
      return null;
    }
  }
  function merken(neu) {
    sitzung = neu;
    try {
      if (neu) speicher.setItem(SCHLUESSEL, JSON.stringify(neu));
      else speicher.removeItem(SCHLUESSEL);
    } catch { /* dann gilt die Anmeldung nur bis zum Schließen */ }
    for (const h of hoerer) h(sitzung);
  }

  // Eine Anfrage an den Server. Rückgabe: { status, daten }. Netzfehler → KontoFehler('offline').
  // zeitlimit: Millisekunden bis zum Abbruch (der Foto-Scan braucht länger als die übrigen Anfragen).
  async function rufen(pfad, { methode = 'POST', koerper, zugang, kopf = {}, zeitlimit = 20000 } = {}) {
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), zeitlimit);
    try {
      const antwort = await holen(server.url + pfad, {
        method: methode,
        cache: 'no-store',
        signal: abbruch.signal,
        headers: { apikey: server.schluessel, 'content-type': 'application/json', ...kopf, ...(zugang ? { authorization: 'Bearer ' + zugang } : {}) },
        body: koerper === undefined ? undefined : JSON.stringify(koerper),
      });
      let daten = null;
      try {
        daten = await antwort.json();
      } catch { /* leere Antwort */ }
      return { status: antwort.status, daten };
    } catch {
      // Zeitüberschreitung bleibt für alle Aufrufer „offline“, ist aber erkennbar: Dem Foto-Scan hilft dann ein
      // anderer Satz als „Prüfe dein Internet“.
      const f = fehler('offline');
      if (abbruch.signal.aborted) f.zeitlimit = true;
      throw f;
    } finally {
      clearTimeout(uhr);
    }
  }

  function ausAntwort(daten, name) {
    return {
      zugang: daten.access_token,
      erneuern: daten.refresh_token,
      // Sicherheitsabstand: lieber eine Minute zu früh erneuern.
      laeuftAb: jetzt() + Math.max(60, Number(daten.expires_in) || 3600) * 1000 - 60000,
      nutzer: daten.user?.id || sitzung?.nutzer,
      name: daten.user?.user_metadata?.name || name || sitzung?.name || '',
    };
  }

  async function anmelden(nameRoh, passwort) {
    const name = nameSaeubern(nameRoh);
    if (!nameGueltig(name) || !passwort) throw fehler('falsch');
    const { status, daten } = await rufen('/auth/v1/token?grant_type=password', { koerper: { email: `${name}@${server.domain}`, password: passwort } });
    if (status === 200 && daten?.access_token && daten.user?.id) {
      merken(ausAntwort(daten, name));
      return sitzung;
    }
    if (status === 429) throw fehler('zu_oft');
    if (status === 400 || status === 401 || status === 422) throw fehler('falsch');
    throw fehler('server');
  }

  async function registrieren(nameRoh, passwort) {
    const name = nameSaeubern(nameRoh);
    if (!nameGueltig(name)) throw fehler('eingabe', 'name');
    if (String(passwort ?? '').length < 8 || passwort.length > 72) throw fehler('eingabe', 'passwort');
    const { status, daten } = await rufen('/functions/v1/registrieren', { koerper: { name, passwort } });
    if (status !== 200) {
      const art = daten?.fehler;
      if (art === 'vergeben' || art === 'zu_oft' || art === 'voll') throw fehler(art);
      if (art === 'name' || art === 'passwort' || art === 'passwort_schwach') throw fehler('eingabe', art);
      throw fehler('server');
    }
    return anmelden(name, passwort);
  }

  // Liefert einen gültigen Zugang; erneuert ihn bei Bedarf. Mehrere gleichzeitige Aufrufe teilen sich eine Erneuerung.
  async function zugang() {
    if (!sitzung) throw fehler('abgelaufen');
    if (jetzt() < sitzung.laeuftAb) return sitzung.zugang;
    if (!erneuerung) {
      erneuerung = (async () => {
        // Ein anderes Fenster hat vielleicht schon erneuert: dessen Stand übernehmen.
        const gespeichert = lesen();
        if (gespeichert && gespeichert.nutzer === sitzung.nutzer && gespeichert.zugang !== sitzung.zugang && jetzt() < gespeichert.laeuftAb) {
          sitzung = gespeichert;
          return sitzung.zugang;
        }
        const alte = sitzung;
        const { status, daten } = await rufen('/auth/v1/token?grant_type=refresh_token', { koerper: { refresh_token: alte.erneuern } });
        // Wurde inzwischen abgemeldet oder ein anderes Konto angemeldet, darf die Antwort die alte Sitzung nicht zurückholen.
        if (sitzung !== alte) throw fehler('abgelaufen');
        if (status === 200 && daten?.access_token) {
          merken(ausAntwort(daten));
          return sitzung.zugang;
        }
        if (status === 400 || status === 401 || status === 403) {
          merken(null);
          throw fehler('abgelaufen');
        }
        throw fehler('server');
      })().finally(() => {
        erneuerung = null;
      });
    }
    return erneuerung;
  }

  // Anfrage mit Anmeldung. Meldet der Server „nicht angemeldet“, wird einmal erneuert und wiederholt.
  async function mitZugang(pfad, optionen = {}) {
    let antwort = await rufen(pfad, { ...optionen, zugang: await zugang() });
    if (antwort.status === 401 && sitzung) {
      sitzung.laeuftAb = 0;
      antwort = await rufen(pfad, { ...optionen, zugang: await zugang() });
      if (antwort.status === 401) {
        merken(null);
        throw fehler('abgelaufen');
      }
    }
    return antwort;
  }

  async function abmelden() {
    const alt = sitzung;
    if (!alt) return;
    // Erst den Server abmelden (macht das Erneuerungs-Kennzeichen ungültig); dafür bei Bedarf den Zugang erneuern.
    // Klappt das nicht (kein Netz), wird trotzdem lokal abgemeldet.
    try {
      await rufen('/auth/v1/logout?scope=local', { zugang: await zugang() });
    } catch { /* lokal abmelden genügt dann */ }
    merken(null);
  }

  async function passwortAendern(neu) {
    if (String(neu ?? '').length < 8 || neu.length > 72) throw fehler('eingabe', 'passwort');
    const { status, daten } = await mitZugang('/auth/v1/user', { methode: 'PUT', koerper: { password: neu } });
    if (status === 200) return true;
    if (status === 422 || status === 400) throw fehler('eingabe', daten?.error_code === 'same_password' ? 'gleich' : 'passwort_schwach');
    throw fehler('server');
  }

  async function loeschen() {
    const { status } = await mitZugang('/rest/v1/rpc/konto_loeschen', { koerper: {} });
    if (status !== 200 && status !== 204) throw fehler('server');
    merken(null);
  }

  return {
    sitzung: () => sitzung,
    beiAenderung(h) {
      hoerer.add(h);
      return () => hoerer.delete(h);
    },
    // Ein anderes Fenster hat sich an- oder abgemeldet.
    neuLesen() {
      const neu = lesen();
      if (JSON.stringify(neu) !== JSON.stringify(sitzung)) {
        sitzung = neu;
        for (const h of hoerer) h(sitzung);
      }
    },
    anmelden, registrieren, abmelden, passwortAendern, loeschen, mitZugang,
  };
}
