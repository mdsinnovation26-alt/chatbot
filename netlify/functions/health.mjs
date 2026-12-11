// Pagina di controllo: /api/health
// Dice se le variabili d'ambiente sono impostate bene e se il calendario risponde.
// Non mostra mai chiavi o segreti.
import { DateTime } from "luxon";
import { checkToken, graphVersion } from "../../lib/whatsapp.mjs";
import { getClient } from "../../config/clients/index.mjs";
import { calendarMode, getBusy, explainCalendarError, privateKey, serviceAccountEmail, describePrivateKey, isPrivateKeyWellFormed } from "../../lib/calendar.mjs";

export default async (req) => {
  const clientId = new URL(req.url).searchParams.get("client") || "demo";
  const client = getClient(clientId);
  const anthropicKey = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  const key = privateKey();
  const calendarId = (client?.calendarId || process.env.GOOGLE_CALENDAR_ID || "").trim();

  const report = {
    cliente: client ? clientId : `sconosciuto: ${clientId}`,
    anthropic: {
      chiave_impostata: Boolean(anthropicKey),
      inizia_con_sk_ant: anthropicKey.startsWith("sk-ant-"),
      solo_caratteri_validi: !/[^\x21-\x7e]/.test(anthropicKey),
    },
    calendario: {
      modalita: calendarMode() === "google" ? "Google Calendar" : "finto (mancano GOOGLE_SERVICE_ACCOUNT_EMAIL o GOOGLE_PRIVATE_KEY)",
      email_account_servizio_ok: serviceAccountEmail().endsWith(".iam.gserviceaccount.com"),
      chiave_privata_come_incollata: describePrivateKey(),
      chiave_privata_formato_ok: isPrivateKeyWellFormed(key),
      chiave_privata_righe: key ? key.trim().split("\n").length : 0,
      id_calendario_impostato: Boolean(calendarId),
      id_calendario_tipo: !calendarId ? "-" : calendarId.endsWith("@group.calendar.google.com") ? "calendario secondario" : calendarId.includes("@") ? "calendario principale (email)" : "formato insolito",
    },
    whatsapp: {
      token_impostato: Boolean((process.env.WHATSAPP_TOKEN ?? "").trim()),
      verify_token_impostato: Boolean((process.env.WHATSAPP_VERIFY_TOKEN ?? "").trim()),
      app_secret_impostato: Boolean((process.env.WHATSAPP_APP_SECRET ?? "").trim()),
      versione_api: graphVersion(),
      test_token: "-",
    },
  };

  if ((process.env.WHATSAPP_TOKEN ?? "").trim()) report.whatsapp.test_token = await checkToken();

  if (client) {
    try {
      const now = DateTime.now().setZone(client.timezone);
      await getBusy(client, now.startOf("day").toISO(), now.endOf("day").toISO());
      report.calendario.test_lettura = "OK, il calendario risponde";
    } catch (err) {
      report.calendario.test_lettura = `ERRORE: ${explainCalendarError(err)}`;
    }
  }

  return new Response(JSON.stringify(report, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
};

export const config = { path: "/api/health" };
