import Anthropic from "@anthropic-ai/sdk";
import { getClient } from "../../config/clients/index.mjs";
import { systemPrompt, nowNote } from "../../lib/prompt.mjs";
import { tools, runTool } from "../../lib/tools.mjs";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MAX_HISTORY = 30;        // messaggi massimi accettati dal browser
const MAX_MESSAGE_CHARS = 1500;
const MAX_TOOL_ROUNDS = 6;

const anthropic = new Anthropic(); // legge ANTHROPIC_API_KEY dalle variabili d'ambiente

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

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system,
        tools,
        messages,
        output_config: { effort: "low" }, // chat semplice: risposte rapide ed economiche
        // Se il modello rifiuta una richiesta, l'API riprova da sola con un modello di riserva.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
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
            console.error("Errore strumento", block.name, err);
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
      return json({ reply: reply || "Scusa, puoi ripetere?", booked }, 200, headers);
    }
    return json({ reply: "Scusa, non sono riuscito a completare la richiesta. Puoi riprovare?" }, 200, headers);
  } catch (err) {
    console.error("Errore Claude API", err);
    const status = err instanceof Anthropic.RateLimitError ? 429 : 502;
    return json({ error: "Servizio temporaneamente non disponibile, riprova tra poco." }, status, headers);
  }
};

export const config = { path: "/api/chat" };
