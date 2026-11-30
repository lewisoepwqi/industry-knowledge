# 预算与停止契约（DR-C01 / DR-C02 / DR-B08 / DR-M11 / DR-M12 / DR-M13）

## 1. 上限与默认（Q5 已批准：以下为**候选全局上限**，不是每次任务的默认预算）

> Q5 裁决：批准显式预算分配向量与原子预留结算；`60/60/60/400k/12` 作为**候选全局上限**保留，但**不作为每次任务的常规默认**。首次实验采用 **1–2 个 Research Unit**，按实际运行校准默认值（校准结果写入 `adr/0005` 的后续修订，不静默调整）。

| 计数项 | 原值（04:27） | 建议值 | 理由 |
|---|---|---|---|
| `max_units` | 4 | 4 | 不变 |
| `max_search_calls` | 40 | **60** | 4 Unit × 12 + 反证与 Verifier 独立核验余量 |
| `max_fetch_attempts` | 40 | **60** | 与搜索同比例（失败率经验值 ~30%） |
| `max_model_calls` | 40 | **60** | 满返修场景实测需 45+ |
| `max_input_output_tokens` | 200 000 | **400 000** | 05 §3 的「8 份全文 + Verifier 独立复核」结构性需求（C 审查估算 144k–496k） |
| `max_elapsed_seconds` | 3600 | 3600（wall clock）+ 2400（active） | 双口径，见 §5 |
| `max_cost` | null | POC 保持 null，但 L4 强制非 null | DR-C06 |
| `max_verifier_rounds` | 2（语义不明） | **12（候选上限）**，每 Unit 显式分配 | 原值连 4 个 Unit 各验一次都不够 |
| 首次实验（EXP1/P2a） | — | **1–2 unit、搜索 12–16、获取 12–16、verifier 2–3** | 先小规模校准，再决定默认值 |

> 未确认前，`spec/v1` 以本节数值为 `proposed`，`research.schema.json` 不写死数值（由 spec 传入）。

## 2. 分配向量（S03 强制校验）

`ResearchPlan` 必须为每个 Unit 给出显式分配：

```json
{ "unit_id": "unit:01", "search_calls": 12, "fetch_attempts": 12,
  "included_sources": 8, "model_calls": 12, "tokens": 90000,
  "verifier_rounds": 3, "wall_clock_seconds": 900 }
```

**硬校验（G1）**：

1. 对每个计数项：`Σ over units ≤ 全局上限`；
2. 每个 Unit 的分配 ≥ 最小可行值：`search_calls ≥ required_slot 数`、`model_calls ≥ 4`、`verifier_rounds ≥ 1`；
3. 任一违反 → `PLAN_INVALID`（S03 拒绝，run 不进入 `researching`）。

Unit 默认值（04:77 的 4/12/12/8）改为**上限**：实际额度 = `min(Unit 默认, 分配额度)`。原规格的 48 > 40 冲突由此消除。

## 3. 预留 / 结算（DR-M11）

账本行：

```
ledger_id, workspace_id, run_id, unit_id, stage, attempt,
subject ∈ {search, fetch, model, token, verifier_round, cost},
level    ∈ {workspace, run, unit},          -- 三层额度分别记账（P1.1 新增）
reserved_amount, settled_amount,
status   ∈ {reserved, settled, expired_unknown},
reserved_at, expires_at, settled_at
```

### 3.1 两个不同的模型计数（Q6 已批准）

| 科目 | 含义 | 可否观测 | 计入方式 |
|---|---|---|---|
| `agent_invocation` | 一次 `AgentExecutor.execute`（一次委派） | **可观测**（Core 自己发起） | 精确计数，作为 `max_agent_invocations` 的硬闸 |
| `llm_call` | 子 Agent 内部的一次真实模型调用 | 委派模式下 **Core 不可见**（`compatibility.md` K5） | 能由 adapter 提供 usage 时记实际值；否则记 `unknown` 并按 `agent_invocation` 保守估算 |

因此 `metrics.model_calls` 必须拆成 `agent_invocations` 与 `llm_calls` 两个字段，并附 `llm_usage_known: bool`。**禁止**把 `agent_invocations` 表述为「模型调用次数」，也**禁止**把字符上限表述为「token 硬上限」。

### 3.2 三层额度（Q6）

| 层 | 额度来源 | 超限行为 |
|---|---|---|
| workspace | policy 配置的 workspace 上限 | 拒绝新调用（`BUDGET_EXHAUSTED`），不影响其他 workspace |
| run | 冻结 spec 的 `budget_limits` | 拒绝新调用；run 以 `budget_exhausted` 结束 |
| unit | `budget_allocation` 向量 | 该 unit 停止，其他 unit 继续 |

三层都要原子校验：`SUM(reserved+settled) + 本次 ≤ 该层额度`。

### 3.3 结算超预留与未知用量（Q6）

- 允许 `settled_amount > reserved_amount`（例如实际 token 超出预留）。超发判定一律用 `committed_total = Σ max(reserved, settled)`，不得用 `settled_total`。
- 结算超预留后，若已超该层额度 → 记录 `budget_overdraft` 事件，**立即停止派发新调用**，但不回滚已完成的工作。
- `unknown` 用量：按 `reserved_amount` 保守计入（视同已用满预留），并在 `metrics.llm_usage_known=false` + `budget_mode` 中披露。

- **调用前**在同一事务内 `INSERT ... status=reserved`，并校验 `SUM(reserved+settled) + 本次 ≤ 额度`；失败 → `BUDGET_EXHAUSTED`（不发起调用）。
- **返回后**在同一事务内 `settled_amount = 实际用量`，`status=settled`。
- **崩溃**：启动扫描发现 `status=reserved` 且所属 attempt 已终止 → 转 `expired_unknown`，`settled_amount = reserved_amount`（保守计入），并记事件。
- **取消**：先结算已发出调用，再进入 `canceled`。
- `max_cost=null` 表示无货币上限，但其他计数项仍有效（04:34）。

## 4. 并发闸门（DR-M13）

三层独立阈值，均需在账本上原子校验：

| 层 | 默认 | 说明 |
|---|---|---|
| workspace 全局 | 4 个并发外部调用 | 跨 run 生效 |
| run 内 | 2 个并发 Unit | 05 §7 的「同一任务并行 Unit ≤ 2」改为「run 内」 |
| unit 内 | 1 个并发调用 | 串行轮次 |

限流类错误（429/超时）退避重试**计入预算**；权限/Schema 类错误不重试。

## 5. 时钟口径（DR-M12）

- `active_elapsed`：只在 run 非 `paused`、非 `awaiting_review` 的时段累加。
- `wall_clock`：从 `run_started` 起的真实时间，含暂停与等待审核。
- 两者各自有上限（默认 2400s / 3600s）；`wall_clock` 超限不静默清零，恢复时需显式重置并留痕。

## 6. 用量计量口径（DR-B08 / Q6 已批准）

宿主子 Agent 内部的模型调用对 Core 不可见（`compatibility.md` K5）。按 Q6 裁决：

- `agent_invocations` 按**委派次数**计（一次 `AgentExecutor.execute` 记 1）。
- `llm_calls` 与 tokens：能取到 usage 时记实际值；取不到记 `unknown`，并以「字符数上限」作为**运行护栏**（`max_chars`，由 policy 配置）。**不得**把该护栏表述为准确 token 硬上限，也不得据此宣称成本已受控。
- 必须验证两件事并写入运行记录：(i) 子 Agent 内部循环是否受 `agentOptions.maxOutputTokens`/轮次限制约束；(ii) 外部 provider 的限额（速率/并发）是否会被触发。
- `metrics.budget_mode` 必须声明 ∈ {`counted`, `counted_with_unknown_usage`, `delegated_estimate`}；L4 报告必须披露，且 `delegated_estimate` 参与的成本对比标为「不可比」。
- **不得**用模型自报的 token 数代替运行计数（04:34）。

## 7. 停止判据（DR-C02 / Q7）

核心计算，模型只给建议（`next_action`），**停止由核心裁决**：

```ts
function mayStop(unit, round):
  if budgetExhausted(unit)                         -> 'budget_exhausted'      // 硬
  if coveredAllRequiredSlots(unit)                 -> 'coverage_sufficient'
  if reuseAnsweredAll(unit)                        -> 'reuse_sufficient'
  if stalled(round) && strategiesAttempted(unit)   -> 'saturation'
  if noSourceAccessible(round)                     -> 'no_accessible_evidence'
  if dependencyUnmet(unit)                         -> 'dependency_blocked'
  else                                             -> null                    // 继续

// Q7：饱和不等于「没有新资料」。只要出现下列任一「进展」，就不算停滞：
//   (a) 任一 required slot 的状态发生变化（missing→partial→covered 等）
//   (b) 新增 contradicts / qualifies 绑定（找到反证或限制条件 = 进展）
//   (c) 新增独立证据：independence_group 计数增加（不是同源转载）
//   (d) 证据质量改善：绑定由 indirect→direct，或 scope_match 由 partial→compatible/exact
function progressed(rPrev, r):
  return slotStatuses(r) != slotStatuses(rPrev)
      || newBindings(r).some(b => b.relationship in {contradicts, qualifies})
      || independenceGroups(r) > independenceGroups(rPrev)
      || bindingsUpgraded(r)

function stalled(round):   // 连续 2 轮均无进展
  return forLastN(2, r => !progressed(r-1, r))

function strategiesAttempted(unit):
  return unit.source_strategy_ids.every(id => existsSearchLog(id))
```

**注意**：反证与独立证据的出现是「进展」，因此「找到反例」不会触发 saturation；饱和只能说明「在已尝试的策略下没有新增有效知识」，不能解释为「不存在反例」。

## 8. L1 断言

| ID | 断言 |
|---|---|
| BG-01 | 分配 Σ > 全局 → `PLAN_INVALID`，run 不进 `researching`（RP11） |
| BG-02 | 两个 Unit 并发预留 → 账本总额不超额度，无授权调用（WF02） |
| BG-03 | 预留后崩溃重启 → `expired_unknown`，不重复预留，总额仍 ≤ 上限（AT-01） |
| BG-04 | 两轮无进展 → `saturation` 且 CoverageReport 列出缺口（RP08） |
| BG-04b | 第 2 轮新增一条 contradicts 绑定 → **不得**判 saturation（Q7） |
| BG-04c | 第 2 轮新增同源转载（同 independence_group）→ 仍可判 saturation |
| BG-05 | 暂停 2 小时后恢复 → `active_elapsed` 不含暂停时间（AT-25） |
| BG-06 | usage 缺失 → `budget_mode=counted_with_unknown_usage`，报告标不可比 |