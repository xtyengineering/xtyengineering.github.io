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

export const embeddingText = chunk => {
  const detail = chunk[answerRows] ?? chunk.answer;
  const descriptions = ["zh", "en"].flatMap(language =>
    (detail?.[language]?.rows ?? []).filter(row => row.searchHint).map(row => `${row.name}: ${row.searchHint}`)
  );
  return [
    chunk.title.zh, chunk.title.en,
    ...(descriptions.length ? descriptions : [chunk.text.zh, chunk.text.en, chunk.scope.zh, chunk.scope.en])
  ].join("\n");
};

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

const uncertainIdentification = /是不是|会不会是|算不算|到底是.{0,30}还是|是.{0,18}还是|\b(?:might this be|could (?:it|this) be|is this .{1,32} or)\b/i;
const acceptanceQuestion = /验收|(?:能|可|可以|能不能|可不可以)收|可接受|允许吗|合格吗|超限|\b(?:accept(?:able|ance)?|within (?:the )?limit|allowed|permitted|pass)\b/i;

const fusionQuestion = /未熔合|\b(?:lack of|incomplete) fusion\b/i;
const penetrationQuestion = /未焊透|\b(?:lack of|incomplete) (?:root )?penetration\b/i;

const reviewedTableItems = [
  { item: "1.3", codes: ["2017"], card: "surface-pores", name: /表面气孔|单个(?:焊缝)?根部气孔|\bsurface (?:pores?|porosity)\b|\b(?:a|single|individual) pore (?:at|on) the (?:weld )?root\b/i },
  { item: "1.4", codes: ["2025"], card: "crater-and-shrinkage-cavities", name: /端部(?:弧坑)?缩孔|收弧(?:处|端)?缩孔|\bend[ -]crater[ -]pipes?\b/i },
  { item: "1.5", variant: "surface", codes: ["401"], card: "lack-of-fusion", name: /表面未熔合|\bsurface (?:lack of|incomplete) fusion\b/i },
  { item: "1.5", variant: "micro", codes: ["4014"], card: "lack-of-fusion", name: /显微未熔合|\bmicro[ -]?(?:lack of|incomplete) fusion\b/i },
  { item: "1.6", codes: ["4021"], card: "lack-of-penetration", name: /单面.{0,10}全(?:熔|焊)透|单面.{0,10}对接.{0,10}全(?:熔|焊)透|\bsingle[ -]sid(?:ed|e)\b.{0,35}\b(?:full[ -]penetration|butt)\b/i },
  { item: "1.7", codes: ["5011", "5012"], card: "undercut-and-grooves", name: /咬边|\bundercut\b/i },
  { item: "1.8", codes: ["5013"], card: "undercut-and-grooves", name: /收缩沟槽|\bshrinkage grooves?\b/i },
  { item: "1.9", codes: ["502"], card: "weld-profile", name: /正面余高|对接焊缝余高|\bexcess weld metal\b|\bface reinforcement\b/i },
  { item: "1.10", codes: ["503"], card: "weld-profile", name: /角焊缝.{0,6}(?:凸起|凸度)|过度凸起|\bexcessive convexity\b/i },
  { item: "1.11", codes: ["504"], card: "weld-profile", name: /背面余高|焊根余高|过量熔透|过度熔透|\bexcessive (?:root )?penetration\b/i },
  { item: "1.12", variant: "butt", codes: ["505"], card: "weld-profile", name: /对接.{0,12}焊趾|焊趾.{0,12}对接|\bbutt.{0,28}weld toe\b|\bweld toe.{0,28}\bbutt\b/i },
  { item: "1.12", variant: "fillet", codes: ["505"], card: "weld-profile", name: /角焊缝.{0,12}焊趾|焊趾.{0,12}角焊缝|\bfillet.{0,28}weld toe\b|\bweld toe.{0,28}\bfillet\b/i },
  { item: "1.13", codes: ["506"], card: "surface-discontinuities", name: /焊瘤|搭接缺欠|\boverlap imperfection\b|\bweld overlap\b|^overlap$/i },
  { item: "1.14", codes: ["509", "511"], card: "root-concavity-sagging", name: /下坠|坡口未填满|未填满坡口|\bsagging\b|\bincompletely filled grooves?\b/i },
  { item: "1.15", codes: ["510"], card: "surface-discontinuities", qualitative: true, name: /烧穿|\bburn[ -]?through\b/i },
  { item: "1.16", codes: ["512"], card: "weld-profile", name: /不等焊脚|焊脚.{0,6}(?:不对称|差值)|\bunequal (?:fillet )?(?:weld )?legs?\b|\bfillet (?:weld )?asymmetry\b/i },
  { item: "1.17", codes: ["515"], card: "root-concavity-sagging", name: /根部凹陷|\broot concavity\b/i },
  { item: "1.18", codes: ["516"], card: "surface-pores", name: /根部气孔|海绵(?:状|样|一样)|\broot porosity\b|\bspongy (?:formation|pores?|porosity)\b/i },
  { item: "1.19", codes: ["517"], card: "surface-discontinuities", qualitative: true, name: /再起弧(?:缺欠|缺陷|不良|处|接头)?|重新起弧.{0,10}(?:缺欠|缺陷|不良|接头|验收)|起弧接头不良|\bpoor (?:weld )?restarts?\b|\brestart imperfections?\b/i },
  { item: "1.20", codes: ["5213"], card: "weld-profile", name: /焊喉(?:厚度)?(?:不足|偏小|过薄)|\binsufficient throat thickness\b/i },
  { item: "1.21", codes: ["5214"], card: "weld-profile", name: /焊喉(?:厚度)?(?:过大|过厚|偏大)|\bexcessive throat thickness\b/i },
  { item: "1.22", codes: ["601"], card: "surface-discontinuities", qualitative: true, name: /电弧擦伤|引弧擦伤|电弧灼伤|误引弧|\bstray arcs?\b|\barc strikes?\b/i },
  { item: "1.23", codes: ["602"], card: "surface-discontinuities", qualitative: true, name: /飞溅|\bspatter\b/i },
  { item: "1.24", codes: ["610"], card: "surface-discontinuities", qualitative: true, name: /回火色|热变色|可见氧化膜|\btemper colou?rs?\b|\bvisible oxide films?\b|\bheat tint\b/i },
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
  { item: "2.13", variant: "full", codes: ["402"], card: "lack-of-penetration", name: /(?:全(?:熔|焊)透).{0,16}(?:对接|T\s*[形型])|(?:对接|T\s*[形型]).{0,16}全(?:熔|焊)透|\bfull[ -]penetration\b.{0,22}\b(?:butt|T[ -]joint)\b/i },
  { item: "3.1", variant: "longitudinal", codes: ["507", "5071"], card: "linear-misalignment", name: /^(?=.*(?:错边|错口|\bmisalignment\b))(?=.*(?:纵缝|纵向|\blongitudinal\b))/is },
  { item: "3.1", variant: "circumferential", codes: ["507", "5072"], card: "linear-misalignment", name: /^(?=.*(?:错边|错口|\bmisalignment\b))(?=.*(?:环缝|环向|\bcircumferential\b))/is },
  { item: "3.2", codes: ["617"], card: "fillet-root-gap", name: /角焊缝.{0,20}(?:根部|装配|组对)间隙|(?:根部|装配|组对)间隙.{0,15}角焊缝|\bfillet.{0,24}(?:root|fit[ -]?up) gap|\broot gap.{0,24}fillet/i },
  { item: "4.1", codes: [], card: "multiple-imperfections", name: /同一.{0,5}横截面.{0,20}(?:多重|缺欠|高度)|横截面.{0,12}(?:总高度|多重缺欠)|\bsame cross[ -]section\b.{0,28}(?:multiple|imperfections?)|\bmultiple imperfections.{0,22}same cross[ -]section\b/i },
  { item: "4.2", codes: [], card: "multiple-imperfections", name: /纵向(?:投影|截面)?面积|纵向(?:的)?(?:投影|截面)面积|连接面积|\blongitudinal (?:projected|cross-sectional|evaluation) area\b|\bconnecting area\b/i }
];

const tableOverviews = [
  [/气孔|\b(?:porosity|(?:gas|weld) pores?)\b/i, ["1.3", "1.18", "2.3", "2.4", "2.5"]],
  [/焊缝余高|余高(?:限值|标准)|\bweld reinforcement\b/i, ["1.9", "1.10", "1.11"]],
  [/焊趾角(?:度)?|\bweld toe angle\b/i, ["1.12"]],
  [/焊喉(?:厚度)?(?:限值|尺寸|(?:怎么|如何)?验收)|\bthroat thickness (?:limits?|acceptance)\b/i, ["1.20", "1.21"]],
  [/焊缝外形|焊缝外观尺寸|\bweld (?:profile|shape)\b/i, ["1.7", "1.8", "1.9", "1.10", "1.11", "1.12", "1.13", "1.14", "1.16", "1.17", "1.20", "1.21"]],
  [/(?:其他|其余)表面缺欠|\bother surface imperfections?\b/i, ["1.15", "1.19", "1.22", "1.23", "1.24"]],
  [/内部缩孔|\binternal (?:shrinkage )?cavit(?:y|ies)\b/i, ["2.7", "2.8"]],
  [/金属夹杂|\bmetallic inclusions?\b/i, ["2.10", "2.11"]],
  [/夹杂|\binclusions?\b/i, ["2.9", "2.10", "2.11"]],
  [/接头几何|\bjoint geometry\b/i, ["3.1", "3.2"]],
  [/错边|错口|\blinear misalignment\b/i, ["3.1"]],
  [/多重缺欠|多重缺陷|缺欠.{0,5}合并|\bmultiple imperfections\b/i, ["4.1", "4.2"]]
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

const caseMeasurement = (question, label, unit = "mm\\b|毫米") => {
  const values = [...question.matchAll(new RegExp(`(?:${label})\\s*(?:[=:：＝]|为|是|\\bis\\b|\\bof\\b)?\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:${unit})`, "gi"))]
    .map(([, value]) => Number(value.replace(",", ".")));
  return new Set(values).size === 1 ? values[0] : null;
};

const thicknessLabel = "\\bt\\s*[=＝]|板厚|壁厚|\\b(?:plate|wall) thickness\\b";
const thinnerThickness = question => {
  const pair = question.match(/(?:板厚|壁厚|\bthickness(?:es)?\b)\s*(?:分别)?\s*(?:为|是|[:：=]|are|of)?\s*(\d+(?:[.,]\d+)?)\s*(?:mm|毫米)?\s*(?:和|与|及|、|and)\s*(?:(?:板厚|壁厚)\s*)?(\d+(?:[.,]\d+)?)\s*(?:mm\b|毫米)/i);
  return pair ? Math.min(...pair.slice(1).map(value => Number(value.replace(",", ".")))) : caseMeasurement(question, thicknessLabel);
};

const specifiedQualityLevel = question => {
  const levels = [...question.matchAll(/(?:\b(?:quality\s+)?level\s*([BCD])\b|\b([BCD])\s*级)/gi)]
    .map(([, en, cn]) => (en ?? cn).toUpperCase());
  return new Set(levels).size === 1 ? levels[0] : null;
};

const geometricAssessment = (question, row, language) => {
  const zh = language === "zh";
  const level = specifiedQualityLevel(question);
  if (!level) return null;
  const ref = `[${row.citation}]`;
  const t = row.item === "3.1" ? thinnerThickness(question) : caseMeasurement(question, thicknessLabel);
  const { bands, metric, smooth } = row.geometry;
  if (row.item === "3.1" && t !== null && t < 0.5) return zh
    ? `较薄件 t = ${t} mm，小于 0.5 mm，超出本项适用范围。${ref}`
    : `The thinner part has t = ${t} mm, below this item's 0.5 mm scope threshold. ${ref}`;
  if (bands.length > 1 && t === null) return zh ? `须先确认名义板厚或壁厚 t，才能选定限值。${ref}` : `Confirm nominal plate or wall thickness t before selecting the limit. ${ref}`;
  const rule = bands.find(band => band.maxT === undefined || t <= band.maxT).levels[level];
  if (row.item === "1.12" && row.variant === "butt" && /焊根|根部|\b(?:weld )?root\b/i.test(question)) return zh
    ? `第 1.12 项的对接焊缝焊趾角判据不适用于焊根。${ref}`
    : `The butt-weld toe-angle criterion in item 1.12 does not apply to the root. ${ref}`;
  if (row.item === "1.16" && /(?:设计|图纸)(?:已|明确|已明确)?规定(?:采用)?不对称角焊缝|\basymmetric fillet weld (?:is|was) specified\b/i.test(question)) return zh
    ? `设计已规定不对称角焊缝，此情形不适用第 1.16 项。${ref}`
    : `The design specifies an asymmetric fillet weld, so item 1.16 does not apply. ${ref}`;
  if (row.item === "1.20" && /(?:已证明|已证实).{0,12}(?:更大|更深)熔深|\bdemonstrated greater penetration\b/i.test(question)) return zh
    ? `已证明可获得更大熔深的焊接方法不适用第 1.20 项。${ref}`
    : `Item 1.20 does not apply to a welding process with demonstrated greater penetration. ${ref}`;
  if (rule.deny) return zh ? `表中 ${level} 级在此厚度档不允许该缺欠。${ref}` : `The table does not permit this imperfection at level ${level} in this thickness band. ${ref}`;
  if (rule.allow) return null;
  if (metric === "angle") {
    const angles = [...question.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:°|度|degrees?\b)/gi)].map(([, value]) => Number(value.replace(",", ".")));
    const minimum = zh ? `${level} 级的最小焊趾角为 ${rule.minimum}°。${ref}` : `The level ${level} minimum toe angle is ${rule.minimum}°. ${ref}`;
    if (angles.some(value => value < rule.minimum)) return `${minimum}\n\n${zh ? "给出的角度低于最小值。" : "A stated angle is below the minimum."}`;
    const both = row.variant === "fillet" && angles.length < 2;
    return `${minimum}\n\n${zh ? both ? "角焊缝两侧焊趾都须满足该最小角度。" : "按对应图示核查实测焊趾角。" : both ? "Check the toe angle on both sides of the fillet weld." : "Check the measurements against the applicable sketch."}`;
  }
  const labels = {
    b: "\\bb\\s*[=＝]|余高宽度|焊缝宽度|熔透宽度|\\b(?:reinforcement|weld) width\\b",
    a: "\\ba\\s*[=＝]|名义焊喉(?:厚度)?|\\bnominal (?:fillet )?throat(?: thickness)?\\b",
    aA: "\\baA\\s*[=＝]|实际焊喉(?:厚度)?|\\bactual (?:fillet )?throat(?: thickness)?\\b"
  };
  const base = rule.base === "t" ? t : rule.base ? caseMeasurement(question, labels[rule.base]) : 0;
  if (base === null) return zh ? `还需提供计算基准 ${rule.base}，才能求出高度或深度上限。${ref}` : `Provide the reference dimension ${rule.base} to calculate the height or depth limit. ${ref}`;
  const limit = Number(Math.min(rule.coefficient * base + rule.add, rule.cap ?? Infinity).toFixed(8));
  const h = caseMeasurement(question, "\\bh\\s*[=＝]|实测(?:高度|深度|差值|间隙)|咬边深度|凹陷深度|凸起高度|缺欠高度|焊脚(?:尺寸)?差|错边量|根部间隙|组对间隙|\\b(?:measured|undercut|concavity) (?:height|depth)\\b|\\b(?:root gap|misalignment)\\b");
  const result = zh ? `${level} 级的 h 上限为 ${limit} mm。${ref}` : `The level ${level} limit for h is ${limit} mm. ${ref}`;
  const eligibility = row.item === "1.16" ? (zh ? "仅适用于设计未规定不对称角焊缝的情况。" : "This applies where an asymmetric fillet weld has not been specified.")
    : row.item === "1.20" ? (zh ? "该项不适用于已证明可获得更大熔深的焊接方法。" : "This item does not apply to processes with demonstrated greater penetration.")
    : row.item === "3.1" && t !== null ? (zh ? `计算基准取较薄件厚度 t = ${t} mm。` : `Use t = ${t} mm, the thickness of the thinner part.`)
    : row.item === "3.2" && h !== null && h > limit ? (zh ? "原表仅说明某些情况下可相应增加焊喉补偿，不能仅凭当前尺寸确认可接受。" : "The table allows compensating by increasing throat thickness in certain cases. The stated dimensions alone do not establish that compensation is acceptable.") : "";
  const short = rule.short ? (zh ? "还须满足短缺欠条件。" : "The short-imperfection condition also applies.") : "";
  const transition = smooth ? (zh ? "还须满足平滑过渡要求。" : "A smooth transition is also required.") : "";
  const measurement = h === null ? "" : zh
    ? `实测 h = ${h} mm，${h > limit ? "超过" : "在"}该尺寸上限${h > limit ? "。" : "以内。"}`
    : `Measured h = ${h} mm ${h > limit ? "exceeds" : "is within"} this dimensional limit.`;
  return [result, measurement, eligibility, short, transition].filter(Boolean).join("\n\n");
};

const fusionPenetrationAssessment = (question, row, language) => {
  const zh = language === "zh";
  const level = specifiedQualityLevel(question);
  if (!level) return null;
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

const multipleImperfectionAssessment = (question, row, language) => {
  const zh = language === "zh";
  const ref = `[${row.citation}]`;
  if (/(?:单项|单个缺欠|单个缺陷).{0,15}(?:已超限|超出限值|不合格)|\b(?:one|an) individual imperfection.{0,24}(?:fails|exceeds)\b/i.test(question)) return zh
    ? `单项已经超限，不能用第 ${row.item} 项的组合限值放行。第 5 条要求先满足每一项缺欠的单项判据。${ref}`
    : `A failed individual imperfection cannot be accepted using item ${row.item}'s combined criterion. Clause 5 requires individual limits to be met first. ${ref}`;

  const level = specifiedQualityLevel(question);
  if (!level) return null;
  const prerequisite = zh ? "此比较以每处缺欠已满足单项限值为前提。" : "This comparison assumes that each imperfection meets its individual limit.";
  if (row.item === "4.1") {
    const t = caseMeasurement(question, thicknessLabel);
    if (t === null) return null;
    if (t <= 3) return zh ? `板厚 t = ${t} mm，B、C、D 级均不允许第 4.1 项所述的组合。${ref}` : `At t = ${t} mm, no quality level permits the combination described in item 4.1. ${ref}`;
    const height = caseMeasurement(question, "总高度|高度总和|Σ\\s*h|\\b(?:total|sum of) imperfection height\\b");
    const a = caseMeasurement(question, "\\ba\\s*[=＝]|名义焊喉(?:厚度)?|\\bnominal (?:fillet )?throat(?: thickness)?\\b");
    const fillet = /角焊缝|\bfillet[ -]weld\b/i.test(question);
    const butt = /对接焊缝|\bbutt[ -]weld\b/i.test(question);
    if (height === null || fillet === butt || (fillet && a === null)) return null;
    const factor = { B: 0.2, C: 0.3, D: 0.4 }[level];
    const limit = Number((factor * (fillet ? a : t)).toFixed(8));
    const exceeds = height > limit;
    return zh
      ? `${level} 级总高度上限为 ${factor} × ${fillet ? "a" : "t"} = ${limit} mm；给出的 Σh = ${height} mm${exceeds ? "，超过上限" : "，在上限以内"}。${ref}\n\n${prerequisite}`
      : `The level ${level} total-height limit is ${factor} × ${fillet ? "a" : "t"} = ${limit} mm. The stated Σh = ${height} mm ${exceeds ? "exceeds the limit" : "is within the limit"}. ${ref}\n\n${prerequisite}`;
  }

  const limit = { B: 4, C: 8, D: 16 }[level];
  let percentage = caseMeasurement(question, "(?:合并后)?(?:缺欠)?面积(?:百分率|占比|率)|\\b(?:combined )?(?:imperfection )?area percentage\\b", "%|％");
  let working = "";
  if (percentage === null) {
    if (/[hl][₃-₉3-9]|三[处个]|\bthree imperfections\b/i.test(question)) return null;
    const [h1, h2, l1, l2, gap, lp, wp] = ["h[₁1]", "h[₂2]", "l[₁1]", "l[₂2]", "间距|\\b(?:gap|spacing)\\b|\\bD\\s*[=＝]", "l[_ ]?p", "w[_ ]?p"]
      .map(label => caseMeasurement(question, label));
    if ([h1, h2, l1, l2, gap, lp, wp].includes(null) || lp <= 0 || wp <= 0) return null;
    const shorter = Math.min(l1, l2);
    if (gap === shorter) return zh
      ? `图示分别列出间距大于和小于较短缺欠长度的情形。给出的间距恰等于较短长度，请核对项目采用的判定依据。${ref}`
      : `The sketches show spacing greater than and less than the shorter length. The stated spacing equals that length; confirm the project's applicable interpretation. ${ref}`;
    const merge = gap < shorter;
    const connecting = merge ? (h1 + h2) / 2 * gap : 0;
    const total = h1 * l1 + h2 * l2 + connecting;
    const area = lp * wp;
    percentage = total / area * 100;
    working = zh
      ? `间距 ${gap} mm ${merge ? "小于" : "大于"}较短缺欠长度 ${shorter} mm${merge ? `，需计入连接面积 ${Number(connecting.toFixed(6))} mm²` : "，按情况 1 加总"}。计入的缺欠总面积为 ${Number(total.toFixed(6))} mm²，评定区域面积为 ${area} mm²。\n\n`
      : `Spacing of ${gap} mm is ${merge ? "less" : "greater"} than the shorter length of ${shorter} mm${merge ? `, so include a connecting area of ${Number(connecting.toFixed(6))} mm²` : ", so use case 1"}. The summed imperfection area is ${Number(total.toFixed(6))} mm² and the evaluation area is ${area} mm².\n\n`;
  }
  const displayed = Number(percentage.toFixed(6));
  const exceeds = percentage > limit;
  return zh
    ? `${working}第 4.2 项 ${level} 级的面积占比上限为 ${limit}%；${displayed}%${exceeds ? "超过上限" : "在上限以内"}。${ref}\n\n${prerequisite}`
    : `${working}The item 4.2 level ${level} maximum is ${limit}%. The area percentage of ${displayed}% ${exceeds ? "exceeds the limit" : "is within the limit"}. ${ref}\n\n${prerequisite}`;
};

const annexAQuestion = /附[录件]\s*A(?![a-z0-9])|\bannex\s+A\b/i;
const porosityPercentage = /(?:气孔|孔隙).{0,12}(?:面积(?:占比|率|百分比)|百分(?:比|率))|\b(?:porosity percentage|(?:pore|porosity) area (?:percentage|fraction))\b/i;
const annexBQuestion = /附[录件]\s*B(?![a-z0-9])|表\s*B\.1|\b(?:annex\s+B|table\s+B\.1|C\s*63|B\s*(?:90|125)|FAT\s*(?:63|90|125))\b|(?:钢焊缝|焊缝).{0,10}疲劳.{0,12}(?:验收|缺欠|判据|附加)|\bfatigue\b.{0,40}\b(?:weld acceptance|imperfection criteria|additional criteria)\b/i;
const fatigueTopics = [
  ["root", /(?:设计|焊根侧?)熔深|部分[熔焊]透|\b(?:design penetration|partial[ -]penetration)\b|\bB\.4\b/i],
  ["toe", /焊趾|过渡半径|\b(?:toe angle|weld toe|transition radius|5052|B\.3|1\.12)\b/i],
  ["alignment", /错[边位]|\b(?:misalignment|5071|5072|508|3\.1|3\.3)\b/i],
  ["pores", /气孔|孔隙|\b(?:porosity|pores?|201[1-4]|2\.[3-5])\b/i],
  ["internal", /空腔|虫孔|夹杂|夹渣|\b(?:cavit(?:y|ies)|wormholes?|inclusions?|201[56]|30[0-3]|2\.[69])\b/i],
  ["surface", /咬边|收缩沟槽|下塌|未填满|凹陷|飞溅|余高|凸度|熔透过量|(?:显微)?未熔合|焊脚|\b(?:undercut|shrinkage groove|sagging|incompletely filled|concavity|spatter|reinforcement|excess(?:ive)? weld metal|convexity|excessive penetration|micro lack of fusion|asymmetry|1\.(?:[57-9]|1[01467]|23))\b/i]
];

const porosityAssessment = (question, zh) => {
  const areaUnit = "mm(?:²|\\^?2\\b)|平方毫米";
  const pore = caseMeasurement(question, "气孔(?:总)?面积|孔隙总面积|\\b(?:total )?pore area\\b", areaUnit);
  const evaluation = caseMeasurement(question, "评定(?:区域)?面积|\\bevaluation area\\b", areaUnit);
  if (pore === null && evaluation === null) return zh
    ? "算例：评定面积为 200 mm²，计入的气孔总面积为 8 mm²，气孔面积占比 = 8 ÷ 200 × 100% = 4%。[1]"
    : "Example: an evaluation area of 200 mm² and a counted pore area of 8 mm² give 8 ÷ 200 × 100% = 4%. [1]";
  if (pore === null || evaluation === null || evaluation <= 0 || pore > evaluation) return zh
    ? "请给出同一评定区域的气孔总面积和评定面积。评定面积应大于零，计入的气孔总面积不得大于评定面积。[1]"
    : "Supply the counted pore area and the evaluation area for the same region. The evaluation area must be positive and the counted pore area cannot exceed it. [1]";
  const percentage = Number((pore / evaluation * 100).toFixed(6));
  return zh
    ? `气孔面积占比 = ${pore} ÷ ${evaluation} × 100% = ${percentage}%。这个结果用于和适用条目的限值比较，验收还要检查该条目的其他条件。[1]`
    : `Pore area percentage = ${pore} ÷ ${evaluation} × 100% = ${percentage}%. Compare it with the applicable limit and check the remaining conditions for acceptance. [1]`;
};

const fatigueAssessment = (question, topics, zh) => {
  const levels = [...new Set([...question.matchAll(/\b(B\s*(?:90|125)|C\s*63)\b/gi)]
    .map(([, level]) => level.replace(/\s/g, "").toUpperCase()))];
  if (levels.length !== 1) return null;
  const [level] = levels;
  if (level === "B125" && /角焊缝|\bfillet weld\b/i.test(question)) return zh
    ? "附录 B.2 排除角焊缝，不能用 B125 判定这个角焊缝。请核对图纸指定的接头和等级。[1]"
    : "Annex B.2 excludes fillet welds from B125. Check the joint and designation specified on the drawing. [1]";
  if (!topics.includes("toe") || level === "C63") return null;
  const radius = caseMeasurement(question, "\\br\\s*[=＝]|(?:焊趾|过渡)半径|\\b(?:toe|transition) radius\\b");
  const thickness = caseMeasurement(question, thicknessLabel);
  if (radius === null || thickness === null || thickness <= 3) return null;
  const minimum = level === "B90" ? 1 : 4;
  return zh
    ? `t = ${thickness} mm，表 B.1 对 ${level} 的焊趾半径下限为 ${minimum} mm。实测 r = ${radius} mm，${radius < minimum ? "低于该下限" : "满足该半径要求"}。此处只判定焊趾半径。[1]`
    : `At t = ${thickness} mm, the Table B.1 minimum toe radius for ${level} is ${minimum} mm. The measured r = ${radius} mm ${radius < minimum ? "is below the minimum" : "meets the radius requirement"}. This check covers the toe radius only. [1]`;
};

const annexAnswer = async (question, env, language) => {
  const appendixB = annexBQuestion.test(question);
  const appendixA = annexAQuestion.test(question) || (!appendixB && porosityPercentage.test(question) &&
    /怎么(?:算|计算)|如何(?:计算|求)|计算|算例|\b(?:calculate|compute|example)\b/i.test(question));
  if ((!appendixA && !appendixB) || /\b(?:AWS|ASME|API\s*1104)\b/i.test(question)) return null;
  const boundary = iso5817Boundary(question, language);
  if (boundary) return boundaryResponse(env, boundary);

  const ids = [
    ...(appendixA ? ["iso-5817-2023-annex-a-porosity"] : []),
    ...(appendixB ? ["iso-5817-2023-annex-b-fatigue"] : [])
  ];
  const matches = await getChunksByIds(env.DB, ids);
  if (matches.length !== ids.length) return null;

  const zh = language === "zh";
  const topics = fatigueTopics.filter(([, pattern]) => pattern.test(question)).map(([topic]) => topic);
  const specificPores = [
    ["clustered", /(?:局部|成簇|聚集)气孔|\b(?:clustered|locali[sz]ed) porosity\b|\b2013\b|(?:第\s*2\.4\s*项|\bitem\s+2\.4\b)/i],
    ["uniform", /均布气孔|均匀分布气孔|\buniform(?:ly distributed)? porosity\b|\b201[12]\b|(?:第\s*2\.3\s*项|\bitem\s+2\.3\b)/i],
    ["linear", /线状气孔|\blinear porosity\b|\b2014\b|(?:第\s*2\.5\s*项|\bitem\s+2\.5\b)/i]
  ].filter(([, pattern]) => pattern.test(question)).map(([key]) => key);
  const listCriteria = /(?:表\s*B\.1|\btable\s*B\.1\b)/i.test(question) && /全部|哪些|列出|\b(?:list|all)\b/i.test(question);
  const selected = topics.length ? topics : listCriteria ? fatigueTopics.map(([topic]) => topic) : ["designation", "root"];
  const rows = appendixB ? matches.at(-1)[answerRows][language].rows
    .filter(row => selected.includes(row.key) || (selected.includes("pores") && row.key.startsWith("pores-") &&
      (!specificPores.length || specificPores.includes(row.key.slice("pores-".length)))))
    .map(row => ({ ...row, citation: matches.length })) : [];
  const lead = matches.map((card, index) => `${card.text[language]} [${index + 1}]`).join("\n\n");
  const context = matches.map((card, index) => `${card.scope[language]} [${index + 1}]`).join("\n\n");
  const assessment = appendixA ? porosityAssessment(question, zh) : fatigueAssessment(question, topics, zh);
  const answer = [lead, assessment, ...rows.map(row =>
    [row.name, row.reference, row.decision, row.note, `[${row.citation}]`].filter(Boolean).join(" · ")
  ), context].filter(Boolean).join("\n\n");
  return { covered: true, generated: false, answer, reviewed: { annex: true, forceTable: rows.length > 0, lead, context, rows, assessment }, matches };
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
  return formatDefectAnswer(question, env, answerLanguage, matches, rows, selected);
};

const formatDefectAnswer = async (question, env, answerLanguage, matches, rows, selected, semantic = false) => {
  const zh = answerLanguage === "zh";
  const lead = semantic
    ? zh ? "按你的描述，建议先核对下列缺欠。表中的限值以确认缺欠类型和适用条件为前提。"
      : "Your description points to the imperfection below. Confirm its type and applicability before using the limits."
    : zh ? "ISO 5817:2023 表 1 的相关缺欠与验收条件如下。" : "Relevant imperfections and acceptance criteria from ISO 5817:2023 Table 1.";
  const context = zh
    ? "t 为名义板厚或壁厚。先确认缺欠类型、接头和厚度，再按项目指定的质量等级判定。"
    : "t is nominal plate or wall thickness. Confirm the imperfection type, weld type and thickness, then apply the project-specified quality level.";
  const hasDimensions = /(?:\d|[.,]\d)\s*(?:mm\b|毫米|%|°|度|degrees?\b)/i.test(question);
  const assessmentMatches = matches.map((match, index) => {
    const limits = rows.filter(row => row.citation === index + 1)
      .map(row => [row.item, row.name, row.decision, row.remark, row.note].filter(Boolean).join("\n")).join("\n\n");
    return { ...match, text: { ...match.text, [answerLanguage]: `${match.text[answerLanguage]}\n\n${limits}` } };
  });
  const fusionOrPenetration = selected.some(entry => entry.card === "lack-of-fusion" || entry.card === "lack-of-penetration");
  const geometry = rows.some(row => row.geometry);
  const qualitative = selected.some(entry => entry.qualitative);
  const multiple = selected.some(entry => entry.card === "multiple-imperfections");
  const assessment = qualitative ? null : multiple
    ? rows.length === 1 ? multipleImperfectionAssessment(question, rows[0], answerLanguage) : null
    : hasDimensions && geometry
    ? rows.length === 1 && rows[0].geometry ? geometricAssessment(question, rows[0], answerLanguage) : null
    : hasDimensions && fusionOrPenetration
    ? rows.length === 1 ? fusionPenetrationAssessment(question, rows[0], answerLanguage) : null
    : hasDimensions && !semantic ? await completeAnswer(env.AI, buildMessages(question, assessmentMatches, answerLanguage), answerLanguage).catch(() => null) : null;
  const conditionalAssessment = semantic && assessment
    ? `${zh ? "如果现场确认是表中所列缺欠，按你给出的尺寸：" : "If inspection confirms the imperfection below, using the stated measurements:"}\n\n${assessment}`
    : assessment;
  const answer = [conditionalAssessment, lead, ...rows.map(row => [
    `${row.name} (${row.code ? row.code + ", " : ""}${row.item}) [${row.citation}]`, row.decision, row.remark, row.note
  ].filter(Boolean).join("\n")), context].filter(Boolean).join("\n\n");
  return { covered: true, generated: Boolean(assessment) && !fusionOrPenetration && !geometry && !multiple, answer, reviewed: { lead, context, rows, assessment: conditionalAssessment, forceTable: true }, matches };
};

const defectMeasurements = (question, measurements, rows) => {
  if (!measurements || typeof measurements !== "object" || rows.length !== 1) return question;
  const fields = ["t", "h", "aA", "a", "b", "s", "i"];
  const additions = [];
  const used = [];
  for (const field of fields) {
    const excerpt = measurements[field];
    if (typeof excerpt !== "string" || !excerpt) continue;
    const start = question.indexOf(excerpt);
    const end = start + excerpt.length;
    if (start < 0 || used.some(([left, right]) => start < right && end > left)) continue;
    const numbers = excerpt.match(/-?\d+(?:[.,]\d+)?/g) ?? [];
    if (numbers.length !== 1 || !/\d\s*(?:mm\b|毫米)/i.test(excerpt) || numbers[0].startsWith("-")) continue;
    additions.push(`${field}=${numbers[0]} mm`);
    used.push([start, end]);
  }
  const pair = measurements.tPair;
  if (rows[0].item === "3.1" && !additions.some(value => value.startsWith("t=")) &&
      typeof pair === "string" && pair && question.includes(pair)) {
    const values = pair.match(/-?\d+(?:[.,]\d+)?/g) ?? [];
    if (values.length === 2 && /\d\s*(?:mm\b|毫米)/i.test(pair) && values.every(value => !value.startsWith("-"))) {
      additions.push(`板厚分别为 ${values[0]} mm 和 ${values[1]} mm`);
    }
  }
  return additions.length ? `${question}\n${additions.join("; ")}` : question;
};

const defectClarification = language => {
  const answer = language === "zh"
    ? "目前的描述还不足以定位到一个确定的缺欠条目。可以补充这是焊缝表面、焊根还是内部的情况，缺欠呈什么形状，以及你是目视还是用其他方法发现的。"
    : "The description is not enough to identify a table item. Describe where it is (weld face, root or inside the weld), its shape, and whether it was found visually or by another inspection method.";
  return { covered: true, generated: false, answer, matches: [] };
};

const semanticDefectAnswer = async (question, env, language, matches) => {
  if (/\b(?:AWS|ASME|API\s*1104|ISO\s*(?!5817\b|6520\b)\d{4,5})\b/i.test(question)) return null;
  const candidates = matches.flatMap(match => {
    if (match.score < minimumScore && !iso5817.test(question)) return [];
    const zhRows = match[answerRows].zh?.rows ?? [];
    const enRows = match[answerRows].en?.rows ?? [];
    return (match[answerRows][language]?.rows ?? []).flatMap((row, index) => {
      if (!row.item || !row.searchHint) return [];
      const search = [...new Set([row.name, zhRows[index]?.searchHint, enRows[index]?.searchHint].filter(Boolean))].join(" / ");
      return [{ row, match, search }];
    });
  });
  if (!candidates.length) return null;
  const firstIsDefect = candidates[0].match === matches[0];
  const resolveUnclear = firstIsDefect && acceptanceQuestion.test(question);
  const fallback = () => resolveUnclear ? defectClarification(language) : null;
  const catalog = candidates.map(({ row, search }, index) => `${index + 1}. ${row.item} ${search}`).join("\n");
  const messages = [
    { role: "system", content: `Map a welding question to supplied ISO 5817 Table 1 imperfection candidates. All observations must come from the user's words. Return JSON only: {"intent":"match|clarify|other","rows":[1],"measurements":{"t":"exact quote"}}. Use match for questions about identifying, comparing or accepting well-described imperfections. Return only relevant candidate numbers, at most three. Do not infer an inspection result, post-weld treatment, or an imperfection from thickness or a request for acceptance alone. Use clarify for a plausible acceptance question with only a vague mark, line, spot or appearance and no distinguishing shape or position, or when the likely imperfection is missing from the catalog. Use other for causes, repairs, inspection methods, or unrelated topics. Do not use an adjacent flaw as a substitute. If useful for a single matched flaw, return exact, unaltered continuous excerpts from the question for explicitly stated measurements. Allowed meanings are t for nominal plate or wall thickness, tPair for two stated plate thicknesses, h for the depth, high-low, gap or other specified measured imperfection dimension, aA for actual throat thickness, a for nominal throat thickness, b for reinforcement width, s for nominal butt weld thickness, and i for penetration. Use only explicit mm measurements. Omit uncertain or missing values. Never copy measurements or claims from this catalog.` },
    { role: "user", content: `Question: ${question}\n\nCandidates:\n${catalog}` }
  ];
  const completion = await env.AI.run(generationModel, {
    messages, max_completion_tokens: 480, temperature: 0, chat_template_kwargs: { enable_thinking: false }
  }).catch(() => null);
  const choice = completion?.choices?.[0];
  const raw = completion?.response || choice?.message?.content;
  if (typeof raw !== "string" || choice?.finish_reason === "length") return fallback();
  let selection;
  try { selection = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, "")); } catch { return fallback(); }
  if (selection?.intent === "clarify") return defectClarification(language);
  if (selection?.intent !== "match" || !Array.isArray(selection.rows) || !selection.rows.length ||
      selection.rows.length > 3 || !selection.rows.every(id => Number.isInteger(id) && candidates[id - 1])) return fallback();
  const chosen = [...new Set(selection.rows)].map(id => candidates[id - 1]);
  const sources = [...new Set(chosen.map(entry => entry.match))];
  const rows = chosen.map(entry => ({ ...entry.row, citation: sources.indexOf(entry.match) + 1 }));
  const ruleEntries = chosen.flatMap(({ row, match }) => reviewedTableItems.filter(entry =>
    `iso-5817-2023-${entry.card}` === match.id && entry.item === row.item && entry.variant === row.variant
  ));
  const assessmentQuestion = defectMeasurements(question, selection.measurements, rows);
  const boundary = iso5817Boundary(assessmentQuestion, language);
  if (boundary) return boundaryResponse(env, boundary);
  return formatDefectAnswer(assessmentQuestion, env, language, sources, rows, ruleEntries, true);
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

    const annex = await annexAnswer(question, env, answerLanguage);
    if (annex) return json(annex, 200, origin);
    const compareDescription = uncertainIdentification.test(question);
    const table = compareDescription ? null : await reviewedTableAnswer(question, env, answerLanguage);
    if (table) return json(table, 200, origin);

    const embeddings = await env.AI.run(embeddingModel, { text: [question] });
    const queryVector = embeddings.data?.[0];
    if (!Array.isArray(queryVector)) throw new Error("Unexpected embedding response");

    const vectorResult = await env.VECTOR_INDEX.query(queryVector, { topK: 10 });
    const vectorMatches = vectorResult.matches || [];
    const chunks = await getChunksByIds(env.DB, vectorMatches.map(match => match.id));
    const scores = new Map(vectorMatches.map(match => [match.id, Number(match.score.toFixed(4))]));
    const retrieved = chunks.map(chunk => ({ ...chunk, score: scores.get(chunk.id) || 0 }));
    const matches = retrieved.slice(0, 3);

    if (!isCovered(matches)) {
      return json({ dataBackend: "Cloudflare Vectorize + D1", embeddingModel, generationModel, covered: false, generated: false, answer: null, matches }, 200, origin);
    }

    const reviewed = compareDescription ? null : reviewedCrackAnswer(question, matches, answerLanguage);
    if (reviewed) return json(reviewed, 200, origin);
    const defect = await semanticDefectAnswer(question, env, answerLanguage, retrieved).catch(() => null);
    if (defect) return json(defect, 200, origin);

    const answer = await completeAnswer(env.AI, buildMessages(question, matches, answerLanguage), answerLanguage);
    if (!answer) return json({ error: "Complete answer unavailable" }, 503, origin);

    return json({
      dataBackend: "Cloudflare Vectorize + D1", embeddingModel, generationModel, covered: true,
      generated: true, answer, answerText: answer, matches
    }, 200, origin);
  }
};
