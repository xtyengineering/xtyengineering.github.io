(() => {
  const escapeHtml = value => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const bilingual = (en, zh) =>
    `<span data-l="en">${escapeHtml(en)}</span><span data-l="zh">${escapeHtml(zh)}</span>`;
  // ISO 5817 uses subscripts for these variables. The item labels a1 and a2 stay on the baseline.
  const iso5817Variable = /(?<![A-Za-z_])(?:a_?A|d_?A(?:[C12]|,[ \t]*max)?|[lw](?:_?p|ₚ)|[Adhlzα]_?[1-4₁-₄])(?![A-Za-z0-9_])/g;
  const formatIso5817Symbols = value => value.replace(iso5817Variable, symbol => {
    const normalized = symbol.replace("_", "").normalize("NFKC");
    const subscript = normalized.slice(1).replace(/,[ \t]*/, ", ");
    return `<span class="kb-symbol"><var>${normalized[0]}</var><sub>${subscript}</sub></span>`;
  });
  const formatAnswer = (value, referenceCount, iso5817 = false) => {
    const escaped = escapeHtml(value);
    return (iso5817 ? formatIso5817Symbols(escaped) : escaped)
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1) / ($2)")
      .replace(/\\text\{([^{}]+)\}/g, "$1")
      .replace(/\\times/g, "×")
      .replace(/\\eta/g, "η")
      .replace(/\$/g, "")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/^[ \t]*[*-][ \t]+/gm, "• ")
      .replace(/\[(\d+)\]/g, (citation, number) =>
        Number(number) > 0 && Number(number) <= referenceCount
          ? `<a class="kb-citation" href="#kb-source-${Number(number)}">${citation}</a>`
          : citation
      );
  };

  const sourceUrl = value => {
    if (!value) return "";
    try {
      const url = new URL(value, location.href);
      if (url.protocol === "https:" || (url.protocol === "http:" && url.origin === location.origin)) return url.href;
    } catch {
      return "";
    }
    return "";
  };

  const endpoint = "https://xty-welding-rag.xiaoty89757.workers.dev";
  const accessForm = document.querySelector("#kb-access-form");
  const accessStatus = document.querySelector("#kb-access-status");
  const passwordInput = document.querySelector("#kb-password");
  const accessButton = accessForm.querySelector("button");
  const locked = document.querySelector("#kb-locked");
  const unlocked = document.querySelector("#kb-unlocked");
  const form = document.querySelector("#kb-form");
  const input = document.querySelector("#kb-query");
  const result = document.querySelector("#kb-result");
  const submit = form.querySelector("button[type=submit]");
  const examples = document.querySelectorAll(".kb-example");
  const isZh = () => document.documentElement.lang.startsWith("zh");
  let accessAttempt;
  let session;
  let activeSearch;

  const request = (path, headers, body) => fetch(`${endpoint}/${path}`, {
    method: "POST", headers, body, cache: "no-store", redirect: "error"
  });

  const requestAnswer = async (path, current, payload) => {
    const response = await request(path, { ...current, "Content-Type": "application/json" }, JSON.stringify(payload));
    return { status: response.status, data: response.ok ? await response.json() : null };
  };

  const setQueryPending = pending => {
    submit.disabled = pending;
    input.readOnly = pending;
    for (const button of examples) button.disabled = pending;
  };

  const lock = () => {
    accessAttempt = undefined;
    session = undefined;
    activeSearch = undefined;
    unlocked.hidden = true;
    locked.hidden = false;
    form.reset();
    accessForm.reset();
    accessButton.disabled = false;
    setQueryPending(false);
    accessStatus.textContent = "";
    result.replaceChildren();
    passwordInput.focus();
  };

  accessForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (accessButton.disabled) return;
    accessButton.disabled = true;
    accessStatus.innerHTML = bilingual("Checking access…", "正在验证…");
    const headers = { Authorization: `Bearer ${passwordInput.value}` };
    accessAttempt = headers;
    passwordInput.value = "";
    try {
      const response = await request("access", headers);
      if (accessAttempt !== headers) return;
      if (response.status === 401) {
        accessStatus.innerHTML = bilingual("Incorrect password.", "密码错误。");
      } else if (response.status === 429) {
        accessStatus.innerHTML = bilingual("Too many attempts. Try again in a minute.", "尝试次数过多，请一分钟后再试。");
      } else if (response.ok && (await response.json()).ok === true) {
        if (accessAttempt !== headers) return;
        session = headers;
        accessStatus.textContent = "";
        locked.hidden = true;
        unlocked.hidden = false;
        input.focus();
      } else {
        throw new Error("Access unavailable");
      }
    } catch {
      if (accessAttempt === headers) {
        accessStatus.innerHTML = bilingual("Access is temporarily unavailable.", "暂时无法验证访问权限。");
      }
    } finally {
      if (accessAttempt === headers) {
        accessAttempt = undefined;
        accessButton.disabled = false;
      }
    }
  });

  const showStatus = (en, zh, detailEn, detailZh) => {
    result.innerHTML = `<div class="kb-state">
      <h2>${bilingual(en, zh)}</h2>
      ${detailEn ? `<p>${bilingual(detailEn, detailZh)}</p>` : ""}
    </div>`;
  };

  const renderReviewedAnswer = (detail, language, referenceCount) => {
    const zh = language === "zh";
    const format = value => formatAnswer(value, referenceCount, true);
    const context = detail.context?.trim();
    const isAreaCalculation = detail.annex && detail.rows.length > 0 && detail.rows.every(row => /附录 A|\bAnnex A\b/i.test(row.reference ?? ""));
    const location = row => {
      if (row.reference) return row.reference;
      const item = zh ? `表 1 第 ${row.item} 项` : `Table 1, item ${row.item}`;
      if (!row.code) return `${item} · ${zh ? "无 ISO 6520-1 缺欠代码" : "No ISO 6520-1 code"}`;
      return `${zh ? "ISO 6520-1 缺欠代码" : "ISO 6520-1 code"} ${row.code} · ${item}`;
    };
    const notes = row => `${row.remark ? `<p class="kb-row-note kb-row-remark">${detail.forceTable ? `<strong class="kb-row-note-label">${zh ? "表中备注" : "Table remark"}</strong> ` : ""}${format(row.remark)}</p>` : ""}
      ${row.note ? `<p class="kb-row-note">${format(row.note)}</p>` : ""}`;
    const headings = new Map(zh
      ? [["表面缺欠组", "表面缺欠"], ["内部缺欠组", "内部缺欠"]]
      : [["Surface imperfections", "Surface imperfections"], ["Internal imperfections", "Internal imperfections"]]);
    const itemHeadings = zh ? { "1": "表面缺欠", "2": "内部缺欠" } : { "1": "Surface imperfections", "2": "Internal imperfections" };
    const gradeTable = table => {
      const grades = table.grades ?? ["D", "C", "B"];
      const hasSources = table.rows.some(({ source }) => source);
      return `${table.conditions ? `<p class="kb-grade-conditions">${format(table.conditions)}</p>` : ""}
        <table class="kb-review-table kb-grade-table${hasSources ? " kb-grade-table-sourced" : ""}" aria-label="${zh ? "质量等级限值" : "Quality level limits"}">
          <thead><tr><th scope="col">${zh ? "核查项目" : "Check"}</th>
            ${grades.map(grade => `<th scope="col">${zh ? `${grade} 级` : `Level ${grade}`}</th>`).join("")}
            ${hasSources ? `<th scope="col" class="kb-grade-source">${zh ? "判据出处" : "Source"}</th>` : ""}</tr></thead>
          <tbody>${table.rows.map(({ criterion, levels, source }) => `<tr><th scope="row">${format(criterion)}</th>
            ${grades.map(grade => `<td>${format(levels[grade])}</td>`).join("")}
            ${hasSources ? `<td class="kb-grade-source">${source ? escapeHtml(source) : ""}</td>` : ""}</tr>`).join("")}</tbody>
        </table>`;
    };
    const groupedRows = () => {
      const groups = new Map();
      for (const row of detail.rows) {
        const reference = location(row);
        const [prefix, ...details] = reference.split(" · ");
        const explicit = details.length ? headings.get(prefix) : undefined;
        const heading = explicit ?? (row.gradeTable ? itemHeadings[row.item?.split(".")[0]] : undefined);
        const rows = groups.get(heading) ?? [];
        const locationText = explicit ? details.join(" · ") : reference;
        const provenance = `${escapeHtml(locationText)}${row.citation ? ` ${format(`[${row.citation}]`)}` : ""}`;
        rows.push({ row, provenance });
        groups.set(heading, rows);
      }
      return groups;
    };
    const decision = row => `<div class="kb-row-decision">${format(row.decision)}</div>`;
    const tableBodies = () => Array.from(groupedRows(), ([heading, rows]) => `<tbody>
        ${heading ? `<tr class="kb-review-group"><th colspan="2" scope="rowgroup">${escapeHtml(heading)}</th></tr>` : ""}
        ${rows.map(({ row, provenance }) => `<tr><th scope="row">${format(row.name)}<small>${provenance}</small></th>
          <td>${decision(row)}${notes(row)}</td></tr>`).join("")}</tbody>`).join("");
    const gradeEntries = () => Array.from(groupedRows(), ([heading, rows]) => `<section class="kb-grade-group">
      ${heading ? `<h3 class="kb-grade-heading">${escapeHtml(heading)}</h3>` : ""}
      ${rows.map(({ row, provenance }) => `<section class="kb-grade-item">
        <h4>${format(row.name)}</h4><p class="kb-grade-reference">${provenance}</p>
        ${row.gradeTable ? gradeTable(row.gradeTable) : decision(row)}${notes(row)}
      </section>`).join("")}</section>`).join("");
    const entries = detail.rows.some(row => row.gradeTable) ? gradeEntries() : detail.forceTable || detail.rows.length > 1
      ? `<table class="kb-review-table" aria-label="${zh ? "ISO 5817 缺欠验收对照" : "ISO 5817 imperfection acceptance"}">
          <thead><tr><th scope="col">${detail.annex ? (zh ? "核查项目与来源" : "Check and reference") : (zh ? "缺欠与标准位置" : "Imperfection and reference")}</th>
          <th scope="col">${detail.calculation || isAreaCalculation ? (zh ? "计算依据" : "Calculation basis") : (zh ? "等级判定与备注" : "Acceptance and conditions")}</th></tr></thead>
          ${tableBodies()}
        </table>`
      : detail.rows.map(row => `<section class="kb-review-single"><h3>${format(row.name)}</h3>
          <p class="kb-row-note">${escapeHtml(location(row))}</p>
          <p class="kb-row-note">${format(row.decision)}</p>
          ${row.remark ? `<p class="kb-row-note">${format(row.remark)}</p>` : ""}
          ${row.note ? `<p class="kb-row-note">${format(row.note)}</p>` : ""}</section>`).join("");
    return `<div class="kb-review" lang="${zh ? "zh-CN" : "en"}">
      ${detail.assessment ? `<p class="kb-assessment">${format(detail.assessment)}</p>` : ""}
      ${detail.lead ? `<p>${format(detail.lead)}</p>` : ""}${entries}
      ${context ? `<p class="kb-scope">${format(context)}</p>` : ""}
    </div>`;
  };

  const renderAnswer = (data, language) => {
    const matches = data.matches || [];
    const first = matches[0];
    if (!data.covered || !data.answer?.trim()) {
      showStatus(
        "No answer found in the current knowledge base.",
        "知识库暂未找到适用的答案。",
        "This knowledge base covers ISO 5817:2023 weld imperfections and acceptance limits. Describe the imperfection and where it was found, or give the relevant Table 1 item.",
        "本知识库收录 ISO 5817:2023 焊缝缺欠和验收限值。请描述缺欠及其位置，或直接给出表 1 的条目。"
      );
      return;
    }
    const citationNumbers = [...data.answer.matchAll(/\[(\d+)\]/g)]
      .map(citation => Number(citation[1]))
      .filter(number => number > 0 && number <= matches.length);
    const citedSources = new Set(citationNumbers);
    const references = matches.map((item, index) => {
      const number = index + 1;
      if (citedSources.size && !citedSources.has(number)) return "";
      const source = item.source || {};
      const name = source.page || "";
      const label = bilingual(item.title?.en || name || `Source ${number}`, item.title?.zh || name || `资料 ${number}`);
      const url = sourceUrl(source.url);
      const detail = [item.title?.en && item.title?.zh ? name : "", source.section].filter(Boolean).join(" · ");
      return `<li id="kb-source-${number}" value="${number}">
        ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label}
        ${detail ? `<span class="kb-source-detail">${escapeHtml(detail)}</span>` : ""}
      </li>`;
    }).join("");
    const scope = data.scope || matches[citationNumbers[0] - 1]?.scope || first?.scope || {};
    const iso5817 = matches.some(item => /\bISO 5817\b/.test(item.source?.page ?? ""));
    result.innerHTML = `<article class="kb-answer">
      <h2>${bilingual("Answer", "回答")}</h2>
      ${data.reviewed ? renderReviewedAnswer(data.reviewed, language, matches.length) : `
        <p class="kb-answer-main" lang="${language === "zh" ? "zh-CN" : "en"}">${formatAnswer(data.answer, matches.length, iso5817)}</p>
        ${scope.en || scope.zh ? `<p class="kb-scope"><strong>${bilingual("When this applies: ", "适用条件：")}</strong>${bilingual(scope.en || scope.zh, scope.zh || scope.en)}</p>` : ""}`}
      ${references ? `<section class="kb-sources" aria-labelledby="kb-sources-title">
        <h3 id="kb-sources-title">${bilingual("References", "参考来源")}</h3>
        <ol>${references}</ol>
      </section>` : ""}
    </article>`;
  };

  const answerFor = (search, language, current) => {
    const cached = search.answers.get(language);
    if (cached) return cached;
    const pending = (async () => {
      const payload = { query: search.question, answerLanguage: language };
      if (language === search.originalLanguage) return requestAnswer("search", current, payload);

      const original = await answerFor(search, search.originalLanguage, current);
      if (!original.data?.covered || session !== current || activeSearch !== search) return original;
      const hasStandardRefs = original.data.matches?.some(item => /\bISO (?:5817|6520)\b/i.test(item.source?.page ?? ""));
      if (original.data.generated && !original.data.reviewed && !hasStandardRefs && original.data.answer && original.data.matches?.length) {
        const translated = await requestAnswer("translate", current, {
          answerText: original.data.answer,
          answerLanguage: language
        }).catch(() => null);
        if (translated?.data) {
          return {
            status: translated.status,
            data: { ...translated.data, matches: original.data.matches, scope: original.data.scope }
          };
        }
        if (translated?.status === 401 || translated?.status === 429) return translated;
      }
      if (session !== current || activeSearch !== search) return original;
      return requestAnswer("search", current, payload);
    })();
    search.answers.set(language, pending);
    return pending;
  };

  const renderInLanguage = async (search, language, switching = false) => {
    const current = session;
    search.language = language;
    const isCurrent = () => session === current && activeSearch === search && search.language === language;
    setQueryPending(true);
    if (switching) {
      showStatus(language === "zh" ? "Switching the answer to Chinese…" : "Switching the answer to English…",
        language === "zh" ? "正在将答案切换为中文…" : "正在将答案切换为英文…");
    } else showStatus("Preparing your answer…", "正在回答…");
    const pending = answerFor(search, language, current);
    try {
      const { status, data } = await pending;
      if (session !== current) return;
      if (status === 401) {
        lock();
        accessStatus.innerHTML = bilingual("Enter the current password to continue.", "请输入当前访问密码以继续。");
        return;
      }
      if (!data && search.answers.get(language) === pending) search.answers.delete(language);
      if (!isCurrent()) return;
      if (status === 429) showStatus("Too many requests. Try again in a minute.", "查询次数过多，请一分钟后再试。");
      else if (data) renderAnswer(data, language);
      else throw new Error("Search unavailable");
    } catch {
      if (search.answers.get(language) === pending) search.answers.delete(language);
      if (isCurrent()) {
        if (switching) showStatus("Unable to switch the answer. Select the language again to retry.", "暂时无法切换答案，请再点一次目标语言重试。");
        else showStatus("Unable to answer right now. Please try again later.", "暂时无法回答，请稍后重试。");
      }
    } finally {
      if (isCurrent()) setQueryPending(false);
    }
  };

  const render = query => {
    if (!session || submit.disabled) return;
    const question = query.trim();
    if (question.length < 2) {
      activeSearch = undefined;
      showStatus("Enter a question to continue.", "请输入完整的问题。");
      input.focus();
      return;
    }
    const originalLanguage = /[\u3400-\u9fff]/.test(question) ? "zh" : "en";
    activeSearch = { question, originalLanguage, answers: new Map() };
    void renderInLanguage(activeSearch, originalLanguage);
  };

  const switchAnswer = language => {
    if (!activeSearch || !["en", "zh"].includes(language)) return;
    if (activeSearch.language === language && activeSearch.answers.has(language)) return;
    void renderInLanguage(activeSearch, language, true);
  };
  document.addEventListener("xty-language-change", ({ detail: language }) => switchAnswer(language));
  document.addEventListener("click", event => {
    switchAnswer(event.target?.closest?.(".lang-switch [data-lang]")?.dataset.lang);
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    render(input.value);
  });
  document.querySelector("#kb-lock").addEventListener("click", lock);
  window.addEventListener("pagehide", lock);
  for (const button of examples) {
    button.addEventListener("click", () => {
      const language = isZh() ? "zh" : "en";
      input.value = button.getAttribute(`data-query-${language}`) ?? button.querySelector(`[data-l="${language}"]`).textContent;
      render(input.value);
    });
  }
})();
