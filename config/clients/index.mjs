// Elenco dei clienti attivi. La chiave è il valore di data-client nello script del widget.
import demo from "./demo.mjs";

export const clients = {
  demo,
};

export function getClient(id) {
  return Object.hasOwn(clients, id) ? clients[id] : null;
}

// WhatsApp: trova il cliente dal "Phone Number ID" del numero WhatsApp che ha ricevuto il messaggio
// (campo whatsappPhoneNumberId nella configurazione del cliente). Se nessuno corrisponde,
// usa il cliente indicato nella variabile WHATSAPP_CLIENT (di default "demo").
export function getClientForWhatsApp(phoneNumberId) {
  const match = Object.values(clients).find((c) => c.whatsappPhoneNumberId && c.whatsappPhoneNumberId === phoneNumberId);
  return match ?? getClient((process.env.WHATSAPP_CLIENT ?? "").trim() || "demo");
}
