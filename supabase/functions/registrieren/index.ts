// Edge-Funktion „registrieren“: legt ein Konto mit Nutzername und Passwort an – ohne E-Mail.
// Supabase kennt nur Konten mit E-Mail-Adresse; deshalb bekommt jedes Konto intern eine Kunstadresse
// (<name>@nutzer.kartenmappe.invalid), an die nie etwas verschickt werden kann: Die Endung „.invalid“ ist
// weltweit reserviert und gehört niemandem. Die App meldet sich mit dieser Adresse ganz normal an.
// Schutz vor Missbrauch: höchstens 5 Versuche je Herkunft und Stunde, höchstens 200 Konten insgesamt.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const DOMAIN = "nutzer.kartenmappe.invalid";
const MAX_KONTEN = 200;
const MAX_VERSUCHE_JE_STUNDE = 5;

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
  if (!/^[a-z0-9][a-z0-9._-]{2,23}$/.test(name)) return antwort(400, { fehler: "name" });
  if (passwort.length < 8 || passwort.length > 72) return antwort(400, { fehler: "passwort" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Herkunft nur als Prüfsumme speichern, nie die Adresse selbst.
  const ip = (req.headers.get("x-forwarded-for") ?? "unbekannt").split(",")[0].trim();
  const herkunft = await pruefsumme("kartenmappe:" + ip);
  const seit = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: versuche, error: zaehlFehler } = await admin
    .from("registrierungen").select("id", { count: "exact", head: true }).eq("herkunft", herkunft).gte("zeit", seit);
  if (zaehlFehler) return antwort(500, { fehler: "server" });
  if ((versuche ?? 0) >= MAX_VERSUCHE_JE_STUNDE) return antwort(429, { fehler: "zu_oft" });
  await admin.from("registrierungen").insert({ herkunft });
  // Alte Einträge wegräumen (älter als ein Tag).
  await admin.from("registrierungen").delete().lt("zeit", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

  const { data: konten, error: kontenFehler } = await admin.rpc("konten_zahl");
  if (kontenFehler) return antwort(500, { fehler: "server" });
  if (Number(konten) >= MAX_KONTEN) return antwort(403, { fehler: "voll" });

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
