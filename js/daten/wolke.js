// Sammlung im Konto: lesen, anlegen, ändern (mit Schutz vor gegenseitigem Überschreiben), frühere Stände.
// konto: Ergebnis von erstelleKonto (liefert angemeldete Anfragen).
import { KontoFehler } from './konto.js';
import { istNeuer } from '../logik/sammlung.js';
import { VERALTET_TEXT } from '../logik/abgleich-ablauf.js';

const serverFehler = () => new KontoFehler('server', 'Der Konto-Server hat gerade ein Problem. Versuch es später noch einmal.');
const veraltet = () => new KontoFehler('veraltet', VERALTET_TEXT);
// Der Server lehnt es ab, einen Stand durch einen aus einem älteren Format zu ersetzen (Meldung beginnt mit „format“).
const istFormatFehler = (status, daten) => status === 400 && /^format/.test(daten?.message || '');
const zuGross = () => new KontoFehler('zu_gross', 'Die Sammlung ist zu groß für das Konto.');

export function erstelleWolke(konto) {
  return {
    // Rückgabe: { daten, fassung, geaendert } oder null, wenn im Konto noch nichts liegt.
    async holen() {
      const { status, daten } = await konto.mitZugang('/rest/v1/sammlungen?select=daten,fassung,geaendert', { methode: 'GET' });
      if (status !== 200 || !Array.isArray(daten)) throw serverFehler();
      if (istNeuer(daten[0]?.daten)) throw veraltet();
      return daten[0] ? { daten: daten[0].daten, fassung: Number(daten[0].fassung), geaendert: daten[0].geaendert } : null;
    },

    // Legt die Sammlung im Konto an. Rückgabe: neue Fassung, oder null, wenn inzwischen schon eine existiert.
    async anlegen(stand) {
      const { status, daten } = await konto.mitZugang('/rest/v1/sammlungen?select=fassung', {
        koerper: { daten: stand },
        kopf: { prefer: 'return=representation' },
      });
      if (status === 201 && daten?.[0]) return Number(daten[0].fassung);
      // Das Konto wurde inzwischen gelöscht (z. B. von einem anderen Gerät): Die alte Anmeldung gilt beim Server noch
      // eine Weile, aber es gibt kein Konto mehr, zu dem die Sammlung gehören könnte.
      if (status === 409 && daten?.code === '23503') {
        await konto.abmelden();
        throw new KontoFehler('abgelaufen', 'Dieses Konto gibt es nicht mehr. Deine Sammlung bleibt auf diesem Gerät.');
      }
      if (status === 409) return null;
      if (status === 400 && /groesse/.test(daten?.message || '')) throw zuGross();
      throw serverFehler();
    },

    // Ändert die Sammlung nur, wenn im Konto noch die erwartete Fassung liegt.
    // Rückgabe: neue Fassung, oder null, wenn ein anderes Gerät dazwischen gespeichert hat.
    async aendern(stand, erwarteteFassung) {
      const { status, daten } = await konto.mitZugang(`/rest/v1/sammlungen?fassung=eq.${Number(erwarteteFassung)}&select=fassung`, {
        methode: 'PATCH',
        koerper: { daten: stand },
        kopf: { prefer: 'return=representation' },
      });
      if (status === 200 && Array.isArray(daten)) return daten[0] ? Number(daten[0].fassung) : null;
      if (istFormatFehler(status, daten)) throw veraltet();
      if (status === 400 && /groesse/.test(daten?.message || '')) throw zuGross();
      throw serverFehler();
    },

    // Tage, für die ein früherer Stand vorliegt (neueste zuerst): [{ tag, karten }]
    async staende() {
      const { status, daten } = await konto.mitZugang('/rest/v1/sammlung_staende?select=tag,daten&order=tag.desc', { methode: 'GET' });
      if (status !== 200 || !Array.isArray(daten)) throw serverFehler();
      // Stände aus einer neueren App-Version lassen sich mit dieser nicht vollständig zurückholen: nicht anbieten.
      return daten.filter((z) => !istNeuer(z.daten)).map((z) => ({ tag: String(z.tag), daten: z.daten }));
    },
  };
}
