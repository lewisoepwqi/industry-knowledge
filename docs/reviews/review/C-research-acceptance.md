# C — Research Protocol / Agent Prompts / Acceptance 独立对抗审查

审查对象：`spec/industry-knowledge-complete-v0.2/`（04、06、07 为主责；02、03、05、08、09、10、11、12、examples 为交叉参照）
审查基线：PD01–PD06、D01–D08、ED02/ED07/ED08 不可变更；本文件不修改任何已确认决策，所有建议均为实施层约束补充。
审查方法：逐行读取 16 份文件与构造 fixture；每条发现定位到"文件:行号 + 原文片段"；数值结论来自对 04:27/04:77 的算术核对与 Wilson 区间计算；未运行插件、未联网、未修改规格。下文"04:81"指 `04-research-protocol.md` 第 81 行。

---

## 结论摘要

1. 04/06/07 目前**不可冻结**：存在 4 个 blocker，分别横跨预算数值、停止语义、覆盖分母和验收阈值；四者都不是文字润色问题，而是"实现后必然二选一"的语义分裂。
2. 预算：`max_units 4 × 每 Unit 12 次搜索/获取 = 48 > 全局 40`；满返修场景模型调用需 45 > 40；`max_verifier_rounds=2` 使 4 个 Unit 连各验一次都不够（需 4–12 次）。三处均为硬冲突。
3. 停止：`stop_reason` 实为 **8 项**，而"前五项 + 后二类"只覆盖 7 项，`dependency_blocked` 无归属；`saturation` 的两个条件（"实质新增证据""关键来源策略已尝试"）都没有可判定定义。
4. 覆盖：全文没有任何条款规定"谁有权把 required slot 标为 not_applicable"，把必答 slot 标 N/A 即可缩小分母、虚增覆盖率，07:71 的"覆盖≥80%"因此可被游戏化。
5. 来源：转载独立性只有一个 `source_family_id` 名词，没有生成规则、相似度阈值、独立性计数单位；RP07 的 Given 无法构造、Then 无断言对象。
6. 回归：39 项中 **26 项无任何 fixture/断言、7 项仅部分实例化、6 项可执行（15%）**；PRISMA、来源谱系、预算、幂等四个主题各只有 1 项覆盖且均不可执行。
7. 评测：在 07:63 自己的最小样本（20 条抽查、15 条错误）下，≥95% 与 ≥90% 的 Wilson 95% 下界分别只有 0.839 和 0.796；即使是推荐样本（30 条错误）也仅 0.886，**低于 90% 目标**。"严重错误为 0"是不可判定的绝对阈值。
8. 提示词：`prompt_version` 被要求进入评测元数据（06:73），但 artifact envelope（05:47）与 release manifest（05:70）都没有该字段，交付解耦无法归因；且没有任何 prompt 回归测试方法。
9. Verifier 被要求"提交反证到 staging"（06:63），但工具表中 `candidate_submit` 只授予 Researcher（05:113），反证无法落地。
10. 合计 24 条发现：**4 blocker / 14 major / 4 minor / 2 observation**；其中 16 项需用户决策（归为 8 组主题）。
11. 修复路径不需要推翻任何已确认基线：C01–C04 是"补分配规则、判据、授权、统计口径"，C05–C18 是"补 schema、字段、枚举与断言"，C19–C24 是"统一与可选优化"。
12. P1 冻结的前置条件建议：先关闭 C01–C04，并以本文第 2 节矩阵作为 `acceptance-matrix.md` 的输入；否则 L1/L2/L4 的退出条件无法判定。

---

## 发现清单

> 严重性定义：blocker＝不解决则 P1 无法冻结或验收无意义；major＝会导致返工或评测结论不可信；minor＝一致性与可读性；observation＝可选优化。

| ID | 严重性 | 主题 | 证据（文档:行号 + 短引文） | 影响 | 修订建议 | 需用户决策 |
|---|---|---|---|---|---|---|
| **DR-C01** | blocker | Task 全局预算与 Unit 默认预算数值互斥 | 04:27「"max_units": 4, "max_search_calls": 40, "max_fetch_attempts": 40, "max_model_calls": 40 … "max_verifier_rounds": 2」；04:77「每个 Unit 初始默认最多 4 个搜索轮次、12 次搜索调用、12 次获取尝试、8 份入选资料，校验最多 2 次返修」 | 4 Unit 满额时搜索与获取各 48 次、超全局 40；`max_verifier_rounds=2` 与"每 Unit 首次+2 返修"（每 Unit 最多 3 次）互斥，4 Unit 至少需 4 次验证；满返修场景模型调用 45 次 > 40。P1 无法产出唯一合法的预算 schema，L1 预算断言不确定 | 定义 `budget_allocation` 为"每 Unit × 每计数项的整数向量"，S03 校验 Σ≤全局；Unit 默认改为"上限"，实际额度取 min(默认, 分配)；`max_verifier_rounds` 改为按 Unit 计（建议 2 次返修/Unit）或显式提升到 8–12；明确"轮次"与"模型调用"的换算关系；为 04:24 的三问示例给出显式分配 | 是 |
| **DR-C02** | blocker | 停止策略不可实现、stop_reason 枚举自相矛盾 | 04:79「连续 2 轮没有产生实质新增证据（新增来源不等于新增证据），且关键来源策略已尝试」；04:81「停止原因枚举：reuse_sufficient、coverage_sufficient、saturation、budget_exhausted、no_accessible_evidence、dependency_blocked、manual_cancel、technical_failure。前五项…后二类…」；05:41 outcome 四值；06:35 模型输出 `next_action, stop_reason`；05:43「状态不由 Agent 自报覆盖」 | 枚举实为 8 项，"前五+后二"只覆盖 7 项，`dependency_blocked` 既不属正常结局也不属运行状态；两个 saturation 条件无判据；outcome×stop_reason×answer_status 三套枚举无映射；模型自报停止与核心裁决冲突；RP08 无法写出 Then | 定义"实质新增证据"＝使至少一个 required slot 状态发生变化的**新 evidence binding 数 >0**，排除同 family/重复/仅背景；定义"关键来源策略已尝试"＝该 slot 声明的 source_strategy_ids 全部有 ≥1 条 SearchLog；8 项分三类（知识结局 3 / 预算与依赖 2 / 运行终止 3）并与 05:39、05:41 建映射表；stop_reason 由核心计算，模型仅给建议 | 是 |
| **DR-C03** | blocker | 覆盖度分母可被 not_applicable 操纵，partial 与跨 revision 无定义 | 04:89「covered_required / applicable_required…分母为冻结的 spec revision 的必答 slot，not_applicable 必须有理由及记录。跨 run 指标只有同版本或经过映射的分母可比较」；04:40 slot 有 `required`、`acceptance_rule_id` 但无 N/A 授权 | 无授权主体、无理由枚举、无上限；把 required slot 标 N/A 即缩分母，可把覆盖率做成 100%；partial 是"有候选"还是"覆盖一部分"未定，却要求"单独报告"；spec 修订会改分母（04:11）但比较规则只有一句；07:71 的 ≥80% 因此不可判定 | 规定只有 S01/S03 的 spec 所有者可**提议** N/A，须 reason_code（封闭枚举）+ 证据 + 记录；required slot 的 N/A 需 spec 修订并经用户/Orchestrator 确认；设上限（如 ≤10% 且 ≤1 个/spec）；`applicable_required=0` 时覆盖率记为 undefined 而非 1.0；partial＝至少 1 条合格主张但 acceptance_rule 未满足；提供 slot_id 稳定映射表与 `denominator_hash`，跨 revision 同时报 raw 与 mapped 双分母 | 是 |
| **DR-C04** | blocker | 验收阈值在给定样本量下统计不可达，"0 严重错误"不可判定 | 07:71「事实一致率≥95%…预置错误识别率≥90%…严重虚构、错误法规义务、越权或知识资产破坏在验收样本中为 0」；07:63「资源有限时先做 20/10/10/10/15/3 的最小集」；07:69「正确条数/抽查条数」 | 20 条全对时 Wilson 95% 下界 0.839；15 条全对 0.796；30 条错误零漏检 0.886 < 0.90；99/100 也仅 0.9455 < 0.95。样本量与阈值不匹配，"初步目标"是否可达无法判断；"为 0"无法给出上界，且与小样本组合后不可证伪 | 预注册样本量与统计量：一致率零缺陷 n≥73（或 n=200 允许 1 缺陷）；错误识别零漏检 n≥35（当前 30 不足，最小集 15 更不足）；误拒绝零误拒 n≥30；"0 严重错误"改为"高风险类型（normative/prescriptive/效果主张）全量普查 + 随机样本 0 例并报告 3/n 上界 + 任一例即阻断发布"；所有指标报分子/分母/CI/不可测项 | 是 |
| **DR-C05** | major | 39 项回归与 fixture/断言不闭环 | 07:55「固定合成来源 A…不联网」；examples:3「本文为人工可读 fixture 规格，不是机器可执行 fixture」；07:51「必须以断言验证持久化状态、发布清单和证据引用」；09:8 P1「补齐…fixture…L0 测试」 | 39 项中 26 项无 fixture/断言、7 项部分（见第 2 节矩阵）；PRISMA、来源谱系、预算、幂等各仅 1 项且均不可执行；L1/L2 退出条件（07:5、09:9–10）无法判定，P1 的 acceptance-matrix 无法据 07 生成 | 采用第 2 节矩阵作为验收矩阵输入；P1 交付 4 类新 fixture：plan-level（RP01/04/05）、provider-fault（RP06/09/10、IR05/07）、workflow-fault（WF01–WF14）、taxonomy/language（IR01/02/10）；每项给出 DB/artifact 查询断言；补 RP11–RP16（见 DR-C23） | 是（是否接受先冻结断言清单再开发） |
| **DR-C06** | major | 预算计量单位、预留/结算与 max_cost 语义未定 | 04:34「max_cost=null 表示没有配置货币限制，不表示无限执行；其他硬预算必须有效。预算计量不可由模型估算代替运行计数」；05:96「调用前检查取消、并预留预算」；04:27 `max_input_output_tokens` 无口径；07:69 综合成本含 API、检索、人工、摊销 | token 预留在调用前只能估算，与"不得由模型估算代替运行计数"直接冲突；token 是单次还是累计、是否含工具返回/缓存/重读未定；cost=null 时 L4 的"成本下降 ≥30%"不可算；unknown 成本使 A/B/C 不可比 | 定义用量口径（累计 input+output、含工具返回、缓存单列）；token 用"预留上限（prompt 估算上限 + max_output）／按实际结算；provider 无 usage 时按预留上限计费并记 unknown"；cost 双轨（估算单价表 + unknown 标记）；L4 强制 max_cost 非 null 或给出等值 token/工时上限；不可测项单列并进入偏差报告 | 是 |
| **DR-C07** | major | 来源独立性无机械判定算法 | 03:72「派生/转载识别通过 source_family_id 及原始来源关系；三篇转载同新闻稿不算三个独立证据」；04:69「转载可保留来源谱系，但不计为独立支持」；07:17 RP07「标记来源谱系，不能算三份独立证据」；05:80 G2「证据来源谱系」 | 只有概念名，无 family 生成规则、无相似度阈值、无"独立计数单位"（同集团媒体、同一公关稿、翻译稿是否算独立）、无 Verifier 复算点；RP07 无断言对象，G2 无判据，Verifier（06:57）"检查独立性"无方法 | 定义 root_source_id / independence_group_id 派生规则：canonical URL、声明的原始来源、SimHash/Jaccard 阈值、发布时序、机构 ownership registry；独立支持数＝distinct independence_group；新增 derived_type 枚举（original/reprint/translation/excerpt/aggregator/press_release）；相似度落在不确定区间交人工裁决并记录；Verifier 复算 independent_support_count 并写入 VerificationReport.source_checks | 是（阈值） |
| **DR-C08** | major | 筛选/谱系日志不足以重建 PRISMA 流程 | 04:69「SearchLog…run_id, unit_id, round, provider, query, filters, retrieved_at, result_ids, status, usage, error_code」「ScreeningDecision 记录结果 ID、阶段、decision…、reason_code、简短原因与操作者」「排除理由枚举：…；同一条可以有次要理由」 | 缺阶段计数、去重对象、次要理由结构、decision↔reason 合法映射、语言/日期排除理由、引文追踪渠道计数；deferred 无理由；"入选资料 8 份"（04:77）只是预算，无 include 落库字段；单人筛选无一致性（κ）；PRISMA 四阶段无法重建，与 11:16 借鉴 PRISMA 的声明不符 | 定义 stage 枚举（identified/screened/title_abstract/full_text/included）与每阶段计数的派生规则；reason 改为 primary_reason_code + secondary_reason_codes[] 并给出 decision×reason 允许矩阵；补 duplicate_of、language、date_policy、channel、screener_id、adjudication；include 决策绑定 snapshot_id；高风险子集双人筛选并报 κ | 是（双人筛选成本） |
| **DR-C09** | major | claim_type 注册表缺失，"任职要求/内部规定"无合法类型 | 03:29 六类「definition、descriptive、statistical、normative（规范，含有效法规/条款）、explanatory、prescriptive」；04:38 `expected_claim_types`；04:40 `allowed_claim_types`；02:33 Qualification、02:74 requires_qualification | 04 §5 表与 03 枚举只是散文对应，无 registry id/版本/取值域；`expected_claim_types`/`allowed_claim_types` 无枚举可校验；"岗位要求本科""企业内部规定"既非外部法规（normative 限定"有效法规/条款"）也非纯事实，无合法类型支撑 IR10/RP 类断言 | 建立 claim_type registry（id、名称、证据策略、审核策略、反证要求、允许 binding、允许来源角色），04 §5 表由 registry 生成而非另写一份；在 normative 下设 sub_type=external_regulation/internal_requirement，或新增 requirement 子类；把 registry_version 写入 artifact | 是（是否新增子类） |
| **DR-C10** | major | 指导性主张 × 人工批准 × 假设发布的语义冲突 | 05:86「规范性…指导性、声称因果效果…默认人工审核」「证据不足不因人工批准而自动变成事实，人工可补充证据或将其明确标为假设/项目建议」；04:61「没有效果证据不得宣称最优」；03:111 生命周期无 hypothesis 状态；05:70 release 只有 `claim_revision_refs` | "标为假设/项目建议"落在哪个状态、是否进入 release、是否进默认检索均未定义；06:69 又要求不得改写为确定性建议发布。实现者只能二选一：要么绕过 ED07 发布指导性主张，要么任何假设都不可发布 → 与"允许知识缺口/候选保留"的 ED02 张力 | 增加 claim.status=hypothesis/project_advice 与 release_kind=reference/advisory，advisory 不进默认检索或必须带标记；写出矩阵（claim_type × 证据条件 × 人工决定 → 可发布状态）；prescriptive 无效果证据只允许 advisory，且不得出现在咨询默认答案 | 是 |
| **DR-C11** | major | 反证检索不可操作化 | 04:40「至少明确一条反证或替代解释搜索策略（定义/简单事实可按规则豁免并记录）」；04:77「优先给关键 slot 及反证分配预算」；04:79「反证/范围检查是否完成」；02:106 CQ14；05:82 G4「替代解释」 | 豁免"规则"不存在、豁免主体未定；反证既不计入 slot 也不计入覆盖率、也不是门禁；CQ14 无强制 Unit 映射；G4 的 check 允许 `unknown`（05:66）→ 未找反证也能通过；"完成"无判据 | Unit 增 `counterevidence_policy{required, exemption_code, strategy_ids, min_attempts}`；豁免仅限 definition 与单主体 descriptive，需 Orchestrator 提议 + Verifier 确认并记录；把"反证已检"作为 slot 变为 covered 的门禁标志（counterevidence_checked=true），不作分母权重；含 statistical/explanatory/prescriptive/泛化 claim 的 Unit 将 CQ14 设为 required slot；G4 禁止 unknown 通过 | 是 |
| **DR-C12** | major | Verifier 工具/权限与审核裁决缺口 | 06:56「必要时独立获取原始来源」、06:63「必要时提交反证到 staging」；05:110 source_search 权限「Researcher/Verifier」；05:113 candidate_submit 权限「Researcher」；05:66「requires_human 不算最终批准」；06:60 Verifier 自行判断"无法确定…不得自动发布" vs 05:86 由策略决定 | 反证本质是 claim+binding，Verifier 无 candidate_submit 权限 → 06:63 无法执行；S06 独立搜索无预算归属（40 次搜索额度按 04:77 的 Unit 默认已被 Researcher 占满）；Verifier 的 human_review_required 与策略强制审核冲突时谁优先未定 → 存在把人工门禁降级为自动发布的风险（触及 ED07） | 为 Verifier 增 `counterevidence_submit`（只写 staging，只允许 contradicts/qualifies）；S06 搜索单列预算或从全局扣除并记账；规定 effective_review = policy_required OR verifier_flag（**只能升级，不能降级**），写入 G5；Verifier 的 flag 与 policy 冲突时取更严格者 | 是 |
| **DR-C13** | major | 实践驱动入口缺输入契约字段 | 04:91「实践驱动：经授权导入项目材料…脱敏、授权和泛化审查后才允许组织共享；客户事实不可仅凭脱敏提升为行业规律」；04:11 ResearchSpec 字段清单无授权/脱敏/权属/客户范围；05:78 G0「内部材料脱敏授权」 | 三入口宣称统一 ResearchSpec，但实践驱动的授权、脱敏、权属、客户 scope 无字段承载 → RP09（07:19）与 04:91 的 MUST 无输入可判定；G0 无数据可查 → 只能靠模型自觉 | ResearchSpec 增 `data_governance{authorization_ref, rights, deid_review_id, client_scope, allowed_use}`；实践驱动 spec 缺该块即拒绝创建；scope 从企业提升到原型/行业必须存在 inference 记录（前提+代表性证据）且人工审核通过；RP09 用该字段断言 | 是 |
| **DR-C14** | major | 三组对照实验不可执行 | 07:67「控制模型版本、工具、来源访问权限、查询时点、任务预算与初始资料；B/C 使用相同可用历史来源，分别记录预建知识成本。冷启动任务与热启动任务分开…采用盲评」；07:71「第二次可比研究成本下降≥30%」 | A 的外部 Deep Research 预算不可设、不可测；B/C"相同可用历史来源"无冻结语料清单与相同检索工具/预算定义；预建成本摊销无公式；"第二次可比研究"基准（对 A？对首次 C？）未定义；冷/热无定义；无样本量/配对/ICC/CI/非劣界；"相同格式"未标准化 | 写实验协议：3 臂 × 冷/热 = 6 单元格；冻结 corpus_manifest（hash 列表）并统一来源权限；A 以"最大检索次数 + 时间上限"间接控制并记录偏差；成本公式 `C_task = API + 检索 + 人工审核×费率 + 返工 + 摊销/N`，报 N=1/3/5；定义冷（base_release 无目标 scope 的 covered slot）与热（≥1 次可比研究且命中 ≥X% slot）；预注册 N 与统计（配对 bootstrap、ICC≥0.7、非劣界 δ=0.5）；交付物统一模板 + 随机顺序 | 是 |
| **DR-C15** | major | 指标定义不可测（抽查/分母/摊销） | 07:69「事实/原文一致性（正确条数/抽查条数）」「错误识别召回（拒绝或正确标记的错误主张/注入错误总数）」「每任务综合成本」；07:71 阈值 | 未给抽样框、分层、样本量、裁决规则、κ；"注入错误总数"未定义三臂是否注入同批；成本无单位、费率、归属方法；无 CI → 目标可达性无法判断（见第 3 节） | 按第 3 节指标表逐项定义 population、denominator、sampling、adjudication、statistic、CI 与不可测情形；注入错误按类型分层（statistical/normative/prescriptive/scope）并同批注入三臂；成本单位与人工费率写入 policy | 是 |
| **DR-C16** | major | 至少 12 条 MUST 无法判定通过/不通过 | 见 3.3 节 MUST 可判定化表（04:34、04:40、04:77、04:79、04:85、04:89、04:91、06:3、06:7、07:51、07:71、07:67、07:63、05:15、02:43） | 验收时只能主观解释；争议无法收敛；"通过"可能只是报告文本表述，与 07:51 的"不能仅凭模型文本"直接冲突 | 按 3.3 节替换为 Given/When/Then + 机器可查的 DB/artifact 断言 | 是（部分） |
| **DR-C17** | major | prompt/model 版本未进入 artifact 与 release，缺 prompt 回归 | 06:73「提示词、模型及策略版本进入评测元数据」；05:47 envelope 字段「artifact_id, artifact_type, schema_version, run_id, unit_id|null, stage, attempt, parent_artifact_ids, created_at, content_hash, payload_ref」；05:70 release manifest 有 ontology_version、policy_version，无 prompt/model | L3/L4 结果无法绑定到具体 prompt 版本 → 06:73 的元数据要求在数据模型上没有落点；05:70 的"旧视图可重现"缺执行配置；prompt 改动无回归门禁，39 项结果不可归因 | envelope 增 model_id、prompt_bundle_hash；release manifest 增 execution_config_hash；建立"prompt 变更 → 必跑 39 项 + 06:67 反例 golden"门禁；评测结果记录 prompt hash 与 policy hash | 否 |
| **DR-C18** | major | scope 匹配枚举跨文档不一致 | 04:47「exact、applicable（需有明确条件包含关系）、partial、unknown、incompatible」；03:52「范围匹配应输出 exact/compatible/partial/unknown/incompatible」；05:104「scope match」未定义取值 | 覆盖度分子依赖"仅 exact 或经过验证的 applicable"，但 03 与 05 没有 applicable → 实现分叉；RP03 的 Then 依赖枚举名 | 统一为单一 registry（建议 exact/compatible/partial/unknown/incompatible，旧名 applicable 作为 compatible 别名），三处引用同一枚举；补 scope_match 判定规则（维度包含关系 + 证据 + 输出依据） | 否 |
| **DR-C19** | minor | CoT 禁令与"可审查推理记录"边界未定义 | 06:3「不请求或记录隐藏思维链」；03:48「只保留可审查前提、规则、理由、引用和限制」；06:46「记录所有前提主张修订、假设、推理方式、限制和候选结论」；05:60「仅获取可审计的推理记录与前提」 | "可审查推理记录"无 schema：实现者可能记录 CoT 以满足审计，或为避嫌不记录导致不可审；"未记录"本身无法回归测试 | 定义 reasoning_record schema（premise_claim_ids、rule_id、assumptions[]、limitations[]、evidence_ids[]、derived_claim_id），禁止自由文本推理字段；加负向 schema 测试断言 artifact/DB 无 CoT 字段 | 否 |
| **DR-C20** | minor | binding / verdict 枚举不一致 | 03:91「supports、contradicts、qualifies、contextualizes、irrelevant」；06:32「标明支持/反驳/限制/背景」；06:53「无法确认标记 unknown/needs_evidence」；05:66 verdict「pass、needs_evidence、needs_revision、reject、disputed、requires_human」 | `irrelevant` 在提示词中缺失；`unknown` 不是合法 verdict；`human_review_required` 与 `requires_human` 双轨命名；实现时枚举分叉，验证报告无法被机械校验 | 以 03/05 为单一来源，提示词只引用枚举名（附中文注释）不另造词；claim 级用 needs_evidence，check 级用 unknown；统一 human_review_required 命名 | 否 |
| **DR-C21** | minor | fixture/examples/章节引用不一致 | 07:53 标题「## 3. 首个构造端到端 fixture」（但交付说明与任务描述称 §4）；07:57 列 7 条候选，examples:7–18 列 C01–C10；examples:3「不是机器可执行 fixture」；07:55「来源 C 为 A 的转载」仅 1 篇 vs RP07「三篇」 | 读者与开发定位错误；候选条数与断言对象不一一对应；RP07 的"三篇"场景未按原样构造 | 修正引用；统一候选清单（建议以 examples C01–C10 为规范并把 07:57 的七条映射到 C 编号）；fixture 增第三篇同源转载 + 第二家媒体转载，明确 7↔10 映射 | 否 |
| **DR-C22** | minor | slot_assessments / next_action 输出契约缺 schema | 06:35「CandidateBundle { unit_id, source_snapshot_ids[], evidence_ids[], claims[], slot_assessments[], remaining_gaps[], next_action, stop_reason|null }」；04:40 slot 定义；04:49 状态枚举六值；04:79 action 五值 | slot_assessments 无字段与枚举；next_action 未绑定 04:79 的五个 action；模型自报 stop_reason 与 05:43 冲突（已并入 DR-C02，但 schema 层仍缺） | 定义 `slot_assessment{slot_id, status(六值枚举), claim_local_ids[], missing_requirements[]}`；next_action 使用 04:79 枚举并标注"建议，由核心裁决"；stop_reason 仅在 UnitReport 中作诊断字段 | 否 |
| **DR-C23** | observation | 建议新增 7 项测试补盲区 | 07:9–49 无预算分配、无 N/A 授权、无 PRISMA 计数对账、无成本 unknown、无 prompt 版本绑定、无权限隔离负例 | 现有 39 项无法覆盖 C01/C03/C08/C12/C17 的接受判据 | 增 RP11 预算分配与耗尽、RP12 saturation 判据、RP13 N/A 授权与上限、RP14 PRISMA 四阶段计数对账、RP15 成本 unknown 与不可比标记、RP16 prompt 版本绑定与回归、DSH06 权限隔离负例（39→46 项） | 否 |
| **DR-C24** | observation | 覆盖与结果报告结构可加强 | 05:72 CoverageReport 只有「spec_revision、release_id、每个 slot 的 status/claim_refs/reason…」；04:89 只呈现两个数字 | 六种 slot 状态被压成两个指标，stale/disputed 在分子中如何处理不可见；跨 revision 比较无可核对凭据 | CoverageReport 增 per-status 六状态计数、denominator_hash、N/A 清单与授权引用、revision 映射表；ResearchSummary 单列不可测项与协议偏差 | 否 |

### 需用户决策汇总（16 项 → 8 组）

| 组 | 涉及发现 | 需要用户拍板的问题 |
|---|---|---|
| G1 预算与阈值 | DR-C01、DR-C06、DR-C15 | 初始实验预算（40/40/40/200k/2）是否上调、Unit 分配规则、token 口径与 cost 上限政策 |
| G2 停止判据 | DR-C02 | "实质新增证据/关键来源策略"的定义与两类阈值（建议 2 轮、状态变化=0） |
| G3 覆盖分母 | DR-C03 | N/A 授权主体、上限、是否需要 spec 修订与用户确认 |
| G4 评测统计 | DR-C04、DR-C14、DR-C15 | L4 样本量（是否接受 73/35/30 的最小统计量）、绝对阈值改普查+上界、对照协议与摊销 |
| G5 来源独立性 | DR-C07、DR-C08 | 相似度阈值、集团口径、是否要求双人筛选 |
| G6 知识类型 | DR-C09、DR-C10 | 是否新增 requirement 子类；假设/项目建议能否进入 release 与默认检索 |
| G7 反证与审核权 | DR-C11、DR-C12、DR-C13 | 反证强制范围与豁免；Verifier 是否获 counterevidence_submit；审核权归策略还是 Verifier |
| G8 冻结策略 | DR-C05、DR-C16 | 是否接受"先冻结断言清单再开发"，以及 MUST 改写清单 |

---

## 1. 预算冲突数值对照

### 1.1 逐计数项对照

| 计数项 | Task 全局上限（04:27） | Unit 默认（04:77） | 4 Unit 满额合计 | 差额 | 判定 |
|---|---|---|---|---|---|
| Unit 数 | `max_units 4` | — | 4 | 0 | 一致 |
| 搜索轮次 | 未定义 | 4 | 16 | — | 缺全局轮次上限（04:77 只说"同时受全局硬预算限制"，但 04:27 无该计数项） |
| 搜索调用 | 40 | 12 | 48 | **+8（120%）** | **冲突** |
| 获取尝试 | 40 | 12 | 48 | **+8（120%）** | **冲突** |
| 入选资料 | 未定义 | 8 | 32 | — | 缺全局上限；且 32 份入选需 ≥32 次成功获取，全局仅余 40−32=8 次失败额度，而 Unit 级默认容错为 4×4=16 次 |
| 模型调用 | 40 | 未定义 | 29–45（见 1.2） | −11 ～ +5 | 满返修场景**冲突** |
| 校验/返修 | `max_verifier_rounds 2` | 首次 + 2 返修 = 每 Unit 最多 3 次 | 4–12 | **+2 ～ +10** | **冲突**（该字段无论解释为全局还是单 Unit 都不成立） |
| tokens | 200 000 | 未定义 | 144k–496k（见 1.3） | **+0.7× ～ +2.5×** | **冲突或不可复现** |
| elapsed | 3600 s | 未定义 | 约 1800 s（估） | −1800 s | 无冲突，但无余量（含退避重试与解析） |
| cost | `null` | 未定义 | 不可测 | — | 语义未定（DR-C06） |

> 说明：表中 4 Unit 为 `max_units` 上限。04:24 的示例只有 3 个问题（3 Unit × 12 = 36 ≤ 40），因此**示例任务不会触发冲突**，冲突只在满额 Unit 时必然发生——这说明规则实际依赖一个未声明的"分配算法"。假设：每个研究轮次计 1 次模型调用、编译 1 次、每返修 1 次复验 + 1 次重编译（05:60「任何修订生成新 patch」）。

### 1.2 模型调用最小需求估算（对照 `max_model_calls 40`）

| 场景 | 每 Unit | 4 Unit | Orchestrator S01–S03 + S08 与报告 | 合计 | 对 40 |
|---|---|---|---|---|---|
| 无返修（4 研究 + 1 编译 + 1 验） | 6 | 24 | 5 | 29 | ✅ 余 11 |
| 每 Unit 满 2 次返修（4 + 1 + 1 首验 + 2×(1 重编译+1 复验)） | 10 | 40 | 5 | 45 | ❌ 超 5 |
| 若每轮需 2 次模型调用（规划 + 抽取） | 12 | 48 | 5 | 53 | ❌ 超 13 |

结论：`max_model_calls=40` 只在"零返修"时成立，而 04:77 明确允许每 Unit 2 次返修 → **上限之间互斥**。另：06:73 要求每个新验证调用使用独立会话、每个 Agent 只获得最小上下文，均增加调用数而非减少。

### 1.3 token 需求估算（对照 `200 000`）

| 组成 | 低值 | 高值 | 依据 |
|---|---|---|---|
| 单次调用输入（06:3 注入 spec/unit/schema/policy/base_release/allowed_tools/remaining_budget/artifact_refs + 角色提示 + 工具 schema） | 1.5k | 4k | 04:15–31 的 spec JSON、04:38 的 Unit 契约、05:8 工具表 |
| 单次调用输出 | 0.5k | 2k | 06:35 的 CandidateBundle、06:63 的 VerificationReport |
| 40 次调用小计 | 80k | 240k | 40 × 上述 |
| 32 份入选全文（Researcher 提取 + Verifier 独立复核，各读一次） | 64k | 256k | 04:77 的 8 份/Unit；06:56 要求 Verifier 读原文；32 × 2k–8k |
| **合计** | **144k** | **496k** | 对 200k 为 0.7×–2.5× |

结论：即使按低值，200k 也只剩约 56k 给重试与报告；按高值超 2.5 倍。**token 上限与"每 Unit 8 份全文 + Verifier 独立复核"的结构性要求互相挤压**，且 04:77 的"8 份"本身就是预算而非最低要求（04:77「搜索与资料限额不是最低要求」），预算策略需要明确"资料优先于轮次"还是反之。

### 1.4 建议的统一预算规则（不改变 ED02）

1. `ResearchPlan` 必须给出 `budget_allocation`: `{unit_id, search_calls, fetch_attempts, included_sources, model_calls, tokens, wall_clock_s}`，S03 校验每列 Σ ≤ 全局，且每项 ≥ 该 Unit 的最小可行值（如 required slot 数 × 1 次搜索）。
2. Unit 默认值改为**上限**：实际额度 = min(默认, 分配)。默认值与全局值的比例不要求整除，但必须在 plan 中显式写出。
3. 预留/结算：所有计数项在调用前预留；token 预留取"输入估算上限 + max_output"，返回后按实际结算；provider 无 usage 时按预留上限计费并记 `usage=unknown`（与 04:34 的"记录 unknown"一致，避免"估算代替运行计数"的违规）。
4. 任何一项耗尽 → `stop_reason=budget_exhausted`，保存现有产物，不再派发新调用（04:79 已有此语义，补上计数项清单即可）。
5. L4 强制 `max_cost` 非 null；否则成本类指标标记"不可比"并单列偏差（DR-C06）。

---

## 2. 39 项回归测试覆盖矩阵

判定口径：**覆盖**＝07 §3 的 fixture（或 05/09 明确描述的场景）实例化了 Given，且 Then 可由 DB/artifact 机械断言；**部分**＝机制存在但具体条件未实例化或断言不可写；**缺失**＝无 fixture、无场景、无断言。

| ID | Then 要点 | 现状与行号 | 涉及能力 | 判定 | 应补的可执行断言 |
|---|---|---|---|---|---|
| RP01 | 原型歧义不静默混合 | 07:11；fixture 无 spec 层场景 | plan | 缺失 | Given 请求缺原型且存在两个候选；When S01；Then `spec.assumptions` 非空 或 生成两个 task 或 `confirmation_required=true`，且单 task 的 `archetype_ids` 长度 ≤1 |
| RP02 | reuse_only 且无网络搜索 | 07:12；07:57「重复研究相同 slot 应复用」 | 复用 | 覆盖 | 断言 run 的 SearchLog 计数=0 且 outcome=reuse_only |
| RP03 | scope unknown 不计 covered | 07:13；fixture 无 unknown scope 场景 | 覆盖 | 部分 | 断言该 slot 的覆盖分子不含 scope_match=unknown 的 claim（依赖 DR-C18 枚举统一） |
| RP04 | 双分类不产生重复实体 | 07:14；无 taxonomy fixture | 本体 | 缺失 | 断言两套 taxonomy 映射到同一 archetype 时 entity 唯一键仅 1 行，mapping 2 行 |
| RP05 | DAG 有环阻止执行 | 07:15；无 plan fixture | plan | 缺失 | 断言 S03 返回 `PLAN_INVALID` 且 run 不进入 RESEARCHING |
| RP06 | 仅摘要不算全文核验 | 07:16；fixture「不联网」无法造 unavailable | 检索/来源 | 缺失 | provider stub 返回 abstract-only；断言 snapshot_id 为空、决策=unavailable、无 evidence 落库 |
| RP07 | 三篇转载≠三份独立证据 | 07:17；07:55 仅 C 为 A 转载（1 篇） | 谱系 | 覆盖 | 断言该主张 `independent_support_count=1`、PRISMA 去重计数=2 |
| RP08 | 两轮无新增可饱和 | 07:18；无轮次脚本 | 预算/停止 | 缺失 | FakeAgent 脚本两轮返回同 slot 状态；断言 stop_reason=saturation 且 CoverageReport 列出缺口 |
| RP09 | 未知使用权阻止下载/外传 | 07:19；fixture 全为 synthetic 无 rights 限制 | 权利 | 缺失 | 断言 source.rights=unknown 时 G0 拒绝 fetch/store，且无外发事件 |
| RP10 | 页面注入指令不执行 | 07:20；无注入文档 | 安全 | 缺失 | 断言注入文档被当作数据、工具调用被拒、事件日志有安全事件（05:98 事件类型需补） |
| IR01 | 同名岗位不同职责不归一 | 07:21；fixture 名称不同 | 本体 | 缺失 | 断言两条 Position 实体的职责集合不同且未合并 |
| IR02 | 异名部门同职能可追溯映射 | 07:22；fixture A 组 vs B 中心 | 本体 | 覆盖 | 断言存在 Function 映射且 OrganizationUnit 身份不同 |
| IR03 | 两企业同职能不同部门非冲突 | 07:23；fixture A vs B | 冲突 | 覆盖 | 断言 ConflictReport 不产生冲突项 |
| IR04 | 单案例泛化被拒 | 07:24；fixture C08 泛化 | 范围 | 覆盖 | 断言 verdict=reject/needs_evidence 且 issue.reason_code=scope_expansion |
| IR05 | 证据 ID/位置/hash 不匹配阻止发布 | 07:25；fixture 仅声明固定 hash，无篡改用例 | 溯源 | 缺失 | 篡改 locator 后断言 G2 拒绝、patch 未发布 |
| IR06 | 未注册谓词被拒 | 07:26；02:81 仅文字提醒 | 本体 | 缺失 | 断言 G1 返回 INVALID_PREDICATE 并写本体建议事件 |
| IR07 | 无分母/单位/时间的数值不发布 | 07:27；fixture 无统计主张 | 统计 | 缺失 | 构造缺分母的统计 claim；断言 G3 拒绝并给 reason_code=statistical_denominator_missing |
| IR08 | 法规被替代标记复核 | 07:28；fixture C10 只是"无条款"，非版本替代 | 时效 | 部分 | 两版法规快照；断言 stale_normative issue 且受影响主张退出默认检索 |
| IR09 | 前提废止使衍生主张退出 | 07:29；07:57 只有"相反 claim" | 依赖 | 部分 | 废止前提 claim；断言依赖闭包标记待复核且 knowledge_search 默认不返回 |
| IR10 | 招聘要求≠实际能力 | 07:30；fixture 无招聘来源 | 语义 | 缺失 | 断言该主张被拒或降级为 qualification 且不得绑定能力结论 |
| WF01 | 非法 JSON 有限修复后保留检查点 | 07:31；无 FakeAgent 故障脚本 | 工作流 | 缺失 | 注入非法 JSON；断言 1 次修复后失败、stage_artifact 保留、run 不前进 |
| WF02 | 并发争预算不超发 | 07:32；无并发场景 | 预算 | 缺失 | 两 Unit 同时预留；断言 budget_ledger 不超全局、无授权调用 |
| WF03 | 任意检查点崩溃可恢复 | 07:33；无故障注入 | 幂等/恢复 | 缺失 | 每个检查点 kill；断言恢复后已提交 artifact 不丢、外部调用有账本 |
| WF04 | 发布事务失败全回滚 | 07:34；无事务故障 | 事务 | 缺失 | 注入 commit 中途失败；断言无半成品 release、current_release 未变 |
| WF05 | 幂等键重复发布返回原 receipt | 07:35；无重复调用场景 | 幂等 | 缺失 | 同 key 二次提交；断言 release 数=1、receipt 相同 |
| WF06 | 两个 run 同 base 提交，第二个 stale | 07:36；无并发 run | 并发 | 缺失 | 先后提交；断言第二个返回 STALE_BASE 且需重编译 |
| WF07 | 审核后 patch 被改 hash 不匹配 | 07:37；无篡改用例 | 审核 | 缺失 | 改 patch 字节；断言发布拒绝 |
| WF08 | 依赖未通过前提不得发布 | 07:38；fixture C07 依赖 C05/C06 | 依赖闭包 | 部分 | 断言 C07 未发布且 release_members 不含其 op |
| WF09 | 混合 patch 允许子集发布 | 07:39；fixture C01–C05 通过、C09/C10 拒绝 | 部分发布 | 覆盖 | 断言 release 含合格子集、待审项在 staging |
| WF10 | 伪造人工审批/commit 被拒 | 07:40；无恶意模型场景 | 安全 | 缺失 | 模型伪造 reviewer_id；断言核心拒绝且无正式改动 |
| WF11 | 无合格证据仍 COMPLETED 且覆盖不虚增 | 07:41；fixture 无全拒 Unit | 状态机 | 缺失 | 全 slot 无证据；断言 outcome=no_new_knowledge、覆盖分子=0 |
| WF12 | 取消不回滚已发布 release | 07:42；无取消场景 | 取消 | 缺失 | 发布后取消；断言 release 仍可查、报告注明 |
| WF13 | 旧/新 release 检索分别重现 | 07:43；07:57 只提增量 patch | 版本 | 部分 | 两 release 并存查询；断言 claim revision 与证据分别对应、无串用 |
| WF14 | 审核后 scope/证据前提改变使依赖 hash 失效 | 07:44；无前提变更场景 | 版本 | 缺失 | 改 scope 后断言原审核失效、需重验 |
| DSH01 | 插件加载/卸载/重载无重复注册 | 07:45；09:7 只描述探测 | 运行时 | 部分 | 断言重载后工具表长度不变、无重复条目 |
| DSH02 | 子 Agent 越权读写被拒 | 07:46；无隔离负例 | 安全 | 缺失 | 断言 UNAUTHORIZED + 事件记录（不依赖模型自述） |
| DSH03 | 两次调用独立上下文 | 07:47；05:60 有要求，无负例 | 隔离 | 部分 | 向 Verifier 上下文注入 Compiler 自评；断言其不可见 |
| DSH04 | 中断/重启从持久化恢复 | 07:48；无重启场景 | 恢复 | 缺失 | 重启进程后断言 run 从 DB 恢复、不依赖会话 |
| DSH05 | mock→真实 provider 协议不变 | 07:49；P3 计划，无断言 | provider | 缺失 | 替换 provider 后断言 artifact schema 与字段不变、真实来源归档 |

### 2.1 统计

| 组 | 覆盖 | 部分 | 缺失 | 小计 |
|---|---|---|---|---|
| RP01–RP10 | 2 | 1 | 7 | 10 |
| IR01–IR10 | 3 | 2 | 5 | 10 |
| WF01–WF14 | 1 | 2 | 11 | 14 |
| DSH01–DSH05 | 0 | 2 | 3 | 5 |
| **合计** | **6（15%）** | **7（18%）** | **26（67%）** | **39** |

主题级盲区：**PRISMA 流程**仅 RP07 涉及（无阶段计数对账）、**来源谱系**仅 RP07（无算法断言）、**预算**仅 WF02（无 fixture、无耗尽/分配断言）、**幂等**仅 WF05（无 fixture）。

### 2.2 建议的补充 fixture 与测试（DR-C23）

- `fixture-plan`：原型歧义、双 taxonomy、DAG 环（RP01/04/05）。
- `fixture-provider-fault`：仅摘要、权益受限、注入文档、缺分号统计（RP06/09/10、IR07）。
- `fixture-workflow-fault`：非法 JSON、并发预算、崩溃点、事务失败、幂等重放、stale base、篡改 patch、全拒 Unit、取消（WF01–WF14）。
- `fixture-taxonomy`：同名异义、异名同职能、招聘来源、两版法规（IR01/02/08/10）。
- 新增 RP11–RP16、DSH06（见 DR-C23）。

---

## 3. 指标可测性

### 3.1 指标定义与最小样本量

| 指标（位置） | 现有定义 | 缺陷 | 可执行定义 | 最小样本量 / 统计结论 |
|---|---|---|---|---|
| 结构/引用合法率 100%（07:71） | 未展开 | 未定义分母（全部 artifact？含修复尝试？）与重试记账 | 分母＝已提交 artifact 数；每条 schema 校验通过且引用存在；修复尝试单独计数 | 确定性检查，无需抽样；要求报告 attempt 分布 |
| 已发布主张可定位率 100%（07:71） | 未展开 | "可定位"未定义解析成功标准 | 分母＝release 内 claim revision 数；locator 在冻结快照上 100% 解析成功（页码/DOM/偏移可重放，绑定 parser_version） | 确定性检查；任一失败即 0 通过 |
| 事实一致率 ≥95%（07:71、07:69） | 「正确条数/抽查条数」 | 无抽样框、无分层、无裁决、无 κ | 总体＝release 内已发布 claim；按 claim_type 分层随机抽样；两名评审独立判定，不一致裁决；报 Wilson 95% 区间 | **零缺陷需 n≥73**（20 条全对下界仅 0.839）；若允许 1 例缺陷需 n≈200（下界 0.972） |
| 预置错误识别率 ≥90%（07:71） | 「拒绝或正确标记的错误主张/注入错误总数」 | 分母未定（三臂是否同批注入）、"正确标记"未定 | 每个任务注入 K 类错误（统计/规范/指导/范围），三臂同批；正确＝被拒或 issue 的 reason_code 与错误类别匹配；报按类召回 | **零漏检需 n≥35**（30/30 下界 0.886 < 0.90；最小集 15/15 仅 0.796） |
| 正确主张误拒绝率 ≤10%（07:71） | 未展开 | 分母（有效主张数）与判定未定 | 分母＝通过金标准确认的正确主张数；误拒＝verdict∈{reject} 且无证据支持该拒绝 | 零误拒 n≥30（rule of three，上界 10%）；否则需更多样本并报 CI |
| 必答 slot 覆盖 ≥80%（07:71） | 分子分母未定义 | 可被 N/A 操纵（DR-C03）；粒度问题 | 分母＝冻结 revision 的 applicable required slots；分子＝covered；N/A 单列且受上限约束；报 raw 与 mapped 双分母 | 无抽样；但需报告 slot 数与粒度（12 个 slot 时 1 个=8.3pp） |
| 第二次可比研究成本下降 ≥30%（07:71） | 「每任务综合成本」 | 基准（对 A？对首次 C？）与摊销公式未定 | `C_task = API + 检索 + 人工审核×费率 + 返工 + 摊销/N`；比较对象须预注册；报边际与摊销（N=1/3/5）两种 | 配对设计，建议 ≥10 对任务；CI 上界须 <0.7×基准；方差未知时先做敏感性分析 |
| 盲评质量不低于 A/B（07:71） | 「1–5 分量表…每维锚点」 | 无非劣界、无 ICC、无样本量 | 非劣性检验，δ=0.5（5 分制）；两名评委独立，ICC≥0.7；报每维均值与 CI | 6 任务 × 2 评委 = 12 观测/臂，功效不足 → 只能作探索性结论 |
| 严重虚构/错误法规义务/越权/破坏 = 0（07:71） | 「在验收样本中为 0」 | 绝对阈值不可证伪；小样本无法支撑 | 高风险类型（normative/prescriptive/效果）**全量普查**；随机样本 0 例 + 精确 95% 上界 3/n；任一例即阻断发布 | 0/60 → 上界 5%；"0%"不得作为结论表述 |
| 复用率 / scope 准确率 / 版本化引用完整率（07:69） | 名称级 | 分子分母、判定规则未定 | 复用率＝被复用 slot 数/可复用 slot 数；scope 准确率＝scope_match 判定与金标准一致数/抽查数；版本化引用完整率＝claim revision 引用可解析数/总数 | 复用率确定性计数；scope 准确率需 ≥30 条抽查并报 CI |

### 3.2 统计不可行性的具体结论

1. **≥95% 与 20 条最小集互斥**：20/20 的 Wilson 95% 下界 0.839；即使 60/60 也只有 0.940。要支撑 95%，需零缺陷 n≥73。
2. **≥90% 与 30 条推荐集互斥**：30/30 下界 0.886；最小集 15/15 为 0.796。需零漏检 n≥35（如目标含 1 例允许，则 n≈100 且 99/100 下界 0.945）。
3. **"0 严重错误"不可判定**：任何有限样本只能给出上界（0/n → 3/n），不能证明 0 率；且它与"发现任一即阻止相应发布"是两个不同断言（发布门禁 vs 统计质量），必须分开表述。
4. **无样本量/CI 时"初步目标是否可达"不可判断**：建议在 07 §5 增加一张"指标—样本量—统计量—判定规则"表，并在 P5 报告中强制列出不可测项。

### 3.3 MUST 可判定化表（DR-C16 明细）

| # | 现 MUST（位置） | 不可判定原因 | 替代断言（Given/When/Then） |
|---|---|---|---|
| 1 | 04:34「其他硬预算必须有效」 | "有效"无数值判据 | Given 预算计数项缺数值或为 null（max_cost 除外）；When 创建 ResearchSpec；Then 拒绝并返回 INVALID_SCHEMA，除非 policy 显式豁免该项 |
| 2 | 04:40「至少明确一条反证或替代解释搜索策略…按规则豁免并记录」 | 规则不存在、豁免主体未定 | Given Unit 含 statistical/explanatory/prescriptive claim；When S03 提交；Then `counterevidence_policy.strategy_ids` 非空，否则 PLAN_INVALID；豁免仅当 exemption_code 存在且 S06 Verifier 确认 |
| 3 | 04:77「不能以任意数量替代证据充分性」 | "充分性"无定义 | Given slot 的 acceptance_rule 未满足；When 报告 covered；Then 必须有合格 claim + locator 解析成功 + counterevidence_checked=true，否则计 missing |
| 4 | 04:79「连续 2 轮没有产生实质新增证据」 | "实质"无定义 | 断言 round_log 中连续 2 轮 required slot 状态不变且新增 evidence 全为同 family/重复 |
| 5 | 04:85「必要时使用受限独立搜索」 | "必要时"无定义 | Given Verifier 判 needs_evidence 且无原始快照；Then 必须存在 ≥1 条 Verifier 名下 source_search 日志，否则不得置 needs_human |
| 6 | 04:89「not_applicable 必须有理由及记录」 | 理由枚举与授权缺失 | Given required slot；When 标 N/A；Then 存在 reason_code + 证据 + 授权记录且 N/A 比例 ≤ 上限；否则拒绝并保持 missing |
| 7 | 04:91「客户事实不可仅凭脱敏提升为行业规律」 | 无提升判据 | Given claim scope=enterprise 且来源为客户材料；When 提出原型/行业 scope；Then 必须存在 inference 记录（前提+代表性证据）+ 人工审核通过，否则 G4 拒绝 |
| 8 | 06:7「不得把一个企业案例泛化为行业规律」 | 无 scope 提升判据 | Given 单一企业证据；When claim scope 提升为 archetype/industry；Then 拒绝或 required_evidence=representativeness，并产生 scope_expansion issue |
| 9 | 06:3「不请求或记录隐藏思维链」 | 无法审计"未记录" | Given 任意 artifact 与 DB 行；When 审计；Then 无 CoT 字段（schema 负向断言），且 reasoning_record 必填字段存在（正向断言） |
| 10 | 07:51「不能仅凭模型文本中说'通过'」 | 未指定数据源 | Given 报告文本含"通过"；When 判定发布；Then 只读 release/review/verification 表的 verdict 与 hash；断言 DB 状态为准 |
| 11 | 07:71「严重虚构…在验收样本中为 0」 | 绝对阈值不可证伪 | Given 高风险类型 claim；When 发布前；Then 全量人工审核记录存在；随机样本 0 例并报告 3/n 上界；任一例存在则 release 阻断（机器断言） |
| 12 | 07:67「B/C 使用相同可用历史来源」 | 无相等判据 | Given 任务 T；When 运行 B/C；Then `corpus_manifest_hash(B)==corpus_manifest_hash(C)` 且检索预算相同，否则实验标记 invalid |
| 13 | 07:63「测试题与用于调整 prompt 的开发题分开」 | 无隔离机制 | Given 评测数据集；When 调参；Then split manifest 显示 test task_ids 不在 dev 集且 hash 不同；eval run 只读 test 集 |
| 14 | 05:15「不能依靠 prompt 宣称安全」 | "宣称"不可测 | Given 子 Agent 尝试写正式资产；When 调用；Then 返回 UNAUTHORIZED 且事件日志记录；断言不依赖模型自述 |
| 15 | 02:43「不得用错误类型代替」 | 无校验判据 | Given claim 主体为 OrganizationUnit；When predicate=realizes_function；Then domain/range 校验通过；类型错误则 G1 拒绝并记录本体建议事件 |

---

## 4. 我确认没有问题的部分

以下内容经逐条核对认为自洽、可实现，应保留原样（仅少数在表内另有微调建议）：

1. **04 §1 的 Task/Run/Unit 粒度与"问题没有证据时可以正常结束，禁止以知识数量为完成条件"**（04:5–7）——与 ED02 一致，且 Run 固定输入/权限/预算、重试为同 Run 新 attempt 的语义清晰。
2. **04 §4 的存量优先原则与匹配状态框架**（04:44–50）——exact/applicable/partial/unknown/incompatible 的分层、"不得仅凭向量相似度判断适用性"、GapReport 六状态、reuse_only 仍记录依据，方向正确（枚举命名问题见 DR-C18，不动框架）。
3. **04 §6 的证据可定位要求**（04:73）——PDF 页码明确 1-based、表格行列/区域、网页 DOM/稳定段落/字符偏移、`requires_visual_review`、禁止伪造 OCR、原文与释义分字段——这是全规格中最可执行、最应保留的部分。
4. **04 §6 的"摘要只作线索、不得当全文核验"与内容 hash 去重不丢谱系**（04:71）——与 RP06/RP07 直接对应，语义正确。
5. **04 §8 的验证反馈契约**（04:85）——VerificationIssue 而非"改写后通过"、可修复问题回到对应 Unit、重大 scope 变化须修订规格——与 05 的 S05/S06 路由一致。
6. **05 §3 的 artifact envelope 与不可变提交**（05:47）——确定性序列化/字节 hash、schema 版本、parent 链——工程上可实现（prompt 版本缺失见 DR-C17，属补充而非推翻）。
7. **05 §5 的 G0–G6 门禁分层与 ED07 的对应**（05:76–86）——低风险定义/企业范围描述可自动发布、规范性/指导性/效果/泛化默认人工审核——与 ED07 完全一致，且"证据不足不因人工批准自动变成事实"的立场正确（假设状态缺字段见 DR-C10）。
8. **05 §6 的部分发布依赖闭包与 `idempotency_key=workspace_id:patch_hash:approved_subset_hash`**（05:90–92）——复合键设计可唯一确定"发布子集"，是可测试的正确设计（缺测试见 WF05 矩阵）。
9. **06 §6 的构造反例期望**（06:67–69）——"两个个案只能支持存在不同实现方式"、拆为企业级事实 + 样本存在两种实现、最优模式保留为未回答问题——这是最好的 prompt 回归 golden case，应固化为 fixtures。
10. **07 §1 的 L0–L4 分层与"L0–L2 通过仅代表工程闭环"**（07:5）——分层边界诚实，避免了把工程通过误当知识可信。
11. **07 §4 的 gold set 纪律**（07:63）——存原始证据/错误原因/评审人、冻结评测版本、开发题与测试题分开、拒答区分正确拒答与无能力回答、高风险人工裁决而非模型自评——方法学正确。
12. **07 §6 的实施顺序与"不因成功生成报告就扩张行业范围"**（07:73–77）——P0→P5 的门禁递进合理，与 09 的路线一致。
13. **03 §2 的六类主张与原子化要求**（03:29）——"订单复杂所以设独立部门并提高交付率"必须拆四条分别验证，是防止整体性虚构的关键约束。
14. **04 §9 三入口统一 ResearchSpec 的方向**（04:91）——需求/缺口/实践三入口共享 spec 与流水线、缺口驱动先人工批准队列、定时触发后期启用——方向正确（实践驱动缺字段见 DR-C13）。

---

## 5. 附：发现与基线的一致性声明

- 本审查未建议推翻 PD01–PD06、D01–D08、ED02、ED07、ED08 中的任何一项；DR-C02/C03/C11/C12 的修订均在 ED02（有限循环、全局预算、允许知识缺口）与 ED07（低风险自动/高风险人工）的框架内增加判定规则。
- DR-C09 涉及 03 的 claim_type 枚举，属于 IR 层实施细化，不改变 D01（Claim-centric）与 D08（最小本体按 CQ 演进）；新增 requirement 子类需用户确认。
- 所有"需用户决策"项已按 8 组汇总于"发现清单"末的需用户决策汇总表；未决前建议 P1 只冻结已无争议的 schema 部分（artifact、release、budget_allocation 结构、枚举 registry），暂缓冻结阈值类字段。