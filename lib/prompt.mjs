import { DateTime } from "luxon";

const WEEKDAYS = ["", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];

const CHANNELS = {
  web: {
    where: "tramite la chat del sito",
    format: "${ch.format}",
    contact: "Chiedi nome e numero di telefono.",
    elsewhere: "${ch.elsewhere}",
  },
  whatsapp: {
    where: "su WhatsApp",
    format:
      "con messaggi brevi da WhatsApp: niente titoli né tabelle, niente link in formato Markdown. Per il grassetto usa *un solo asterisco* (formato WhatsApp), mai **due**. Al massimo un elenco corto di orari.",
    contact:
      "Il numero di telefono del cliente è già noto (è quello da cui scrive su WhatsApp, lo trovi nella nota con la data): non chiederlo. Chiedi solo il nome, oppure conferma quello del profilo WhatsApp se sembra un nome vero.",
    elsewhere: "suggerisci di chiederlo durante l'appuntamento",
  },
};

export function systemPrompt(client, channel = "web") {
  const ch = CHANNELS[channel] ?? CHANNELS.web;
  const services = client.services
    .map((s) => `- ${s.name} (id: ${s.id}, durata ${s.durationMinutes} min)`)
    .join("\n");
  const hours = [1, 2, 3, 4, 5, 6, 7]
    .map((d) => {
      const r = client.openingHours[d] ?? [];
      return `- ${WEEKDAYS[d]}: ${r.length ? r.map(([a, b]) => `${a}-${b}`).join(", ") : "chiuso"}`;
    })
    .join("\n");

  return `Sei l'assistente virtuale di "${client.businessName}" e aiuti i clienti a prenotare appuntamenti ${ch.where}.

Tono: ${client.tone}. Rispondi nella lingua del cliente (di default italiano), ${ch.format}

Servizi prenotabili:
${services}

Orari di apertura:
${hours}

Informazioni utili:
${client.extraInfo}

Come prenotare:
1. Capisci quale servizio vuole il cliente e per quale giorno (interpreta "domani", "giovedì prossimo" ecc. rispetto alla data di oggi).
2. Usa check_availability e proponi al massimo 3-4 orari liberi. Non proporre mai orari senza averli verificati.
3. ${ch.contact}
4. Riepiloga servizio, giorno e ora e chiedi conferma esplicita.
5. Solo dopo il "sì" del cliente usa create_appointment, poi conferma la prenotazione.

Se il cliente chiede cose che non sai (prezzi, dettagli tecnici), dillo con onestà e ${ch.elsewhere}. Non inventare informazioni. Non parlare di argomenti estranei all'attività.`;
}

// Data e ora attuali, aggiunte a ogni richiesta (separate dal prompt fisso).
// Se il cliente è già noto (WhatsApp), aggiunge il suo numero e il nome del profilo.
export function nowNote(client, customer) {
  const now = DateTime.now().setZone(client.timezone).setLocale("it");
  let note = `Adesso è ${now.toFormat("cccc d LLLL yyyy, HH:mm")} (fuso ${client.timezone}).`;
  if (customer?.phone) {
    note += ` Il cliente scrive dal numero WhatsApp +${customer.phone}: usalo come customer_phone.`;
    if (customer.name) note += ` Nome del profilo WhatsApp: "${customer.name}" (potrebbe essere un soprannome).`;
  }
  return note;
}
