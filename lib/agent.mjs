// Il "cervello" condiviso: parla con Claude ed esegue gli strumenti del calendario.
// Lo usano sia la chat del sito (/api/chat) sia WhatsApp (/api/whatsapp).
import Anthropic from "@anthropic-ai/sdk";
import { systemPrompt, nowNote } from "./prompt.mjs";
import { tools, runTool } from "./tools.mjs";
import { explainCalendarError } from "./calendar.mjs";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 6;

// Chiave letta dalle variabili d'ambiente di Netlify; togliamo spazi e a capo copiati per sbaglio.
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim() });
let useFallbacks = true;

// Chiama Claude. Se l'account non supporta i modelli di riserva, riprova senza.
async function callClaude(params) {
  const extra = useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {};
  try {
    return await anthropic.beta.messages.create({ ...params, ...extra });
  } catch (err) {
    if (useFallbacks && err instanceof Anthropic.BadRequestError && /fallback/i.test(err.message)) {
      console.warn("Modelli di riserva non disponibili per questo account, li disattivo:", err.message);
      useFallbacks = false;
      return anthropic.beta.messages.create(params);
    }
    throw err;
  }
}

// Traduce gli errori dell'API Claude in una causa leggibile nei log di Netlify.
export function explainError(err) {
  if (!process.env.ANTHROPIC_API_KEY) return "ANTHROPIC_API_KEY non impostata su Netlify (o impostata dopo l'ultimo deploy).";
  const key = process.env.ANTHROPIC_API_KEY.trim();
  const bad = [...key].map((ch, i) => ({ ch, i })).filter(({ ch }) => !/[\x21-\x7e]/.test(ch));
  if (bad.length) {
    // Diagnostica sicura: mai la chiave, solo lunghezza, inizio corretto e posizione/codice dei caratteri sbagliati.
    const where = bad
      .slice(0, 5)
      .map(({ ch, i }) => `posizione ${i + 1}: U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}${/\p{L}/u.test(ch) ? ` "${ch}"` : ""}`)
      .join(", ");
    return `La chiave ANTHROPIC_API_KEY contiene ${bad.length} caratteri non validi (${where}). Lunghezza ${key.length}, inizia con "sk-ant-": ${key.startsWith("sk-ant-") ? "sì" : "no"}. Ricopiala da platform.claude.com e rifai il deploy.`;
  }
  if (err instanceof Anthropic.AuthenticationError) return "Chiave ANTHROPIC_API_KEY non valida: ricopiala da platform.claude.com e rifai il deploy.";
  if (err instanceof Anthropic.PermissionDeniedError) return "La chiave non ha accesso a questo modello o a questa funzione.";
  if (err instanceof Anthropic.NotFoundError) return `Modello non trovato: ${MODEL}. Controlla la variabile CLAUDE_MODEL.`;
  if (err instanceof Anthropic.RateLimitError) return "Troppe richieste (limite dell'account Anthropic).";
  if (err instanceof Anthropic.BadRequestError && /credit/i.test(err.message)) return "Credito Anthropic esaurito: ricarica in platform.claude.com > Billing.";
  if (err instanceof Anthropic.APIConnectionError) return "Impossibile raggiungere l'API Anthropic.";
  // Altri errori: mostriamo codice e messaggio dell'API (non contengono la chiave).
  const detail = err instanceof Anthropic.APIError
    ? `${err.status ?? ""} ${err.error?.error?.type ?? ""}: ${err.error?.error?.message ?? err.message}`
    : `${err?.name ?? "Error"}: ${err?.message ?? err}`;
  return `Errore imprevisto (${detail.trim().slice(0, 300)})`;
}

export const isRateLimit = (err) => err instanceof Anthropic.RateLimitError;

// Fa girare una conversazione fino alla risposta finale per il cliente.
// messages: solo testo (utente/assistente), deve finire con un messaggio dell'utente.
// channel: "web" o "whatsapp"; customer: dati già noti del cliente (es. telefono WhatsApp).
// Restituisce { reply, booked, cause? }. Gli errori dell'API Claude vengono rilanciati.
export async function runConversation(client, history, { channel = "web", customer } = {}) {
  const messages = [...history];
  const system = [
    { type: "text", text: systemPrompt(client, channel), cache_control: { type: "ephemeral" } },
    { type: "text", text: nowNote(client, customer) },
  ];

  let toolCause; // causa dell'ultimo errore del calendario, per la pagina di prova
  let booked = false;
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await callClaude({
      model: MODEL,
      max_tokens: 16000,
      system,
      tools,
      messages,
      output_config: { effort: "low" }, // chat semplice: risposte rapide ed economiche
    });

    if (response.stop_reason === "refusal") {
      return { reply: "Mi dispiace, non posso aiutarti con questa richiesta. Posso però aiutarti a prenotare un appuntamento.", booked };
    }

    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "tool_use") {
      const results = [];
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        let result;
        try {
          result = await runTool(client, block.name, block.input);
        } catch (err) {
          toolCause = explainCalendarError(err);
          console.error(`Errore calendario (${block.name}): ${toolCause}`, err?.message ?? err);
          result = { error: "Il calendario non risponde in questo momento. Scusati e suggerisci di riprovare più tardi." };
        }
        if (block.name === "create_appointment" && result.ok) booked = true;
        results.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result),
          is_error: Boolean(result.error),
        });
      }
      messages.push({ role: "user", content: results });
      continue;
    }

    if (response.stop_reason === "pause_turn") continue;

    const reply = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return { reply: reply || "Scusa, puoi ripetere?", booked, ...(toolCause && { cause: toolCause }) };
  }
  return { reply: "Scusa, non sono riuscito a completare la richiesta. Puoi riprovare?", booked };
}
