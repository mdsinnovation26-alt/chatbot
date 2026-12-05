// Elenco dei clienti attivi. La chiave è il valore di data-client nello script del widget.
import demo from "./demo.mjs";

export const clients = {
  demo,
};

export function getClient(id) {
  return Object.hasOwn(clients, id) ? clients[id] : null;
}
