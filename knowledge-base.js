(() => {
  const escapeHtml = value => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const formatAnswer = value => escapeHtml(value)
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1) / ($2)")
    .replace(/\\text\{([^{}]+)\}/g, "$1")
    .replace(/\\times/g, "×")
    .replace(/\\eta/g, "η")
    .replace(/\$/g, "")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^\s*\*\s+/gm, "• ");

  const endpoint = "https://xty-welding-rag.xiaoty89757.workers.dev";
  const accessForm = document.querySelector("#kb-access-form");
  const accessStatus = document.querySelector("#kb-access-status");
  const passwordInput = document.querySelector("#kb-password");
  const locked = document.querySelector("#kb-locked");
  const unlocked = document.querySelector("#kb-unlocked");
  const form = document.querySelector("#kb-form");
  const input = document.querySelector("#kb-query");
  const result = document.querySelector("#kb-result");
  const submit = form.querySelector("button[type=submit]");
  const initialResult = result.innerHTML;
  const isZh = () => document.documentElement.lang.startsWith("zh");
  const t = (en, zh) => isZh() ? zh : en;
  let session;

  const request = (path, headers, body) => fetch(`${endpoint}/${path}`, {
    method: "POST", headers, body, cache: "no-store", redirect: "error"
  });

  const lock = () => {
    session = undefined;
    unlocked.hidden = true;
    locked.hidden = false;
    form.reset();
    accessForm.reset();
    submit.disabled = false;
    accessStatus.textContent = "";
    result.innerHTML = initialResult;
    passwordInput.focus();
  };

  accessForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = accessForm.querySelector("button");
    button.disabled = true;
    accessStatus.textContent = t("Checking access…", "正在验证…");
    const headers = { Authorization: `Bearer ${passwordInput.value}` };
    passwordInput.value = "";
    try {
      const response = await request("access", headers);
      if (response.status === 401) {
        accessStatus.textContent = t("Incorrect password.", "密码错误。");
      } else if (response.status === 429) {
        accessStatus.textContent = t("Too many attempts. Try again in a minute.", "尝试次数过多，请一分钟后再试。");
      } else if (response.ok && (await response.json()).ok === true) {
        session = headers;
        accessStatus.textContent = "";
        locked.hidden = true;
        unlocked.hidden = false;
        input.focus();
      } else {
        throw new Error("Access unavailable");
      }
    } catch {
      accessStatus.textContent = t("Access is temporarily unavailable.", "暂时无法验证访问权限。");
    } finally {
      button.disabled = false;
    }
  });

  const status = message => {
    result.innerHTML = '<div class="kb-empty"><h2></h2></div>';
    result.querySelector("h2").textContent = message;
  };

  const renderAnswer = data => {
    const [match, ...related] = data.matches || [];
    if (!data.covered || !match) {
      status(t("The knowledge base did not find enough evidence.", "知识库未找到足够相关的证据。"));
      return;
    }
    const language = isZh() ? "zh" : "en";
    const links = data.matches.map((item, index) => {
      const url = new URL(item.source.url, location.href);
      if (url.protocol !== "https:" && !(url.protocol === "http:" && url.origin === location.origin)) return "";
      return `<a href="${escapeHtml(url.href)}">[${index + 1}] ${escapeHtml(item.title[language])} <span>${Number(item.score)}</span></a>`;
    }).join("");
    result.innerHTML = `<article class="kb-answer">
      <div class="kb-answer-label">${t("RAG answer · grounded only in retrieved evidence", "RAG 生成回答 · 仅依据检索证据")}</div>
      <h2>${t("Knowledge-base answer", "基于知识库的回答")}</h2>
      <p class="kb-answer-main">${formatAnswer(data.answer)}</p>
      <p class="kb-scope"><strong>${t("Scope: ", "适用边界：")}</strong>${escapeHtml(match.scope[language])}</p>
      <div class="kb-sources"><strong>${t("Retrieved evidence", "检索证据")}</strong>${links}</div>
      ${related.length ? `<div class="kb-related"><strong>${t("Top knowledge chunk", "最相关知识块")}</strong><span>${escapeHtml(match.text[language])}</span></div>` : ""}
    </article>`;
  };

  const render = async query => {
    const current = session;
    if (!current || submit.disabled) return;
    submit.disabled = true;
    status(t("Retrieving evidence…", "正在检索证据…"));
    try {
      const response = await request("search", { ...current, "Content-Type": "application/json" }, JSON.stringify({ query }));
      if (session !== current) return;
      if (response.status === 401) {
        lock();
        accessStatus.textContent = t("Enter the current password to continue.", "请输入当前访问密码以继续。");
      } else if (response.status === 429) {
        status(t("Too many requests. Try again in a minute.", "查询次数过多，请一分钟后再试。"));
      } else if (response.ok) {
        const data = await response.json();
        if (session === current) renderAnswer(data);
      } else {
        throw new Error("Search unavailable");
      }
    } catch {
      if (session === current) status(t("The knowledge base is temporarily unavailable.", "知识库暂时不可用。"));
    } finally {
      if (session === current) submit.disabled = false;
    }
  };

  form.addEventListener("submit", event => {
    event.preventDefault();
    void render(input.value);
  });
  document.querySelector("#kb-lock").addEventListener("click", lock);
  window.addEventListener("pagehide", lock);
  document.querySelectorAll("[data-query-zh]").forEach(button => button.addEventListener("click", () => {
    input.value = button.dataset[isZh() ? "queryZh" : "queryEn"];
    void render(input.value);
  }));
})();
