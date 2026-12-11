// Configurazione di un cliente. Copia questo file per ogni nuovo cliente
// (es. config/clients/parrucchiere-rossi.mjs) e registralo in config/clients/index.mjs.
export default {
  // Nome dell'attività, usato dal chatbot quando si presenta.
  businessName: "MDS Innovation (demo)",

  // ID del Google Calendar dove scrivere gli appuntamenti.
  // Lo trovi in Google Calendar > Impostazioni del calendario > "Integra calendario" > "ID calendario".
  // Se lasci vuoto, viene usata la variabile d'ambiente GOOGLE_CALENDAR_ID.
  calendarId: "",

  timezone: "Europe/Rome",

  // Servizi prenotabili e durata in minuti.
  services: [
    { id: "consulenza", name: "Consulenza gratuita", durationMinutes: 30 },
    { id: "sito-web", name: "Preventivo sito web", durationMinutes: 45 },
    { id: "chatbot", name: "Demo chatbot per la tua attività", durationMinutes: 30 },
  ],

  // Orari di apertura: 1 = lunedì ... 7 = domenica. Più fasce al giorno sono permesse.
  openingHours: {
    1: [["09:00", "13:00"], ["14:30", "18:30"]],
    2: [["09:00", "13:00"], ["14:30", "18:30"]],
    3: [["09:00", "13:00"], ["14:30", "18:30"]],
    4: [["09:00", "13:00"], ["14:30", "18:30"]],
    5: [["09:00", "13:00"], ["14:30", "17:00"]],
    6: [],
    7: [],
  },

  // Giorni di chiusura straordinaria (ferie, festivi) in formato AAAA-MM-GG.
  closedDates: ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01", "2027-01-06"],

  slotStepMinutes: 15,        // ogni quanti minuti proporre un orario di inizio
  minNoticeMinutes: 120,      // preavviso minimo per prenotare
  maxDaysAhead: 60,           // fino a quanti giorni avanti si può prenotare

  // Tono e informazioni extra per il chatbot (indirizzo, telefono, regole...).
  tone: "cordiale, professionale e conciso; dai del tu solo se il cliente lo fa per primo",
  extraInfo: `Sede: Italia. Gli appuntamenti si svolgono in videochiamata; il link arriva via email o WhatsApp.
Per urgenze il cliente può scrivere su WhatsApp (dal sito, pulsante verde).`,

  // Domini autorizzati a usare il widget (lascia [] per permettere tutti durante i test).
  allowedOrigins: [],

  // WhatsApp: "Phone Number ID" del numero WhatsApp di questo cliente (Meta > WhatsApp > API Setup).
  // Serve solo quando hai più clienti, ognuno col suo numero. Con un solo cliente puoi lasciarlo vuoto.
  whatsappPhoneNumberId: "",

};
