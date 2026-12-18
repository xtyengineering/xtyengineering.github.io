import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import worker, { buildMessages, isCovered } from "./index.js";

const semanticRow = {
  item: "1.7",
  code: "5011 / 5012",
  name: "连续咬边／间断咬边",
  searchHint: "焊趾边缘沿线的窄槽",
  decision: "B 级在 t > 3 mm 时 h ≤ min(0.05t, 0.5 mm)。",
  geometry: { metric: "h", smooth: true, bands: [{ maxT: 3, levels: { B: { deny: true } } }, { levels: { B: { base: "t", coefficient: 0.05, add: 0, cap: 0.5 } } }] }
};

assert.equal(isCovered([{ score: 0.61 }]), true);
assert.equal(isCovered([{ score: 0.52 }]), false);

const messages = buildMessages("这两份焊接文件有什么区别？", [{
  title: { zh: "文件作用", en: "Document roles" },
  text: { zh: "WPS 是生产指令。", en: "A WPS is a production instruction." },
  scope: { zh: "核对适用标准。", en: "Check the governing standard." },
  source: { page: "BS EN ISO 15609-1:2019", section: "Clause 4" }
}]);
assert.match(messages[0].content, /Answer in Chinese/);
assert.match(messages[0].content, /no Markdown, LaTeX/);
assert.match(messages[1].content, /\[1\]/);
assert.match(messages[1].content, /BS EN ISO 15609-1:2019, Clause 4/);

// Node's Web Crypto omits the Cloudflare timingSafeEqual extension.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const secret = "test-password";
const env = { KB_ACCESS_PASSWORD: secret, KB_ATTEMPTS: { limit: async () => ({ success: true }) } };
const hit = (route, options, bindings = env) => worker.fetch(new Request(`https://example.com${route}`, options), bindings);
const login = value => ({ method: "POST", headers: { Authorization: `Bearer ${value}` } });

const semanticCard = {
  id: "iso-5817-2023-undercut-and-grooves",
  title_zh: "咬边",
  title_en: "Undercut",
  text_zh: `知识卡\nAnswer rows: ${JSON.stringify({ rows: [semanticRow] })}`,
  text_en: `Card\nAnswer rows: ${JSON.stringify({ rows: [{ ...semanticRow, name: "Undercut", searchHint: "Groove along the weld toe" }] })}`,
  scope_zh: "查表时确认适用条件。",
  scope_en: "Confirm applicability.",
  source_page: "ISO 5817:2023",
  source_section: "Table 1, item 1.7",
  source_url: "https://www.iso.org/standard/80209.html"
};
const semanticAsk = (question, selection, score = 0.7) => hit("/search", {
  ...login(secret), body: JSON.stringify({ query: question })
}, {
  ...env,
  DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [semanticCard] }) }) }) },
  VECTOR_INDEX: { query: async () => ({ matches: [{ id: semanticCard.id, score }] }) },
  AI: { run: async (model, input) => {
    if (model.includes("bge-m3")) return { data: [[0.5]] };
    assert.ok(score >= 0.55, "Out-of-scope questions should not invoke the generator");
    assert.match(input.messages[1].content, /焊趾边缘沿线的窄槽/);
    return { response: JSON.stringify(selection) };
  } }
}).then(response => response.json());
const grooveQuestion = "焊道边上像被挖了一条细槽，B级、板厚12毫米，槽深0.6毫米，能收吗？";
const matchedGroove = await semanticAsk(grooveQuestion, {
  intent: "match", rows: [1], measurements: { h: "槽深0.6毫米", t: "板厚12毫米" }
});
assert.equal(matchedGroove.reviewed.rows[0].item, "1.7");
assert.match(matchedGroove.reviewed.assessment, /如果现场确认.*上限为 0\.5 mm.*0\.6 mm，超过/s);
const inventedMeasurement = await semanticAsk(grooveQuestion, {
  intent: "match", rows: [1], measurements: { h: "槽深0.2毫米", t: "板厚12毫米" }
});
assert.doesNotMatch(inventedMeasurement.reviewed.assessment, /实测|0\.2 mm/);
const ambiguousDefect = await semanticAsk("焊道附近有一个异常，能不能收？", { intent: "clarify", rows: [] });
assert.deepEqual(ambiguousDefect.matches, []);
assert.match(ambiguousDefect.answer, /请|可以补充/);
const unclearAssessment = await semanticAsk("焊缝外观不太对，旁边有一道印子，可以收吗？", { intent: "other", rows: [] });
assert.deepEqual(unclearAssessment.matches, []);
assert.match(unclearAssessment.answer, /补充.*形状/);
assert.equal(unclearAssessment.reviewed, undefined);
assert.equal((await semanticAsk("怎么给电脑换硬盘？", {}, 0.43)).covered, false);

assert.equal((await hit("/health")).status, 401);
assert.equal((await hit("/search", { method: "POST" })).status, 401);
assert.equal((await hit("/translate", { method: "POST" })).status, 401);
assert.equal((await hit("/search", login("wrong"))).status, 401);
assert.equal((await hit("/access", login("wrong"))).status, 401);
assert.equal((await hit("/access", login(secret), {})).status, 503);
assert.equal((await hit("/access", login(secret), { ...env, KB_ATTEMPTS: { limit: async () => ({ success: false }) } })).status, 429);
assert.equal((await hit("/search", login(secret))).status, 400); // Authenticated, rejected by query validation.
const granted = await hit("/access", login(secret));
assert.equal(granted.status, 200);
assert.equal(granted.headers.get("Cache-Control"), "no-store");
assert.deepEqual(await granted.json(), { ok: true });
assert.equal((await hit("/admin/reindex", login(secret))).status, 401);

const detailRow = {
  id: "crack-detail",
  title_zh: "裂纹细节",
  title_en: "Crack detail",
  text_zh: "Remarks 2.1: 除另述类别外。\nRemarks 2.2: 通常只有在显微镜下才可见。",
  text_en: "Remarks 2.1: Except for the separately listed types.\nRemarks 2.2: Usually only visible under a microscope.",
  scope_zh: "核对适用标准。",
  scope_en: "Check the governing standard.",
  source_page: "Example standard",
  source_url: "https://example.com",
  source_section: "Table 1, items 2.1 and 2.2"
};
const query = { method: "POST", headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ query: "显微裂纹的要求？" }) };
const searchEnv = generate => ({
  ...env,
  DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [detailRow] }) }) }) },
  VECTOR_INDEX: { query: async () => ({ matches: [{ id: detailRow.id, score: 0.8 }] }) },
  AI: { run: async (model, input) => model.includes("bge-m3") ? { data: [[0.5]] } : generate(input) }
});
const budgets = [];
const full = await hit("/search", query, searchEnv(({ max_completion_tokens: limit, messages: evidence }) => {
  assert.doesNotMatch(evidence[1].content, /^Remarks 2\.2:/m);
  budgets.push(limit);
  if (budgets.length === 1) return { choices: [{ finish_reason: "length", message: { content: "Incomplete text" } }] };
  return { choices: [{ finish_reason: "stop", message: { content: String.raw`表 1 第 2.2 项显微裂纹通常只有在显微镜下才可见，放大倍数 \(\geq 50 \times\) \[1\]。` } }] };
}));
assert.equal(full.status, 200);
assert.deepEqual(budgets, [640, 960]);
const completed = await full.json();
const checked = completed.answer;
assert.match(checked, /≥ 50 × \[1\]/);
assert.match(checked, /第 2\.2 项显微裂纹通常只有在显微镜下才可见/);
assert.doesNotMatch(checked, /Remarks|Incomplete text|\\/);
assert.doesNotMatch(completed.answerText, /Remarks/);

let languageAttempts = 0;
const switched = await hit("/search", {
  ...query,
  body: JSON.stringify({ query: "显微裂纹的要求？", answerLanguage: "en" })
}, searchEnv(({ messages: evidence }) => {
  assert.match(evidence[0].content, /Answer in English/);
  assert.match(evidence[1].content, /显微裂纹的要求/);
  assert.match(evidence[1].content, /Crack detail/);
  assert.doesNotMatch(evidence[1].content, /裂纹细节/);
  languageAttempts += 1;
  if (languageAttempts === 1) return { response: "2.2 显微裂纹 [1]." };
  return { response: "Item 2.2 applies when t >= 0.5 mm. A strict limit h < 3 mm remains strict [1]." };
}));
const switchedAnswer = (await switched.json()).answer;
assert.equal(languageAttempts, 2);
assert.doesNotMatch(switchedAnswer, /Remarks/);
assert.match(switchedAnswer, /t ≥ 0\.5 mm/);
assert.match(switchedAnswer, /h < 3 mm/);
assert.doesNotMatch(switchedAnswer, /[\u3400-\u9fff]/);

const unsupportedLanguage = await hit("/search", {
  ...query,
  body: JSON.stringify({ query: "Microcracks?", answerLanguage: "fr" })
});
assert.equal(unsupportedLanguage.status, 400);

const translationOptions = {
  ...query,
  body: JSON.stringify({
    answerText: "A microcrack under item 2.2 is visible at ≥ 50× magnification. Example limit: h ≤ 0.5 mm [1].",
    answerLanguage: "zh",
    sourceIds: [detailRow.id]
  })
};
let translations = 0;
const translated = await hit("/translate", translationOptions, searchEnv(({ messages: prompt }) => {
  assert.match(prompt[0].content, /Simplified Chinese/);
  assert.match(prompt[0].content, /microcrack = 显微裂纹/);
  assert.match(prompt[1].content, /≥ 50× magnification/);
  translations += 1;
  return { response: translations === 1 ? "2.2 微裂纹在放大倍率 >= 50 倍时可见。示例上限 h < = 0.5 mm [1]。" : "2.2 显微裂纹在放大倍率 >= 50 倍时可见。示例上限 h < = 0.5 mm [1]。" };
}));
assert.equal(translated.status, 200);
const translatedResult = await translated.json();
assert.equal(translations, 2);
assert.equal(translatedResult.answerText, "2.2 显微裂纹在放大倍率 ≥ 50 倍时可见。示例上限 h ≤ 0.5 mm [1]。");
assert.equal(translatedResult.answer, translatedResult.answerText);
assert.equal(translatedResult.matches[0].id, detailRow.id);

const stillTruncated = await hit("/search", query, searchEnv(({ max_completion_tokens: limit }) => ({
  response: "Incomplete text", usage: { completion_tokens: limit }
})));
assert.equal(stillTruncated.status, 503);
assert.deepEqual(await stillTruncated.json(), { error: "Complete answer unavailable" });

const reviewedId = "iso-5817-2023-weld-cracks";
const reviewedRows = [
  { item: "1.1", code: "100", name: "Surface crack", decision: "Not permitted." },
  { item: "1.2", code: "104", name: "Crater crack", decision: "Not permitted." },
  { item: "2.1", code: "100", name: "Internal crack", decision: "Not permitted.", remark: "Except microcracks and crater cracks." },
  { item: "2.2", code: "1001", name: "Microcrack", decision: "Conditional.", remark: "Usually visible only under a microscope." }
];
const reviewedData = { lead: "Table 1 [1]", context: "Check the project criteria.", rows: reviewedRows };
const reviewedRow = { ...detailRow, id: reviewedId, text_en: `Accepted source text\nAnswer rows: ${JSON.stringify(reviewedData)}` };
const getReviewed = (question, generate = () => { throw new Error("Reviewed rows should not be rewritten by the model"); }) => hit("/search", {
  ...query, body: JSON.stringify({ query: question, answerLanguage: "en" })
}, {
  ...searchEnv(generate),
  DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [reviewedRow] }) }) }) },
  VECTOR_INDEX: { query: async () => ({ matches: [{ id: reviewedId, score: 0.8 }] }) }
}).then(response => response.json());
const overview = await getReviewed("What cracks are allowed by ISO 5817:2023?");
assert.deepEqual(overview.reviewed.rows, reviewedRows);
assert.equal(overview.matches[0].text.en, "Accepted source text");
const focused = await getReviewed("Can microcracks be accepted?");
assert.deepEqual(focused.reviewed.rows, [reviewedRows[3]]);
assert.equal(focused.generated, false);
assert.match(focused.answer, /ISO 6520-1 code 1001, Table 1 item 2\.2/);

const scopedEnv = {
  ...env,
  DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ ...detailRow, id: "iso-5817-2023-scope-short-fatigue" }] }) }) }) },
  AI: { run: async () => { throw new Error("An explicit scope mismatch does not need inference"); } }
};
const boundaryFor = (question, answerLanguage) => hit("/search", {
  ...query, body: JSON.stringify({ query: question, answerLanguage })
}, scopedEnv).then(response => response.json());

const thin = await boundaryFor("按 ISO 5817:2023，板厚 t = 0.4 mm，表面裂纹能判 B 级吗？", "zh");
assert.match(thin.answer, /0\.4 mm 小于 0\.5 mm，超出 ISO 5817:2023/);
assert.equal(thin.reviewed, undefined);
const thinEnglish = await boundaryFor("ISO 5817:2023 level B at plate thickness of 0,4 mm?", "en");
assert.match(thinEnglish.answer, /0\.4 mm is below 0\.5 mm and outside the scope/);
const olderEdition = await boundaryFor("What is the microcrack limit in ISO 5817:2014?", "en");
assert.match(olderEdition.answer, /cannot verify the other edition/);
assert.equal(olderEdition.generated, false);
const crackSize = await getReviewed("What about a surface crack 0.4 mm long in a joint under ISO 5817:2023?");
assert.equal(crackSize.reviewed.rows[0].item, "1.1");
const threshold = await getReviewed("Can microcracks be accepted at plate thickness 0.5 mm under ISO 5817:2023?");
assert.equal(threshold.reviewed.rows[0].item, "2.2");
const itemLookup = await getReviewed("What does ISO 5817:2023 Table 1, item 2.1 say?");
assert.deepEqual(itemLookup.reviewed.rows, [reviewedRows[2]]);
const codeLookup = await getReviewed("What does ISO 6520-1 code 100 refer to?");
assert.deepEqual(codeLookup.reviewed.rows, [reviewedRows[0], reviewedRows[2]]);
const craterPipe = await getReviewed("Is an end crater pipe with d = 2.1 mm acceptable?", () => ({ response: "Use the end crater pipe criteria [1]." }));
assert.equal(craterPipe.reviewed, undefined);
const measuredDepth = await getReviewed("Is a depth of 2.1 mm acceptable?", () => ({ response: "Identify the imperfection first [1]." }));
assert.equal(measuredDepth.reviewed, undefined);

const poreCard = (id, items) => ({
  ...detailRow, id: `iso-5817-2023-${id}`,
  text_en: `Card text\nAnswer rows: ${JSON.stringify({ rows: items.map(entry => ({ ...(typeof entry === "string" ? { item: entry } : entry), name: "Reviewed imperfection", decision: "Reviewed limit", remark: "Reviewed remark" })) })}`,
  text_zh: `知识卡\nAnswer rows: ${JSON.stringify({ rows: items.map(entry => ({ ...(typeof entry === "string" ? { item: entry } : entry), name: "已核对缺欠", decision: "核对后的限值", remark: "核对后的备注" })) })}`
});
const poreCards = [
  poreCard("surface-pores", ["1.3", "1.18"]),
  poreCard("internal-porosity", ["2.3", "2.4"]),
  poreCard("linear-porosity-inclusions", ["2.5", "2.6", "2.9", "2.10", "2.11"]),
  poreCard("crater-and-shrinkage-cavities", ["1.4", "2.7", "2.8"]),
  poreCard("lack-of-fusion", [{ item: "1.5", variant: "surface" }, { item: "1.5", variant: "micro" }, "2.12"]),
  poreCard("lack-of-penetration", ["1.6", ...["fillet", "partial", "full"].map(variant => ({ item: "2.13", variant }))]),
  poreCard("undercut-and-grooves", [
    { item: "1.7", geometry: { metric: "h", smooth: true, bands: [{ maxT: 3, levels: { B: { deny: true } } }, { levels: { B: { base: "t", coefficient: 0.05, add: 0, cap: 0.5 } } }] } },
    { item: "1.8", geometry: { metric: "h", smooth: true, bands: [{ maxT: 3, levels: { B: { deny: true } } }, { levels: { B: { base: "t", coefficient: 0.05, add: 0, cap: 0.5, short: true } } }] } }
  ]),
  poreCard("weld-profile", [
    { item: "1.12", variant: "butt", geometry: { metric: "angle", bands: [{ levels: { B: { minimum: 150 } } }] } },
    { item: "1.12", variant: "fillet", geometry: { metric: "angle", bands: [{ levels: { B: { minimum: 110 } } }] } },
    { item: "1.16", geometry: { metric: "h", bands: [{ levels: { B: { base: "aA", coefficient: 0.15, add: 1.5, cap: null } } }] } }
  ]),
  poreCard("surface-discontinuities", ["1.13", "1.15", "1.19", "1.22", "1.23", "1.24"]),
  poreCard("linear-misalignment", [
    { item: "3.1", variant: "longitudinal", geometry: { metric: "h", bands: [{ levels: { B: { base: "t", coefficient: 0.1, add: 0, cap: 3 } } }] } },
    { item: "3.1", variant: "circumferential", geometry: { metric: "h", bands: [{ levels: { B: { base: "t", coefficient: 0.5, add: 0, cap: 2 } } }] } }
  ]),
  poreCard("fillet-root-gap", [
    { item: "3.2", geometry: { metric: "h", bands: [{ maxT: 3, levels: { B: { base: "aA", coefficient: 0.1, add: 0.2, cap: null } } }, { levels: { B: { base: "aA", coefficient: 0.1, add: 0.5, cap: 2 } } }] } }
  ]),
  poreCard("multiple-imperfections", [{ item: "4.1", code: null }, { item: "4.2", code: null }])
];
const annexCard = (key, entries) => {
  const detail = (language, name) => `${name}\nAnswer rows: ${JSON.stringify({
    rows: entries.map(([key, zh, en]) => ({ key, name: language === "zh" ? zh : en, reference: "Annex reference", decision: "Verified criteria" }))
  })}`;
  return {
    ...detailRow,
    id: `iso-5817-2023-annex-${key}`,
    text_zh: detail("zh", "已核对附录"),
    text_en: detail("en", "Checked annex")
  };
};
poreCards.push(
  annexCard("a-porosity", []),
  annexCard("b-fatigue", [
    ["designation", "图纸标记", "Drawing designation"],
    ["root", "设计熔深", "Design penetration"],
    ["toe", "焊趾半径", "Weld toe radius"],
    ["pores-clustered", "局部气孔", "Clustered porosity"],
    ["pores-linear", "线状气孔", "Linear porosity"]
  ])
);
const poreAsk = (question, answerLanguage) => hit("/search", {
  ...query, body: JSON.stringify({ query: question, answerLanguage })
}, {
  ...env,
  DB: { prepare: () => ({ bind: (...ids) => ({ all: async () => ({ results: poreCards.filter(card => ids.includes(card.id)) }) }) }) },
  AI: { run: async (_model, { messages: assessment }) => {
    assert.match(assessment[1].content, /Reviewed remark/);
    return { response: "Check the case dimensions against the reviewed limits [1]." };
  } }
}).then(response => response.json());
const porosityOverview = await poreAsk("焊接缺陷气孔", "zh");
assert.equal(porosityOverview.reviewed.forceTable, true);
assert.deepEqual(porosityOverview.reviewed.rows.map(row => [row.item, row.citation]), [["1.3", 1], ["1.18", 1], ["2.3", 2], ["2.4", 2], ["2.5", 3]]);
assert.equal(porosityOverview.reviewed.rows[0].remark, "核对后的备注");
assert.equal(porosityOverview.generated, false);
const annexA = await poreAsk("附录 A：气孔总面积 8 mm²，评定面积 200 mm²，面积占比多少？", "zh");
assert.match(annexA.reviewed.assessment, /8 ÷ 200 × 100% = 4%/);
assert.deepEqual(annexA.reviewed.rows, []);
const invalidArea = await poreAsk("Annex A, total pore area 8 mm^2, evaluation area 0 mm^2", "en");
assert.match(invalidArea.reviewed.assessment, /must be positive/);
const annexB = await poreAsk("ISO 5817-B90 板厚 t=12 mm，焊趾半径 r=0.8 mm，满足吗？", "zh");
assert.deepEqual(annexB.reviewed.rows.map(row => row.key), ["toe"]);
assert.match(annexB.reviewed.assessment, /0\.8 mm，低于该下限/);
const annexSwitch = await poreAsk("ISO 5817-B90 板厚 t=12 mm，焊趾半径 r=0.8 mm，满足吗？", "en");
assert.equal(annexSwitch.reviewed.rows[0].name, "Weld toe radius");
assert.match(annexSwitch.reviewed.assessment, /minimum toe radius for B90 is 1 mm/);
const excluded = await poreAsk("Can B125 be used to accept a fillet weld?", "en");
assert.match(excluded.reviewed.assessment, /excludes fillet welds/);
const fatiguePores = await poreAsk("B90 气孔面积占比怎么算？", "zh");
assert.deepEqual(fatiguePores.matches.map(match => match.id), ["iso-5817-2023-annex-b-fatigue"]);
assert.deepEqual(fatiguePores.reviewed.rows.map(row => row.key), ["pores-clustered", "pores-linear"]);
const clusteredFatigue = await poreAsk("B90 的局部气孔怎么验收？", "zh");
assert.deepEqual(clusteredFatigue.reviewed.rows.map(row => row.key), ["pores-clustered"]);
const poreComparison = await poreAsk("表面气孔和根部气孔有什么区别？", "zh");
assert.deepEqual(poreComparison.reviewed.rows.map(row => row.item), ["1.3", "1.18"]);
const craterAssessment = await poreAsk("End crater pipe with d = 2.1 mm: can it pass?", "en");
assert.deepEqual(craterAssessment.reviewed.rows.map(row => row.item), ["1.4"]);
assert.match(craterAssessment.reviewed.assessment, /case dimensions/);
const internalCrater = await poreAsk("What is the D limit for an internal crater pipe?", "en");
assert.deepEqual(internalCrater.reviewed.rows.map(row => row.item), ["2.8"]);
const shrinkage = await poreAsk("内部缩孔怎么验收？", "zh");
assert.deepEqual(shrinkage.reviewed.rows.map(row => row.item), ["2.7", "2.8"]);
const inclusions = await poreAsk("夹杂缺欠有哪些验收限值？", "zh");
assert.deepEqual(inclusions.reviewed.rows.map(row => row.item), ["2.9", "2.10", "2.11"]);
const nonCopper = await poreAsk("What if a weld has non-copper inclusions?", "en");
assert.deepEqual(nonCopper.reviewed.rows.map(row => row.item), ["2.10"]);
const copper = await poreAsk("铜夹杂各级都允许吗？", "zh");
assert.deepEqual(copper.reviewed.rows.map(row => row.item), ["2.11"]);
const fusionAndPenetration = await poreAsk("按 ISO 5817:2023，未熔合与未焊透怎么验收？", "zh");
assert.deepEqual(fusionAndPenetration.reviewed.rows.map(row => row.item), ["1.5", "1.5", "1.6", "2.12", "2.13", "2.13", "2.13"]);
const fusionAlias = await poreAsk("未融合的缺陷", "zh");
assert.deepEqual(fusionAlias.reviewed.rows.map(row => row.item), ["1.5", "1.5", "2.12"]);
const sidewallFusionAlias = await poreAsk("侧壁未融合怎么验收？", "zh");
assert.deepEqual(sidewallFusionAlias.reviewed.rows.map(row => row.item), ["2.12"]);
const microFusion = await poreAsk("第 1.5 项显微未熔合，C 级允许吗？", "zh");
assert.deepEqual(microFusion.reviewed.rows.map(row => row.variant), ["micro"]);
const partialPenetration = await poreAsk("ISO 5817:2023 item 2.13: partial-penetration butt joint", "en");
assert.deepEqual(partialPenetration.reviewed.rows.map(row => row.variant), ["partial"]);
const filletRoot = await poreAsk("按 ISO 5817:2023 第 2.13 项，T 形角焊缝根部未焊透如何处理？", "zh");
assert.deepEqual(filletRoot.reviewed.rows.map(row => row.variant), ["fillet"]);
const rootCode = await poreAsk("ISO 6520-1 缺欠代码 4021", "zh");
assert.deepEqual(rootCode.reviewed.rows.map(row => [row.item, row.variant]), [["1.6", undefined], ["2.13", "fillet"]]);
const buttCase = await poreAsk("ISO 5817:2023 item 2.13, level C, partial-penetration butt joint. t = 10 mm, s = 8 mm, measured h = 0.7 mm and it is a short imperfection. Does it meet this item?", "en");
assert.equal(buttCase.generated, false);
assert.match(buttCase.reviewed.assessment, /it meets this item's level C limit/);
assert.match(buttCase.reviewed.assessment, /0\.8 mm/);
const withoutShort = await poreAsk("ISO 5817:2023 item 2.13, level C, partial-penetration butt joint, t = 10 mm, s = 8 mm and h = 0.7 mm. Acceptable?", "en");
assert.match(withoutShort.reviewed.assessment, /short-imperfection condition still needs to be checked/);
const atBoundary = await poreAsk("按 ISO 5817:2023 第 2.13 项，T形角焊缝，板厚 t = 0.5 mm，名义焊喉 a = 4 mm，根部未焊透 h = 0.2 mm 且属于短缺欠。D 级可以按这一行验收吗？", "zh");
assert.match(atBoundary.reviewed.assessment, /t > 0\.5 mm.*不在该行范围内/);
const actualThroatOnly = await poreAsk("ISO 5817:2023 item 2.12, level D, internal lack of fusion in a fillet weld with t=12 mm, actual throat aA=8 mm, h=2 mm. What is the limit?", "en");
assert.match(actualThroatOnly.reviewed.assessment, /reference dimension before calculating/);
const thinUndercut = await poreAsk("ISO 5817:2023 第 1.7 项，B 级咬边，板厚 t=3 mm，高度 h=0.1 mm，可以验收吗？", "zh");
assert.match(thinUndercut.reviewed.assessment, /此厚度档不允许/);
const groove = await poreAsk("ISO 5817:2023 第 1.8 项，收缩沟槽，B级，板厚 t=8 mm，h=0.35 mm。", "zh");
assert.match(groove.reviewed.assessment, /0\.4 mm/);
assert.match(groove.reviewed.assessment, /短缺欠/);
const profileAngle = await poreAsk("ISO 5817:2023 第1.12项，B级角焊缝焊趾角 120° 和 108°，板厚 t=8 mm，合格吗？", "zh");
assert.equal(profileAngle.reviewed.rows[0].variant, "fillet");
assert.match(profileAngle.reviewed.assessment, /110°/);
assert.match(profileAngle.reviewed.assessment, /低于最小值/);
const unequalLegs = await poreAsk("ISO 5817:2023 第 1.16 项，B 级，板厚 t=8 mm，名义焊喉 a=4 mm，实际焊喉 aA=6 mm，焊脚差 h=2.3 mm。", "zh");
assert.match(unequalLegs.reviewed.assessment, /2\.4 mm/);
assert.match(unequalLegs.reviewed.assessment, /上限以内/);
const otherSurface = await poreAsk("按 ISO 5817:2023，其他表面缺欠怎么验收？", "zh");
assert.deepEqual(otherSurface.reviewed.rows.map(row => row.item), ["1.15", "1.19", "1.22", "1.23", "1.24"]);
const restart = await poreAsk("Can a poor restart at level D be accepted?", "en");
assert.deepEqual(restart.reviewed.rows.map(row => row.item), ["1.19"]);
const arc = await poreAsk("母材有误引弧痕迹，和焊缝再起弧缺欠如何区分？", "zh");
assert.deepEqual(arc.reviewed.rows.map(row => row.item), ["1.19", "1.22"]);
const sizedSpatter = await poreAsk("ISO 5817:2023 B 级有直径 0.3 mm 的飞溅，可以接受吗？", "zh");
assert.deepEqual(sizedSpatter.reviewed.rows.map(row => row.item), ["1.23"]);
assert.equal(sizedSpatter.reviewed.assessment, null);
assert.equal(sizedSpatter.generated, false);
const heatTint = await poreAsk("ISO 5817:2023 heat tint acceptance conditions", "en");
assert.deepEqual(heatTint.reviewed.rows.map(row => row.item), ["1.24"]);
const misalignment = await poreAsk("第3.1项 B级板材纵向焊缝错边，板厚分别为12 mm和8 mm，h=0.9 mm。", "zh");
assert.equal(misalignment.reviewed.rows[0].variant, "longitudinal");
assert.match(misalignment.reviewed.assessment, /0\.8 mm/);
assert.match(misalignment.reviewed.assessment, /较薄件厚度 t = 8 mm/);
const rootGap = await poreAsk("第3.2项，B级角焊缝根部间隙 h=1.2 mm，板厚 t=8 mm，实际焊喉 aA=6 mm。", "zh");
assert.match(rootGap.reviewed.assessment, /1\.1 mm/);
assert.match(rootGap.reviewed.assessment, /不能仅凭当前尺寸确认可接受/);
const fourOne = await poreAsk("第 4.1 项 B级，对接焊缝板厚 t=8 mm，横截面缺欠总高度=1.7 mm。", "zh");
assert.match(fourOne.reviewed.assessment, /1\.6 mm.*超过上限/);
const fourTwo = await poreAsk("ISO 5817:2023 第 4.2 项 B级，h1=1 mm, l1=4 mm, h2=1.5 mm, l2=3 mm, D=1 mm, lp=20 mm, wp=10 mm。", "zh");
assert.match(fourTwo.reviewed.assessment, /连接面积 1\.25 mm²/);
assert.match(fourTwo.reviewed.assessment, /4\.875%超过上限/);
assert.doesNotMatch(fourTwo.answer, /null/);
const noAggregateRelease = await poreAsk("第4.2项，一个单项缺欠已超限，合并面积率为3%，B级可接受吗？", "zh");
assert.match(noAggregateRelease.reviewed.assessment, /不能用第 4\.2 项的组合限值放行/);

console.log("PASS: gated access, grounded prompt, readable symbols, complete answers and reviewed crack criteria.");
