// Gestisce un messaggio WhatsApp in arrivo: memoria della conversazione, Claude, risposta.
import { getClientForWhatsApp } from "../config/clients/index.mjs";
import { runConversation, explainError } from "./agent.mjs";
import { loadHistory, saveHistory, alreadyHandled } from "./conversations.mjs";
import { sendText, markReadAndTyping, explainWhatsAppError } from "./whatsapp.mjs";

const MAX_MESSAGE_CHARS = 1500;

// Il nome del profilo WhatsApp lo sceglie il cliente: lo ripuliamo prima di darlo a Claude.
const cleanName = (name) => (name ?? "").replace(/[^\p{L}\p{N} .'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40);

async function reply(msg, text) {
  try {
    await sendText(msg.businessNumberId, msg.from, text);
    console.log("Risposta WhatsApp inviata.");
  } catch (err) {
    console.error(`Risposta WhatsApp non inviata: ${explainWhatsAppError(err)}`);
  }
}

export async function handleMessage(msg) {
  if (!msg.id || !msg.from || !msg.businessNumberId) return;
  if (await alreadyHandled(msg.id)) return;

  const client = getClientForWhatsApp(msg.businessNumberId);
  if (!client) {
    console.error(`Nessun cliente configurato per il numero WhatsApp ${msg.businessNumberId} (controlla WHATSAPP_CLIENT).`);
    return;
  }

  await markReadAndTyping(msg.businessNumberId, msg.id);

  const text = msg.text.trim();
  if (!text) {
    await reply(msg, "Per ora riesco a leggere solo i messaggi scritti. Mi scrivi in un messaggio cosa ti serve?");
    return;
  }

  const history = await loadHistory(msg.businessNumberId, msg.from);
  history.push({ role: "user", content: text.slice(0, MAX_MESSAGE_CHARS) });

  let answer;
  try {
    ({ reply: answer } = await runConversation(client, history, {
      channel: "whatsapp",
      customer: { phone: msg.from, name: cleanName(msg.name) },
    }));
  } catch (err) {
    console.error(`Errore Claude API (WhatsApp): ${explainError(err)}`, err?.status ?? "", err?.message ?? err);
    await reply(msg, "Scusa, in questo momento non riesco a rispondere. Riprova tra qualche minuto.");
    return;
  }

  history.push({ role: "assistant", content: answer });
  await saveHistory(msg.businessNumberId, msg.from, history);
  await reply(msg, answer);
}
