// Funzione in background (fino a 15 minuti): risponde ai messaggi WhatsApp con Claude.
// Viene chiamata da /api/whatsapp con lo stesso contenuto e la stessa firma ricevuti da Meta,
// quindi ricontrolla la firma: nessun altro può usarla per mandare messaggi.
import { isSignatureValid, incomingMessages } from "../../lib/whatsapp.mjs";
import { handleMessage } from "../../lib/whatsapp-bot.mjs";

export default async (req) => {
  const raw = await req.text();
  if (!isSignatureValid(raw, req.headers.get("x-hub-signature-256"))) {
    console.error("whatsapp-worker: firma non valida, richiesta ignorata.");
    return;
  }
  for (const msg of incomingMessages(JSON.parse(raw))) {
    try {
      await handleMessage(msg);
    } catch (err) {
      console.error("Errore nella gestione del messaggio WhatsApp:", err?.message ?? err);
    }
  }
};

export const config = { path: "/api/whatsapp-worker", background: true };
