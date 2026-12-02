(() => {
  const refs = {
    quality: ["ISO · ISO 3834-2:2021, comprehensive welding quality requirements", "https://www.iso.org/standard/81651.html"],
    coordination: ["ISO · ISO 14731:2019, welding coordination", "https://www.iso.org/standard/68893.html"],
    welder: ["ISO · ISO 9606-1:2012, qualification testing of welders", "https://www.iso.org/standard/54936.html"],
    operator: ["ISO · ISO 14732:2025, qualification of welding operators and weld setters", "https://www.iso.org/standard/82980.html"],
    visual: ["ISO · ISO 17637:2016, visual testing of fusion-welded joints", "https://www.iso.org/standard/67259.html"],
    ndt: ["ISO · ISO 17635:2025, general rules for weld NDT", "https://www.iso.org/standard/85705.html"],
    qualityLevels: ["ISO · ISO 5817:2023, quality levels for weld imperfections", "https://www.iso.org/standard/80209.html"],
    equipment: ["ISO · ISO 17662:2025, calibration, verification and validation of welding equipment", "https://www.iso.org/standard/83737.html"]
  };
  const data = {
    requirements: {
      stage: "01 · INPUTS", zhStage: "01 · 输入条件",
      title: "What Must Be Confirmed Before Welding Planning Starts?", zhTitle: "开始焊接策划前必须确认什么？",
      lead: "A welding solution cannot be selected from the steel grade alone. The contract, drawings, service conditions, governing code and allocation of responsibility establish the real design boundary.",
      zhLead: "焊接方案不能只根据钢级确定。合同、图纸、服役条件、适用规范和职责分工共同构成真正的设计边界。",
      sections: [
        ["Start with document precedence", "List the contract specification, drawings, applicable legislation, product standard, welding code and project supplements. Record their editions and establish which document prevails if requirements conflict. Mixing an ISO qualification range with an AWS acceptance rule without a contractual basis creates an uncontrolled hybrid system."],
        ["Define the joint duty", "Confirm material grade and product form, thickness, joint type, loading, service temperature, fatigue or fracture requirements, corrosion protection, access and inspection category. These inputs influence consumables, toughness, preheat, heat input, testing and acceptance."],
        ["Assign decisions before production", "Name the welding coordinator, designer, Responsible Engineer where applicable, inspection body and persons authorised to approve procedures, deviations and repairs. Approval authority and technical competence are related but are not the same thing."],
        ["Minimum review output", "Issue a short requirements register linking each weld family to material, drawing, WPS route, personnel qualification, inspection plan, acceptance rule and required handover records. Unresolved items become hold points rather than assumptions on the shop floor."]
      ],
      zhSections: [
        ["先确定文件优先顺序", "列出合同技术规格、图纸、适用法规、产品标准、焊接规范和项目补充要求，记录其版本，并明确冲突时哪份文件优先。没有合同依据时，把 ISO 的评定范围与 AWS 的验收规则混用，会形成不可控的混合体系。"],
        ["明确接头的工作条件", "确认材料牌号与产品形式、厚度、接头类型、荷载、服役温度、疲劳或断裂要求、防腐体系、施工空间及检验类别。这些输入会影响焊材、韧性、预热、热输入、试验和验收。"],
        ["生产前分配决策职责", "明确焊接协调人员、设计人员、适用时的负责工程师、检验机构，以及有权批准工艺、偏差和返修的人员。批准权限与技术能力相互关联，但不是同一概念。"],
        ["最低审查输出", "形成简短的要求清单，把每类焊缝与材料、图纸、WPS 路线、人员资格、检验计划、验收规则和交付记录关联起来。未解决事项应成为停检点，而不是由车间自行假设。"]
      ], refs: [refs.quality, refs.coordination]
    },
    personnel: {
      stage: "03 · QUALIFICATION", zhStage: "03 · 资格评定",
      title: "Does a Qualified WPS Mean Any Welder May Use It?", zhTitle: "有合格 WPS 是否代表任何焊工都能使用？",
      lead: "No. Procedure qualification proves a defined welding procedure; personnel qualification demonstrates that a person can perform the applicable welding task within a stated range.",
      zhLead: "不能。工艺评定证明一套明确的焊接工艺；人员资格则证明某个人能够在规定范围内完成相应焊接任务。",
      sections: [
        ["Four different controls", "The WPS controls how the joint is welded. A WPQR/PQR supports the procedure. A welder qualification focuses on manual manipulation skill. An operator or weld setter qualification addresses mechanised or automatic equipment setup and control. None substitutes for the others."],
        ["Check the actual qualification range", "Compare process, product type, weld type, material group, consumable, dimensions, position and backing with the production weld under the governing standard. A valid certificate can still be outside the range needed for a particular joint."],
        ["Continuity is not competence by itself", "Continuity records show that qualification has been maintained under the applicable scheme. They do not prove familiarity with a new robot, power source, joint access or high-strength-steel control plan. Project induction, training and supervised trials may still be necessary."],
        ["Production release", "Before work starts, link each welder or operator ID to the approved WPS and weld family. Prevent assignment when the qualification range, continuity status or task-specific authorisation is unclear."]
      ],
      zhSections: [
        ["四项不同控制", "WPS 控制接头怎样焊；WPQR/PQR 为工艺提供评定证据；焊工资格侧重手工操作技能；操作员或焊机调整工资格针对机械化、自动化设备的设定与控制。四者不能相互替代。"],
        ["核对实际资格范围", "按照适用标准，把焊接方法、产品类型、焊缝类型、材料组别、焊材、尺寸、位置和衬垫与生产焊缝逐项比较。一张有效证书仍可能不覆盖某个具体接头。"],
        ["连续性记录不等于全部能力", "连续性记录表明资格按适用制度得到维持，但不能证明人员熟悉新的机器人、电源、接头空间或高强钢控制计划。项目培训、专项练习和监督试焊仍可能需要。"],
        ["生产放行", "开工前，把每个焊工或操作员编号与批准 WPS 和焊缝类别关联。资格范围、连续性状态或岗位授权不清楚时，不应安排施焊。"]
      ], refs: [refs.welder, refs.operator, refs.coordination]
    },
    "fit-up": {
      stage: "04 · PREPARATION", zhStage: "04 · 生产准备",
      title: "Why Can Fit-up and Tack Welds Decide Final Weld Quality?", zhTitle: "为什么组对与定位焊会决定最终焊缝质量？",
      lead: "The qualified WPS assumes a controllable joint. Root gap, alignment, bevel condition, restraint and temporary welds determine whether that assumption exists in production.",
      zhLead: "经评定的 WPS 以可控接头为前提。根部间隙、错边、坡口状态、拘束和临时焊缝决定了生产中是否具备这个前提。",
      sections: [
        ["Fit-up changes penetration and heat flow", "Excessive or insufficient root gap, incorrect angle, mismatch and local damage alter penetration, bead shape, deposited volume and heat distribution. Forcing parts into position can also increase residual stress and distortion."],
        ["Tack welds are real welds", "A tack incorporated into the final joint should meet the applicable procedure, consumable, preheat, workmanship and defect-removal requirements. Cracked or contaminated tacks must not simply be buried by the production weld."],
        ["Inspect before access is lost", "Confirm joint cleanliness, dimensions, backing, run-on/off pieces, temporary attachments and material identity before welding. The inspection record should identify the weld or drawing location and any approved deviation."],
        ["Practical release check", "Verify joint dimensions against the drawing and WPS; confirm dry, clean surfaces; inspect tacks; check restraint and sequence; and ensure the welder, consumable and temperature controls are ready before release."]
      ],
      zhSections: [
        ["组对会改变熔深与热流", "根部间隙过大或过小、坡口角度错误、错边和局部损伤会改变熔深、焊道形状、熔敷量和热分布。强行装配还可能增加残余应力与变形。"],
        ["定位焊也是真实焊缝", "将保留在最终接头中的定位焊，应满足适用工艺、焊材、预热、外观质量和缺陷清除要求。开裂或污染的定位焊不能直接被正式焊道覆盖。"],
        ["在失去检验条件前检查", "焊接前确认接头清洁度、尺寸、衬垫、引弧／引出板、临时附件和材料标识。检验记录应明确焊缝或图纸位置以及任何批准偏差。"],
        ["实用放行检查", "按图纸和 WPS 核对接头尺寸；确认表面清洁干燥；检查定位焊；核对拘束和顺序；并确认焊工、焊材及温度控制已经准备就绪。"]
      ], refs: [refs.visual, refs.quality]
    },
    temperature: {
      stage: "04 · PREPARATION", zhStage: "04 · 生产准备",
      title: "Where and When Should Preheat and Interpass Temperature Be Measured?", zhTitle: "预热和层间温度应在何时、何处测量？",
      lead: "A temperature value is meaningful only when the WPS defines the limit, measurement position, timing, instrument and response to an out-of-range result.",
      zhLead: "只有 WPS 明确温度限值、测量位置、时机、仪器和超限处置时，一个温度数值才有工程意义。",
      sections: [
        ["Minimum and maximum serve different purposes", "Minimum preheat helps manage cooling and hydrogen-cracking risk. Maximum interpass temperature limits cumulative heating and protects the qualified microstructure and properties. One is not a substitute for the other."],
        ["Measure the joint, not the heat source", "Use the location and distance required by the governing procedure, on representative parent material rather than directly in the flame or arc. Confirm the joint is uniformly heated through the required zone before welding starts."],
        ["Timing matters", "Record preheat immediately before welding and interpass temperature before depositing the next pass, after cleaning as required. Long interruptions, repairs and movement to a cold area can require renewed verification."],
        ["Control the measuring system", "Select a suitable calibrated or verified instrument for the range and surface condition. Record weld ID, time, location and result. If a limit is exceeded, stop and apply the approved disposition; do not edit the record to fit the WPS."]
      ],
      zhSections: [
        ["最低值与最高值作用不同", "最低预热温度用于控制冷却和氢致裂纹风险；最高层间温度用于限制累积加热并保护经评定的组织与性能。两者不能相互替代。"],
        ["测量接头，而不是热源", "按照适用工艺规定的位置和距离，在具有代表性的母材处测量，不要直接对着火焰或电弧取值。开焊前应确认规定区域已均匀达到要求。"],
        ["测量时机很重要", "预热温度应在开焊前记录；层间温度应在必要清理后、下一焊道施焊前测量。长时间中断、返修或转移到低温区域后，可能需要重新确认。"],
        ["控制测量系统", "根据温度范围和表面状况选用合适且经校准或验证的仪器，并记录焊缝编号、时间、位置和结果。超出限值时应停止并按批准方式处置，不能修改记录来迎合 WPS。"]
      ], refs: [refs.equipment, refs.quality]
    },
    repair: {
      stage: "06 · VERIFICATION", zhStage: "06 · 检验验证",
      title: "What Must Happen Before a Rejected Weld Is Repaired?", zhTitle: "不合格焊缝返修前必须完成什么？",
      lead: "Repair is a controlled engineering process, not permission to grind and re-weld until an indication disappears.",
      zhLead: "返修是一项受控工程过程，不是允许反复打磨、补焊直到显示消失。",
      sections: [
        ["Record and classify the nonconformance", "Identify the weld, indication, method, location, size, acceptance criterion and original WPS. Confirm whether the result is truly rejectable under the governing rule before removing evidence."],
        ["Find the cause before choosing the repair", "Review fit-up, parameters, consumables, preheat, sequence, restraint and prior inspection. Repeating the original conditions can reproduce the defect, especially for hydrogen cracking and lack of fusion."],
        ["Approve the repair method", "Define excavation extent and verification, joint preparation, WPS, consumable, preheat, bead sequence, maximum repair cycles and any additional engineering review. Protect adjacent sound material and maintain traceability."],
        ["Re-examine and close", "Inspect the excavation where required, monitor repair welding, apply the specified delay and NDT to the repaired and adjacent zones, then update the weld map and nonconformance record. Closure needs evidence, not only a signature."]
      ],
      zhSections: [
        ["记录并分类不符合项", "明确焊缝、显示、检测方法、位置、尺寸、验收准则和原 WPS。在清除证据前，先确认结果依据适用规则确实需要拒收。"],
        ["选择返修前先找原因", "检查组对、参数、焊材、预热、顺序、拘束和既有检验结果。重复原有条件可能再次产生缺陷，氢致裂纹和未熔合尤其如此。"],
        ["批准返修方法", "明确清除范围及其确认方式、接头准备、WPS、焊材、预热、焊道顺序、最大返修次数和必要的工程复核；同时保护邻近完好材料并保持追溯。"],
        ["复检并关闭", "需要时检查清除区域，监控返修焊接，对返修及邻近区域执行规定等待时间和 NDT，最后更新焊缝图及不符合项记录。关闭需要证据，不能只有签字。"]
      ], refs: [refs.ndt, refs.qualityLevels, refs.quality]
    },
    traceability: {
      stage: "07 · HANDOVER", zhStage: "07 · 交付",
      title: "How Should Material, Weld, Welder and NDT Records Be Linked?", zhTitle: "材料、焊缝、焊工和 NDT 记录如何关联？",
      lead: "Traceability is an evidence chain: a reviewer should be able to move from a finished weld to the material, procedure, personnel, parameters, inspection and disposition behind it.",
      zhLead: "可追溯性是一条证据链：审核人员应能从成品焊缝追溯到背后的材料、工艺、人员、参数、检验和处置。",
      sections: [
        ["Use stable identifiers", "Assign unique material, component and weld IDs that match drawings and weld maps. Transfer material identity after cutting by an approved method and keep the link to the original certificate and heat or plate number."],
        ["Build one record chain", "For each weld, link joint drawing, material IDs, WPS revision, welder/operator ID, date, consumable batch where required, essential production parameters, VT/NDT reports and repair history."],
        ["Control status, not just documents", "The system should show whether a weld is not started, in progress, awaiting hold time, accepted, rejected, under repair or closed. Prevent coating, dispatch or loss of access before the required inspection status is achieved."],
        ["Audit by sampling both directions", "Select a finished weld and trace backward to source evidence; then select a certificate, WPS or NDT report and trace forward to every affected weld. Gaps found in either direction show that the chain is incomplete."]
      ],
      zhSections: [
        ["使用稳定标识", "为材料、构件和焊缝分配与图纸、焊缝图一致的唯一编号。切割后按批准方法移植材料身份，并保持与原始证书及炉号或板号的联系。"],
        ["形成一条记录链", "每条焊缝应关联接头图、材料编号、WPS 版本、焊工／操作员编号、日期、必要时的焊材批次、关键生产参数、VT/NDT 报告和返修历史。"],
        ["控制状态，而不只是保存文件", "系统应显示焊缝处于未开始、进行中、等待时间、已接受、已拒收、返修中或已关闭等状态。在达到规定检验状态前，应防止涂装、发运或失去检验条件。"],
        ["双向抽查", "选一条成品焊缝向后追溯到源证据；再选择一份证书、WPS 或 NDT 报告，向前追溯到所有受影响焊缝。任一方向存在缺口，都说明证据链不完整。"]
      ], refs: [refs.quality, refs.coordination]
    },
    handover: {
      stage: "07 · HANDOVER", zhStage: "07 · 交付",
      title: "What Belongs in a Welding Handover Dossier?", zhTitle: "焊接交付资料包应包括什么？",
      lead: "A handover dossier should demonstrate that the specified welding controls were planned, executed, verified and closed for the delivered product.",
      zhLead: "焊接交付资料包应证明：针对交付产品，规定的焊接控制已经完成策划、执行、验证和关闭。",
      sections: [
        ["Approved basis", "Include the document register, relevant drawings and weld maps, approved WPSs, supporting WPQR/PQRs, welder/operator qualifications and the inspection and test plan. Preserve revision and approval status."],
        ["Production evidence", "Include material certificates and traceability records, consumable records where required, preheat/interpass and parameter records, equipment verification, production test results and authorised deviations."],
        ["Inspection and closure", "Include VT/NDT reports, personnel certification where required, calibration records, nonconformance and repair records, re-examination results and a final weld-status summary."],
        ["Quality before quantity", "Do not fill the dossier with uncontrolled duplicates. Use an index that links each requirement to the current approved record, identifies superseded documents and confirms missing or open items before handover."]
      ],
      zhSections: [
        ["批准依据", "包括文件清单、相关图纸与焊缝图、批准 WPS、支持性的 WPQR/PQR、焊工／操作员资格及检验试验计划，并保留版本和批准状态。"],
        ["生产证据", "包括材料证书与追溯记录、必要时的焊材记录、预热／层间温度及参数记录、设备验证、生产试验结果和已授权偏差。"],
        ["检验与关闭", "包括 VT/NDT 报告、需要时的人员资格、校准记录、不符合项与返修记录、复检结果以及最终焊缝状态汇总。"],
        ["质量优先于数量", "不要用失控的重复文件填满资料包。应通过索引把每项要求关联到当前批准记录，标识已作废文件，并在交付前确认缺失或未关闭事项。"]
      ], refs: [refs.quality, refs.coordination]
    },
    "quality-system": {
      stage: "07 · HANDOVER", zhStage: "07 · 交付",
      title: "What Does a Welding Quality System Control Beyond Inspection?", zhTitle: "焊接质量体系除了检验还控制什么？",
      lead: "Inspection finds some outcomes. A welding quality system controls the conditions that create those outcomes from contract review to final records.",
      zhLead: "检验只能发现部分结果；焊接质量体系则从合同审查到最终记录，控制产生这些结果的全过程条件。",
      sections: [
        ["Review and coordination", "Translate contract requirements into responsibilities, qualified procedures, competent personnel, inspection points and records. Welding coordination ensures that technical decisions are allocated and completed, not left between departments."],
        ["Resources and production control", "Control equipment suitability, maintenance and verification; consumable purchase, storage and issue; parent-material identity; subcontracted welding; WPS availability; environmental conditions; and production monitoring."],
        ["Inspection is one feedback loop", "VT, NDT and mechanical testing verify selected characteristics. Nonconformance data, repair rate and recurring indications should feed back into training, fit-up, procedure review and preventive action."],
        ["Proportion the system to risk", "The required quality level depends on product complexity, consequence of failure, materials, processes and contract. A small workshop can use simple registers and checklists, but the controls still need clear ownership and objective evidence."]
      ],
      zhSections: [
        ["审查与协调", "把合同要求转化为职责、合格工艺、胜任人员、检验点和记录。焊接协调确保技术决定有人负责并得到完成，而不是遗漏在部门之间。"],
        ["资源与生产控制", "控制设备适用性、维护与验证；焊材采购、储存与领用；母材身份；焊接分包；WPS 可获得性；环境条件以及生产监控。"],
        ["检验只是一个反馈环", "VT、NDT 和力学试验验证选定特性。不符合项数据、返修率和重复显示应反馈到培训、组对、工艺审查和预防措施。"],
        ["按风险配置体系", "质量要求取决于产品复杂程度、失效后果、材料、工艺和合同。小型车间可以采用简单清单与台账，但控制仍必须有明确责任人和客观证据。"]
      ], refs: [refs.quality, refs.coordination, refs.equipment]
    }
  };

  const key = new URLSearchParams(location.search).get("topic") || "requirements";
  const item = data[key] || data.requirements;
  const build = (lang) => {
    const zh = lang === "zh";
    const sections = zh ? item.zhSections : item.sections;
    const stage = zh ? item.zhStage : item.stage;
    const title = zh ? item.zhTitle : item.title;
    const lead = zh ? item.zhLead : item.lead;
    const references = item.refs.map(([label, url]) => `<p><a href="${url}" target="_blank" rel="noopener">${label} ↗</a></p>`).join("");
    return `<article class="wrap article"><div class="breadcrumb"><a href="blog.html">${zh ? "博客" : "Blog"}</a> / ${stage}</div><div class="meta"><span class="category">${stage}</span><span>${zh ? "工程问答" : "ENGINEERING QUESTION"}</span></div><h1>${title}</h1><p class="lead">${lead}</p>${sections.map(([heading, body]) => `<h2>${heading}</h2><p>${body}</p>`).join("")}<blockquote>${zh ? "项目决定必须依据合同采用的规范版本、批准工艺和实际生产条件。" : "Project decisions must follow the code edition invoked by the contract, the approved procedure and actual production conditions."}</blockquote><div class="sources"><h2>${zh ? "参考资料" : "References"}</h2>${references}<small>${zh ? "本文为基于公开资料的原创工程解读，不代替标准原文或项目批准。" : "Original engineering interpretation based on public sources; it does not replace the standard text or project approval."}</small></div><a class="back" href="blog.html">${zh ? "← 返回焊接流程" : "← Back to the welding workflow"}</a></article>`;
  };
  document.querySelector("#lifecycle-article").innerHTML = `<div class="lang-en-content" data-i18n-ignore>${build("en")}</div><div class="lang-zh-content" data-i18n-ignore>${build("zh")}</div>`;
  document.title = `${document.documentElement.lang === "zh-CN" ? item.zhTitle : item.title} · XIAO Tingyu`;
})();
