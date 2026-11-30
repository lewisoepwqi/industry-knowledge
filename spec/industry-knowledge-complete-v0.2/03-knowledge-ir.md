# 03 Knowledge IR — 知识中间表示 V0.1（汇编）

## 1. 架构与核心对象

D01：Claim 是最小可验证单位；业务关系不另存一套独立事实，关系图由合格已发布 Claim 投影。编译器 frontend 负责文档解析和原文定位，IR 表达 Entity、Predicate、Claim、Scope、Evidence 等；compiler passes 负责原子化、归一、去重、融合、冲突与校验；backend 负责发布与视图生成。知识资产、研究运行、Agent Runtime 解耦。

| 对象 | 核心契约 |
|---|---|
| Entity / EntityRevision | 统一身份、类型、规范名称、别名、主体身份、词表映射；实体属性中具有事实含义的内容用主张表达 |
| Predicate | 注册的关系语义、domain/range、约束、版本 |
| Scope | 明确适用情境、条件、排除项、时间 |
| Claim / ClaimRevision | 原子化语义、类型、模态、范围、派生与版本 |
| Source | 来源身份、发布机构、来源谱系、权利与访问限制 |
| SourceSnapshot | 具体原文版本、获取/发布时间、文件 hash、位置 |
| Evidence | 快照内可定位片段，原文与规范化文本分离 |
| EvidenceBinding | 特定主张版本与证据的支持/反驳/限制/背景关联 |
| Inference | 前提版本、方法、规则、假设、局限、结论版本 |
| Verification | 特定 patch/claim/dependency 版本的校验记录 |
| ResearchRun | 生产活动、输入、Agent、模型和产物记录 |
| KnowledgePatch | 以固定 base release 为基础的候选增量变更 |
| KnowledgeRelease | 审核发布的不可变版本清单 |
| ReferenceModel | 具有范围的版本化知识组合 |
| KnowledgeGap | 尚未得到充分回答的知识需求 |

以下示例为逻辑契约而非已冻结 JSON Schema；实现时与 04–07 的严格发布协议统一。

## 2. Claim 模型

六类：definition（定义）、descriptive（描述事实）、statistical（统计，含样本、分母、单位、时间）、normative（规范，含有效法规/条款）、explanatory（解释机制、效果）、prescriptive（指导建议，含适用条件）。类型决定研究证据与审核策略。不能将“订单复杂所以设独立部门并提高交付率”整体视作事实，拆为订单特征、能力需求、组织建议、效果主张四条分别验证。

```json
{
  "id": "claim-001", "revision": 1, "schema_version": "0.1.0",
  "claim_type": "prescriptive",
  "statement": "在特定情境下适合建立独立生产计划职能",
  "proposition": {
    "subject": {"entity_id": "archetype:make-to-order-manufacturer"},
    "predicate": "recommended_function",
    "object": {"entity_id": "function:production-planning"},
    "polarity": "positive", "modality": "recommended"
  },
  "scope_id": "scope-001",
  "derivation": {"method": "synthesis", "premise_claim_ids": [], "inference_id": null, "research_run_id": "run-001"},
  "lifecycle": {"status": "candidate", "maturity": "K0"}
}
```

示例无证据且谓词尚待 registry 注册，禁止发布。无法适当三元组化的知识可用受约束结构化文本表达，但仍须满足证据、范围、类型、版本要求。polarity 区分正负；modality 区分实际、可能、必须、允许、建议。derivation 区分直接提取、综合、推理、专家判断。不要存储或索要模型隐含思维链，只保留可审查前提、规则、理由、引用和限制。

## 3. Scope（D03）

维度：行业、细分领域、经营原型、具体企业、所有制/治理、组织规模、经营模式、生命周期、地域监管、时间、前提及排除条件。维度状态至少支持 specified、any、unknown、not_applicable。空数组不能默认代表 any；任何 unknown 都不得当作通用适用。对每个维度明确编码；范围匹配应输出 exact/compatible/partial/unknown/incompatible 等判断和依据，由实际评测确定枚举。

```json
{
  "id": "scope-001", "scope_kind": "archetype",
  "dimensions": {
    "industry": {"status": "unknown", "values": []},
    "archetype": {"status": "specified", "values": ["archetype:make-to-order-manufacturer"]},
    "jurisdiction": {"status": "specified", "values": ["CN"]},
    "enterprise_size": {"status": "unknown", "values": []}
  },
  "conditions": {"all_of": [{"field": "order_complexity", "operator": "eq", "value": "high"}], "any_of": [], "exclusions": []},
  "valid_time": {"from": null, "to": null, "status": "unknown"}
}
```

条件字段与取值需治理，例如订单复杂度 high 必须有测量口径；示例不是已确认分类。企业事实→原型→行业→通用层的推广需新的证据和推理验证，不能继承放大。行业和经营原型并不严格嵌套。双时间维度：valid time 为现实有效期间；system time 为入库、修订时间。2026 年获取 2024 年组织调整，不意味着调整发生在 2026 年。

## 4. Source、Snapshot、Evidence、Binding（D04–D05）

来源身份与具体获取版本分离。Snapshot 保存获准的原文内容或合规可核验的存证、发布时间、获取时间、内容 hash、来源 URI 及解析版本；Evidence 保存页码/章节/段落/字符位置或表图区域、原文和释义。无法获取原文、无法核验或无权使用的证据不进入对应正式发布。保留访问权限、来源授权、客户保密及版权约束，不因研究需要绕过访问限制。派生/转载识别通过 source_family_id 及原始来源关系；三篇转载同新闻稿不算三个独立证据。

```json
{
  "id": "evidence-001", "snapshot_id": "snapshot-001",
  "locator": {"kind": "pdf", "page": 12, "section": "组织架构", "paragraph": 3},
  "original_text": null, "normalized_text": null,
  "extraction": {"method": "text_extraction", "research_run_id": "run-001"},
  "status": "candidate"
}
```

```json
{
  "claim_id": "claim-001", "claim_revision": 1, "evidence_id": "evidence-001",
  "relationship": "supports", "directness": "indirect", "scope_match": "partial", "assessment": "unverified"
}
```

Binding 关系可为 supports、contradicts、qualifies、contextualizes、irrelevant。证据与主张多对多，证据本身没有固定支持方向。来源权威性、相关性、独立性、时效、范围匹配、推理强度与实践验证分别记录，不强行汇总为虚假的可信度百分比。不同来源能证明不同命题：招聘信息可支持招聘要求，不能证明现有人才实际能力；企业披露可支持实际安排，不能单独证明最佳实践。

## 5. Inference（D06）

```json
{
  "id": "inference-001", "inference_type": "analogy",
  "premises": [{"claim_id": "claim-010", "revision": 2}, {"claim_id": "claim-011", "revision": 1}],
  "rule_id": null,
  "assumptions": ["两种经营原型的相关业务活动具有可比性"],
  "conclusion_claim_id": "claim-020", "limitations": ["监管差异尚未确认"], "status": "unverified"
}
```

演绎仅在有明确规则和前提时自动执行；归纳需代表性；类比需验证情境差异；溯因仅形成诊断假设；证据综合需评估支持/反证与充分性。前提失效或版本改变，依赖索引触发复核，受影响知识退出当前默认有效检索。不能让 AI 推理自身成为事实证据。

## 6. 冲突、生命周期与版本

冲突比较主体、谓词、范围、时间、模态及语义不相容性。不同企业采用不同模式属于差异；不同时点的变更不必构成冲突。术语冲突归一；事实冲突查原文；范围冲突拆 scope；标准冲突确认现行版本；管理观点保留多种证据；推理冲突查前提。

知识成熟度 K0 候选、K1 可追溯未验证、K2 独立验证、K3 专家/资深顾问审核、K4 实际应用反馈。成熟度不代表普适性或必然正确，也不替代发布状态。Candidate→Verifying→Verified/NeedsEvidence/Rejected/Disputed→PendingReview/Published→Superseded/Disputed/Deprecated 等状态只是概念；合法迁移以 05 冻结后状态表为准。历史不可变，语义、证据绑定或依赖变化需重新验证相关版本。定期复核规范性知识、过期证据与项目反馈。

KnowledgePatch 包含 base_release_id、预期版本、操作和 hash；支持新增实体、提出主张、附加证据、反证/限制、标记冲突/失效等；不能让 Agent 原地覆盖正式记录。审核绑定 patch hash、具体修订和依赖 hash。Publisher 代码完成事务化发布、幂等、重基线、合格子图依赖闭包。详细契约以 05 为准。

## 7. ReferenceModel / Knowledge Pack（D07）

AS-IS：具体企业事实；Reference：经验证的通用/原型/行业知识组合；TO-BE：面向客户的候选未来方案，不能当已证实事实。参考模型绑定 release，视图包括 Context、Value、Capability、Process、Organization、Workforce、Governance、Practice。每个视图引用 claim revision，保留适用范围、证据、不同模式与缺口。

知识包示例目录：manifest.json、overview.md、01-industry-context.md、02-value-chain.md、03-business-capabilities.md、04-processes.md、05-organization.md、06-roles.md、07-competencies.md、08-performance.md、09-risk-compliance.md、10-benchmark-cases.md、evidence-index.json、knowledge-index.json、coverage.json、research-backlog.json。不同产业包引用共享知识对象，不复制底层知识。

## 8. 编译 passes

P01 Schema Validation（代码）；P02 Entity Resolution（Agent+代码）；P03 Taxonomy Mapping；P04 Claim Atomization；P05 Scope Normalization；P06 Evidence Linking；P07 Deduplication；P08 Conflict Detection；P09 Knowledge Synthesis；P10 Patch Generation（代码）。并非十个 Agent，按任务合并调用。独立 Verifier 查原文、反证和适用性；不携带 Compiler 完整会话或自我评价。Publisher 不作为自主 Agent。

## 9. 示例及最小验证

见 examples/01-synthetic-manufacturing.md 和 07 首个 fixture。必须测试同名异义、异名同职能、单案例泛化、转载依赖、企业差异非冲突、无效证据、旧规范、版本修改、前提失效、已有知识复用、未知 Scope、未注册谓词。首轮运行时事实源 SQLite，JSONL/Markdown 仅导出；不得独立修改两套资产。
