// Edge-Funktion „registrieren“: legt ein Konto mit Nutzername und Passwort an – ohne E-Mail.
// Supabase kennt nur Konten mit E-Mail-Adresse; deshalb bekommt jedes Konto intern eine Kunstadresse
// (<name>@nutzer.kartenmappe.invalid), an die nie etwas verschickt werden kann: Die Endung „.invalid“ ist
// weltweit reserviert und gehört niemandem. Die App meldet sich mit dieser Adresse ganz normal an.
// Schutz vor Missbrauch (Datenbank-Funktion registrierung_erlaubt): höchstens 5 Versuche je Herkunft und Stunde,
// höchstens 10 Versuche je Stunde insgesamt, höchstens 10 Konten (Funktion registrierung_erlaubt in der Datenbank).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const DOMAIN = "nutzer.kartenmappe.invalid";

const antwort = (status: number, daten: Record<string, unknown>) =>
  new Response(JSON.stringify(daten), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function pruefsumme(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return antwort(405, { fehler: "methode" });

  let eingabe: { name?: unknown; passwort?: unknown };
  try {
    eingabe = await req.json();
  } catch {
    return antwort(400, { fehler: "eingabe" });
  }
  const name = String(eingabe.name ?? "").trim().toLowerCase();
  const passwort = String(eingabe.passwort ?? "");
  if (!/^[a-z0-9][a-z0-9._-]{2,23}$/.test(name) || name.includes("..") || name.endsWith(".")) return antwort(400, { fehler: "name" });
  if (passwort.length < 8 || passwort.length > 72) return antwort(400, { fehler: "passwort" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Herkunft: die Adresse, die die Plattform selbst festgestellt hat. Vom Aufrufer mitgeschickte Angaben
  // (vordere Einträge von x-forwarded-for) lassen sich fälschen und zählen deshalb nicht.
  const weitergeleitet = (req.headers.get("x-forwarded-for") ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? weitergeleitet.at(-1) ?? "unbekannt";
  // Nur als Prüfsumme speichern, nie die Adresse selbst.
  const herkunft = await pruefsumme("kartenmappe:" + ip);
  // Zählen und Eintragen in einem Schritt in der Datenbank, damit gleichzeitige Anfragen die Grenze nicht unterlaufen.
  const { data: erlaubt, error: grenzFehler } = await admin.rpc("registrierung_erlaubt", { p_herkunft: herkunft });
  if (grenzFehler) return antwort(500, { fehler: "server" });
  if (erlaubt !== "ok") return antwort(erlaubt === "voll" ? 403 : 429, { fehler: erlaubt === "voll" ? "voll" : "zu_oft" });

  const { error } = await admin.auth.admin.createUser({
    email: `${name}@${DOMAIN}`,
    password: passwort,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error) {
    const text = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
    if (text.includes("already") || text.includes("exists")) return antwort(409, { fehler: "vergeben" });
    if (text.includes("password")) return antwort(400, { fehler: "passwort_schwach" });
    console.error("registrieren:", error.code, error.message);
    return antwort(500, { fehler: "server" });
  }
  return antwort(200, { ok: true, name });
});
