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

let jwt;
function auth() {
  jwt ??= new JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    // Netlify salva gli a capo della chiave come "\n" letterali: li ripristiniamo.
    key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/calendar"],
  });
  return jwt;
}

function calendarIdFor(client) {
  const id = client.calendarId || process.env.GOOGLE_CALENDAR_ID;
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
    throw new Error(`Google Calendar: ${cal.errors.map((e) => e.reason).join(", ")} (il calendario è condiviso con il service account?)`);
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
