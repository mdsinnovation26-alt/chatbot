// Collegamento all'API ufficiale WhatsApp Cloud di Meta.
import { createHmac, timingSafeEqual } from "node:crypto";

const env = (name) => (process.env[name] ?? "").trim();
export const graphVersion = () => env("WHATSAPP_API_VERSION") || "v24.0";
const graphUrl = (path) => `https://graph.facebook.com/${graphVersion()}/${path}`;

// Controlla che la richiesta arrivi davvero da Meta (firma X-Hub-Signature-256 con l'App Secret).
export function isSignatureValid(rawBody, header, secret = env("WHATSAPP_APP_SECRET")) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"));
  const got = Buffer.from(header.slice(7));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// Estrae dal webhook i messaggi in arrivo (ignora le notifiche di consegna/lettura).
export function incomingMessages(payload) {
  const out = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const names = Object.fromEntries((value.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? ""]));
      for (const m of value.messages ?? []) {
        out.push({
          id: m.id,
          from: m.from,
          name: names[m.from] ?? "",
          businessNumberId: value.metadata?.phone_number_id ?? "",
          type: m.type,
          text: m.type === "text" ? m.text?.body ?? "" : m.type === "button" ? m.button?.text ?? "" : m.type === "interactive" ? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "" : "",
        });
      }
    }
  }
  return out;
}

async function graphPost(businessNumberId, body) {
  const token = env("WHATSAPP_TOKEN");
  if (!token) throw new Error("WHATSAPP_TOKEN non impostato su Netlify.");
  const res = await fetch(graphUrl(`${businessNumberId}/messages`), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data?.error?.message ?? `HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }
  return res.json();
}

export function sendText(businessNumberId, to, text) {
  return graphPost(businessNumberId, { recipient_type: "individual", to, type: "text", text: { body: text.slice(0, 4000), preview_url: false } });
}

// Spunte blu + "sta scrivendo..." mentre Claude prepara la risposta. Facoltativo: se fallisce, pazienza.
export async function markReadAndTyping(businessNumberId, messageId) {
  try {
    await graphPost(businessNumberId, { status: "read", message_id: messageId, typing_indicator: { type: "text" } });
  } catch (err) {
    console.warn("Indicatore 'sta scrivendo' non inviato:", err.message);
  }
}

// Traduce gli errori più comuni di Meta in una causa leggibile nei log.
export function explainWhatsAppError(err) {
  const msg = err?.message ?? String(err);
  if (/WHATSAPP_TOKEN/.test(msg)) return msg;
  if (err?.code === 190 || err?.status === 401) return "WHATSAPP_TOKEN scaduto o non valido. Il token temporaneo dura 24 ore: generane uno nuovo (o uno permanente) e aggiorna la variabile su Netlify.";
  if (err?.code === 131030) return "Il numero del cliente non è nella lista dei destinatari consentiti del numero di prova (Meta > WhatsApp > API Setup > To > Manage phone number list).";
  if (err?.code === 131047) return "Sono passate più di 24 ore dall'ultimo messaggio del cliente: Meta permette solo modelli approvati.";
  if (err?.code === 100) return `Parametro non valido (spesso il Phone Number ID è sbagliato): ${msg}`;
  return `Errore WhatsApp: ${msg}`;
}

// Per /api/health: il token funziona? Non mostra mai il token.
export async function checkToken() {
  const token = env("WHATSAPP_TOKEN");
  if (!token) return "non impostato";
  try {
    const res = await fetch(graphUrl("me"), { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) return "OK, Meta accetta il token";
    const data = await res.json().catch(() => ({}));
    return `ERRORE: ${explainWhatsAppError({ status: res.status, code: data?.error?.code, message: data?.error?.message })}`;
  } catch (err) {
    return `ERRORE: impossibile raggiungere Meta (${err.message})`;
  }
}
