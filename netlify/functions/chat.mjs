import Anthropic from "@anthropic-ai/sdk";
import { getClient } from "../../config/clients/index.mjs";
import { systemPrompt, nowNote } from "../../lib/prompt.mjs";
import { tools, runTool } from "../../lib/tools.mjs";
import { explainCalendarError } from "../../lib/calendar.mjs";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MAX_HISTORY = 30;        // messaggi massimi accettati dal browser
const MAX_MESSAGE_CHARS = 1500;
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
function explainError(err) {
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

function cors(origin, client) {
  const allowed = client?.allowedOrigins ?? [];
  const ok = allowed.length === 0 || (origin && allowed.includes(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin || "*" : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

// Accetta dal browser solo testo semplice (utente/assistente), mai blocchi strumento.
function sanitizeHistory(messages) {
  if (!Array.isArray(messages)) return null;
  const clean = messages
    .slice(-MAX_HISTORY)
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));
  while (clean.length && clean[0].role !== "user") clean.shift();
  if (!clean.length || clean.at(-1).role !== "user") return null;
  return clean;
}

export default async (req) => {
  const origin = req.headers.get("origin");
  let body;
  try {
    body = req.method === "POST" ? await req.json() : {};
  } catch {
    return json({ error: "JSON non valido" }, 400, cors(origin));
  }
  const client = getClient(body.clientId ?? "demo");
  const headers = cors(origin, client);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405, headers);
  if (!client) return json({ error: "Cliente sconosciuto" }, 404, headers);
  if (headers["Access-Control-Allow-Origin"] === "null") return json({ error: "Origine non autorizzata" }, 403, headers);

  const messages = sanitizeHistory(body.messages);
  if (!messages) return json({ error: "Conversazione non valida" }, 400, headers);

  const system = [
    { type: "text", text: systemPrompt(client), cache_control: { type: "ephemeral" } },
    { type: "text", text: nowNote(client) },
  ];

  let toolCause; // causa dell'ultimo errore del calendario, per la pagina di prova
  try {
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
        return json({ reply: "Mi dispiace, non posso aiutarti con questa richiesta. Posso però aiutarti a prenotare un appuntamento." }, 200, headers);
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
            result = { error: "Il calendario non risponde in questo momento. Scusati e suggerisci di riprovare più tardi o di scrivere su WhatsApp." };
          }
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
      const booked = messages.some(
        (m) => Array.isArray(m.content) && m.content.some((b) => b.type === "tool_result" && b.content.includes('"ok":true')),
      );
      return json({ reply: reply || "Scusa, puoi ripetere?", booked, ...(toolCause && { cause: toolCause }) }, 200, headers);
    }
    return json({ reply: "Scusa, non sono riuscito a completare la richiesta. Puoi riprovare?" }, 200, headers);
  } catch (err) {
    const cause = explainError(err);
    console.error(`Errore Claude API: ${cause}`, err?.status ?? "", err?.message ?? err);
    const status = err instanceof Anthropic.RateLimitError ? 429 : 502;
    return json({ error: "Servizio temporaneamente non disponibile, riprova tra poco.", cause }, status, headers);
  }
};

export const config = { path: "/api/chat" };
