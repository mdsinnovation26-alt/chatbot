import { test } from "node:test";
import assert from "node:assert/strict";
process.env.ANTHROPIC_API_KEY ||= "test";
// L'SDK memorizza fetch quando viene creato: installiamo un intermediario prima di importare la funzione.
const realFetch = globalThis.fetch;
let mockFetch = null;
globalThis.fetch = (...args) => (mockFetch ?? realFetch)(...args);
const { default: handler } = await import("../netlify/functions/chat.mjs");

const post = (body) => handler(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body), headers: { origin: "http://localhost" } }));

test("rifiuta cliente sconosciuto", async () => {
  const r = await post({ clientId: "nessuno", messages: [{ role: "user", content: "ciao" }] });
  assert.equal(r.status, 404);
});

test("rifiuta conversazione vuota o che non finisce con l'utente", async () => {
  assert.equal((await post({ clientId: "demo", messages: [] })).status, 400);
  assert.equal((await post({ clientId: "demo", messages: [{ role: "assistant", content: "x" }] })).status, 400);
});

test("risponde al preflight CORS", async () => {
  const r = await handler(new Request("http://localhost/api/chat", { method: "OPTIONS", headers: { origin: "https://esempio.it" } }));
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), "https://esempio.it");
});

test("ciclo completo: Claude chiede la disponibilità, poi risponde", async () => {
  const bodies = [];
  const responses = [
    { stop_reason: "tool_use", content: [{ type: "tool_use", id: "tu_1", name: "check_availability", input: { date: "2099-01-01", service_id: "consulenza" } }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "Quel giorno non posso prenotare." }] },
  ];
  mockFetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    const r = responses.shift();
    return new Response(JSON.stringify({ id: "msg", type: "message", role: "assistant", model: "x", usage: { input_tokens: 1, output_tokens: 1 }, ...r }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const r = await post({ clientId: "demo", messages: [{ role: "user", content: "Vorrei una consulenza" }] });
    const data = await r.json();
    assert.equal(data.reply, "Quel giorno non posso prenotare.");
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].model, "claude-opus-5-5");
    assert.equal(bodies[0].fallbacks, "default");
    const toolResult = bodies[1].messages.at(-1).content[0];
    assert.equal(toolResult.type, "tool_result");
    assert.match(toolResult.content, /giorni in anticipo/);
  } finally {
    mockFetch = null;
  }
});

test("errore di autenticazione spiegato in chiaro", async () => {
  mockFetch = async () => new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401, headers: { "content-type": "application/json" } });
  try {
    const r = await post({ clientId: "demo", messages: [{ role: "user", content: "ciao" }] });
    assert.equal(r.status, 502);
    assert.match((await r.json()).cause, /non valida/);
  } finally {
    mockFetch = null;
  }
});

test("chiave con caratteri non validi spiegata in chiaro", async () => {
  const old = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "sk-ant-api03-abcЗdef";
  mockFetch = async () => { throw new TypeError("Cannot convert argument to a ByteString"); };
  try {
    const r = await post({ clientId: "demo", messages: [{ role: "user", content: "ciao" }] });
    const cause = (await r.json()).cause;
    assert.match(cause, /caratteri non validi/);
    assert.match(cause, /posizione 17: U\+0417 "З"/);
    assert.doesNotMatch(cause, /abc/);
  } finally {
    mockFetch = null;
    process.env.ANTHROPIC_API_KEY = old;
  }
});

test("la pagina di controllo non mostra segreti", async () => {
  const old = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "sk-ant-SEGRETISSIMA";
  try {
    const { default: health } = await import("../netlify/functions/health.mjs");
    const text = await (await health(new Request("http://localhost/api/health"))).text();
    assert.match(text, /test_lettura/);
    assert.doesNotMatch(text, /SEGRETISSIMA/);
  } finally {
    process.env.ANTHROPIC_API_KEY = old;
  }
});
