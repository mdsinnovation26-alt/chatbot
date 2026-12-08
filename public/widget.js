/*
 * Widget chatbot prenotazioni - MDS Innovation
 * Uso:
 *   <script src="https://TUO-SITO.netlify.app/widget.js" data-client="demo" defer></script>
 * Attributi facoltativi:
 *   data-position="left" | "right"   (default left, per non coprire il pulsante WhatsApp)
 *   data-color="#1f6feb"             colore principale
 *   data-title="Prenota"             titolo della finestra
 *   data-welcome="Ciao!..."          primo messaggio del bot
 *   data-offset="20"                 distanza dal bordo in px
 */
(function () {
  var script = document.currentScript;
  if (!script || window.__mdsChatbotLoaded) return;
  window.__mdsChatbotLoaded = true;

  var base = new URL(script.src).origin;
  var clientId = script.dataset.client || "demo";
  var position = script.dataset.position === "right" ? "right" : "left";
  var color = script.dataset.color || "#1f6feb";
  var title = script.dataset.title || "Prenota un appuntamento";
  var welcome = script.dataset.welcome || "Ciao! Posso aiutarti a prenotare un appuntamento. Per quale servizio e quale giorno?";
  var offset = parseInt(script.dataset.offset || "20", 10);
  var storeKey = "mds-chat-" + clientId;
  // Il "Dettaglio tecnico" degli errori si vede solo sulla pagina di prova del chatbot, mai sui siti dei clienti.

  function init() {
  var history = [];
  try { history = JSON.parse(sessionStorage.getItem(storeKey) || "[]"); } catch (e) {}

  var host = document.createElement("div");
  host.style.cssText = "position:fixed;bottom:" + offset + "px;" + position + ":" + offset + "px;z-index:2147483000;";
  document.body.appendChild(host);
  var root = host.attachShadow({ mode: "open" });

  root.innerHTML =
    "<style>" +
    ":host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}" +
    ".btn{width:60px;height:60px;border-radius:50%;border:0;background:" + color + ";color:#fff;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}" +
    ".btn svg{width:28px;height:28px}" +
    ".panel{position:absolute;bottom:72px;" + position + ":0;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 110px);background:#fff;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden}" +
    ".panel.open{display:flex}" +
    ".head{background:" + color + ";color:#fff;padding:14px 16px;font-weight:600;display:flex;justify-content:space-between;align-items:center}" +
    ".head button{background:none;border:0;color:#fff;font-size:22px;cursor:pointer;line-height:1}" +
    ".msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#f6f7f9}" +
    ".m{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word}" +
    ".bot{background:#fff;color:#1b1f24;align-self:flex-start;border:1px solid #e3e6ea}" +
    ".me{background:" + color + ";color:#fff;align-self:flex-end}" +
    ".typing{opacity:.6;font-style:italic}" +
    "form{display:flex;border-top:1px solid #e3e6ea;padding:8px;gap:8px;background:#fff}" +
    "input{flex:1;border:1px solid #d0d5db;border-radius:20px;padding:10px 14px;font-size:14px;outline:none}" +
    "input:focus{border-color:" + color + "}" +
    "form button{border:0;background:" + color + ";color:#fff;border-radius:20px;padding:0 16px;cursor:pointer;font-size:14px}" +
    "form button:disabled{opacity:.5;cursor:default}" +
    ".foot{font-size:11px;color:#8a929c;text-align:center;padding:0 0 6px;background:#fff}" +
    "</style>" +
    '<div class="panel" role="dialog" aria-label="' + title + '">' +
    '<div class="head"><span></span><button type="button" aria-label="Chiudi">&times;</button></div>' +
    '<div class="msgs" aria-live="polite"></div>' +
    '<form><input type="text" placeholder="Scrivi un messaggio..." maxlength="1500" aria-label="Messaggio"><button type="submit">Invia</button></form>' +
    '<div class="foot">Assistente automatico. Non inserire dati sensibili.</div>' +
    "</div>" +
    '<button class="btn" type="button" aria-label="' + title + '">' +
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V9h14v11zM7 11h5v5H7z"/></svg>' +
    "</button>";

  var panel = root.querySelector(".panel");
  var msgs = root.querySelector(".msgs");
  var form = root.querySelector("form");
  var input = root.querySelector("input");
  var sendBtn = root.querySelector("form button");
  root.querySelector(".head span").textContent = title;

  function add(role, text, cls) {
    var div = document.createElement("div");
    div.className = "m " + (role === "user" ? "me" : "bot") + (cls ? " " + cls : "");
    div.textContent = text;
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
    return div;
  }

  function render() {
    msgs.innerHTML = "";
    add("assistant", welcome);
    history.forEach(function (m) { add(m.role, m.content); });
  }

  function save() {
    try { sessionStorage.setItem(storeKey, JSON.stringify(history.slice(-30))); } catch (e) {}
  }

  root.querySelector(".btn").addEventListener("click", function () {
    panel.classList.toggle("open");
    if (panel.classList.contains("open")) { render(); input.focus(); }
  });
  root.querySelector(".head button").addEventListener("click", function () {
    panel.classList.remove("open");
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || sendBtn.disabled) return;
    input.value = "";
    history.push({ role: "user", content: text });
    save();
    add("user", text);
    var typing = add("assistant", "Sto scrivendo...", "typing");
    sendBtn.disabled = true;

    fetch(base + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: clientId, messages: history }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        typing.remove();
        var reply = data.reply || ((data.error || "Errore imprevisto, riprova.") + (data.cause && location.origin === base ? "\n(Dettaglio tecnico: " + data.cause + ")" : ""));
        if (data.reply) { history.push({ role: "assistant", content: reply }); save(); if (data.cause && location.origin === base) reply += "\n(Dettaglio tecnico: " + data.cause + ")"; }
        else { history.pop(); save(); }
        add("assistant", reply);
      })
      .catch(function () {
        typing.remove();
        history.pop();
        save();
        add("assistant", "Connessione non riuscita, riprova tra poco.");
      })
      .finally(function () { sendBtn.disabled = false; input.focus(); });
  });
  }

  if (document.body) init();
  else document.addEventListener("DOMContentLoaded", init);
})();
