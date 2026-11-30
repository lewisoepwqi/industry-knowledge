# 状态机规格 v1（proposed freeze）

本文件是 Run / Unit / Claim / Entity / Release 五套状态机的**唯一权威**。任何代码或文档不得另立枚举（L0 测试 `state-enum-single-source` 校验 `common.schema.json` 与本文件一致；CI 校验本文件的 mermaid 与表格一致）。

修订依据：DR-B01（30 个未定义状态对）、DR-B02（AWAITING_REVIEW 单出边）、DR-B05 / DR-A05（缺 claim/entity 生命周期表）、DR-M03（reuse_only 无产物）、DR-M22（取消与提交的时序）。

约定：
- 状态名一律小写 snake_case。
- **checkpoint** 列＝该迁移是否允许作为 `PAUSED` 的安全检查点（定义见 §1.3）。
- **event** 列＝迁移成功时追加的 append-only 事件类型（`05 §7` 事件表）。
- 所有迁移由核心代码执行：校验 `(from, to, guard)` → 单事务内完成「状态 CAS + 事件追加 + artifact 引用写入 + 预算结算」。

---

## 1. Run 状态机

### 1.1 状态清单（14）

`created` `scoping` `checking_existing` `planning` `researching` `compiling` `verifying` `awaiting_review` `committing` `assessing` `completed`(终态) `paused` `canceled`(终态) `failed`(终态)

### 1.2 迁移表

| # | from | to | guard（必须全部成立） | 副作用 | event | checkpoint |
|---|---|---|---|---|---|---|
| R01 | created | scoping | 请求已受理；`spec` 草案可构造 | 创建 spec 草案 | `run_started` | 否 |
| R02 | scoping | checking_existing | `ResearchSpec` 冻结（spec_revision=1 或显式修订）；G0 通过（任务访问级别、来源策略有效） | 写 `research_specs` 行 | `stage_completed` (S01) | 是 |
| R03 | checking_existing | planning | `GapReport` 已产出且存在 `missing/partial/stale/disputed` slot | 写 GapReport artifact | `stage_completed` (S02) | 是 |
| R04 | checking_existing | assessing | `GapReport` 全部 required slot = covered **且** `no_change_receipt_id != null` | 写 NoChangeReceipt（S07-NC） | `stage_completed` (S02) + `receipt_created` | 是 |
| R05 | planning | researching | DAG 无环；每 Unit 有 ≥1 required slot；`Σ budget_allocation ≤ 全局预算`；G1 通过 | 写 ResearchPlan + Unit 行 | `stage_completed` (S03) | 是 |
| R06 | researching | compiling | 全部 ready/running Unit 已终结；存在 ≥1 CandidateBundle | 写 SourceBundle/EvidenceBundle/CandidateBundle | `stage_completed` (S04) | 是 |
| R07 | compiling | verifying | patch 已冻结（`content_hash` 计算完成）；G1 通过；G3 预检通过 | 写 `patches`/`patch_ops` | `patch_proposed` | 是 |
| R08 | verifying | researching | 存在 route=research 且 repairable 的 issue；verifier_rounds 与预算均有余量 | 递增 verifier_rounds（原子预留） | `verification_completed` + `stage_started` | 是 |
| R09 | verifying | compiling | 存在 route=compile 且 repairable 的 issue；预算有余量 | 旧 patch 标记失效（不可复用审核） | `verification_completed` | 是 |
| R10 | verifying | awaiting_review | 存在 `effective_review = true` 的 op（策略要求人工 **或** Verifier 标记 requires_human） | 生成待审清单 | `review_requested` | 是 |
| R11 | verifying | committing | 无任何 op 需要人工（G5 全部通过）；存在可发布子集 | 冻结 approved_subset | `verification_completed` | 是 |
| R12 | verifying | assessing | 无可发布子集（全部 reject/needs_evidence 且无返修预算） | 写空 patch 结果 | `verification_completed` | 是 |
| R13 | awaiting_review | committing | 至少一个 op 得 `approve`/`approve_with_conditions`；审核绑定当前 patch_hash + policy_hash；未被新证据失效 | 写 HumanReview；冻结 approved_subset | `review_recorded` | 是 |
| R14 | awaiting_review | compiling | decision=`request_revision` | 丢弃旧审核；标记旧 patch 失效 | `review_recorded` | 是 |
| R15 | awaiting_review | researching | decision=`request_revision` 且问题类型为缺证据（route=research）；预算有余量 | 生成补证 Unit 任务 | `review_recorded` | 是 |
| R16 | awaiting_review | verifying | 人工补充了证据（`attached_evidence_ids` 非空）**且** 已生成新 patch | 新 patch 冻结；旧审核作废（AT-09） | `patch_proposed` | 是 |
| R17 | awaiting_review | assessing | 全部 op 被 reject，或 `review_rounds ≥ max_review_rounds` | 写 review 结论 | `review_recorded` | 是 |
| R18 | awaiting_review | awaiting_review | `review_rounds < max_review_rounds` 且存在未审 op（多轮/多审核人） | 递增 review_rounds | `review_rounded` | 是 |
| R19 | committing | assessing | 发布事务已提交（full 或 partial） | 写 release + closure_refs；推进 current_release 指针 | `release_committed` | 是 |
| R20 | committing | compiling | 事务返回 `STALE_BASE` 且 `rebase_count < max_rebase`(默认 2) | 丢弃旧 patch；新 patch 需重编译/重验 | `rebase_required` | 是 |
| R21 | committing | awaiting_review | `STALE_BASE` 且 `rebase_count ≥ max_rebase`（转人工） | 标记需人工 rebase | `rebase_exhausted` | 是 |
| R22 | assessing | completed | `CoverageReport` 与 `ResearchSummary` 已写入；`outcome` 已定 | 写 coverage；计算 metrics | `run_finished` | — |
| R23 | 任意非终态（不含 committing） | paused | 处于安全检查点（见 §1.3）；预算结算已完成；无未提交事务 | 记录 `resume_target_state` | `run_paused` | — |
| R24 | paused | `resume_target_state` | 恢复前复核：policy 未变、base 未变（否则回到 compiling）、来源未过期、预算未清零 | 重置 checkpoint 时间戳 | `run_resumed` | — |
| R25 | 任意非终态（不含 committing） | canceled | 收到取消请求；已发出调用的预算已结算 | 写 `cancel_requested=true`；结算账本 | `run_canceled` | — |
| R26 | committing | canceled | **禁止**（提交事务不可中断）。取消请求被置位，提交完成后在 R19 的产物上追加 `cancel_requested_at`，终态仍为 `completed`，`outcome=partial` | — | — | — |
| R27 | 任意非终态（含 committing） | failed | 出现不可重试错误（Schema 非法且修复失败、权限拒绝、迁移失败、事务回滚失败、provider 不可用且重试耗尽） | 保存现有产物；写 error_code | `run_failed` | — |
| R28 | paused | paused | **禁止**（幂等由 resume 请求合并处理） | — | — | — |

### 1.3 安全检查点定义（DR-B01 要求）

**安全检查点**必须是同时满足下列四条的时刻：

1. 位于两个阶段之间（不在任何阶段内部）；
2. 预算账本中不存在 `status=reserved` 且未结算的行；
3. 没有正在进行的 artifact 写入（内容寻址写已 `fsync` 且 DB 事务已提交）；
4. 不在 `committing` 的发布事务内。

不满足时收到暂停/取消请求：**置位请求**，在当前阶段完成后的检查点生效。

### 1.4 取消与失败语义（DR-M22）

| 情形 | 终态 | 必须记录 |
|---|---|---|
| 取消于 `committing` 之前 | `canceled` | `cancel_requested_at`、已提交 release（若有）、staging 项仍可枚举 |
| 取消请求落在 `committing` 事务内 | `completed`（`outcome` 按实际） | `cancel_requested_at`、`published_content_ref` |
| 技术故障 | `failed` | `error_code`、`retryable`、已完成阶段与 artifact 列表 |
| 已提交 release 后取消 | 不回滚 | 报告必须列 `published_content_ref`（WF12/AT-05） |

---

## 2. Unit 状态机

| # | from | to | guard | 备注 |
|---|---|---|---|---|
| U01 | pending | ready | 全部 `dependency_ids` 的产物已提交且通过对应门禁 | 依赖不足则转 `blocked` |
| U02 | pending | blocked | 依赖未满足且不满足 U01 | 记录缺失依赖 |
| U03 | blocked | ready | 依赖产物补交并通过门禁 | 由事件 `stage_completed` 触发 |
| U04 | blocked | completed | 转为知识缺口（`dependency_blocked`） | `answer_state=unanswered` |
| U05 | ready | running | 预算预留成功（该 Unit 分配额度 > 0） | 预留失败 → 保持 ready 并记 `BUDGET_EXHAUSTED` |
| U06 | running | completed | UnitReport 已提交且 slot 评估齐全 | 允许 `answered/partial/unanswered/not_applicable` |
| U07 | running | failed | 不可重试错误或返修次数耗尽 | 保留部分产物 |
| U08 | running | blocked | 依赖产物被后续复核判定失效 | 依赖失效扫描触发 |
| U09 | running | canceled | run 取消 | 结算已发出调用 |
| U10 | failed | ready | 人工/核心重试且 `unit.attempt < max_unit_attempts`(默认 2) | 计新 attempt，预算累加 |
| U11 | canceled / completed | * | **禁止**（终态；重新研究创建新 Run） | — |

---

## 3. Claim / Entity / Release 生命周期

### 3.1 Claim

状态集合：`candidate` `verifying` `verified` `needs_evidence` `rejected` `disputed` `conflicted` `pending_review` `published` `superseded` `deprecated`

| # | from | to | 触发者（代码路径） | guard |
|---|---|---|---|---|
| C01 | candidate | verifying | Compiler 提交 patch 后的预检 | schema 通过 + ≥1 binding |
| C02 | verifying | verified | Verifier verdict=pass | G2/G3/G4 全通过 |
| C03 | verifying | needs_evidence | verdict=needs_evidence | route∈{research, none} |
| C04 | verifying | rejected | verdict=reject | — |
| C05 | verifying | disputed | verdict=disputed（证据冲突未决） | 存在 contradicts 绑定 |
| C06 | verified | pending_review | G5 判定需人工 | `effective_review=true` |
| C07 | verified | published | 发布事务提交 | `maturity ≥ K1`（Q4）+ 审核/门禁齐备 + `release_kind='reference'` |
| C08 | pending_review | published | 人工 approve | 审核绑定当前 dependency_hash |
| C09 | pending_review | needs_evidence | 人工 request_revision | — |
| C10 | pending_review | rejected | 人工 reject | — |
| C11 | needs_evidence | verifying | 新 patch 携新证据 | 新 revision |
| C12 | published | superseded | 新 release 含更高 revision 的同 subject+predicate+scope | 自动 |
| C13 | published | deprecated | 人工/规范性失效 | 写 `effective_to` |
| C14 | published / verified | conflicted | 依赖扫描发现证据冲突或前提失效 | 退出默认检索（IR08/IR09） |
| C15 | conflicted | verifying | 冲突解决后重新验证 | 新 patch |
| C16 | disputed | verifying | 人工裁定后重验 | — |
| C17 | * → candidate | **禁止**（历史不可变，新版本用新 revision） | — | — |

**写入者约束**：只有「发布事务」与「依赖失效扫描」两条代码路径可改变 claim 状态；Agent 没有任何写入口（`authority.md`）。`published` 必须同时满足 `maturity ∈ {K1,K2,K3,K4}`（Q4 已批准）。

**Q4 的四项判断必须分开**（不得互相替代）：

| 判断 | 字段 | 含义 |
|---|---|---|
| 成熟度 | `maturity` K0–K4 | 证据与验证强度 |
| 生命周期 | `lifecycle.status` | 审核/发布状态 |
| 发布通道 | `release_kind` ∈ {reference, advisory} | 进入正式知识还是 advisory 草稿 |
| 可应用范围 | `scope` + `scope_match` | 该知识能用于哪些情境 |

「advisory 草稿 + K0 + candidate」是合法组合；「published + advisory」在 advisory 发布通道启用前**非法**（`claim.schema.json` 的 allOf 强制）。

### 3.2 Entity

`provisional` → `published`（被某个已发布 claim 引用）→ `deprecated`；`provisional` → `discarded`（GC，从未被引用且 patch 被拒）。

- `provisional` 实体**不进默认检索**，只在 patch/staging 作用域可见（AT-13/AT-16）。
- 实体身份与实体事实分离：`entities` 表只存身份，事实一律由 claim 表达（D01）。

### 3.3 Release

`committed` → `superseded`（子 release 提交后由指针移动隐式达成，不修改历史行）。

- release 行不可变；`current_release` 指针按 workspace 唯一，CAS 更新（`publish-transaction.md`）。
- **advisory release** 不推进 `current_release` 指针；其 claim 进入 `release_advisory_claims`，永不进入 published 视图（`release-model.md` §6）。
- `closure_refs` 必须完整（`release.schema.json#/$defs/closure_refs`），否则无法 `rebuild_view(release_id)`。

---

## 3.4 禁止跨 Run 自动晋升（Q12 已批准）

- run 进入终态后，其 `staging_ops` 中未发布的剩余操作**不得**由后续 run 直接晋升。
- 剩余子集必须：重新编译 → 生成新 patch（`parent_patch_id` 可指向旧 patch 仅作溯源）→ 重新验证 → 在新 base 上提交。
- 禁止「两份 patch 提交同一批 op」：以 `(run_id, op_id)` 与 `(patch_id, op_id)` 双唯一约束 + 幂等键共同拦截。
- staging 归属：按 run 归属，随 run 归档；不自动 GC，不自动提升。

## 4. stop_reason / outcome / answer_state 映射（DR-C02/Q7）

三套枚举不得混用：

| 类别 | stop_reason | 含义 | Run 终态 |
|---|---|---|---|
| 知识结局 | `reuse_sufficient` | 存量已足以回答 | `completed`（`outcome=reuse_only`） |
| | `coverage_sufficient` | 必答 slot 全 covered | `completed`（`outcome=full` / `partial`） |
| | `saturation` | 连续 N 轮无实质新增证据且关键策略已尝试 | `completed`（`outcome=partial` / `no_new_knowledge`） |
| 预算与依赖 | `budget_exhausted` | 任一计数项耗尽 | `completed`（保留产物） |
| | `dependency_blocked` | 依赖无法满足，转知识缺口 | `completed`（`outcome=partial`） |
| 运行终止 | `manual_cancel` | 用户取消 | `canceled` |
| | `technical_failure` | 技术故障 | `failed` |
| | `no_accessible_evidence` | 全部来源不可获取（运行正常，证据缺失） | `completed`（`outcome=no_new_knowledge`） |

`answer_state`（answered/partial/unanswered/disputed/not_applicable）是 **Unit 级**结论，由 slot 评估聚合，独立于 Run 状态。

`outcome` 只能由 `assessing` 阶段的代码计算：`full`（全部 required slot covered 且有发布）/ `partial`（有发布但有缺口）/ `no_new_knowledge`（无合格主张）/ `reuse_only`（无新 patch）。

**saturation 的可判定定义**（替代原散文）：第 r 轮结束时，若（i）所有 required slot 状态与第 r-1 轮相比无变化，且（ii）本轮新增 evidence_binding 全为同 `source_family` 或仅 `contextualizes` 关系，连续 2 轮成立，则可 `saturation`。**关键来源策略已尝试**＝该 Unit 声明的每个 `source_strategy_id` 至少有 1 条 `search_logs` 记录。

---

## 5. 与 `05-agent-workflow.md` 的差异（显式记录，不静默覆盖）

| 原规格 | 本文件 | 理由 |
|---|---|---|
| mermaid 有 11 节点、文字列 14 状态 | 表驱动 28 条迁移，含全部 14 状态 | DR-B01 |
| `AWAITING_REVIEW` 只有 1 条出边 | 6 条出边（R13–R18） | DR-B02 |
| `CHECKING_EXISTING → ASSESSING` 无产物 | R04 要求 NoChangeReceipt 先产出 | DR-M03 |
| 「任一非终态可 PAUSED」 | 排除 `committing` 与未结算预算 | DR-B01/AT-20 |
| `stop_reason` 「前五项…后二类」 | 三分类 8 项完整映射 | DR-C02 |
| Claim 状态无迁移表 | 本文件 §3.1 | DR-A05/B05 |