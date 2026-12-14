// Webhook di WhatsApp (Meta Cloud API): /api/whatsapp
// - GET: verifica iniziale fatta da Meta quando salvi il webhook.
// - POST: Meta ci manda i messaggi. Rispondiamo subito "ricevuto" (Meta vuole una risposta veloce)
//   e passiamo il lavoro lento (Claude + calendario) alla funzione in background /api/whatsapp-worker.
import { isSignatureValid, incomingMessages } from "../../lib/whatsapp.mjs";

const text = (body, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export default async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const expected = (process.env.WHATSAPP_VERIFY_TOKEN ?? "").trim();
    const ok =
      url.searchParams.get("hub.mode") === "subscribe" &&
      expected &&
      url.searchParams.get("hub.verify_token") === expected;
    if (ok) return text(url.searchParams.get("hub.challenge") ?? "");
    if (!expected) console.error("WHATSAPP_VERIFY_TOKEN non impostato su Netlify.");
    return text("Verifica non riuscita: il Verify token non corrisponde a WHATSAPP_VERIFY_TOKEN.", 403);
  }

  if (req.method !== "POST") return text("Usa GET o POST", 405);

  const raw = await req.text();
  const signature = req.headers.get("x-hub-signature-256");
  if (!process.env.WHATSAPP_APP_SECRET?.trim()) {
    console.error("WHATSAPP_APP_SECRET non impostato su Netlify: messaggio ignorato.");
    return text("ok"); // rispondiamo 200 per evitare che Meta continui a riprovare
  }
  if (!isSignatureValid(raw, signature)) {
    console.error(
      signature
        ? "Firma del messaggio non valida: WHATSAPP_APP_SECRET su Netlify non corrisponde alla Chiave segreta dell'app Meta."
        : "Richiesta senza firma Meta: ignorata."
    );
    return text("Firma non valida", 401);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return text("JSON non valido", 400);
  }
  // Notifiche di consegna/lettura: nulla da fare.
  const count = incomingMessages(payload).length;
  if (!count) return text("ok");
  console.log(`Webhook WhatsApp: ${count} messaggio/i ricevuto/i, li passo alla funzione in background.`);

  try {
    const res = await fetch(new URL("/api/whatsapp-worker", url.origin), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hub-signature-256": signature },
      body: raw,
    });
    if (!res.ok) console.error(`La funzione in background ha risposto ${res.status}.`);
  } catch (err) {
    console.error("Impossibile avviare la funzione in background:", err?.message ?? err);
  }
  return text("ok");
};

export const config = { path: "/api/whatsapp" };
