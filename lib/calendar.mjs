import { JWT } from "google-auth-library";

const API = "https://www.googleapis.com/calendar/v3";

// Se le credenziali Google non sono impostate, usiamo un calendario finto in memoria:
// così si può provare il chatbot con la sola chiave Anthropic.
const memoryEvents = [];

export function calendarMode() {
  return process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY
    ? "google"
    : "demo";
}

// Ripulisce la chiave privata incollata su Netlify. Accetta:
// - la chiave con veri a capo oppure con "\n" scritti come testo, con o senza virgolette;
// - l'intero file JSON dell'account di servizio (ne prende private_key);
// - la sola parte centrale, senza le righe BEGIN/END (le aggiunge).
export function privateKey(raw = process.env.GOOGLE_PRIVATE_KEY) {
  let key = (raw ?? "").trim();
  if (!key) return "";
  if (key.startsWith("{")) {
    try {
      key = JSON.parse(key).private_key ?? key;
    } catch {}
  }
  const inJson = key.match(/"private_key"\s*:\s*"([^"]+)"/);
  if (inJson) key = inJson[1];
  key = key
    .replace(/^["']|["'],?$/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\r/g, "")
    .trim();
  if (!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(key)) {
    const body = key.replace(/[^A-Za-z0-9+/=]/g, "");
    if (body.length > 500) {
      key = `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----`;
    }
  }
  return key ? `${key}\n` : "";
}

// Descrive com'è fatta la chiave senza mostrarla (per /api/health).
export function describePrivateKey(raw = process.env.GOOGLE_PRIVATE_KEY) {
  const r = (raw ?? "").trim();
  if (!r) return "vuota";
  const first = r.split(/\r?\n|\\n/)[0];
  if (r.startsWith("{")) return "incollato il file JSON intero";
  if (/"private_key"/.test(r)) return "incollata la riga \"private_key\" del JSON";
  if (/^["']?-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(first)) return "inizia con BEGIN PRIVATE KEY";
  if (/^-+BEGIN/i.test(first.replace(/^["']/, ""))) return "inizia con una riga BEGIN diversa dal solito";
  if (/^[A-Za-z0-9+/=]+$/.test(first)) return "manca la riga BEGIN PRIVATE KEY (c'è solo la parte centrale)";
  return `inizia con un testo inatteso (${first.length} caratteri nella prima riga)`;
}

export function isPrivateKeyWellFormed(key = privateKey()) {
  return /^-----BEGIN [A-Z ]*PRIVATE KEY-----\n[A-Za-z0-9+/=\n]+-----END [A-Z ]*PRIVATE KEY-----\n?$/.test(key);
}

export function serviceAccountEmail() {
  return (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "").trim().replace(/^["']|["']$/g, "");
}

let jwt;
function auth() {
  jwt ??= new JWT({
    email: serviceAccountEmail(),
    key: privateKey(),
    scopes: ["https://www.googleapis.com/auth/calendar"],
  });
  return jwt;
}

// Traduce un errore di Google Calendar in una causa leggibile (mai i segreti).
export function explainCalendarError(err) {
  const email = serviceAccountEmail();
  const key = privateKey();
  const status = err?.response?.status ?? err?.status;
  const reason = err?.response?.data?.error?.errors?.[0]?.reason ?? err?.response?.data?.error ?? "";
  const message = String(err?.response?.data?.error?.message ?? err?.response?.data?.error_description ?? err?.message ?? err);
  if (!email.endsWith(".iam.gserviceaccount.com")) return "GOOGLE_SERVICE_ACCOUNT_EMAIL non sembra l'email di un account di servizio (deve finire con .iam.gserviceaccount.com).";
  if (!isPrivateKeyWellFormed(key)) {
    return `GOOGLE_PRIVATE_KEY non è nel formato giusto (${describePrivateKey()}). Incolla su Netlify il valore di private_key dal file JSON, da -----BEGIN PRIVATE KEY----- a -----END PRIVATE KEY-----.`;
  }
  if (/ID del calendario/.test(message)) return message;
  if (/invalid_grant|DECODER|asn1|PEM|private key|invalid_client|unauthorized_client/i.test(message)) {
    return `Google rifiuta le credenziali dell'account di servizio (${message.slice(0, 120)}). Ricopia client_email e private_key dallo stesso file JSON, oppure crea una nuova chiave.`;
  }
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(`${reason} ${message}`)) {
    return "La Google Calendar API non è abilitata nel progetto Google Cloud: API e servizi > Libreria > Google Calendar API > Abilita.";
  }
  if (status === 404 || /notFound/.test(reason)) return "Calendario non trovato: controlla GOOGLE_CALENDAR_ID e che il calendario sia condiviso con l'email dell'account di servizio.";
  if (status === 403 || /forbidden|notACalendarUser/i.test(`${reason} ${message}`)) {
    return "Accesso negato al calendario: condividilo con l'email dell'account di servizio con il permesso \"Apportare modifiche agli eventi\".";
  }
  return `Errore Google Calendar${status ? ` ${status}` : ""}: ${message.slice(0, 200)}`;
}

function calendarIdFor(client) {
  const id = (client.calendarId || process.env.GOOGLE_CALENDAR_ID || "").trim();
  if (!id) throw new Error("Manca l'ID del calendario (calendarId nel file cliente o GOOGLE_CALENDAR_ID).");
  return id;
}

// Restituisce gli intervalli occupati [{start, end}] tra timeMin e timeMax (ISO).
export async function getBusy(client, timeMin, timeMax) {
  if (calendarMode() === "demo") {
    return memoryEvents.filter((e) => e.end > timeMin && e.start < timeMax);
  }
  const calendarId = calendarIdFor(client);
  const res = await auth().request({
    url: `${API}/freeBusy`,
    method: "POST",
    data: { timeMin, timeMax, timeZone: client.timezone, items: [{ id: calendarId }] },
  });
  const cal = res.data.calendars?.[calendarId];
  if (cal?.errors?.length) {
    const reasons = cal.errors.map((e) => e.reason).join(", ");
    const err = new Error(`freeBusy: ${reasons}`);
    err.status = /notFound/.test(reasons) ? 404 : 403;
    throw err;
  }
  return cal?.busy ?? [];
}

export async function createEvent(client, { start, end, summary, description }) {
  if (calendarMode() === "demo") {
    const ev = { id: `demo-${memoryEvents.length + 1}`, start, end, summary, description };
    memoryEvents.push(ev);
    return { id: ev.id, demo: true };
  }
  const calendarId = calendarIdFor(client);
  const res = await auth().request({
    url: `${API}/calendars/${encodeURIComponent(calendarId)}/events`,
    method: "POST",
    data: {
      summary,
      description,
      start: { dateTime: start, timeZone: client.timezone },
      end: { dateTime: end, timeZone: client.timezone },
    },
  });
  return { id: res.data.id, link: res.data.htmlLink };
}
