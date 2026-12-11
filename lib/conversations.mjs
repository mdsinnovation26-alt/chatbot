// Memoria delle conversazioni WhatsApp.
// Su Netlify usa Netlify Blobs (gratuito, incluso nel progetto); in locale e nei test una memoria temporanea.
import { getStore } from "@netlify/blobs";

const MAX_MESSAGES = 20;                 // messaggi ricordati per ogni cliente
const RESET_AFTER_MS = 6 * 60 * 60 * 1000; // dopo 6 ore di silenzio la conversazione riparte da zero

const memory = new Map();
const memoryStore = {
  async get(key) { return memory.get(key) ?? null; },
  async setJSON(key, value) { memory.set(key, value); },
};

let store;
function db() {
  if (store) return store;
  try {
    store = getStore("whatsapp");
  } catch {
    // Fuori da Netlify (test, script locali) Netlify Blobs non è configurato.
    store = memoryStore;
  }
  return store;
}

export function _useMemoryStore() {
  memory.clear();
  store = memoryStore;
}

const convKey = (businessNumberId, customer) => `conv/${encodeURIComponent(businessNumberId)}/${encodeURIComponent(customer)}`;

async function readJSON(key) {
  const s = db();
  return s === memoryStore ? s.get(key) : s.get(key, { type: "json" });
}

export async function loadHistory(businessNumberId, customer, now = Date.now()) {
  const saved = await readJSON(convKey(businessNumberId, customer));
  if (!saved || now - saved.updatedAt > RESET_AFTER_MS) return [];
  return saved.messages ?? [];
}

export async function saveHistory(businessNumberId, customer, messages, now = Date.now()) {
  const trimmed = messages.slice(-MAX_MESSAGES);
  while (trimmed.length && trimmed[0].role !== "user") trimmed.shift();
  await db().setJSON(convKey(businessNumberId, customer), { updatedAt: now, messages: trimmed });
}

// Meta a volte rimanda lo stesso messaggio due volte: segniamo quelli già gestiti.
export async function alreadyHandled(messageId) {
  const key = `seen/${encodeURIComponent(messageId)}`;
  if (await readJSON(key)) return true;
  await db().setJSON(key, { at: Date.now() });
  return false;
}
