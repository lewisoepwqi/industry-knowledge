# 覆盖度契约（DR-C03 / DR-N01 / DR-C24 / DR-A34）

## 1. 分母

```
required_slots(spec_revision) = { slot : slot.required = true }
applicable_required          = required_slots − { slot : status = not_applicable }
coverage                     = covered_required / applicable_required
denominator_hash             = H("subset", sorted(applicable_required.slot_id) + spec_revision)
```

- `applicable_required = 0` 时覆盖率记为 **undefined**（不是 1.0）。
- 报告必须同时给出 `covered_required`、`applicable_required`、`not_applicable` 三个整数，以及 `denominator_hash`。
- 跨 revision 比较：同时报 `raw`（当前分母）与 `mapped`（把旧 slot 映射到新 slot 后），并给出映射表引用。

## 2. slot 状态判定（唯一算法）

按顺序求值，命中即停：

```ts
slotStatus(slot, release):
  if slot.not_applicable_authorized          -> 'not_applicable'
  claims = release 中 claim 满足:
             · slot.allowed_claim_types 包含 claim_type
             · 该 claim 有 ≥1 条 admitted evidence binding（relationship ∈ {supports, qualifies}）
             · scope_match(claim.scope, unit.scope) ∈ {exact, compatible}
             · lifecycle_status = published（候选/待审/失效不计）
  if claims.empty
     if existsOnlyUnknownScope                 -> 'missing'        // RP03：unknown 不计覆盖
     else                                      -> 'missing'
  if coverageRule(slot).satisfied(claims)
     if slot.counterevidence_policy.required && !claims.counterevidence_checked
                                               -> 'partial'
     else                                      -> 'covered'
  if claims 覆盖部分条件                       -> 'partial'
  if 现有 claims 均为 stale/disputed           -> 'stale' / 'disputed'
```

- `partial` 的定义（DR-C03 要求）：**至少 1 条合格主张，但未满足 `acceptance_rule`**。不是「0.5 个」。
- `stale`：规范性主张超出 TTL，或全部来源 snapshot 被 superseded。
- `disputed`：≥1 条 claim 处于 `disputed`/`conflicted` 且无合格替代。

## 3. not_applicable 的授权（DR-C03，Q8 已批准）

Q8 裁决：**Orchestrator 只能提出调整建议；由人工或「明确预授权的确定性规则」批准；执行期 Agent 不得直接修改分母。**

| 角色 | 允许动作 |
|---|---|
| Orchestrator | 只能 `propose_slot_adjustment`（生成建议对象，不改分母） |
| 执行期 Agent（Researcher/Compiler/Verifier） | **禁止**任何 N/A 写入（工具层拒绝，`UNAUTHORIZED`） |
| 人工（真人通道） | 批准/驳回建议 |
| 预授权确定性规则 | 仅当 policy 显式登记了规则 ID 且规则可机械判定时自动批准 |

批准后必须同时满足：

1. `reason_code ∈ {out_of_scope_confirmed, archetype_not_applicable, jurisdiction_not_applicable, entity_not_applicable}`；
2. 附**依据**（scope 判定结果、规则 ID 或人工决定 ID）；
3. 触发 **spec 修订**（`spec_revision + 1`）并留痕（谁、何时、依据）；
4. 上限：`not_applicable` 数 ≤ 10% 的 required slots **且** ≤ 1 个（取更严者）；
5. `denominator_included = 0` 且单独报告（不得把 N/A 混入分子）。

违反任一条 → slot 保持 `missing`。**预授权规则的清单必须提交人工审阅**（P1.1：默认清单为空，即所有 N/A 都需人工批准）。

## 4. stop_reason 与覆盖的关系

| stop_reason | 覆盖度预期 |
|---|---|
| `coverage_sufficient` | 全部 required covered |
| `reuse_sufficient` | 全部 covered，且未发起研究 |
| `saturation` / `budget_exhausted` / `no_accessible_evidence` / `dependency_blocked` | 部分或全部 missing，必须列出缺口 |
| `manual_cancel` / `technical_failure` | 以已完成为准，报告必须标「未完成」 |

**禁止**：覆盖率虚增（把 missing 计成 covered、把 N/A 当 covered、把 partial 按 0.5 加权后写进分子）。

## 5. ResearchSummary 必备字段（DR-N07）

- 研究范围与假设、已验证结论（含 claim revision 引用）、组织模式与情境、分歧、待确认问题、建议访谈、
- 成本与覆盖（引用 `metrics` 与 `coverage`）、**不可测项与协议偏差清单**。

## 6. CQ 映射（DR-A34）

每条 CQ 必须在 `ontology/cq-registry.json` 中登记：`cq_id → required predicates/types → 至少 1 条可执行查询 → 至少 1 条测试 ID`。缺任一项，P1 不通过（`acceptance-matrix.md` §3）。

## 7. L1 断言

| ID | 断言 |
|---|---|
| CV-01 | scope=unknown 的 claim 不计 covered（RP03） |
| CV-02 | required slot 标 N/A 未经授权 → 拒绝且保持 missing（RP13） |
| CV-03 | N/A 比例 > 上限 → spec 拒绝，run 不启动 |
| CV-04 | `applicable_required=0` → coverage 为 undefined 而非 1.0 |
| CV-05 | 同一 spec_revision 两次计算 `denominator_hash` 相同 |
| CV-06 | 全 slot 无证据 → `outcome=no_new_knowledge`，分子为 0（WF11） |