import { getClient } from "../../config/clients/index.mjs";
import { runConversation, explainError, isRateLimit } from "../../lib/agent.mjs";

const MAX_HISTORY = 30;        // messaggi massimi accettati dal browser
const MAX_MESSAGE_CHARS = 1500;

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

  try {
    const { reply, booked, cause } = await runConversation(client, messages, { channel: "web" });
    return json({ reply, booked, ...(cause && { cause }) }, 200, headers);
  } catch (err) {
    const cause = explainError(err);
    console.error(`Errore Claude API: ${cause}`, err?.status ?? "", err?.message ?? err);
    return json({ error: "Servizio temporaneamente non disponibile, riprova tra poco.", cause }, isRateLimit(err) ? 429 : 502, headers);
  }
};

export const config = { path: "/api/chat" };
