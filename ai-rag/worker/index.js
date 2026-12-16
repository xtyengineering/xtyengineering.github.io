const embeddingModel = "@cf/baai/bge-m3";
const generationModel = "@cf/google/gemma-4-26b-a4b-it";
const minimumScore = 0.55;
const allowedOrigin = "https://xtyengineering.github.io";
const encoder = new TextEncoder();
const questionLanguage = value => /[\u3400-\u9fff]/.test(value) ? "zh" : "en";
const remarkLine = /^Remarks ([\d.]+): (.+)$/gm;
const withoutSourceRemarks = text => text.replace(remarkLine, "").trim();

const embeddingText = chunk => [
  chunk.title.zh,
  chunk.title.en,
  chunk.text.zh,
  chunk.text.en,
  chunk.scope.zh,
  chunk.scope.en
].join("\n");

const rowToChunk = row => ({
  id: row.id,
  title: { zh: row.title_zh, en: row.title_en },
  text: { zh: row.text_zh, en: row.text_en },
  scope: { zh: row.scope_zh, en: row.scope_en },
  source: { page: row.source_page, url: row.source_url, section: row.source_section }
});

export const isCovered = matches => Boolean(matches[0] && matches[0].score >= minimumScore);

export const buildMessages = (query, matches, answerLanguage = questionLanguage(query)) => {
  const chinese = answerLanguage === "zh";
  const language = chinese ? "Chinese" : "English";
  const languageRule = chinese
    ? "Write every heading and explanation in Chinese. Translate full sentences rather than repeating them in English."
    : "Write every heading and explanation in English. Translate Chinese words from the question into English. Do not use any Chinese characters in the answer.";
  const evidence = matches.map((match, index) => [
    `[${index + 1}] ${match.title[answerLanguage]}`,
    withoutSourceRemarks(match.text[answerLanguage]),
    `Scope: ${match.scope[answerLanguage]}`,
    `Source: ${match.source.page}, ${match.source.section}`
  ].join("\n")).join("\n\n");
  return [
    {
      role: "system",
      content: `You are a cautious welding knowledge-base assistant. Answer in ${language}, regardless of the question's language. ${languageRule} Use only the supplied evidence. Cite claims with [1], [2] or [3]. Do not invent requirements, parameters, standards or approvals. Preserve qualifiers such as "usually only", exclusions and conditional acceptance. State relevant limits on thickness and joint type. If asked for several items, answer each separately with its exact item number and finish all items. When asked for Remarks, name the relevant item numbers and cite their source. The app supplies the original Remarks and translation, so leave quotations and any Remarks section to the app. Never present the evidence's Scope as the standard's Remarks. Return plain text only: no Markdown, LaTeX, dollar-delimited math or backslash commands. Write formulas with Unicode symbols and /, for example: Arc energy = 60 × U × I / (1000 × v) kJ/mm.`
    },
    { role: "user", content: `Question:\n${query}\n\nEvidence:\n${evidence}\n\nAnswer only in ${language}. ${languageRule}` }
  ];
};

const displaySymbols = {
  ge: "≥", geq: "≥", le: "≤", leq: "≤", times: "×", eta: "η", mu: "μ"
};

const normalizeAnswer = answer => answer
  .replace(/\\+u(00d7|03b7|03bc|2264|2265)/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/\\+\[([1-3])\\+\]/g, "[$1]")
  .replace(/\\+[()[\]]/g, "")
  .replace(/\\+(geq?|leq?|times|eta|mu)\b/g, (_, symbol) => displaySymbols[symbol])
  .replace(/>[ \t]*=/g, "≥")
  .replace(/<[ \t]*=/g, "≤")
  .replace(/\[((?:[1-3]\s*,\s*)+[1-3])\]/g, (_, numbers) =>
    numbers.split(",").map(number => `[${number.trim()}]`).join(" "))
  .trim();

const readRemarks = text => [...text.matchAll(remarkLine)]
  .map(([, item, remark]) => [item, remark]);

const formatAnswer = (answerLanguage, answer, matches) => {
  const mentionedItems = new Set(answer.match(/\b\d+\.\d+\b/g) ?? []);
  const notes = matches.flatMap((match, index) => {
    const citation = `[${index + 1}]`;
    if (!answer.includes(citation)) return [];
    const translations = new Map(readRemarks(match.text.zh));
    return readRemarks(match.text.en)
      .filter(([item]) => mentionedItems.has(item))
      .map(([item, original]) => answerLanguage === "zh" && translations.has(item)
        ? `${item} Remarks 原文：${original}\n中文：${translations.get(item)} ${citation}`
        : `${item} Remarks: ${original} ${citation}`);
  });
  if (!notes.length) return { answer, answerText: answer };
  const summary = answer
    .replace(/(?:^[ \t]*(?:\d+\.\d+[ \t]+)?|(?<=[。.!?])[ \t]+)Remarks(?:[ \t]+\(?\d+\.\d+\)?)?[ \t]*[:：][^\n]*/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { answer: [summary, ...notes].join("\n\n"), answerText: summary };
};

const completeAnswer = async (ai, messages, answerLanguage, isValid = () => true) => {
  for (const maxTokens of [640, 960]) {
    const completion = await ai.run(generationModel, {
      messages,
      max_completion_tokens: maxTokens,
      temperature: 0.1,
      chat_template_kwargs: { enable_thinking: false }
    });
    const choice = completion.choices?.[0];
    const finishReason = choice?.finish_reason ?? completion.finish_reason;
    if (finishReason === "length" || (!finishReason && completion.usage?.completion_tokens >= maxTokens)) continue;
    const answer = completion.response || choice?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) break;
    const normalized = normalizeAnswer(answer);
    if (questionLanguage(normalized) !== answerLanguage || !isValid(normalized)) continue;
    return normalized;
  }
  return null;
};

const weldingTerms = [
  { en: /\bcrater[ -]cracks?\b/i, zh: /弧坑裂纹/, glossary: "crater crack = 弧坑裂纹" },
  { en: /\bmicro[ -]?cracks?\b/i, zh: /显微裂纹/, glossary: "microcrack = 显微裂纹" }
];

const buildTranslationMessages = (answer, answerLanguage, terms) => {
  const language = answerLanguage === "zh" ? "Simplified Chinese" : "English";
  return [
    {
      role: "system",
      content: `Translate the supplied welding answer into ${language}. Translate every heading and sentence. Preserve all technical facts, item numbers, numerical values, comparison operators, units, exclusions, and citations such as [1]. Do not add or remove facts or citations. Use the exact destination terms when these glossary entries apply: ${terms.map(term => term.glossary).join(", ") || "none"}. Output only the translation as plain text, writing inequalities with Unicode symbols such as ≥ and ≤, and using no Markdown or LaTeX.`
    },
    { role: "user", content: answer }
  ];
};

const sameNumbers = (original, translated) => {
  const numbers = text => [...new Set(text.match(/\d+(?:\.\d+)?/g) ?? [])].sort().join(",");
  const citations = text => [...new Set(text.match(/\[\d+\]/g) ?? [])].sort().join(",");
  return numbers(original) === numbers(translated) && citations(original) === citations(translated);
};

const headers = origin => ({
  "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : allowedOrigin,
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
  "Vary": "Origin"
});

const json = (body, status = 200, origin = allowedOrigin) => new Response(JSON.stringify(body), {
  status,
  headers: headers(origin)
});

const authorize = async (request, env, origin) => {
  if (!env.KB_ACCESS_PASSWORD || !env.KB_ATTEMPTS) {
    return json({ error: "Knowledge base access is unavailable" }, 503, origin);
  }
  const supplied = request.headers.get("Authorization");
  if (!supplied || supplied.length > 256) return json({ error: "Unauthorized" }, 401, origin);

  const { success } = await env.KB_ATTEMPTS.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
  if (!success) return json({ error: "Too many requests" }, 429, origin);

  const [actual, expected] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
    crypto.subtle.digest("SHA-256", encoder.encode(`Bearer ${env.KB_ACCESS_PASSWORD}`))
  ]);
  if (!crypto.subtle.timingSafeEqual(actual, expected)) return json({ error: "Unauthorized" }, 401, origin);
};

const getChunksByIds = async (db, ids) => {
  if (!ids.length) return [];
  const placeholders = ids.map(() => "?").join(",");
  const { results } = await db.prepare(`SELECT * FROM chunks WHERE is_public = 1 AND id IN (${placeholders})`)
    .bind(...ids)
    .all();
  const byId = new Map(results.map(row => [row.id, rowToChunk(row)]));
  return ids.map(id => byId.get(id)).filter(Boolean);
};

const translateAnswer = async (request, env, origin) => {
  const { answerText, answerLanguage, sourceIds } = await request.json().catch(() => null) ?? {};
  if (typeof answerText !== "string" || !answerText.trim() || answerText.length > 10000 ||
      !["en", "zh"].includes(answerLanguage) || !Array.isArray(sourceIds) || sourceIds.length < 1 ||
      sourceIds.length > 3 || sourceIds.some(id => typeof id !== "string" || !/^[a-z0-9-]{1,64}$/.test(id))) {
    return json({ error: "Invalid translation request" }, 400, origin);
  }

  const matches = await getChunksByIds(env.DB, sourceIds);
  if (matches.length !== sourceIds.length) return json({ error: "Sources unavailable" }, 409, origin);
  const sourceLanguage = answerLanguage === "zh" ? "en" : "zh";
  const terms = weldingTerms.filter(term => term[sourceLanguage].test(answerText));
  const translated = await completeAnswer(
    env.AI, buildTranslationMessages(answerText, answerLanguage, terms), answerLanguage,
    answer => sameNumbers(answerText, answer) && terms.every(term => term[answerLanguage].test(answer))
  );
  if (!translated) return json({ error: "Complete translation unavailable" }, 503, origin);
  return json({ ...formatAnswer(answerLanguage, translated, matches), covered: true, generated: true, matches }, 200, origin);
};

const reindex = async env => {
  const { results } = await env.DB.prepare("SELECT * FROM chunks WHERE is_public = 1 ORDER BY id").all();
  const chunks = results.map(rowToChunk);
  const embeddings = await env.AI.run(embeddingModel, { text: chunks.map(embeddingText) });
  if (!Array.isArray(embeddings.data) || embeddings.data.length !== chunks.length) {
    throw new Error("Unexpected embedding response");
  }
  await env.VECTOR_INDEX.upsert(chunks.map((chunk, index) => ({ id: chunk.id, values: embeddings.data[index] })));
  return chunks.length;
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || allowedOrigin;
    if (origin !== allowedOrigin) return json({ error: "Origin not allowed" }, 403, origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });

    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/admin/reindex") {
      if (!env.ADMIN_TOKEN || request.headers.get("Authorization") !== `Bearer ${env.ADMIN_TOKEN}`) {
        return json({ error: "Unauthorized" }, 401, origin);
      }
      const indexed = await reindex(env);
      return json({ ok: true, indexed, embeddingModel }, 200, origin);
    }

    const isHealth = request.method === "GET" && url.pathname === "/health";
    const isAccess = request.method === "POST" && url.pathname === "/access";
    const isSearch = request.method === "POST" && url.pathname === "/search";
    const isTranslate = request.method === "POST" && url.pathname === "/translate";
    if (!isHealth && !isAccess && !isSearch && !isTranslate) {
      return json({ error: "Use POST /search" }, 404, origin);
    }

    const refusal = await authorize(request, env, origin);
    if (refusal) return refusal;
    if (isAccess) return json({ ok: true }, 200, origin);
    if (isTranslate) return translateAnswer(request, env, origin);
    if (isHealth) {
      const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM chunks WHERE is_public = 1").first();
      return json({ ok: true, dataBackend: "Cloudflare Vectorize + D1", embeddingModel, generationModel, chunks: row?.count || 0 }, 200, origin);
    }

    const { query, answerLanguage: requestedLanguage } = await request.json().catch(() => null) ?? {};
    if (typeof query !== "string" || query.trim().length < 2 || query.length > 300) {
      return json({ error: "Query must contain 2 to 300 characters" }, 400, origin);
    }
    const question = query.trim();
    const answerLanguage = requestedLanguage === undefined ? questionLanguage(question) : requestedLanguage;
    if (answerLanguage !== "en" && answerLanguage !== "zh") {
      return json({ error: "Answer language must be en or zh" }, 400, origin);
    }

    const embeddings = await env.AI.run(embeddingModel, { text: [question] });
    const queryVector = embeddings.data?.[0];
    if (!Array.isArray(queryVector)) throw new Error("Unexpected embedding response");

    const vectorResult = await env.VECTOR_INDEX.query(queryVector, { topK: 3 });
    const vectorMatches = vectorResult.matches || [];
    const chunks = await getChunksByIds(env.DB, vectorMatches.map(match => match.id));
    const scores = new Map(vectorMatches.map(match => [match.id, Number(match.score.toFixed(4))]));
    const matches = chunks.map(chunk => ({ ...chunk, score: scores.get(chunk.id) || 0 }));

    if (!isCovered(matches)) {
      return json({ dataBackend: "Cloudflare Vectorize + D1", embeddingModel, generationModel, covered: false, generated: false, answer: null, matches }, 200, origin);
    }

    const answer = await completeAnswer(env.AI, buildMessages(question, matches, answerLanguage), answerLanguage);
    if (!answer) return json({ error: "Complete answer unavailable" }, 503, origin);

    return json({
      dataBackend: "Cloudflare Vectorize + D1", embeddingModel, generationModel, covered: true,
      generated: true, ...formatAnswer(answerLanguage, answer, matches), matches
    }, 200, origin);
  }
};
