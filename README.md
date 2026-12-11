# Chatbot prenotazioni (MDS Innovation)

Un chatbot da mettere sul sito di una piccola attività (parrucchiere, studio, centro estetico...) che parla con i clienti, controlla gli orari liberi sul **Google Calendar** dell'attività e **prende l'appuntamento** scrivendolo direttamente nel calendario.

Questa è la versione di **prova**: funziona da sola su Netlify e si aggiunge a qualunque sito con una riga di codice.

**Novità: funziona anche su WhatsApp.** La guida per provarlo gratis con il numero di prova di Meta è in [WHATSAPP.md](WHATSAPP.md).

---

## Come funziona (in breve)

```
Sito del cliente                 Netlify (questo progetto)                Servizi esterni
┌──────────────┐  messaggio   ┌──────────────────────────┐   domanda    ┌──────────────┐
│  widget.js   │ ───────────▶ │  /api/chat               │ ───────────▶ │  Claude (AI) │
│ (bolla chat) │ ◀─────────── │  netlify/functions/chat  │ ◀─────────── └──────────────┘
└──────────────┘   risposta   │                          │  orari liberi ┌──────────────┐
                              │  strumenti:              │ ◀───────────▶ │Google Calendar│
                              │  - check_availability    │  crea evento  └──────────────┘
                              │  - create_appointment    │
                              └──────────────────────────┘
```

1. Il visitatore scrive nella bolla della chat (il **widget**, `public/widget.js`).
2. Il widget manda la conversazione alla **funzione** `/api/chat` su Netlify.
3. La funzione chiede a **Claude** (l'intelligenza artificiale di Anthropic) cosa rispondere. Claude conosce i servizi, gli orari e il tono dell'attività grazie al **file di configurazione** del cliente.
4. Quando serve, Claude usa due "strumenti" che abbiamo scritto noi:
   - `check_availability`: legge il calendario e calcola gli orari liberi;
   - `create_appointment`: dopo la conferma del cliente, crea l'evento nel calendario (ricontrollando prima che l'orario sia ancora libero).
5. La risposta torna al widget e viene mostrata al visitatore.

Le chiavi segrete (Anthropic e Google) stanno **solo** nelle variabili d'ambiente di Netlify, mai nel codice o nel browser.

### File principali

| File | A cosa serve |
|---|---|
| `public/widget.js` | La bolla della chat da incorporare nei siti |
| `public/index.html` | Pagina di prova |
| `netlify/functions/chat.mjs` | Riceve i messaggi della chat del sito |
| `lib/agent.mjs` | Il "cervello" comune a sito e WhatsApp: parla con Claude ed esegue gli strumenti |
| `netlify/functions/whatsapp.mjs` | Webhook di WhatsApp: riceve i messaggi da Meta e risponde subito "ok" |
| `netlify/functions/whatsapp-worker.mjs` | Funzione in background che fa rispondere Claude su WhatsApp |
| `lib/whatsapp.mjs`, `lib/whatsapp-bot.mjs`, `lib/conversations.mjs` | Invio dei messaggi WhatsApp e memoria delle conversazioni |
| `lib/tools.mjs` | I due strumenti (disponibilità e prenotazione) |
| `lib/slots.mjs` | Calcolo degli orari liberi in base agli orari di apertura |
| `lib/calendar.mjs` | Collegamento a Google Calendar (o calendario finto per i test) |
| `lib/prompt.mjs` | Le istruzioni date a Claude |
| `config/clients/demo.mjs` | Configurazione di un cliente: servizi, durate, orari, tono |
| `config/clients/index.mjs` | Elenco dei clienti attivi |

---

## Piano passo per passo

Puoi fermarti dopo il passo 3: il chatbot funziona già con un **calendario finto** (gli appuntamenti restano in memoria e si perdono al riavvio). I passi 4 e 5 lo collegano a un vero Google Calendar.

### Passo 1 - Chiave API di Claude (Anthropic)

1. Vai su <https://platform.claude.com> e crea un account (è diverso dall'account di claude.ai).
2. In **Billing** aggiungi un metodo di pagamento e qualche euro di credito (5-10 € bastano per i test).
3. In **API Keys** clicca **Create Key**, dagli un nome (es. `chatbot-test`) e copia la chiave che inizia con `sk-ant-`. Tienila da parte: si vede una volta sola.

> Costi: il modello usato di default è `claude-opus-5-5`. Una conversazione di prenotazione costa in genere pochi centesimi. Per spendere meno puoi impostare la variabile `CLAUDE_MODEL=claude-haiku-5-5` (molto più economico, un po' meno bravo con le richieste complicate).

### Passo 2 - Pubblicare il progetto su Netlify

1. Vai su <https://app.netlify.com> > **Add new project** > **Import an existing project** > **GitHub**.
2. Scegli il repository `chatbot`. Lascia vuoti "Build command" e metti `public` come "Publish directory" (dovrebbe leggerlo da solo da `netlify.toml`).
3. Prima di pubblicare (o dopo, da **Project configuration > Environment variables**) aggiungi la variabile:
   - `ANTHROPIC_API_KEY` = la chiave del passo 1
4. Clicca **Deploy**. Alla fine Netlify ti dà un indirizzo tipo `https://nome-a-caso.netlify.app`.

Questo è un progetto Netlify **separato** dal sito mds-innovation.it: il sito del tuo collega non viene toccato.

### Passo 3 - Provare il chatbot

Apri l'indirizzo Netlify del passo 2: vedrai la pagina di prova con la bolla blu in basso a sinistra (il cerchio verde a destra simula il pulsante WhatsApp). Prova ad esempio:

> "Ciao, vorrei una consulenza giovedì pomeriggio"

Il bot ti proporrà degli orari, ti chiederà nome e telefono, farà un riepilogo e, dopo il tuo "sì", confermerà la prenotazione. Finché non fai i passi 4-5 il calendario è finto.

Se qualcosa non va:
- apri `https://TUO-INDIRIZZO.netlify.app/api/health`: dice se le chiavi sono impostate bene e se il calendario risponde (non mostra mai i segreti);
- sulla pagina di prova, sotto i messaggi di errore compare un "Dettaglio tecnico";
- Netlify > il progetto > **Logs > Functions > chat** mostra gli errori completi.

### Passo 4 - Collegare Google Calendar (account di servizio)

Un "account di servizio" è un utente Google tecnico che il chatbot usa per leggere e scrivere sul calendario, senza usare la tua password.

1. Vai su <https://console.cloud.google.com> e in alto clicca il selettore di progetto > **Nuovo progetto** (es. `chatbot-prenotazioni`). Selezionalo.
2. Menu **API e servizi > Libreria**, cerca **Google Calendar API** e clicca **Abilita**.
3. Menu **IAM e amministrazione > Account di servizio > Crea account di servizio**. Nome: `chatbot`. Clicca **Crea e continua**, poi **Fine** (non servono ruoli).
4. Apri l'account appena creato > scheda **Chiavi** > **Aggiungi chiave > Crea nuova chiave > JSON**. Si scarica un file `.json`. **Non caricarlo mai su GitHub** e non mandarlo per email.
5. Apri il file con un editor di testo: ti servono due valori:
   - `client_email` (tipo `chatbot@chatbot-prenotazioni.iam.gserviceaccount.com`)
   - `private_key` (il testo lungo che inizia con `-----BEGIN PRIVATE KEY-----`)

> Se Google ti blocca la creazione della chiave con un messaggio su "iam.disableServiceAccountKeyCreation", il tuo account fa parte di un'organizzazione con questa regola attiva: va disattivata da un amministratore in **IAM > Criteri dell'organizzazione**, oppure usa un account Google personale per i test.

### Passo 5 - Calendario di prova e condivisione

1. Apri <https://calendar.google.com>, a sinistra accanto ad **Altri calendari** clicca **+ > Crea nuovo calendario**, chiamalo `Prenotazioni test`.
2. Apri le **Impostazioni** di quel calendario:
   - in **Condividi con persone e gruppi specifici** clicca **Aggiungi persone**, incolla il `client_email` del passo 4 e scegli **Apportare modifiche agli eventi**;
   - in **Integra calendario** copia l'**ID calendario** (tipo `abc123...@group.calendar.google.com`).
3. Su Netlify, in **Environment variables**, aggiungi:
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL` = il `client_email`
   - `GOOGLE_PRIVATE_KEY` = il valore di `private_key` copiato dal file JSON senza le virgolette iniziali e finali (i `\n` al suo interno vanno lasciati così)
   - `GOOGLE_CALENDAR_ID` = l'ID calendario
4. **Deploys > Trigger deploy > Deploy project** per applicare le variabili.
5. Riprova la chat: gli appuntamenti compaiono nel calendario `Prenotazioni test`. Prova anche a creare a mano un evento nel calendario e verifica che il bot non proponga più quell'orario.

### Passo 6 - Mettere il chatbot su un sito

Basta aggiungere questa riga prima di `</body>` nel sito (sostituisci l'indirizzo con quello del passo 2):

```html
<script src="https://nome-a-caso.netlify.app/widget.js" data-client="demo" defer></script>
```

Opzioni facoltative da aggiungere allo stesso tag:

| Attributo | Esempio | Effetto |
|---|---|---|
| `data-position` | `left` (default) / `right` | Lato dello schermo. Default a sinistra per non coprire il pulsante WhatsApp a destra |
| `data-color` | `#c2185b` | Colore della bolla e dei messaggi |
| `data-title` | `Prenota da Rossi` | Titolo della finestra |
| `data-welcome` | `Ciao! Vuoi prenotare un taglio?` | Primo messaggio del bot |
| `data-offset` | `90` | Distanza dal bordo in pixel (utile se c'è già un altro pulsante) |

Per il sito di MDS Innovation puoi passare questa riga al tuo collega quando il nuovo sito è pronto.

---

## Aggiungere un nuovo cliente

1. Copia `config/clients/demo.mjs` in `config/clients/nome-cliente.mjs` e modifica servizi, durate, orari, giorni di chiusura, tono e informazioni.
2. Metti nel campo `calendarId` l'ID del calendario del cliente e chiedi al cliente di **condividere quel calendario** con l'email dell'account di servizio (come al passo 5), con il permesso "Apportare modifiche agli eventi".
3. In `allowedOrigins` metti il dominio del sito del cliente (es. `["https://www.parrucchiererossi.it"]`) così nessun altro sito può usare il suo chatbot.
4. Registra il file in `config/clients/index.mjs`:
   ```js
   import rossi from "./nome-cliente.mjs";
   export const clients = { demo, rossi };
   ```
5. Sul sito del cliente usa `data-client="rossi"`.

Un solo progetto Netlify può quindi servire più clienti.

---

## Lavorare in locale (facoltativo)

Serve [Node.js](https://nodejs.org) 20 o superiore.

```bash
npm install
npm install -g netlify-cli
cp .env.example .env      # poi apri .env e incolla la chiave Anthropic (e quelle Google se le hai)
netlify dev               # apre http://localhost:8888 con la pagina di prova
npm test                  # controlli automatici sul calcolo degli orari e sulla funzione
```

---

## Limiti di questa versione di prova

- **Niente promemoria/SMS**: l'evento viene creato nel calendario, ma il cliente finale non riceve conferme automatiche. Si può aggiungere (email, modelli WhatsApp).
- **Niente cancellazioni o spostamenti** dalla chat: per ora si fanno a mano dal calendario.
- **Calendario finto** senza credenziali Google: si azzera a ogni riavvio della funzione.
- **Protezione dagli abusi** di base (lunghezza messaggi, domini autorizzati). Prima di metterlo su molti siti conviene aggiungere un limite di richieste per visitatore.
- **Privacy**: il bot raccoglie nome e telefono. Sui siti dei clienti va aggiornata l'informativa privacy (dati trattati da Anthropic e Google come fornitori).
