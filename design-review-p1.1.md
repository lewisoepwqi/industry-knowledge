# design-review-p1.1.md — 定向对抗复核报告（P1.1）

- 范围：**只复核本期正确性、安全性、核心产品验证相关的问题**（按用户指令，不重复 P1.0 的无边界审查）
- 输入：`design-review.md`（114 条）、用户对 Q1–Q12 的裁决、III.1–III.10 定向意见、P0.2 探针实测、EXP1 规格包
- 输出：每条意见「问题 → 修订 → 复核结论 → 残留风险」；以及本期 blocker 关闭状态与延期清单
- 证据：`tools/verify-spec.mjs`（18 项确定性检查全绿，见 §7）、migration 001+002 实测、P0.2 探针日志

---

## 1. 定向意见逐项复核（III.1–III.10）

### III.1 Scope 集合包含方向与扩张算法

| 项 | 内容 |
|---|---|
| **问题** | `scope-match.md` 的 `subset` 分支写反：`C ⊆ Q` 被判为 `compatible`，而 S2 用例（C=医药制造业、Q=制造业）期望 `partial`；扩张算法逐维求并会造出未经证实的交叉组合。 |
| **修订** | ① 明确 `Q ⊆ C → compatible`（客户情境落在主张范围内）、`C ⊂ Q → partial`；② `subset` 一律在**词表祖先闭包**上求值；③ `gates.md §5` 改为两步：逐维覆盖 + **组合覆盖**（不存在单个前提覆盖结论时必须给 warrant，跨前提拼接必须人工）。 |
| **复核** | `verify-spec` 的 `scope-match-S1..S7` 用真实闭包实现，S2 = `partial` 通过；新增「跨前提拼接」判定用例（L1 阶段实现）。 |
| **残留** | 祖先闭包依赖真实 GB/T 词表版本；当前测试用简化词表。词表加载与版本固定属 P2a（`taxonomy_versions`）。 |

### III.2 幂等检查晚于 base 校验

| 项 | 内容 |
|---|---|
| **问题** | 已成功提交的请求在重放时，`current_release` 已前移，步骤 2 先比 base 会误判 `STALE_BASE`，幂等重放永远失败。 |
| **修订** | 事务改为**步骤 0**：先查 `idempotency(workspace_id, idempotency_key)`；命中且 digest 相同 → 直接返回原 receipt（`replayed=true`）；digest 不同 → `IDEMPOTENCY_CONFLICT`；未命中才进入 base 校验。 |
| **复核** | 契约 §2 的顺序与 L0-PUB-02 断言一致；「重放与当前指针无关」写入显式语义。 |
| **残留** | 并发同键仍依赖 `UNIQUE` 冲突回滚后读回（步骤 6），需在 P2a 用两个连接实测（PT-01/02）。 |

### III.3 门禁使用不存在的 `fail` 值

| 项 | 内容 |
|---|---|
| **问题** | `gates.md §3` 原文「G0–G5 最近一次 verdict 非 fail」，但合法枚举没有 `fail`，且把 `needs_evidence` 等当作「非 fail」会放行未通过项。 |
| **修订** | 拆两套枚举：`gate_verdict ∈ {pass, blocked, not_applicable}`（门禁级）与 `verdict ∈ {pass, needs_evidence, needs_revision, reject, disputed, requires_human}`（决策级）；发布条件改为**显式 `pass`**，并逐项绑定 `payload_hash`、claim/entity revision、`dependency_hash`、`policy_hash`、`base_release_id`。 |
| **复核** | `publishable(op)` 公式逐项可机检；`not_applicable ≠ pass` 已写明。 |
| **残留** | 迁移表 `gate_results.verdict` 的 CHECK 仍用决策级枚举（存储层兼容），门禁级值需在应用层或 003 迁移中新增列；已登记为延期项，不影响 P2a（应用层可先写决策级 + 单独 `gate_verdict` 列）。 |

### III.4 有效性闭包 vs 审核历史；反证不得丢失

| 项 | 内容 |
|---|---|
| **问题** | 原 `closure.md` 把 `contradicts` 完全排除在闭包外，导致反证在发布历史中消失，CQ14 无法回答「该主张发布时已知哪些反例」。 |
| **修订** | 区分两个图：**有效性闭包 V**（supports/qualifies/contextualizes，决定能否发布）与**发布历史集 H**（V ∪ contradicts + 其 evidence/snapshot + advisory）；新增 `release_counter_bindings` 表与 `release.counter_binding_ids`。 |
| **复核** | `closure.md §1.1/§7` + migration 002 + `release.schema.json` 三处一致；断言 L0-CLOS-06/07。 |
| **残留** | 反证若来自被删除的来源，需要 `retention_restricted` 视图（已在契约中写明，实现属 P2a）。 |

### III.5 Canonical serialization

| 项 | 内容 |
|---|---|
| **问题** | 原规范只说「确定性 JSON」，数字表达、数组顺序、依赖字段、有效时间均未定，且无测试向量。 |
| **修订** | 采用 **RFC 8785 JCS** + 本项目 profile：整数原样、**非整数必须用 `{"$dec":"..."}`**（禁止浮点序列化）、数组保序、对象键 UTF-16 序；`dependency_hash` 显式纳入 `scope.valid_time` 与 `lifecycle.effective_from/to`；给出 **TV1–TV8** 固定向量与参考实现。 |
| **复核** | `verify-spec` 的 `hash-vectors` 逐字匹配 8 个向量，并验证「非整数 number 抛错」。 |
| **残留** | JCS 的字符串转义细则（代理对、控制字符）与 `Intl` 差异未逐条测；P2a 需用跨实现向量补测（计划 P2a-02）。 |

### III.6 委派次数 vs 实际模型调用

| 项 | 内容 |
|---|---|
| **问题** | 原文把 `model_calls` 当委派次数，措辞可被读成「模型调用次数」；未定义三层额度、结算超预留、未知用量。 |
| **修订** | 拆 `agent_invocations`（可精确计数）与 `llm_calls`（可能 unknown）；三层额度（workspace/run/unit）；允许 `settled > reserved` 但用 `committed_total = Σ max(reserved, settled)` 判超发；`budget_mode` 三值披露；字符上限**不得**表述为 token 硬上限。 |
| **复核** | `budget.md §3.1–§3.3`、`metrics` 字段、`v_budget_usage_v2` 视图一致；EXP1 按 7 项分配向量通过校验。 |
| **残留** | 真实 `llm_calls` 仍不可见（P0.2-F 未能在插件侧观测），只能 `delegated_estimate`。 |

### III.7 P1 退出条件与 P2 的循环依赖

| 项 | 内容 |
|---|---|
| **问题** | P1 退出要求「fixture 在 FakeAgent 下产出预期」，而 FakeAgent 属 P2 → 循环。 |
| **修订** | P1 改为**纯确定性**：`tools/verify-spec.mjs`（契约/枚举/向量/迁移/fixture hash/CQ 注册）+ `expected.json` 的裁决分布评审；FakeAgent 端到端移入 **P2a 退出**。 |
| **复核** | `plan.md §1` 的 P1.1 退出条件已改写；`verify-spec` 可独立运行且不依赖任何 agent。 |
| **残留** | 「裁决分布评审」仍需人工确认（fixture 的 expected 与契约一致性），属 P1 评审项而非自动化测试。 |

### III.8 G-1/G-2/G-3、Q3 release_kind、一致性、CQ 状态

| 项 | 内容 |
|---|---|
| **问题** | ① 无 template registry（G-1）；② 无 active 谓词允许 statistical（G-2）；③ `derivation.method` 无 induction/analogy（G-3）；④ Q3 的 advisory 通道缺失；⑤ schema/registry/migration 漂移；⑥ CQ 状态与裁决不符。 |
| **修订** | ① 新增 `template-registry.json`（management_pattern@0.1，8 槽）；② 新增 `has_statistical_value`（`range_kind=literal`）+ registry v1.1；③ 新增 `inference.schema.json`，`inference_type ∈ {deduction, induction, analogy, abduction, synthesis}` 并把 `method` 固定为 `inference`；④ 加 `claim.release_kind` + `release_advisory_claims` + schema 禁 advisory→published；⑤ migration 002 补 `release_kind`、独立性字段、三层账本、N/A 提案表、审核身份保证；⑥ CQ：17 ready / 1 partial（CQ12）/ 2 deferred（CQ11、CQ13）。 |
| **复核** | `verify-spec`：`pred-statistical-available`、`template-registry`、`cq-integrity`、`migration-exec`、`claim-type-specific` 全绿。 |
| **残留** | 门禁级 `gate_verdict` 列（见 III.3）；`statistical_value_of` 逆谓词为 proposed（仅查询投影用）。 |

### III.9 release 快照 vs 增量

| 项 | 内容 |
|---|---|
| **问题** | 原文未说清 release 是全量快照还是增量，导致「重建历史视图」语义歧义、验证版本绑定不清。 |
| **修订** | 新增 `contracts/release-model.md`：release 是**增量提交 + 完整清单**；`stateAt(R)` 由沿 parent 链折叠定义（每 claim 取链内最大 revision，生命周期按事件序折叠）；`rebuild_view(R)` 不得读当前状态；物化快照为派生；advisory release 不推进指针。 |
| **复核** | 与 `release.schema.json`（closure_refs/counter_binding_ids/advisory_claim_refs）、`publish-transaction.md`（事务步骤 7）一致；RLM-01..07 断言已定义。 |
| **残留** | 折叠算法需在 P2a 实现后用 AT-04/WF13 实测（含 parent 链断裂的 fail-closed）。 |

### III.10 补齐关键测试断言

| 项 | 内容 |
|---|---|
| **修订** | `tests/L0-p1.1.md` 新增：scope 方向与扩张、幂等前置、门禁显式通过、反证保留、JCS 向量、双计量、release 重建、advisory 隔离、N/A 授权、独立性 unknown。`acceptance-matrix.md` §4/§5 同步更新。 |
| **复核** | 新断言均绑定实现阶段（L0 可立即跑、L1 待 P2a）。 |
| **残留** | 不为延期能力（advisory 发布、双人筛选、精确计量）扩大实现范围。 |

---

## 2. P0.2 探针带来的新发现（4 条）

| ID | 发现 | 严重性 | 处置 |
|---|---|---|---|
| PR-01 | **角色 preset 不移除宿主级工具**：verifier 子会话仍可见 `bash`/`edit`/`job_*`/`ik_probe_child` | **blocker（对 DSH02/DSH03）** | ADR-0003 Rev2：三层隔离（宿主不注册业务写工具 + preset 内注册 + restrict 兜底）；未满足前，角色隔离不得宣称成立 |
| PR-02 | 子 Agent 可再次 spawn（工具列表中可见） | major | 角色 preset 不挂 `tool-subagent`；必要时 `depthLimit=1` |
| PR-03 | `abort` 信号触发但不终止已完成发布的子运行（15.5s 结果仍返回） | major | Core 自持 deadline + 检查点 +「迟到结果」处理；不依赖 abort 停子循环 |
| PR-04 | 宿主级 `tool-subagent` 缺失时角色 preset 仍能 spawn（因为工具由 preset 提供），但 headless 无 preset 注册表时 `agentPreset` 不可用 | observation | POC profile 必须显式插入 `agent-preset-registry`（探针已证明可行） |

## 3. EXP1 规格暴露的 schema 缺口（8 条，已处理）

| # | 缺口 | 处置 |
|---|---|---|
| 1 | `budget_allocation` 属性名（`max_*`）与 required（无前缀）不一致，无实例可校验 | **已修**：统一无前缀并补 `agent_invocations`/`llm_calls`/`max_chars` |
| 2 | `research_spec` 不允许内嵌 `units` | **已修**：允许 `units`/`scopes` |
| 3 | `research_unit` 无 `notes` | **已修** |
| 4 | `cq_id` 单值无法表达一 unit 多 CQ | **已修**：加 `cq_ids[]` |
| 5 | spec 不内嵌 Scope，`unit.scope_id` 不可解析 | **已修**：`scopes[]` + `target_scope.scope_id` |
| 6 | `archetype_ids` 无法区分已注册/候选 | **已修**：加 `candidate_archetype_ids[]` |
| 7 | `budget_limits` 缺 `max_chars`/货币单位 | **已修** |
| 8 | `metrics` 缺双计量字段 | **已修**（Q6） |

---

## 4. 本期 blocker 关闭状态

### 已关闭（有可执行证据）

| 项 | 证据 |
|---|---|
| Scope 方向与 S2 | `verify-spec` scope-match 6 例通过 |
| 幂等重放顺序 | 契约步骤 0 + L0-PUB-02 定义 |
| 门禁显式通过 | `publishable(op)` 公式 + 枚举拆分 |
| 反证保留 | closure §1.1 + migration 002 表 |
| 哈希规范化 | 8 个固定向量逐字通过 |
| 预算双计量 | schema + 契约 + v_budget_usage_v2 |
| P1 循环依赖 | plan §1 退出条件改写 |
| G-1/G-2/G-3 | 模板/统计谓词/inference schema + 检查通过 |
| release 语义 | release-model.md |
| 迁移一致性 | 001+002 实测（45 表 / v2） |

### 仍未关闭（本期必须处理或阻断）

| 项 | 状态 | 阻断对象 |
|---|---|---|
| **PR-01 宿主工具泄漏** | **已实测（2026-12-01，三轮）：三条判据达成，但机制与设计不同**——bash/edit/write/read/web_*/job_* 由 `restrict` 移除（9 项）；`subagent` 调用由执行层 `ctx.tools.guard` 拒绝并记账；`subagent/subagent_fork/workflow` 仍**可见**（restrict 对非全局注册无效）。可宣称「调用层受限」，仍不得宣称「工具集已移除」 | 见 `experiments/iso-probe-report-2026-12-01.json` 与 `iso-probe-run-*-r3.jsonl`；后续在 preset composition 层不挂委派插件才能消除可见性 |
| 真人通道验证（Q11 有条件） | 未验证（headless 无 answerer） | 高风险知识发布；fail-closed 生效中 |
| `llm_calls` 可观测性 | 未验证 | 成本类结论只能标 `delegated_estimate` |
| 网络隔离（B5） | 未实现 | P3a 真实网络接入 |
| 门禁级 `gate_verdict` 持久化 | 设计已定、DB 未加列 | 可在 P2a 应用层先行，不阻断 |

## 5. 明确延期（理由 / 影响 / 启用条件）

| 项 | 理由 | 影响 | 启用条件 |
|---|---|---|---|
| advisory 发布通道 | 需求未验证 | 只产出草稿 | P4 后按需 |
| 双人筛选与 κ | 无第二独立审核人 | 高风险单审 | 有独立审核人时 |
| 精确 token/成本 | 宿主无 seam | 成本不可比 | 宿主提供 seam / 改单次调用 |
| ManagementPattern 完整实现 | 与 OrganizationPattern 重叠 | CQ13 不能答 | CQ07/08 验证后 |
| 门禁级 verdict 列 | 不影响应用层实现 | 审计粒度粗 | P2a 收尾补 003 迁移 |
| JCS 字符串边界向量 | 当前向量已覆盖主要分歧 | 跨实现差异 | P2a-02 补测 |

## 6. 结论

1. **本期可以冻结的范围**：`spec/v1/schemas`、`ontology`、`state-machines.md`、`contracts/{hashes,scope-match,closure,gates,publish-transaction,budget,coverage,authority,release-model,versioning-and-artifacts,tools,errors}`、migration 001+002。依据：18 项确定性检查全绿 + 10 条定向意见全部落地。
2. **本期不能宣称成立的范围**：角色隔离（PR-01）、真人审核通道（Q11 有条件）、网络隔离（B5）、精确成本计量（Q6）。这四项必须在 P2a/P3a 中用实测关闭，否则不得在验收中标记通过。
3. **不扩大实现范围**：advisory 发布、双人筛选、复杂 staging 治理、全部 CQ、图/向量库一律延期（`scope-matrix.md`）。
4. **下一动作**：按 `plan.md` 进入 P2a（确定性闭环）与 EXP1（真实研究探针）；P0.2 补齐 PR-01 的 restrict 方案验证。

## 7. 验证证据（可复现）

```
$ node tools/verify-spec.mjs
  18 passed, 0 failed
  （json-parse 21 files / schema-ids 8 / enum-single-source 20 / pred-inverse-closure 64 /
    migration-exec 45 tables v2 / fixture-hashes 3 / hash-vectors 8 / scope-match 6 /
    closure-acyclic 10 / exp1-budget-sum / claim-type-specific 10 …）

$ node -e '…execute 001+002…'  → user_version 1 → 2，45 表，events UPDATE 被拒

$ dsh --profile ik-headless "…ik_probe_child A..G…"
  A/B 成功；C TOOL_ABSENT；F WRITE_OK；E structured 校验通过；G abort 但结果迟到
```