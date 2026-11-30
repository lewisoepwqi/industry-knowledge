# 门禁与阶段绑定契约（DR-M02 / DR-O03 / DR-C12）

## 1. Gate × 阶段 × 失败归宿

| Gate | 强制阶段（退出条件） | 检查对象 | 失败归宿状态 | 可重试 | 结果记录 |
|---|---|---|---|---|---|
| G0 安全/授权 | S01 入口；S04/S06 每次取源前 | spec.eligibility、`data_governance`、来源 rights、注入隔离 | `failed`（S01）／该来源 `quarantined`（S04/S06） | 否（换源可继续） | `gate_results` |
| G1 结构 | S03、S05、S07 | schema、类型、谓词 domain/range、ID、DAG 无环、预算分配 Σ、版本引用 | `compiling`（S05）／`planning`（S03） | 是（一次结构修复） | `gate_results` |
| G2 溯源 | S04、S06 | snapshot hash、locator 可解析、quote 一致、source_family 谱系、rights | `researching`（新 attempt） | 条件可重试 | `gate_results` |
| G3 语义 | S06 | 原子化、支持方向、数字口径、scope、否定/模态 | → 回 `compiling` 生成新 patch | 是 | `verification_decisions` |
| G4 推理与反证 | S06 | 前提版本、scope 扩张、替代解释、冲突、代表性、时效 | → 回 `compiling` 或 `researching`（缺证据） | 是 | `verification_decisions` |
| G5 审核策略 | `verifying → committing` 出边；`awaiting_review` 入口 | 类型/风险/效果/法规/内部来源 | `awaiting_review` | — | `gate_results` |
| G6 提交一致性 | 仅 `committing` | patch_hash、审核版本、当前 base、闭包、唯一键、事务 | `compiling`（STALE_BASE）／`awaiting_review`（rebase 超限）／`failed`（不可恢复） | 有限 | `gate_results` |

**G1 的「DAG」指两张图**：Unit 依赖 DAG（S03）与 artifact 父子 DAG（S05/S07，必须无环且输入 ⊆ parent）。

## 2. effective_review 的单调规则（DR-C12，只升级不降级）

```
effective_review(op) =
     policy_requires_review(op)          // 由 claim_type / risk_class / causal_claim / internal_source 决定
  OR verifier_flagged_human(op)          // Verifier 的 requires_human
  OR review_reuse_invalid(op)            // 依赖 hash 或 policy hash 失配
```

- 三者取 **OR**；任何一方都不能把另一方要求的人工审核降为自动发布。
- `policy_requires_review` 的最低集合（ED07 落地）：
  - `claim_type = normative`（尤其 `binding_force=binding`）→ 必须人工；
  - `claim_type = prescriptive` → 必须人工（Q3 若采纳 advisory 通道，advisory 也需人工）；
  - `causal_claim = true` → 必须人工；
  - `derivation.method ≠ direct_extraction` 且发生 scope 扩张 → 必须人工；
  - 来源 `origin = project_internal` → 必须人工；
  - 否则 → 低风险自动发布（仍须 G0–G4 全通过）。

## 3. 门禁结果必须成为审计产物（DR-O03）

每次门禁求值写一行 `gate_results`：

```
gate_result_id, run_id, stage, gate_id, subject_kind, subject_id, verdict, 
failed_check_ids(JSON), policy_hash, decided_at
```

### 显式允许条件（替换旧表述「verdict 非 fail」——合法枚举中没有 `fail`）

发布事务（G6）对 **每个 op** 逐一校验，全部成立才允许进入 approved_subset：

```
publishable(op) ⇔
      gate_results(op, G0..G4) 的最近一次 gate_verdict == 'pass'          // 门禁级枚举：pass|blocked|not_applicable
  ∧ ( effective_review(op) = false
        ∨ ∃ human_reviews r : op ∈ r.approved_op_ids
                            ∧ r.patch_hash       = 当前 patch_hash
                            ∧ r.policy_hash      = 当前 policy_hash
                            ∧ r.base_release_id  = 当前 base_release_id
                            ∧ r.dependency_hash  = op 的当前 dependency_hash )
  ∧ op.payload_hash == 冻结 patch 中该 op 的 payload_hash                  // 操作内容未变
  ∧ op.target 的 claim revision / entity revision == 审核时引用的版本       // 版本绑定
  ∧ 闭包成员（契约见 closure.md）全部可用
  ∧ G6 事务期检查（唯一键、指针 CAS、幂等）通过
```

两套枚举不得混用：

| 层级 | 枚举 | 用途 |
|---|---|---|
| `gate_verdict`（门禁级） | `pass` / `blocked` / `not_applicable` | 该门禁对该对象是否通过 |
| `verdict`（主张/决策级） | `pass` / `needs_evidence` / `needs_revision` / `reject` / `disputed` / `requires_human` | 一条主张的审核结论 |

**只有 `gate_verdict = pass` 与 `verdict = pass` 才等于「通过」**；`not_applicable` 只表示该门禁不适用于该对象（例如无统计字段时的统计口径检查），不等于通过。

## 4. 失败处理细则

| 情形 | 行为 |
|---|---|
| G1 Schema 失败 | 允许一次「结构修复」（计预算）；仍失败 → `failed`，保留检查点 |
| G2 locator 解析失败 | 不得原地修 artifact；生成新 attempt 或降级证据为 `rejected` |
| G3/G4 失败 | 生成 `VerificationIssue`，按 `route` 回 S04 或 S05；不得由 Verifier 改写结论通过 |
| G5 需人工 | 转 `awaiting_review`；`requires_human` 不是批准 |
| G6 唯一键冲突 | 回滚 + `compiling` 生成新 patch（不得复用旧审核） |
| 任何门禁失败 | 必须写 `gate_results` + 事件；验收只读这些表，不读模型叙述（07:51） |

## 5. 范围扩张算子（G4 的 scope_expansion，DR-A23）

比较**结论 scope `C`** 与**前提 scope 集合 `Pset`**。**不得**简单地把各前提逐维求并后当作「已证实的情境组合」——逐维并集会凭空造出未被任何前提观察过的组合（如前提1={行业A,原型X}、前提2={行业B,原型Y} 的并集会被误读为 A×Y 也成立）。

正确做法分两步：

1. **逐维覆盖检查**（必要性）：对每一维 `d`，`C[d]` 必须落在 `U[d]`（各前提在该维的并）之内；否则扩张。
2. **组合覆盖检查**（防止交叉组合）：若**不存在任何单个前提** `p ∈ Pset` 使 `C ⊆ p`，则视为「跨前提拼接」，必须在 `generalization_warrant` 中显式说明拼接依据（哪些前提共同支持该组合、代表性与异质性证据），否则同样判扩张。

```ts
function isExpansion(C, Pset): boolean
  // 1) 逐维
  for each dimension d:
    U = union(Pset.map(p => p[d]))
    if C[d].status == 'any'      && U[d].status == 'specified'  -> true
    if C[d].status == 'specified'&& U[d].status == 'unknown'    -> true
    if C[d].status == 'not_applicable' && U[d].status != 'not_applicable' -> true
    if both specified && !subset(C[d].values, U[d].values)      -> true
  // 2) 组合（防交叉拼接）
  if (!Pset.some(p => scopeSubset(C, p)))                        -> true   // 需 warrant 说明拼接依据
  return false
```

```ts
function isExpansion(C, P): boolean
  for each dimension d:
    if C[d].status == 'any'      && P[d].status == 'specified'  -> true   // 前提有界，结论声称不限
    if C[d].status == 'specified'&& P[d].status == 'unknown'    -> true   // 前提未知，结论给了具体值
    if C[d].status == 'not_applicable' && P[d].status != 'not_applicable' -> true
    if both specified && !subset(C[d].values, P[d].values)      -> true   // 结论超出前提覆盖
  return false
```

规则：

- `derivation.method = direct_extraction` 时**不适用**（原文本身可以声明宽范围）；但若原文声明范围宽于其证据，属 G2/G3 问题。
- `isExpansion = true` 且 `generalization_warrant` 缺失 → G4 返回 `scope_expansion`，verdict=`needs_evidence`；即使提供 warrant，也仍按 §2 进入人工审核（行业泛化属高风险）。
- 「跨前提拼接」（第 2 步命中）即使有 warrant 也**必须**人工审核，且 warrant 必须列出支持该组合的每条前提及其情境差异。
- `unknown → specified` 与 `unknown → any` 均视为扩张，不得「提升」未知范围。
- 该算子必须与 `contracts/scope-match.md` 的通知一致：扩张判定用**包含关系**，不用 match 枚举直接替代。

### 5.1 实现澄清（第 2 步的判据收紧，2026-11-30）

第 2 步原文「若不存在任何单个前提 `p ∈ Pset` 使 `C ⊆ p`，则视为跨前提拼接」在字面上会把 fixture 的
C07（`premises=[A,B]` → `C=sample`，`enterprise={A,B}` 恰为两前提并集，期望 `expansion=false`）误判为拼接。

实现按「拼接」的本意收紧为：**C 的每个维度都能被某个单前提完整覆盖，但没有任何单前提覆盖全部维度**，才判拼接
（对应 L0-SCOPE-X1：`ind` 来自前提1、`arch` 来自前提2）。若某维度无法被任何单前提覆盖（C07 的 `enterprise`），
属逐维缺口而非拼接，不在此判扩张。证据：`spec/v1/tests/p2a-04-gates.test.mjs` 的 S11 与 X1 同时通过。

> 本澄清不改变第 1 步与「有 warrant 仍须人工」的规则，也不放宽任何门禁。

## 6. L0/L1 断言

1. 高风险 claim 无人工审核 → G5 拒绝，无 release 行（AT-07）。
2. `verifier_flag=false` 但 policy 要求 → 仍进 `awaiting_review`。
3. `policy` 不要求但 Verifier 标记 → 也进 `awaiting_review`。
4. 每次门禁失败都有 `gate_results` 行（数量与失败次数一致）。