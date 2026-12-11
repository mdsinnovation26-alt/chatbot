# Chatbot prenotazioni su WhatsApp: guida passo passo

Con questa guida il chatbot risponde anche su **WhatsApp**: il cliente scrive al numero WhatsApp, il bot controlla il calendario e prende l'appuntamento, proprio come nella bolla del sito.

Per **provarlo gratis** usiamo il **numero di prova** che Meta regala a chi crea un'app WhatsApp:

- non serve un numero di telefono nuovo né la verifica dell'azienda;
- i messaggi dal numero di prova sono **gratuiti**;
- può scrivere e ricevere risposte solo da **massimo 5 numeri** che autorizzi tu (il tuo, quello di un collega...).

L'unico costo resta quello di Claude (pochi centesimi a conversazione, lo stesso credito che usi già per il sito). Netlify resta gratuito.

Il server è lo stesso progetto Netlify che hai già (`https://chatbotmds.netlify.app`): non devi installare niente.

```
Telefono del cliente        Meta (WhatsApp)          Netlify (questo progetto)
┌──────────────┐ messaggio ┌──────────────┐ webhook ┌──────────────────────────────┐
│   WhatsApp   │ ────────▶ │  Cloud API   │ ──────▶ │ /api/whatsapp  (dice "ok")   │
│              │ ◀──────── │              │ ◀────── │ /api/whatsapp-worker         │
└──────────────┘  risposta └──────────────┘ risposta│  (Claude + Google Calendar)  │
                                                    └──────────────────────────────┘
```

Tempo necessario: circa 30-40 minuti la prima volta.

---

## Passo 1 - Creare l'app su Meta

1. Vai su <https://developers.facebook.com> ed entra con il tuo account Facebook. Se è la prima volta, clicca **Inizia / Get started** e registrati come sviluppatore (chiede di confermare email o telefono).
2. In alto clicca **Le mie app / My Apps** > **Crea app / Create app**.
3. Dai un nome all'app (es. `Chatbot prenotazioni`) e la tua email. Avanti.
4. Come caso d'uso scegli **Connect with customers through WhatsApp** (in italiano "Connettiti con i clienti tramite WhatsApp"). Avanti.
5. Quando lo chiede, collega un **portfolio aziendale** (Business portfolio). Se non ne hai uno, crealo lì al volo con il nome della tua attività: per la prova **non serve verificarlo**.
6. Clicca **Crea app**. Meta crea in automatico un **numero WhatsApp di prova** (un numero americano tipo +1 555...).

## Passo 2 - Autorizzare il tuo numero e mandare il primo messaggio

1. Nel menu a sinistra apri **WhatsApp > API Setup** (o **Use cases > Customize > API Setup**).
2. Clicca **Generate access token / Genera token** e accetta. Compare un token lunghissimo: **copialo** in un posto sicuro (Note del telefono va bene per la prova). Questo è il **token temporaneo** e dura **24 ore** (al passo 6 vediamo come farne uno che non scade).
3. Nel campo **To / A** clicca **Manage phone number list / Gestisci elenco** > **Aggiungi numero**, inserisci il **tuo** numero WhatsApp con il prefisso (es. `+39 333 1234567`) e inserisci il codice che ti arriva su WhatsApp.
4. Sempre in questa pagina copia il **Phone number ID** (un numero di 15-16 cifre sotto il numero di prova). Non serve inserirlo su Netlify, ma tienilo: serve se un giorno avrai più clienti con numeri diversi.
5. Clicca **Send message / Invia messaggio**: sul tuo WhatsApp arriva un "Hello World" dal numero di prova. Da lì hai la chat con il numero di prova già pronta. Puoi salvarlo in rubrica come "Chatbot prova".

## Passo 3 - Copiare l'App Secret

È una password che serve al nostro server per essere sicuro che i messaggi arrivino davvero da Meta.

1. Nel menu a sinistra apri **Impostazioni app / App settings > Di base / Basic**.
2. Accanto a **Chiave segreta / App secret** clicca **Mostra / Show** (ti chiede la password di Facebook) e copiala.

## Passo 4 - Aggiungere le variabili su Netlify

1. Vai su <https://app.netlify.com>, apri il progetto del chatbot (`chatbotmds`) > **Project configuration > Environment variables** > **Add a variable**.
2. Aggiungi queste tre variabili:

| Nome | Valore |
|---|---|
| `WHATSAPP_TOKEN` | il token del passo 2 |
| `WHATSAPP_APP_SECRET` | l'App secret del passo 3 |
| `WHATSAPP_VERIFY_TOKEN` | una parola segreta inventata da te, senza spazi (es. `prenota-2026-xyz`) |

3. **Deploys > Trigger deploy > Deploy project** e aspetta che finisca (1-2 minuti).
4. Controllo: apri `https://chatbotmds.netlify.app/api/health`. Nella sezione `whatsapp` devi vedere `true` per le tre variabili e `test_token: "OK, Meta accetta il token"`.

## Passo 5 - Collegare il webhook (l'indirizzo a cui Meta manda i messaggi)

1. Torna su Meta, menu **WhatsApp > Configuration / Configurazione**.
2. Nella sezione **Webhook** clicca **Modifica / Edit** e compila:
   - **Callback URL**: `https://chatbotmds.netlify.app/api/whatsapp`
   - **Verify token**: la stessa parola segreta che hai messo in `WHATSAPP_VERIFY_TOKEN`
3. Clicca **Verifica e salva / Verify and save**. Se dà errore, vedi "Se qualcosa non va" più sotto.
4. Subito sotto, in **Campi webhook / Webhook fields**, clicca **Gestisci / Manage** e attiva (**Subscribe**) il campo **messages**. Questo passaggio si dimentica facilmente: senza, Meta non manda i messaggi.

## Passo 6 - Provare!

Dal tuo WhatsApp scrivi al numero di prova, ad esempio:

> Ciao, vorrei una consulenza giovedì pomeriggio

Dopo qualche secondo vedi le spunte blu, "sta scrivendo..." e poi la risposta. Il bot ti propone gli orari, ti chiede il nome (il numero di telefono lo conosce già, perché gli stai scrivendo da WhatsApp), fa il riepilogo e dopo il tuo "sì" crea l'appuntamento sul Google Calendar, come dal sito.

Il bot si ricorda la conversazione: se non scrivi per 6 ore, la volta dopo riparte da zero.

Puoi far provare fino a 4 altre persone aggiungendo i loro numeri come al passo 2.3.

---

## Passo 7 (facoltativo) - Un token che non scade

Il token del passo 2 dura 24 ore: dopo, il bot smette di rispondere e in `/api/health` vedi "token scaduto". Per la prova puoi semplicemente generarne uno nuovo e aggiornare `WHATSAPP_TOKEN` su Netlify (e rifare il deploy). Se vuoi tenerlo acceso più giorni, crea un token permanente:

1. Vai su <https://business.facebook.com/settings> (Impostazioni del portfolio aziendale).
2. **Utenti > Utenti di sistema / System users > Aggiungi**: nome `chatbot`, ruolo **Amministratore**.
3. Selezionalo > **Assegna risorse / Assign assets**:
   - **App**: la tua app, con **controllo completo**;
   - **Account WhatsApp**: l'account di prova, con **controllo completo**.
4. **Genera token / Generate token**: scegli l'app, scadenza **Mai / Never**, e spunta i permessi `whatsapp_business_messaging` e `whatsapp_business_management`.
5. Copia il token, mettilo in `WHATSAPP_TOKEN` su Netlify al posto di quello vecchio e rifai il deploy.

---

## Se qualcosa non va

Prima di tutto apri `https://chatbotmds.netlify.app/api/health` e guarda la sezione `whatsapp`. Poi:

| Problema | Causa probabile e soluzione |
|---|---|
| "Verifica e salva" dà errore | `WHATSAPP_VERIFY_TOKEN` diverso da quello scritto su Meta, oppure non hai rifatto il deploy dopo averlo aggiunto. |
| Scrivo ma non succede niente (niente spunte blu) | Non hai attivato il campo **messages** (passo 5.4), oppure manca `WHATSAPP_APP_SECRET`. |
| Spunte blu ma nessuna risposta | Token scaduto (passo 7), oppure il tuo numero non è nell'elenco dei destinatari (passo 2.3). Il dettaglio è nei log. |
| Risponde "in questo momento non riesco a rispondere" | Problema con Claude (credito o chiave Anthropic): vedi `/api/health` e i log. |

I log completi sono su Netlify > il progetto > **Logs > Functions**: guarda `whatsapp` e soprattutto `whatsapp-worker`. Gli errori sono scritti in italiano con la soluzione.

---

## Passare a un numero vero (quando la prova ti convince)

Non serve cambiare il codice. Su Meta:

1. **WhatsApp > API Setup > Aggiungi numero di telefono**: serve un numero **non** usato nell'app WhatsApp normale o WhatsApp Business (oppure va prima cancellato da lì). Meta lo verifica con un SMS o una chiamata.
2. Verifica l'azienda nel portfolio aziendale (documenti dell'attività) per togliere i limiti di prova.
3. Aggiungi un metodo di pagamento nel portfolio. Le risposte ai messaggi dei clienti (entro 24 ore dal loro ultimo messaggio) sono gratuite; si pagano solo i messaggi che l'azienda manda per prima (es. promemoria), con modelli approvati da Meta.
4. Usa il token permanente del passo 7.

Se avrai più clienti, ognuno col suo numero WhatsApp, metti il suo **Phone number ID** nel campo `whatsappPhoneNumberId` del suo file in `config/clients/`. Con un solo cliente viene usato `demo` (o quello indicato nella variabile `WHATSAPP_CLIENT`).

## Limiti di questa versione

- Legge solo **messaggi scritti**: a vocali, foto e documenti risponde chiedendo di scrivere.
- Se il cliente manda due messaggi di fila molto velocemente, il bot può rispondere a entrambi separatamente.
- Nessun messaggio parte per primo dal bot (promemoria, conferme il giorno prima): si possono aggiungere più avanti con i modelli approvati da Meta.
- Le conversazioni restano salvate su Netlify Blobs (memoria del progetto Netlify) con il numero del cliente: ricordalo nell'informativa privacy, insieme a Meta, Anthropic e Google come fornitori.
