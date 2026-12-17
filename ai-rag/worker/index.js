const embeddingModel = "@cf/baai/bge-m3";
const generationModel = "@cf/google/gemma-4-26b-a4b-it";
const minimumScore = 0.55;
const allowedOrigin = "https://xtyengineering.github.io";
const encoder = new TextEncoder();
const questionLanguage = value => /[\u3400-\u9fff]/.test(value) ? "zh" : "en";
const remarkLine = /^Remarks ([\d.]+): (.+)$/gm;
const answerRowsLine = /^Answer rows: (.+)$/m;
const answerRows = Symbol("reviewed answer rows");

const readAnswerRows = text => {
  const metadata = text.match(answerRowsLine);
  if (!metadata) return null;
  try { return JSON.parse(metadata[1]); } catch { return null; }
};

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
  text: { zh: row.text_zh.replace(answerRowsLine, "").trim(), en: row.text_en.replace(answerRowsLine, "").trim() },
  scope: { zh: row.scope_zh, en: row.scope_en },
  source: { page: row.source_page, url: row.source_url, section: row.source_section },
  [answerRows]: { zh: readAnswerRows(row.text_zh), en: readAnswerRows(row.text_en) }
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
    match.text[answerLanguage].replace(remarkLine, "").trim(),
    `Scope: ${match.scope[answerLanguage]}`,
    `Source: ${match.source.page}, ${match.source.section}`
  ].join("\n")).join("\n\n");
  return [
    {
      role: "system",
      content: `You are a cautious welding knowledge-base assistant. Answer in ${language}, regardless of the question's language. ${languageRule} Use only the supplied evidence. Cite claims with [1], [2] or [3]. Do not invent requirements, parameters, standards or approvals. If evidence is for a different edition, state the mismatch and do not use that edition to answer the requested criteria. Preserve qualifiers such as "usually only", exclusions and conditional acceptance. State relevant limits on thickness and joint type. Give the final applicable limit first. If a limit has an absolute cap, apply it to the formula before giving the permitted value. When citing ISO 5817 Table 1, identify its item number as "Table 1, item …" (or "表 1 第 … 项") and distinguish it from an ISO 6520-1 imperfection code. Give the conclusion and any supporting conditions or remarks together for each imperfection before moving to the next. Do not create a separate remarks section or treat a card's Scope as an official remark. Return plain text only: no Markdown, LaTeX, dollar-delimited math or backslash commands. Write formulas with Unicode symbols and /, for example: Arc energy = 60 × U × I / (1000 × v) kJ/mm.`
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

const crackItems = [
  ["1.1", "100", /表面裂[纹缝]|\bsurface cracks?\b/i],
  ["1.2", "104", /(?:弧坑|收弧).{0,20}裂[纹缝]|\bcrater[ -]cracks?\b/i],
  ["2.1", "100", /内部裂[纹缝]|\binternal cracks?\b/i],
  ["2.2", "1001", /显微裂[纹缝]|\bmicro[ -]?cracks?\b/i]
];

const imperfectionReferences = question => ({
  items: [...question.matchAll(/\b(?:item|row)\s+(\d+\.\d+)(?![\d.]|\s*mm\b)|第\s*(\d+\.\d+)\s*项/gi)].map(([, en, zh]) => en ?? zh),
  codes: [...question.matchAll(/(?:\bcode\s+|代码\s*)(\d+)\b/gi)].map(([, code]) => code)
});

const fusionQuestion = /未熔合|\b(?:lack of|incomplete) fusion\b/i;
const penetrationQuestion = /未焊透|\b(?:lack of|incomplete) (?:root )?penetration\b/i;

const reviewedTableItems = [
  { item: "1.3", codes: ["2017"], card: "surface-pores", name: /表面气孔|单个(?:焊缝)?根部气孔|\bsurface (?:pores?|porosity)\b|\b(?:a|single|individual) pore (?:at|on) the (?:weld )?root\b/i },
  { item: "1.4", codes: ["2025"], card: "crater-and-shrinkage-cavities", name: /端部(?:弧坑)?缩孔|收弧(?:处|端)?缩孔|\bend[ -]crater[ -]pipes?\b/i },
  { item: "1.5", variant: "surface", codes: ["401"], card: "lack-of-fusion", name: /表面未熔合|\bsurface (?:lack of|incomplete) fusion\b/i },
  { item: "1.5", variant: "micro", codes: ["4014"], card: "lack-of-fusion", name: /显微未熔合|\bmicro[ -]?(?:lack of|incomplete) fusion\b/i },
  { item: "1.6", codes: ["4021"], card: "lack-of-penetration", name: /单面.{0,10}全(?:熔|焊)透|单面.{0,10}对接.{0,10}全(?:熔|焊)透|\bsingle[ -]sid(?:ed|e)\b.{0,35}\b(?:full[ -]penetration|butt)\b/i },
  { item: "1.18", codes: ["516"], card: "surface-pores", name: /根部气孔|海绵(?:状|样|一样)|\broot porosity\b|\bspongy (?:formation|pores?|porosity)\b/i },
  { item: "2.3", codes: ["2011", "2012"], card: "internal-porosity", name: /均布气孔|投影气孔|断面气孔|内部气孔(?!的类型)|\buniformly distributed porosity\b|\b(?:projected|cross-sectional) (?:gas pore|porosity)|\binternal (?:gas )?pores?\b/i },
  { item: "2.4", codes: ["2013"], card: "internal-porosity", name: /成簇气孔|团状气孔|气孔团|\b(?:clustered|localized) porosity\b|\bpore clusters?\b/i },
  { item: "2.5", codes: ["2014"], card: "linear-porosity-inclusions", name: /链状气孔|线状气孔|\blinear porosity\b/i },
  { item: "2.6", codes: ["2015", "2016"], card: "linear-porosity-inclusions", name: /长[形条]孔[穴洞]?|虫[孔洞]|\belongated cavit(?:y|ies)\b|\bworm[ -]?holes?\b/i },
  { item: "2.7", codes: ["202"], card: "crater-and-shrinkage-cavities", name: /收缩孔[洞穴]|收缩空[洞穴]|凝固收缩.{0,8}(?:缩孔|孔洞)|\bshrinkage cavit(?:y|ies)\b/i },
  { item: "2.8", codes: ["2024"], card: "crater-and-shrinkage-cavities", name: /内部(?:的)?弧坑缩孔|内部收弧缩孔|\binternal crater[ -]pipes?\b/i },
  { item: "2.9", codes: ["300", "301", "302", "303"], card: "linear-porosity-inclusions", name: /固体夹杂|夹渣|焊剂夹杂|熔剂夹杂|氧化物夹杂|\b(?:solid|slag|flux|oxide) inclusions?\b|\bslag\b/i },
  { item: "2.10", codes: ["304"], card: "linear-porosity-inclusions", name: /非铜(?:金属)?夹杂|铜以外的金属夹杂|其他金属夹杂|铜除外|\bnon[ -]?copper (?:metallic )?inclusions?\b|\bmetallic inclusions? other than copper\b/i },
  { item: "2.11", codes: ["3042"], card: "linear-porosity-inclusions", name: /(?<!非)铜夹杂|\b(?<!non-)(?<!non )(?<!other than )copper inclusions?\b/i },
  { item: "2.12", codes: ["401", "4011", "4012", "4013"], card: "lack-of-fusion", name: /(?:内部|侧壁|层间|根部)未熔合|\b(?:internal|sidewall|inter[ -]run|root) (?:lack of|incomplete) fusion\b|\black of (?:internal|sidewall|inter[ -]run|root) fusion\b/i },
  { item: "2.13", variant: "fillet", codes: ["4021"], card: "lack-of-penetration", name: /角焊缝|角焊接头|\bfillet[ -]weld(?:ed)?\b/i },
  { item: "2.13", variant: "partial", codes: ["402"], card: "lack-of-penetration", name: /部分(?:熔|焊)透|\bpartial[ -]penetration\b/i },
  { item: "2.13", variant: "full", codes: ["402"], card: "lack-of-penetration", name: /(?:全(?:熔|焊)透).{0,16}(?:对接|T\s*[形型])|(?:对接|T\s*[形型]).{0,16}全(?:熔|焊)透|\bfull[ -]penetration\b.{0,22}\b(?:butt|T[ -]joint)\b/i }
];

const tableOverviews = [
  [/气孔|\b(?:porosity|(?:gas|weld) pores?)\b/i, ["1.3", "1.18", "2.3", "2.4", "2.5"]],
  [/内部缩孔|\binternal (?:shrinkage )?cavit(?:y|ies)\b/i, ["2.7", "2.8"]],
  [/金属夹杂|\bmetallic inclusions?\b/i, ["2.10", "2.11"]],
  [/夹杂|\binclusions?\b/i, ["2.9", "2.10", "2.11"]]
];

const iso5817 = /\bISO\s*5817\b/i;
const iso5817Edition = /\bISO\s*5817(?:\s*[:：-]\s*|\s+)(\d{4})\b/gi;

const iso5817Boundary = (question, language) => {
  const editions = [...question.matchAll(iso5817Edition)].map(([, edition]) => edition);
  if (editions.some(edition => edition !== "2023")) {
    return language === "zh"
      ? "本知识库的 ISO 5817 资料覆盖 2023 版，无法核实你指定的其他版本。请按项目规定版本的原文判定。[1]"
      : "This knowledge base covers ISO 5817:2023. It cannot verify the other edition you specified. Check the edition required by the project. [1]";
  }
  const thicknesses = [...question.matchAll(/(?:板厚|壁厚|材料厚度|母材厚度|\b(?:plate|wall|material)\s+thickness\b|\bt\s*[=＝])\s*(?:[=:：＝]|为|是|\bis\b|\bof\b)?\s*(\d+(?:[.,]\d+)?|[.,]\d+)\s*(?:mm\b|毫米)/gi)]
    .map(([, value]) => Number(value.replace(",", ".")));
  const distinct = new Set(thicknesses);
  const [thickness] = distinct;
  if (distinct.size !== 1 || thickness >= 0.5) return null;
  return language === "zh"
    ? `给出的厚度 ${thickness} mm 小于 0.5 mm，超出 ISO 5817:2023 第 1 条的适用范围。请查项目规定对该厚度适用的验收依据。[1]`
    : `The stated thickness of ${thickness} mm is below 0.5 mm and outside the scope of ISO 5817:2023 Clause 1. Check the acceptance criteria specified for this thickness by the project. [1]`;
};

const boundaryResponse = async (env, text) => {
  const matches = await getChunksByIds(env.DB, ["iso-5817-2023-scope-short-fatigue"]);
  return { covered: true, generated: false, answer: text, matches };
};

const caseMeasurement = (question, label) => {
  const values = [...question.matchAll(new RegExp(`(?:${label})\\s*(?:[=:：＝]|为|是|\\bis\\b|\\bof\\b)?\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:mm\\b|毫米)`, "gi"))]
    .map(([, value]) => Number(value.replace(",", ".")));
  return new Set(values).size === 1 ? values[0] : null;
};

const fusionPenetrationAssessment = (question, row, language) => {
  const zh = language === "zh";
  const levels = [...question.matchAll(/(?:\b(?:quality\s+)?level\s*([BCD])\b|\b([BCD])\s*级)/gi)]
    .map(([, en, cn]) => (en ?? cn).toUpperCase());
  if (new Set(levels).size !== 1) return null;
  const [level] = levels;
  const ref = `[${row.citation}]`;
  const t = caseMeasurement(question, "\\bt\\s*[=＝]|板厚|壁厚|\\b(?:plate|wall) thickness\\b");
  const filletRow = row.item === "2.13" && row.variant === "fillet";
  if (filletRow && t === 0.5) return zh
    ? `不能按这一行判定。T 形角焊缝的这项判据适用于 t > 0.5 mm，你给出的 t = 0.5 mm 不在该行范围内。${ref}`
    : `This row does not apply at t = 0.5 mm. The fillet-welded T-joint entry requires t > 0.5 mm. ${ref}`;
  if (row.item === "1.5" || level === "B" || (level === "C" && row.variant !== "partial")) return null;

  const h = caseMeasurement(question, "\\bh\\s*[=＝]|缺欠高度|\\b(?:imperfection|measured) height\\b");
  const fillet = filletRow || /角焊缝|\bfillet[ -]weld/i.test(question);
  const butt = /对接|\bbutt[ -]?(?:weld|joint)\b|\bbutt\b/i.test(question);
  const partialT = row.variant === "partial" && /T\s*[形型]|\bT[ -]joint\b/i.test(question);
  const a = caseMeasurement(question, "\\ba\\s*[=＝]|名义焊喉(?:厚度)?|\\bnominal (?:fillet )?throat(?: thickness)?\\b");
  const s = caseMeasurement(question, "\\bs\\s*[=＝]|名义对接焊缝厚度|\\bnominal (?:butt[ -]?)?weld thickness\\b");
  const i = caseMeasurement(question, "\\bi\\s*[=＝]|熔深|\\bpenetration (?:depth|dimension)\\b");
  const thicknessBasis = row.item === "1.6" || row.variant === "full";
  let basis;
  if (thicknessBasis) basis = ["t", t];
  else if (row.variant === "partial") basis = butt && !partialT ? ["s", s] : partialT && !butt ? ["i", i] : null;
  else basis = fillet && !butt ? ["a", a] : butt && !fillet && !filletRow ? ["s", s] : null;
  if (!basis || basis[1] === null) return zh
    ? `需要确认对应的接头图示及其计算基准，才能给出高度上限。${ref}`
    : `Confirm the applicable joint sketch and its reference dimension before calculating the height limit. ${ref}`;

  const [symbol, size] = basis;
  const factor = row.item === "2.12" ? 0.4 : level === "C" ? 0.1 : 0.2;
  const cap = row.item === "2.12" ? 4 : level === "C" ? 1.5 : 2;
  const limit = Number(Math.min(factor * size, cap).toFixed(8));
  const calculation = zh
    ? `${level} 级的高度上限为 min(${factor} × ${symbol}, ${cap} mm) = ${limit} mm。${ref}`
    : `The level ${level} height limit is min(${factor} × ${symbol}, ${cap} mm) = ${limit} mm. ${ref}`;
  if (t === null || h === null) return [calculation, zh
    ? "还需核对名义板厚或壁厚、实测高度与短缺欠条件，才能判定。"
    : "Confirm the nominal plate or wall thickness, measured height and short-imperfection condition before deciding."].join("\n\n");
  const short = /(?:已知|已确认|已核实|属于|符合).{0,20}短缺欠|\b(?:it is|it qualifies as|confirmed as|classified as|verified as)\s+(?:a\s+)?short imperfection\b/i.test(question);
  const notShort = /不(?:是|属于|符合).{0,15}短缺欠|\b(?:is not|isn't|not classified as)\s+(?:a\s+)?short imperfection\b/i.test(question);
  const conclusion = h > limit || notShort
    ? zh ? `不符合本项 ${level} 级要求。` : `The imperfection does not meet this item's level ${level} requirements.`
    : short ? zh ? `按给出的尺寸和已确认的短缺欠条件，符合本项 ${level} 级限值。` : `On the stated dimensions and confirmed short-imperfection condition, it meets this item's level ${level} limit.`
      : zh ? `实测高度符合上限，还需核对短缺欠条件。` : `The measured height meets the limit. The short-imperfection condition still needs to be checked.`;
  return [conclusion, calculation, `${zh ? "实测高度" : "Measured height"} h = ${h} mm.`].join("\n\n");
};

const reviewedTableAnswer = async (question, env, answerLanguage) => {
  if (/\b(?:AWS|ASME|API\s*1104|ISO\s*(?!5817\b|6520\b)\d{4,5})\b|裂纹|预防|原因|成因|维修|无损|\b(?:cracks?|causes?|prevent(?:ion)?|repair|NDT)\b/i.test(question)) return null;
  const { items, codes } = imperfectionReferences(question);
  const aboutFusion = fusionQuestion.test(question);
  const aboutPenetration = penetrationQuestion.test(question);
  const hasPenetrationContext = aboutPenetration || items.some(item => item === "1.6" || item === "2.13") || codes.some(code => code === "402" || code === "4021");
  const named = reviewedTableItems.filter(entry => entry.name.test(question) &&
    (entry.card !== "lack-of-penetration" || hasPenetrationContext) &&
    (entry.variant !== "full" || /内部|双面|\binternal\b|\bdouble[ -]sided\b/i.test(question) || items.includes("2.13")));
  const referenced = reviewedTableItems.filter(entry => {
    if (items.includes(entry.item)) {
      return named.includes(entry) || !named.some(match => match.item === entry.item);
    }
    return entry.codes.some(code => codes.includes(code)) &&
      (named.includes(entry) || !named.some(match => match.card === entry.card));
  });
  const overview = [
    ...(tableOverviews.find(([pattern]) => pattern.test(question))?.[1] ?? []),
    ...(aboutFusion && !named.some(entry => entry.card === "lack-of-fusion") ? ["1.5", "2.12"] : []),
    ...(aboutPenetration && !named.some(entry => entry.card === "lack-of-penetration") ? ["1.6", "2.13"] : [])
  ];
  // A question about one pore at the root belongs to 1.3 unless it also describes a spongy formation.
  const singleAtRoot = /单个(?:焊缝)?根部气孔|\b(?:a|single|individual) pore (?:at|on) the (?:weld )?root\b/i.test(question);
  const selected = referenced.length ? referenced : reviewedTableItems.filter(entry => {
    if (named.includes(entry)) return entry.item !== "1.18" || !singleAtRoot || /海绵|\bspongy\b/i.test(question);
    return overview.includes(entry.item) && (!named.length || entry.card === "lack-of-fusion" || entry.card === "lack-of-penetration");
  });
  if (!selected.length) return null;
  const boundary = iso5817Boundary(question, answerLanguage);
  if (boundary) return boundaryResponse(env, boundary);
  const ids = [...new Set(selected.map(entry => `iso-5817-2023-${entry.card}`))];
  const matches = await getChunksByIds(env.DB, ids);
  const rows = selected.map(entry => {
    const source = matches.findIndex(match => match.id === `iso-5817-2023-${entry.card}`);
    const row = matches[source]?.[answerRows][answerLanguage]?.rows.find(item => item.item === entry.item && item.variant === entry.variant);
    return row && { ...row, citation: source + 1 };
  });
  if (!rows.every(Boolean)) return null;

  const zh = answerLanguage === "zh";
  const lead = zh ? "ISO 5817:2023 表 1 的相关缺欠与验收条件如下。" : "Relevant imperfections and acceptance criteria from ISO 5817:2023 Table 1.";
  const context = zh
    ? "t 为名义板厚或壁厚。先确认缺欠类型、接头和厚度，再按项目指定的质量等级判定。"
    : "t is nominal plate or wall thickness. Confirm the imperfection type, weld type and thickness, then apply the project-specified quality level.";
  const hasDimensions = /(?:\d|[.,]\d)\s*(?:mm\b|毫米|%)/i.test(question);
  const assessmentMatches = matches.map((match, index) => {
    const limits = rows.filter(row => row.citation === index + 1)
      .map(row => [row.item, row.name, row.decision, row.remark, row.note].filter(Boolean).join("\n")).join("\n\n");
    return { ...match, text: { ...match.text, [answerLanguage]: `${match.text[answerLanguage]}\n\n${limits}` } };
  });
  const fusionOrPenetration = selected.some(entry => entry.card === "lack-of-fusion" || entry.card === "lack-of-penetration");
  const assessment = hasDimensions && fusionOrPenetration
    ? rows.length === 1 ? fusionPenetrationAssessment(question, rows[0], answerLanguage) : null
    : hasDimensions ? await completeAnswer(env.AI, buildMessages(question, assessmentMatches, answerLanguage), answerLanguage).catch(() => null) : null;
  const answer = [assessment, lead, ...rows.map(row => [
    `${row.name} (${row.code}, ${row.item}) [${row.citation}]`, row.decision, row.remark, row.note
  ].filter(Boolean).join("\n")), context].filter(Boolean).join("\n\n");
  return { covered: true, generated: Boolean(assessment) && !fusionOrPenetration, answer, reviewed: { lead, context, rows, assessment, forceTable: true }, matches };
};

const reviewedCrackAnswer = (question, matches, answerLanguage) => {
  const card = matches.find(match => match.id === "iso-5817-2023-weld-cracks" && isCovered([match]));
  const detail = card?.[answerRows][answerLanguage];
  if (!detail || /\b(?:AWS|ASME|API 1104)\b/i.test(question)) return null;
  if (fusionQuestion.test(question) || penetrationQuestion.test(question) || /气孔|缩孔|夹杂|虫孔|成因|原因|机理|预防|修复|无损|预热|延迟|氢致|\b(?:porosity|pores?|crater[ -]pipes?|cavit(?:y|ies)|inclusions?|worm[ -]?holes?|causes?|prevent(?:ion)?|repair|preheat|hydrogen|fatigue|cold[- ]cracking|NDT)\b/i.test(question)) return null;
  const { items, codes } = imperfectionReferences(question);
  const specific = crackItems.filter(([item, , pattern]) => items.includes(item) || pattern.test(question));
  const selected = (specific.length ? specific : crackItems.filter(([, code]) => codes.includes(code))).map(([item]) => item);
  if (!selected.length && !/裂[纹缝]|\bcrack(?:s|ing)?\b/i.test(question)) return null;
  const boundary = iso5817Boundary(question, answerLanguage);
  if (boundary) return { covered: true, generated: false, answer: boundary, matches: [card] };
  const rows = selected.length ? detail.rows.filter(row => selected.includes(row.item)) : detail.rows;
  const answer = [detail.lead, ...rows.map(row => {
    const reference = answerLanguage === "zh" ? `ISO 6520-1 缺欠代码 ${row.code}，表 1 第 ${row.item} 项` : `ISO 6520-1 code ${row.code}, Table 1 item ${row.item}`;
    return [`${row.name} (${reference})`, row.decision, row.remark, row.note].filter(Boolean).join(" · ");
  }), detail.context].join("\n\n");
  return { covered: true, generated: false, answer, reviewed: { ...detail, rows }, matches: [card] };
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
  return json({ answer: translated, answerText: translated, covered: true, generated: true, matches }, 200, origin);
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
    const question = query.trim().replace(/未[融溶]合/g, "未熔合");
    const answerLanguage = requestedLanguage === undefined ? questionLanguage(question) : requestedLanguage;
    if (answerLanguage !== "en" && answerLanguage !== "zh") {
      return json({ error: "Answer language must be en or zh" }, 400, origin);
    }
    const boundary = iso5817.test(question) && iso5817Boundary(question, answerLanguage);
    if (boundary) return json(await boundaryResponse(env, boundary), 200, origin);

    const table = await reviewedTableAnswer(question, env, answerLanguage);
    if (table) return json(table, 200, origin);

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

    const reviewed = reviewedCrackAnswer(question, matches, answerLanguage);
    if (reviewed) return json(reviewed, 200, origin);

    const answer = await completeAnswer(env.AI, buildMessages(question, matches, answerLanguage), answerLanguage);
    if (!answer) return json({ error: "Complete answer unavailable" }, 503, origin);

    return json({
      dataBackend: "Cloudflare Vectorize + D1", embeddingModel, generationModel, covered: true,
      generated: true, answer, answerText: answer, matches
    }, 200, origin);
  }
};
