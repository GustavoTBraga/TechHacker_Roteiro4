(async function () {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  const report = await browser.runtime.sendMessage({
    type: "get_report",
    tabId: tab.id
  });

  if (!report) {
    document.getElementById("domain").textContent =
      "Sem dados — recarregue a página com a extensão ativa";
    return;
  }

  // Domínio principal
  document.getElementById("domain").textContent = report.firstPartyDomain || "—";

  // Domínios de terceira parte
  const thirdParties = [...new Set(
    (report.requests || [])
      .filter(r => r.thirdParty)
      .map(r => r.domain)
  )];
  document.getElementById("thirdPartyCount").textContent = thirdParties.length;
  renderList("thirdPartyList", thirdParties, d => {
    const types = [...new Set(
      report.requests.filter(r => r.domain === d).map(r => r.type)
    )];
    return `${escapeHtml(d)} <span class="tag">${escapeHtml(types.join(", "))}</span>`;
  });

  // Cookies
  const c = report.cookies || {};
  document.getElementById("cookieFirst").textContent = c.firstParty || 0;
  document.getElementById("cookieThird").textContent = c.thirdParty || 0;
  document.getElementById("cookieSession").textContent = c.session || 0;
  document.getElementById("cookiePersistent").textContent = c.persistent || 0;
  document.getElementById("superCount").textContent =
    (c.supercookies || []).length;

  // Web Storage
  renderList("storageList", report.storage || [], s =>
    `${s.api}: <strong>${escapeHtml(s.key)}</strong>` +
    ` <span class="tag">${s.size}B</span>` +
    ` <span class="tag">${escapeHtml(s.origin)}</span>`
  );

  // Fingerprinting
  const fpMethods = [...new Set((report.fingerprinting || []).map(f => f.method))];
  renderList("fpList", fpMethods, m => escapeHtml(m));

  // Hijacking
  renderList("hijackList", report.hijackFlags || [], h =>
    `${escapeHtml(h.kind)}: ${escapeHtml(h.from)} → ${escapeHtml(h.to)}`
  );

  // Privacy Score
  const score = computeScore(report, thirdParties.length, fpMethods.length);
  const grade = scoreToGrade(score);
  document.getElementById("score").textContent = score;
  const gradeEl = document.getElementById("grade");
  gradeEl.textContent = grade;
  gradeEl.className = "grade " + grade;
})();

function renderList(id, items, formatter) {
  const ul = document.getElementById(id);
  ul.innerHTML = "";
  if (!items.length) {
    ul.innerHTML = '<li class="empty">Nenhum detectado</li>';
    return;
  }
  for (const item of items) {
    const li = document.createElement("li");
    li.innerHTML = formatter(item);
    ul.appendChild(li);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function computeScore(report, thirdPartyCount, fpCount) {
  let score = 100;
  score -= Math.min(thirdPartyCount * 1, 25);
  score -= Math.min((report.cookies?.thirdParty || 0) * 2, 15);
  score -= Math.min((report.cookies?.persistent || 0) * 1, 10);
  score -= fpCount * 5;
  score -= (report.cookies?.supercookies?.length || 0) ? 10 : 0;
  score -= (report.hijackFlags?.length || 0) ? 15 : 0;
  return Math.max(0, Math.round(score));
}

function scoreToGrade(s) {
  if (s >= 85) return "A";
  if (s >= 70) return "B";
  if (s >= 50) return "C";
  return "D";
}