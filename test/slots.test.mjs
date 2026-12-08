import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import demo from "../config/clients/demo.mjs";
import { freeSlots, isSlotBookable } from "../lib/slots.mjs";
import { runTool } from "../lib/tools.mjs";

const zone = demo.timezone;
// Lunedì 7 dicembre 2026, ore 08:00
const now = DateTime.fromISO("2026-12-07T08:00", { zone });

test("calcola gli orari liberi di un lunedì", () => {
  const { slots } = freeSlots({ client: demo, date: "2026-12-07", durationMinutes: 30, busy: [], now });
  assert.equal(slots[0], "10:00"); // preavviso minimo di 2 ore
  assert.ok(slots.includes("12:30"));
  assert.ok(!slots.includes("12:45")); // finirebbe dopo le 13:00
  assert.ok(slots.includes("14:30"));
  assert.equal(slots.at(-1), "18:00");
});

test("esclude gli orari occupati", () => {
  const busy = [{ start: "2026-12-08T10:00:00+01:00", end: "2026-12-08T11:00:00+01:00" }];
  const { slots } = freeSlots({ client: demo, date: "2026-12-08", durationMinutes: 30, busy, now });
  assert.ok(slots.includes("09:30"));
  assert.ok(!slots.includes("09:45"));
  assert.ok(!slots.includes("10:30"));
  assert.ok(slots.includes("11:00"));
});

test("weekend e festivi chiusi, passato rifiutato", () => {
  assert.deepEqual(freeSlots({ client: demo, date: "2026-12-12", durationMinutes: 30, busy: [], now }).slots, []);
  assert.deepEqual(freeSlots({ client: demo, date: "2026-12-25", durationMinutes: 30, busy: [], now }).slots, []);
  assert.ok(freeSlots({ client: demo, date: "2026-12-01", durationMinutes: 30, busy: [], now }).error);
});

test("isSlotBookable", () => {
  assert.equal(isSlotBookable({ client: demo, start: "2026-12-08T09:00", durationMinutes: 30, busy: [], now }), true);
  assert.equal(isSlotBookable({ client: demo, start: "2026-12-08T13:00", durationMinutes: 30, busy: [], now }), false);
});

test("prenotazione nel calendario demo e doppia prenotazione bloccata", async () => {
  delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const date = DateTime.now().setZone(zone).plus({ days: 7 });
  let d = date;
  while (d.weekday > 5) d = d.plus({ days: 1 });
  const start = `${d.toISODate()}T10:00`;
  const input = { service_id: "consulenza", start, customer_name: "Mario Rossi", customer_phone: "3331234567", notes: "" };
  const first = await runTool(demo, "create_appointment", input);
  assert.equal(first.ok, true);
  const second = await runTool(demo, "create_appointment", input);
  assert.ok(second.error);
  const avail = await runTool(demo, "check_availability", { date: d.toISODate(), service_id: "consulenza" });
  assert.ok(!avail.slots.includes("10:00"));
  assert.ok(avail.slots.includes("10:30"));
});

test("spiega gli errori di Google Calendar senza mostrare segreti", async () => {
  const { explainCalendarError } = await import("../lib/calendar.mjs");
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "bot@progetto.iam.gserviceaccount.com";
  process.env.GOOGLE_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\\nSEGRETO\\n-----END PRIVATE KEY-----\\n";
  try {
    const notShared = Object.assign(new Error("freeBusy: notFound"), { status: 404 });
    assert.match(explainCalendarError(notShared), /Calendario non trovato/);
    const disabled = { response: { status: 403, data: { error: { message: "Google Calendar API has not been used in project 123", errors: [{ reason: "accessNotConfigured" }] } } } };
    assert.match(explainCalendarError(disabled), /non è abilitata/);
    const badKey = new Error("error:1E08010C:DECODER routines::unsupported");
    const cause = explainCalendarError(badKey);
    assert.match(cause, /rifiuta le credenziali/);
    assert.doesNotMatch(cause, /SEGRETO/);
    process.env.GOOGLE_PRIVATE_KEY = "chiave sbagliata";
    assert.match(explainCalendarError(badKey), /formato giusto/);
  } finally {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    delete process.env.GOOGLE_PRIVATE_KEY;
  }
});

test("accetta la chiave privata Google incollata in vari modi", async () => {
  const crypto = await import("node:crypto");
  const { privateKey, isPrivateKeyWellFormed } = await import("../lib/calendar.mjs");
  const pem = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
  const body = pem.split("\n").slice(1, -2).join("\n"); // senza righe BEGIN/END
  for (const pasted of [pem, JSON.stringify(pem), JSON.stringify(pem).slice(1, -1), JSON.stringify({ private_key: pem }), body]) {
    const key = privateKey(pasted);
    assert.ok(isPrivateKeyWellFormed(key));
    assert.doesNotThrow(() => crypto.createPrivateKey(key));
  }
});
