// Injeta o script de página (necessário para sobrescrever APIs no escopo da página)
const s = document.createElement("script");
s.src = browser.runtime.getURL("injected.js");
(document.head || document.documentElement).appendChild(s);
s.remove();

// Repassa mensagens da página para o background
window.addEventListener("message", (e) => {
  if (e.source !== window) return;
  if (!e.data || e.data.source !== "monitor_rastreamento") return;
  browser.runtime.sendMessage(e.data);
});