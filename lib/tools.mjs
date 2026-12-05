import { DateTime } from "luxon";
import { getBusy, createEvent } from "./calendar.mjs";
import { freeSlots, isSlotBookable } from "./slots.mjs";

export const tools = [
  {
    name: "check_availability",
    description:
      "Restituisce gli orari di inizio liberi per un servizio in una certa data. Usalo prima di proporre orari al cliente: non inventare mai disponibilità.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Data in formato AAAA-MM-GG" },
        service_id: { type: "string", description: "ID del servizio richiesto" },
      },
      required: ["date", "service_id"],
      additionalProperties: false,
    },
  },
  {
    name: "create_appointment",
    description:
      "Crea l'appuntamento sul calendario. Usalo solo dopo che il cliente ha confermato esplicitamente servizio, data, ora, nome e telefono.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        service_id: { type: "string" },
        start: { type: "string", description: "Data e ora di inizio, formato AAAA-MM-GGTHH:mm (ora locale dell'attività)" },
        customer_name: { type: "string" },
        customer_phone: { type: "string" },
        notes: { type: "string", description: "Note facoltative del cliente, stringa vuota se non ci sono" },
      },
      required: ["service_id", "start", "customer_name", "customer_phone", "notes"],
      additionalProperties: false,
    },
  },
];

function findService(client, id) {
  return client.services.find((s) => s.id === id);
}

async function busyForDay(client, date) {
  const day = DateTime.fromISO(date, { zone: client.timezone });
  return getBusy(client, day.startOf("day").toISO(), day.endOf("day").toISO());
}

export async function runTool(client, name, input) {
  if (name === "check_availability") {
    const service = findService(client, input.service_id);
    if (!service) return { error: `Servizio sconosciuto: ${input.service_id}` };
    const busy = await busyForDay(client, input.date);
    return { date: input.date, service: service.name, ...freeSlots({ client, date: input.date, durationMinutes: service.durationMinutes, busy }) };
  }

  if (name === "create_appointment") {
    const service = findService(client, input.service_id);
    if (!service) return { error: `Servizio sconosciuto: ${input.service_id}` };
    const start = DateTime.fromISO(input.start, { zone: client.timezone });
    if (!start.isValid) return { error: "Data/ora non valida." };
    if (!input.customer_name.trim() || !input.customer_phone.trim()) {
      return { error: "Servono nome e telefono del cliente." };
    }
    // Ricontrolliamo che l'orario sia ancora libero subito prima di scrivere.
    const busy = await busyForDay(client, start.toISODate());
    if (!isSlotBookable({ client, start: start.toISO(), durationMinutes: service.durationMinutes, busy })) {
      return { error: "Orario non più disponibile. Ricontrolla la disponibilità e proponi un'alternativa." };
    }
    const end = start.plus({ minutes: service.durationMinutes });
    const event = await createEvent(client, {
      start: start.toISO(),
      end: end.toISO(),
      summary: `${service.name} - ${input.customer_name}`,
      description: `Prenotato dal chatbot.\nCliente: ${input.customer_name}\nTelefono: ${input.customer_phone}\nNote: ${input.notes || "-"}`,
    });
    return { ok: true, service: service.name, start: start.toFormat("yyyy-LL-dd HH:mm"), end: end.toFormat("HH:mm"), eventId: event.id };
  }

  return { error: `Strumento sconosciuto: ${name}` };
}
