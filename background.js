const tabData = {};

// ---------- Domínio registrável (heurística simples) ----------
function getRegistrableDomain(hostname) {
  if (!hostname) return "";
  const parts = hostname.split(".");
  if (parts.length <= 2) return hostname;
  return parts.slice(-2).join(".");
}

function sameRegistrableDomain(a, b) {
  return getRegistrableDomain(a) === getRegistrableDomain(b);
}

// ---------- Helpers de estado ----------
function flagHijack(tabId, info) {
  const tab = tabData[tabId];
  if (!tab) return;
  tab.hijackFlags.push(info);
}

function ensureTabState(tabId, url) {
  tabData[tabId] = {
    firstPartyDomain: url ? new URL(url).hostname : "",
    requests: [],
    hijackFlags: [],
    storage: [],
    fingerprinting: [],
    etags: []
  };
}

// ---------- Reset a cada navegação principal ----------
browser.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId === 0) {
    ensureTabState(details.tabId, details.url);
  }
});

// ---------- Captura de requisições ----------
browser.webRequest.onCompleted.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const tab = tabData[details.tabId];
    if (!tab) return;

    const reqDomain = new URL(details.url).hostname;
    tab.requests.push({
      url: details.url,
      domain: reqDomain,
      type: details.type,
      thirdParty: !sameRegistrableDomain(reqDomain, tab.firstPartyDomain),
      statusCode: details.statusCode
    });
  },
  { urls: ["<all_urls>"] }
);

// ---------- Redirecionamento cross-domain ----------
browser.webRequest.onBeforeRedirect.addListener((details) => {
  if (details.tabId < 0) return;
  const from = new URL(details.url).hostname;
  const to = new URL(details.redirectUrl).hostname;
  if (details.type === "main_frame" && !sameRegistrableDomain(from, to)) {
    flagHijack(details.tabId, { kind: "cross_domain_redirect", from, to });
  }
}, { urls: ["<all_urls>"] });

// ---------- ETags (possíveis supercookies) ----------
browser.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const tab = tabData[details.tabId];
    if (!tab) return;

    const etag = details.responseHeaders?.find(
      h => h.name.toLowerCase() === "etag"
    );
    if (etag) {
      tab.etags.push({
        domain: new URL(details.url).hostname,
        value: etag.value
      });
    }
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

// ---------- Limpeza ----------
browser.tabs.onRemoved.addListener((tabId) => {
  delete tabData[tabId];
});

// ---------- Cookies da aba (1ª vs 3ª parte, sessão vs persistente) ----------
async function analyzeCookies(tabId) {
  const tab = tabData[tabId];
  if (!tab) return null;

  const host = tab.firstPartyDomain;
  const result = {
    firstParty: 0,
    thirdParty: 0,
    session: 0,
    persistent: 0,
    byDomain: {},
    supercookies: []
  };

  const domains = new Set([host, ...tab.requests.map(r => r.domain)]);

  for (const domain of domains) {
    let cookies = [];
    try {
      cookies = await browser.cookies.getAll({ domain });
    } catch (e) {
      continue;
    }

    for (const c of cookies) {
      const cookieDomain = c.domain.replace(/^\./, "");
      const isFirstParty = sameRegistrableDomain(cookieDomain, host);

      isFirstParty ? result.firstParty++ : result.thirdParty++;
      c.session ? result.session++ : result.persistent++;

      result.byDomain[cookieDomain] = (result.byDomain[cookieDomain] || 0) + 1;
    }
  }

  // Heurística de supercookie via ETag: mesmo valor reaparecendo
  const counts = {};
  for (const e of tab.etags) {
    const key = e.domain + "|" + e.value;
    counts[key] = (counts[key] || 0) + 1;
  }
  result.supercookies = Object.entries(counts)
    .filter(([_, n]) => n > 1)
    .map(([key, n]) => {
      const [domain, value] = key.split("|");
      return { domain, value, hits: n };
    });

  return result;
}

// ---------- Mensagens (content script e popup) ----------
browser.runtime.onMessage.addListener(async (msg, sender) => {
  // Mensagens vindas do content script
  if (msg.source === "monitor_rastreamento") {
    const tabId = sender.tab?.id;
    if (tabId == null || !tabData[tabId]) return;

    if (msg.kind === "storage_write" || msg.kind === "idb_open") {
      tabData[tabId].storage.push(msg);
    } else if (msg.kind === "fingerprint") {
      tabData[tabId].fingerprinting.push(msg);
    }
    return;
  }

  // Pedido do popup
  if (msg.type === "get_report") {
    const cookies = await analyzeCookies(msg.tabId);
    return { ...(tabData[msg.tabId] || {}), cookies };
  }
});