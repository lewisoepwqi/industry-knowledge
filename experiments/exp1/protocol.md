# EXP1 执行协议（Protocol v1）

- 适用：`experiments/exp1/` 的首次真实知识生产探针
- 绑定：`research-spec.json`（spec_revision=1）、`budget.json`（budget:exp1_first_run）
- 依据：`spec/v1/contracts/*`、`spec/industry-knowledge-complete-v0.2/04-research-protocol.md`、`05-agent-workflow.md`、`06-agent-prompts.md`
- 性质：**执行规格**。本文件不含任何研究结论，只规定谁在什么条件下写什么文件。

> 目录约定：本包只交付 5 个规格文件。下文的 `run-001/` 是**执行时**才创建的运行目录，本包不创建、不预填。

---

## 1. 角色与文件交接

### 1.1 角色权限（最小上下文）

| 角色 | 只读输入 | 只写输出 | 明确禁止 |
|---|---|---|---|
| Researcher | `research-spec.json`、`s03-plan/plan.json`、本 Unit 的 slot 定义、`source-policy` | `s04-unitNN/` 下的 snapshot、搜索/筛选日志、证据、候选主张、unit report | 改 release、发布、改全局本体、读另一 Unit 的候选主张、读 `s05/`、`s06/` |
| Compiler | 冻结的 `s04-unitNN/` 全部产物、`research-spec.json`、本体快照（entity-types / predicates / condition-fields） | `s05/patch.json`、`s05/conflict-report.json`、`s05/entity-mapping.json` | 写已发布记录、虚构证据或 ID、读 `s06/` 的审核意见后再改 patch、自批 |
| Verifier | `s05/` patch 与 conflict report、`s04/` 原始快照与证据、`research-spec.json`、策略文件 | `s06/verification-report.json`、`s06/repair-requests.json`、`s06/counterevidence-staging.json` | 修改被审 patch、批准人工门禁、直接发布、读 Compiler 的对话或隐式推理 |
| Orchestrator / Lead（人+脚本） | 全部文件路径与 hash | `s01/`、`s02/`、`s03/`、`s07/`、`s08/`、`handoff-ledger.jsonl` | 代替 Verifier 判定 pass、代替人工做 H1–H5 决定 |

**角色之间不共享对话上下文。** 每个阶段启动**新会话**，输入只有「文件绝对路径 + content_hash + schema_version + 预算余额」，不注入其它角色的历史、草稿或结论。跨阶段传递一律通过磁盘 artifact，不通过聊天总结。

### 1.2 运行目录与交接文件

```
experiments/exp1/run-001/                  # 执行时创建
  s01/spec-frozen.json                     # spec 冻结副本 + spec_hash
  s02/reuse-N-A.md                         # EXP1 无 base release，记录 N/A
  s03/plan.json                            # ResearchPlan + Unit DAG + 预算分配校验
  s04-unit01/
    search-log.jsonl                       # 每次搜索一行
    screening-decisions.jsonl              # 每条候选结果的 include/exclude/...
    source-bundle.json                     # 入选来源清单 + lineage
    snapshots/snap-0001.json               # SourceSnapshot（含 content_hash）
    evidence.jsonl                         # 可定位证据条目
    candidate-claims.jsonl                 # 候选主张（不得标 verified）
    unit-report.json                       # slot 自评、缺口、next_action、stop_reason
  s04-unit02/                              # 结构同上
  s05/patch.json                           # KnowledgePatch
  s05/conflict-report.json
  s05/entity-mapping.json
  s06/verification-report.json             # VerificationReport
  s06/repair-requests.json
  s06/counterevidence-staging.json
  s07/no-change-receipt.json               # EXP1 不发布：记录「未发布」决定
  s08/gap-report.json                      # GapReport
  s08/coverage-report.json                 # CoverageReport（slot 状态与分母）
  s08/metrics.json                         # 与 research.schema metrics 对齐 + agent_invocations
  cost-log.jsonl                           # 每次调用一行，见 §9
  handoff-ledger.jsonl                     # 文件交接账：谁读/写了哪个 hash
```

### 1.3 artifact 信封（每个 JSON 产物必含）

| 字段 | 说明 |
|---|---|
| `artifact_id` | 稳定 ID，例如 `artifact:s04_unit01_candidate_claims` |
| `artifact_type` | `source_snapshot` / `evidence` / `candidate_claims` / `knowledge_patch` / `verification_report` / `gap_report` / `coverage_report` / `metrics` |
| `schema_version` | 引用 `spec/v1` 的 semver |
| `run_id` | `run:exp1_001` |
| `unit_id` | 单元 ID 或 `null` |
| `stage` | `S01`…`S08` |
| `attempt` | 重试序号，从 1 开始 |
| `parent_artifact_ids` | 上游 artifact，用于闭包追踪 |
| `created_at` | ISO-8601 |
| `content_hash` | `sha256:<64 hex>`，对规范化 JSON 或原始字节计算，算法须在 `s01/spec-frozen.json` 中声明 |
| `payload_ref` | 相对路径 |

规则：artifact 一经提交不可变；修订产生新 artifact + 新 attempt，旧版本保留。交接账（`handoff-ledger.jsonl`）逐行记录 `handoff_id, from_role, to_role, artifact_id, content_hash, stage, at, note`。

### 1.4 单次角色调用的输入清单（不得多给）

| 角色 | 注入内容 |
|---|---|
| Researcher | spec（仅本 Unit 相关字段）、plan 中本 Unit 段、slot 定义、source policy、剩余预算、已有证据 ID 列表（**不含**其它 Unit 的候选主张） |
| Compiler | 全部 `s04` artifact 路径与 hash、本体快照、spec 的 target_scope、budget 余额 |
| Verifier | patch 与 hash、`s04` 原始快照路径（必须自行重新打开原文）、spec、审查策略、剩余预算 |

---

## 2. 六步流程

| 步 | 名称 | 输入 | 动作 | 输出 | 门禁 | 人工检查点 |
|---|---|---|---|---|---|---|
| S01 | 范围冻结 | 用户请求、本包 spec | 冻结 `spec_revision=1`，解析 archetype 候选，声明排除项与 unknown 维度 | `s01/spec-frozen.json` | G0 授权 + G1 结构 | **H1** |
| S02 | 存量检查 | spec + `base_release_id` | EXP1 无库：记录 N/A，不得伪造 GapReport 结论 | `s02/reuse-N-A.md` | 一致性 | — |
| S03 | 计划 | spec、budget、slot | 生成 Unit DAG、关键词矩阵、来源策略、预算分配并重算 Σ ≤ 全局 | `s03/plan.json` | G1 + `PLAN_VALID` | **H2** |
| S04 | 研究 | plan、Unit、policy | 搜索→筛选→抓取→快照→证据→候选主张；轮末自评 slot | `s04-unitNN/*` | G0 授权 + G2 溯源（过程级） | — |
| S05 | 编译 | 冻结的 s04、本体 | 实体归一、主张原子化、Scope 归一、证据绑定、冲突识别、生成 patch | `s05/*` | G1/G3/G4 | **H3** |
| S06 | 验证 | patch、原始快照 | 逐条独立核验；不通过则出 issue 并路由返修 | `s06/*` | G2/G3/G4/G5 | **H4** |

S07（发布/提交）与 S08（评估）说明：EXP1 **不发布**，`s07/no-change-receipt.json` 只记录「本轮不生成 release、候选与驳回保留在 staging」；S08 产出 GapReport / CoverageReport / Metrics 供评估，`produced_release_id = null`。

### 2.1 S01 范围冻结（人工必到）

- 动作：确认 `target_scope` 的 industry/archetype/jurisdiction/excluded/as_of；archetype 未注册时保留 `archetype:osat_service_candidate` 并在 `s01` 中写明「候选，未解析」；确认 `knowledge_domains` 与 4 条研究问题。
- 禁止：把候选 archetype 当作已注册原型继续推导；把 `industry_ids: []` 解释为「不限行业」。
- 输出：`spec-frozen.json` 含 `spec_hash`；此后任何范围变化必须 `spec_revision + 1` 并重跑 S03。

### 2.2 S02 存量检查（EXP1 = N/A）

文件 `s02/reuse-N-A.md` 固定包含：

```
status: not_applicable
reason_code: no_base_release
base_release_id: release:empty
effect: reuse_rate = null；reuse_sufficient 在本次运行不可达
constraint: 不得用模型记忆或互联网常识代替「存量知识」，不得生成 GapReport 的 claim_refs
```

### 2.3 S03 计划

- 每个 Unit 必须给出：关键词矩阵（原型/行业同义词 × 管理概念 × 来源类型 × 情境/时间）、来源策略 ID 列表（含反证策略）、slot 与验收规则、预算分配。
- 硬校验：逐计数项 `Σ units ≤ 全局`；每 Unit `search_calls ≥ required_slot 数`、`model_calls ≥ 4`、`verifier_rounds ≥ 1`；任一违反 → `PLAN_INVALID`，不得进入 S04。
- 两 Unit 无硬依赖（`dependency_ids: []`），可并行；EXP1 实际按 `budget.json` 串行执行。若 H2 判定岗位边界必须先有模式结论，则改 `unit:02.dependency_ids=["unit:01"]`，走 spec 修订。

### 2.4 S04 研究

每轮顺序：`search → screen → fetch → snapshot → extract → bind → round-end assess`。

- 搜索结果只是候选，写入 `screening-decisions.jsonl`，不作为证据。
- 只有**成功抓取全文并生成 snapshot** 的来源才能提取证据；摘要、搜索片段、快照缩略一律不可。
- 证据必须可定位：PDF 页码（1-based）、网页稳定段落或字符区间、文本行区间、表格行列。
- 候选主张字段至少：`local_id, claim_type, polarity, modality, scope(内联), evidence_bindings[]{evidence_id, relationship}, derivation_method, premises[], limitations[], confidence_note`。`relationship ∈ {supports, contradicts, qualifies, contextualizes}`。
- 轮末必须写 `unit-report.json`：每个 slot 的 `covered/partial/missing` 自评（Verifier 与 S08 会独立重算，自评不生效）、新增有效证据数、未满足 slot、`next_action ∈ {search_missing, trace_primary, search_counterevidence, compile, stop}`。

### 2.5 S05 编译

- 只允许 `add_entity / propose_claim_revision / add_scope / attach_evidence_binding / add_inference / flag_conflict / propose_deprecation / propose_taxonomy_mapping`。
- 实体归一：同名不等于同实体；异名同职能必须建可追溯映射而非合并（`OrganizationUnit` 必须带 enterprise 身份）。
- 类型与谓词只能使用 `status=active` 且 `mvp_enabled=true` 的对象；`OrganizationPattern` 可用，`realized_via / implemented_by` 已按 ADR-0010（OCP-001，落地 Q2）转 active（predicates registry 1.2.0），模式关系可直接用其表达；`realizes_function / function_realized_by / executes / accountable_for / performs` 仍可用于单元—职能—活动对应。表达不出的部分写入 `conflict-report.json` 的 `ontology_gap`，不得自创谓词。
- Scope 不得由 Compiler 放宽；unknown 不得改成 any。
- 输出 patch 必须带 `base_release_id=release:empty`、`content_hash`、每操作的 `depends_on_op_ids`。

### 2.6 S06 验证

- 每条 claim revision 一条 decision：`verdict ∈ {pass, needs_evidence, needs_revision, reject, disputed, requires_human}`，并附 `checks[]`（每项 `pass/fail/unknown/not_applicable` + 依据引用）。只给置信度不算通过。
- 验证必须重新打开 `s04` 的原始 snapshot 核对原文、数字、单位、时间、主体、否定与上下文；不得只读 Compiler 的转述。
- 返修路由：缺证据 → 回 S04（新轮次，计预算）；结构/语义 → 回 S05（新 patch）；范围变化 → 回 S01（spec 修订）。旧审核只对旧 hash 有效。
- EXP1 不发布：即使全部 `pass`，也只把状态推进到 `verified`（K2），`published` 一律不写。

### 2.7 验收规则 ID（slot.acceptance_rule_id 取值）

| rule_id | 通过条件（全部满足） |
|---|---|
| `accept:existence_named` | ≥1 条 descriptive 主张给出可命名的模式或岗位类型，且每条至少有 1 条 admitted evidence；scope 非 unknown |
| `accept:mapping_separated` | `executes` / `realizes_function` / `accountable_for` 三类语义分别有主张，未合并为单条关系 |
| `accept:conditions_explicit` | 条件以 scope.conditions 或显式边界陈述给出，且每条边界有证据或标注为假设 |
| `accept:effect_with_basis` | statistical 主张具备完整 `statistical_basis`（sample_frame/denominator/unit/period/statistic_method）；explanatory 主张具备替代解释与 limitations |
| `accept:position_role_chain` | `Position → Role → Activity` 链完整，中间不跳级，且每段有证据 |
| `accept:responsibility_atomic` | 每条职责为单一可核验条目，有直接证据，非由活动传递推导 |
| `accept:competency_with_source` | 能力条目只到 Competency 粒度，且有来源；规范性来源必须带 instrument + 条款 + 生效时间 + 管辖地 |
| `accept:boundary_documented` | 边界差异有证据或明确记为未解决问题；不得以「通常」替代 |

判定由 Verifier 与 S08 依据 `contracts/coverage.md §2` 重算；`partial` 定义是「至少 1 条合格主张但未满足 acceptance_rule」，不是 0.5。

---

## 3. 来源策略（`source-policy-exp1-v1`）

按**待证明主张类型**选证据，不按网站整体等级打分。

| 主张类型 | 首选来源 | 辅助来源与限制 |
|---|---|---|
| definition | 现行标准、职业标准、原始术语框架的正式发布页 | 二手解读只用于定位原始定义；必须区分版本与词义 |
| descriptive | 企业公开披露（年报、官网组织说明）、官方组织文件、经授权访谈 | 招聘信息、新闻报道、券商/咨询研报属辅助；企业自述只在其声明范围内有效 |
| statistical | 有样本范围、时间、口径、分母的原始统计 | 不得以搜索结果数量、便利样本或单一企业数据估计行业比例 |
| normative | 有效法规、标准、认证要求的权威发布渠道及**具体条款** | 解读文章只辅助定位；必须核查效力、地域、生效时间、例外与适用主体 |
| explanatory | 机制研究、比较案例、可核查的实践数据 | 必须区分机制假说、相关性与因果证据 |
| prescriptive | 同情境实践证据、对比结果、专家审查 | 必须记录替代方案、前提、代价与反例；没有效果证据不得宣称最优 |

### 3.1 五条硬规则

1. **招聘信息不能证明实际组织。** 招聘启事最多支持「该企业对外发布的岗位名称与任职要求表述」，不能证明实际组织架构、实际汇报关系、实际在岗人数或任职者能力。任何以招聘信息为基础的 claim 必须在 `limitations` 写明该边界。
2. **转载不计独立证据。** 同一稿件被多家站点转载、同一发布者多域名、同一简报的二次摘编，按 `source lineage` 合并为一个来源家族，只计 1 次独立支持；`screening-decisions.jsonl` 的排除理由用 `derived_source`。
3. **摘要不当全文。** 只能拿到搜索摘要或页面片段的来源，只能进 SearchLog 作线索；未生成 snapshot 前不得产生 evidence。
4. **一手优先、但不等于正确。** 企业官方来源可能有利益偏差，官方来源只在其实际证明范围内有效；`source_role` 必须显式记 `primary/secondary/unknown`。
5. **使用权与访问边界。** 按 `rights.access_level / use_scope / retention` 记录；不绕过付费墙、登录、robots 或站点条款；无法保存全文时只存定位元数据与短片段并标注复核限制。

---

## 4. 反证检索要求

每个 Unit 至少执行下列 3 条策略中的 2 条，且**每个「模式存在/占优」类主张必须覆盖 CE-01**：

| ID | 策略 | 记录要求 |
|---|---|---|
| CE-01 | 模式否定检索：检索「未设置独立计划部门」「计划职能由供应链/生产部承担」「计划外包/共享服务中心」等相反安排 | `SearchLog` 记 query、结果数、是否发现反例；发现反例必须生成 `contradicts` 或 `qualifies` 绑定 |
| CE-02 | 边界检索：检索该模式在「小批量/试产/多品种小批量/产能紧张」等条件下的失效或不适用描述 | 记录条件，并尝试写入 scope.conditions 或 limitations |
| CE-03 | 竞争解释检索：检索系统替代（APS/MES/排产算法）或组织替代（项目制、客户驻厂）等竞争性解释 | 未处理的竞争解释必须进入 `conflict-report.json` 的 `unresolved_competition` |

### 4.1 豁免

- 可豁免：`claim_type=definition` 的主张，以及「单一可核验简单事实」（例如某企业年报明确写出某单元名称与职责）。豁免须在 slot 上标 `counterevidence_strategy=exempt_simple_fact`，并在 `unit-report.json` 写明豁免理由与证据定位。
- 不可豁免：statistical、explanatory、prescriptive、normative，以及任何跨企业泛化。
- 豁免不豁免 Verifier：Verifier 仍需独立确认「该主张确实属于简单事实且证据可定位」。

---

## 5. 停止条件与带缺口结束

- 停止由 Orchestrator 按 `contracts/budget.md §7` 裁决，模型只给 `next_action` 建议。
- `saturation`：连续 2 轮 slot 状态集合不变，且新增绑定全部来自同一来源家族或仅为 `contextualizes`，且每条来源策略（含 CE-01）都有 SearchLog。
- `max_rounds=4` 用完但 slot 仍未覆盖：不得续轮，按 `budget_exhausted` 或 `saturation` 结束。
- **允许带着缺口结束。** 结束不是失败：`outcome ∈ {partial, no_new_knowledge}` 且 `stop_reason` 如实填写即可。但必须同时产出：
  1. 每个未覆盖 slot 的 `reason_code`（`source_missing / access_denied / parse_failed / no_accessible_evidence / ontology_gap`）；
  2. 后续获取建议（客户访谈、授权内部资料、行业协会购买、专家复核）；
  3. `not_applicable` 一律不得由执行期 Agent 写入（只能由 spec 所有者提议并触发 spec 修订）。
- 禁止：为了达到覆盖率而续轮、复用同一来源家族凑数、把 `partial` 按 0.5 计入分子、把 `missing` 改写成 `covered`。

---

## 6. 人工检查点（H1–H5）

| 检查点 | 时机 | 人必须确认什么 | 谁不能做 |
|---|---|---|---|
| H1 | S01 后 | archetype 候选是否可接受、排除项是否完整、unknown 维度是否被误当 any、管辖权与 as_of | Agent 不得自批范围 |
| H2 | S03 后 | 预算分配是否与问题重要性匹配、slot 验收规则是否可判、反证策略是否覆盖 CE-01 | Agent 不得自行放宽预算 |
| H3 | S05 后 | 实体归一与命名、scope 是否被静默扩大、是否出现未启用类型/谓词 | Compiler 不得自批 |
| H4 | S06 后 | 所有 explanatory / prescriptive / normative / 因果 / 统计 主张的 `requires_human`；Verifier 的 pass 不等于人工批准 | Verifier 不得自批；无人可代签 |
| H5 | S08 后 | 确认「未发布」、确认缺口清单与 unknown 披露、确认成本口径 | Lead 不得把候选表述为结论 |

人工决定的记录：`review_id, reviewer_id, role, patch_hash, claim_revision, dependency_hash, decision(approve/reject/request_revision), rationale, reviewed_at`。身份由运行时记录，**不得由模型生成**。EXP1 无审核接口时，`requires_human` 的主张一律保留 `pending_review`，不进入 `verified`。

---

## 7. 失败与降级路径

| 场景 | 检测 | 降级动作 | 记录 | 不得做 |
|---|---|---|---|---|
| 无凭证 / 模型不可用（P0 B1 未解除） | 调用前自检失败 | 只跑 S01–S03，产出空产物模板，`outcome=no_new_knowledge` | `error_code=no_credentials`、`budget_mode=counted_with_unknown_usage` | 用模型记忆补写事实；把未执行写成已执行 |
| 来源不可达（403 / 付费墙 / robots 禁止） | fetch 返回码或条款 | 换源；记为 `access_denied` / `rights_restricted`；不绕过 | `cost_log.error_code`、`fetch_attempts` 计 1 | 用缓存页/镜像冒充原文；伪造快照 |
| 连续 3 次同类不可达且无替代 | 轮末统计 | `stop_reason=no_accessible_evidence`，带缺口结束 | `gap_report` 逐 slot 说明 | 无限重试 |
| 解析失败（扫描件、图表、乱码） | 解析器告警 | 标 `requires_visual_review`，该证据不入 admitted | evidence 上 `verification_status=unknown` | 伪造 OCR 文本；凭图片猜测数字 |
| 结构化输出不合 Schema | G1 校验 | 允许 1 次结构修复（计预算）；仍失败 → `technical_failure`，保留部分产物 | attempt +1、`error_code=schema_invalid` | 循环重试到预算耗尽 |
| 子 Agent / 会话隔离不可用 | P3 未落地 | 单角色串行、人工搬运文件，仍按协议记账 | `protocol_deviation` 清单 | 宣称权限已隔离 |
| 预算耗尽 | 账本 | 立即停止派发，保存现有产物 | `stop_reason=budget_exhausted` | 先用后补、超发调用 |
| 取消 / 崩溃 | 信号或重启扫描 | 结算已发调用；`reserved` 转 `expired_unknown` | ledger 行 + 事件 | 静默清零 |

---

## 8. 成本与调用记录（`cost-log.jsonl`）

每次外部或模型调用写一行，字段固定：

| 字段 | 类型 | 说明 |
|---|---|---|
| `record_id` | string | `cost:exp1_0001` |
| `run_id` / `unit_id` / `stage` / `role` / `attempt` | string | 归因维度，缺一不可 |
| `call_kind` | enum | `agent_invocation` / `llm_call` / `search` / `fetch` / `verifier_round` |
| `provider` / `model_id` | string\|null | 搜索/抓取/模型分别记 |
| `started_at` / `ended_at` / `elapsed_ms` | string/int | 真实时间，用于 active vs wall 拆分 |
| `input_chars` / `output_chars` | int\|null | provider 不回传 token 时的替代计量 |
| `tokens_or_unknown` | int\|"unknown" | 有 usage 才写整数 |
| `usage_source` | enum | `provider` / `absent` / `estimated` |
| `cost_or_unknown` | number\|"unknown" | 货币成本；`max_cost=null` 时仍需记录 |
| `budget_mode` | enum | `counted` / `counted_with_unknown_usage` / `delegated_estimate` |
| `reserved_amount` / `settled_amount` | number | 预留与结算，崩溃时取预留值 |
| `ledger_status` | enum | `reserved` / `settled` / `expired_unknown` |
| `error_code` | string\|null | 与 `errors.json` 对齐；无错为 null |
| `artifact_refs` | string[] | 该次调用产生的 artifact ID |
| `notes` | string | 任何异常（截断、超时、重试原因） |

汇总口径：`metrics.json` 必含 `search_calls / fetch_attempts / model_calls(=agent_invocations) / tokens_or_unknown / cost_or_unknown / budget_mode / wall_clock_seconds / active_elapsed_seconds / verifier_rounds`；另加 `llm_calls_or_unknown`、`agent_invocations`、`unknown_fields[]` 与 `comparability`（存在 unknown 时标「不可比」）。**agent_invocations 与 llm_calls 分开列示，不得合并。**

---

## 9. 禁止事项

1. 不得伪造来源、URL、页码、引文、证据 ID、审核记录、hash 或任何「已执行」状态。
2. 不得把单个企业案例泛化为行业规律；没有代表性说明只能表达「样本中存在」或企业级事实。
3. 不得把摘要、搜索片段、转载稿当作全文或独立证据。
4. 不得用招聘信息证明实际组织架构、汇报关系、在岗人数或任职者能力。
5. 不得把 `unknown` 当作 `any`，不得在 scope 未确认时写「普遍适用」。
6. 不得把候选主张（candidate/K0–K1）表述为已验证或已发布结论。
7. 不得把候选 archetype 当作已注册经营原型，不得使用 `status!=active` 的类型或谓词。
8. 不得让 Verifier 修改 patch，不得让任何角色自批、代签人工决定。
9. 不得把客户资料、内部项目材料或未授权文档外发到搜索服务、第三方模型或公开位置。
10. 不得修改 `spec/` 下任何既有文件；不得在 EXP1 建库、发布 release 或写入正式知识。
11. 不得用模型自报 token 数代替运行计数，不得静默超出字符/预算闸门。
12. 不得以「知识数量」或「覆盖率」为目标反向拼凑主张；带缺口结束是合法结局。

---

## 10. 附录：CQ 映射与已知偏离

| Unit | cq_id | 理由 | 偏离与处理 |
|---|---|---|---|
| unit:01 | CQ07 | 「同一职能有哪些组织实现模式」直接对应模式存在性、单元对应与适用条件 | CQ07 已 ready（Q2 裁决，ADR-0009）；`realized_via` / `implemented_by` 已启用（ADR-0010，predicates registry 1.2.0），可直接编码模式关系；单元—职能—活动对应仍用 `executes` / `accountable_for` / `performs` / `realizes_function`。仍无法编码的关系写入 `conflict-report.ontology_gap`，不得自创谓词。 |
| unit:02 | CQ09 | 「哪些岗位角色承担特定活动」覆盖岗位存在性、活动—岗位链与职责 | 同一 Unit 同时覆盖 CQ10（职责）与 CQ11（能力），已用 `cq_ids[]` 表达（v1.1）；CQ11 为 `deferred`（Skill/KnowledgeArea 未启用），本轮只到 Competency 粒度。 |

EXP1 不对应 CQ 的 part：`CQ13`（实践案例）与 `CQ14`（反例）只作为研究问题 4 与反证策略的来源，不作为独立 Unit，以避免超出 2 Unit 的硬约束。