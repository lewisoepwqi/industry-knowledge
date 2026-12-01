# core-correctness-backlog.md — P2a.1 正确性欠账与修复顺序

- 日期：2026-12-01
- 输入：[`poc-review-v0.3.md`](poc-review-v0.3.md) 的 F1–F17，22 个已复现负例。
- 规则：**先红后绿**。每项先落地一个会失败的测试（红），再改实现；不得先改实现再补测试，也不得修改既有验收条件来迁就实现。
- 基线语义：`spec/v1/contracts/{publish-transaction,gates,closure,release-model,scope-match,authority}.md` + `adr/0009` 的 Q1–Q12。规格与实现冲突时，以实现修复对齐规格；若规格本身有歧义，先补 ADR，再改测试。

---

## 0.0 实施状态（2026-12-01）

| CC | 状态 | 测试 |
|---|---|---|
| CC-01 移除自述门禁 | ✅ | `cc-01-self-asserted-gates` |
| CC-02 门禁绑定 revision/payload/dependency/policy/base | ✅ | `cc-02-gate-binding` |
| CC-03 claim revision 必填 + 发布 refs 一致 | ✅ | `cc-03-revision-binding` |
| CC-04 真实有效性闭包 + 反证/审核引用 | ✅ | `cc-04-real-closure` |
| CC-05 人工审核五元组 + 高风险 fail-closed | ✅ | `cc-05-review-binding` |
| CC-06 patch 冻结/哈希复算 | ✅ | `cc-06-patch-state` |
| CC-07 query 实际匹配 | ✅ | `cc-07-query-match` |
| CC-08 stateAt 完整视图 + 检索改用 release 视图 | ✅ | `cc-08-state-at` |
| CC-09 outcomeForRun 绑定 Run | ✅ | `cc-09-outcome-binding` |
| CC-10 统一 scope 包含语义 + 条件/时效 | ✅ | `cc-10-scope-subset` |
| CC-11 R1/R2 自动复用决策 | ✅ 核心 seam + R04；🟡 E2E 全链接线 | `cc-11-research-reuse` |
| CC-12 guard allowlist + fail-closed | ✅ 假 ctx；🟡 真实 `ik-headless` 复跑 | `cc-12-guard` |
| CC-13 attempt 携带 agent scope | ✅ 假 ctx；🟡 真实复跑 | `cc-12-guard` |
| CC-14 状态判据从真实注册表枚举 | ✅ 假 ctx；🟡 真实复跑 | `cc-12-guard` |

- 全部 `spec/v1/tests/p2a1/` 46 项绿；旧套件 135 项绿；`verify-spec` 18 项绿。
- 未完成：CC-11 的 R04/E2E 接线、CC-12–14 的真实 DSH 复跑（需要 `ik-headless` 与会话凭证）；不计入「已完全关闭」。
- 红队探针：pre-fix 17/17 + 5/5 → post-fix 0/17 + 0/5。
- 迁移：006（gate bindings / patch policy_hash）、007（receipts.run_id + release_lifecycle_changes），`user_version=7`。
- 仍待外部条件：PR-02 真人通道、网络强隔离、精确 token 计量（不属 CC 代码范围）。

## 0. 修复批次与门禁

| 批次 | 内容 | 退出条件 | 可并行 |
|---|---|---|---|
| **B1 发布信任边界** | CC-01–CC-06 | 全部 P0 红测试转绿；新增负例进入常规回归；`verify-spec` 增补绑定检查 | 否（同一事务路径，串行改） |
| **B2 检索与版本视图** | CC-07–CC-09 | R1/R2 视图测试、跨 Run 测试、query 区分度测试绿 | B1 完成后 |
| **B3 范围语义** | CC-10 | C07/X1 原断言保持 + 新增方向/条件/时效负例绿 | 可与 B2 并行 |
| **B4 真实复用证据** | CC-11 | 独立 R1/R2 决策测试绿，且不预写 claim/不直接 receipt | B1+B2 完成后 |
| **B5 角色隔离** | CC-12–CC-14 | 假 ctx 负例 + 一次真实 DSH 负例均通过；失败即阻断角色启动 | 可与 B1–B4 并行 |

**总门禁**：B1 未完成 → P3a 不得真实发布；B2 未完成 → EXP3 不得开跑；B5 未完成 → 不得声称「角色隔离成立」。

---

## 1. B1 发布信任边界

### CC-01 移除调用方自述门禁（F1）

- **优先级**：P0
- **红测试**：`spec/v1/tests/p2a1/cc-01-self-asserted-gates.test.mjs`
  - Given：DB 中无任何 `gate_results`；When：`commit({patchId, approvedOpIds, gateVerdicts:{...pass}})`；Then：抛 `PUBLISHABLE_REQUIRED`，且无 release 行。
  - Given：`op.decisionVerdict='pass'`、`op.effectiveReview=false`、`op.hasValidHumanReview=true`；Then：这些字段要么被忽略、要么直接报 `INVALID_ARGUMENT`（不允许静默采信）。
- **修复**：
  1. `commit()` 的入参收敛为 `{ patchId, approvedOpIds, idempotencyKey?, publishedAt? }`；op 的 `payload_hash`、`expected_revision`、目标 revision、maturity 全部从 `patch_ops` / `claim_revisions` 读。
  2. 删除 `gateVerdicts`、`decisionVerdict`、`effectiveReview`、`hasValidHumanReview`、`frozenPayloadHash`、`closureAvailable` 这些入口；保留 `reviewPatchHash` 仅作为「调用方声明的审核绑定」用于**交叉核对**，不作为通过依据。
  3. `publishable()` 保持纯函数，但调用点只传入从 DB 派生的值。
- **契约**：`publish-transaction.md §2` 已是权威；补一句「调用方不得提供门禁/审核结论，只能提供 op 选择与幂等键」。
- **完成判据**：`node --test spec/v1/tests/p2a1/cc-01-*.test.mjs` 绿；`p2a-06`/`p2a-10` 仍绿（测试需改为使用真实门禁，而不是自述字段）。

### CC-02 门禁结果绑定 revision / payload / dependency / policy / base（F2、F14）

- **优先级**：P0
- **红测试**：`cc-02-gate-binding.test.mjs`
  - rev1 的门禁 pass 不能用于 rev2（`GATE_BINDING_MISMATCH`）。
  - `policy_hash` 不同不能用。
  - `payload_hash` 不同不能用。
  - `base_release_id` 不同不能用。
  - `subject_revision IS NULL` 的 claim 门禁一律不放行。
- **修复**：
  1. migration `006_gate_bindings.sql`：给 `gate_results` 增加 `payload_hash TEXT`、`dependency_hash TEXT`、`base_release_id TEXT`；对 `subject_kind='claim'` 的 `subject_revision` 提升为事实必填（应用层先强制，DB 层用触发器或 `CHECK` 的替代方案评估）。
  2. `evaluateGate()` 必须写入上述绑定（从 claim revision / 冻结 patch / policy context 取值）。
  3. `latestGate(subjectKind, subjectId, gateId, binding)` 改为**按完整绑定**查询；无匹配 → `null`（不放行）。
  4. `policyHash` 从 `patches.policy_hash` 或 `research_specs.review_policy_id` + 政策文档内容哈希派生，不从 opts 取。
- **注意**：`G5` 是策略门禁，也必须有绑定；不能因为「只在需要审核时有意义」就允许无绑定。
- **完成判据**：红测试绿；`p2a-04` 绿（既有门禁测试改为写绑定）。

### CC-03 claim 操作必须显式 revision，且发布历史与事实一致（F3、F16）

- **优先级**：P0
- **红测试**：`cc-03-revision-binding.test.mjs`
  - op 缺 `claimRevision`/`expectedRevision` → `INVALID_ARGUMENT`。
  - 库中 `claims.revision` 与 op 声明不一致 → `CONFLICT`。
  - `releases.claim_revision_refs_json` 必须逐条等于实际被更新的 claim revision。
  - 闭包成员 `claim:x@99`（不存在）→ `CLOSURE_INCOMPLETE` / `CLOSURE_MEMBER_NOT_FOUND`。
- **修复**：
  1. 步骤 3 从「可选校验」改为「必填校验」；`expectedRevision` 与 `claimRevision` 必须相等（或显式说明差异并拒绝）。
  2. 步骤 5 的闭包检查：成员必须存在（claim 有对应 `claim_revisions` 行，evidence/binding/snapshot 有行且 `status=admitted`）。
  3. 步骤 9 的 `UPDATE claims` 带 `AND revision=?`；`changes()!=1` → `CONFLICT` 并回滚。
- **完成判据**：红测试绿；`p2a-06` 幂等/回滚仍绿。

### CC-04 真实有效性闭包 + 审核历史引用（F4、F15、F17）

- **优先级**：P0
- **红测试**：`cc-04-real-closure.test.mjs`
  - claim 有 supports binding → 闭包必须含 binding/evidence/snapshot；缺任一 → 拒绝。
  - 前提 claim 不在 base 且不在 approved subset → 依赖者不得发布（传播拒绝）。
  - contradicts binding 必须进 `release_counter_bindings`，且不进有效性闭包。
  - provisional 实体不得进入已发布 claim 的成员。
  - 发布成功后 `review_refs_json` 必须包含实际使用的 `human_reviews.review_id`（无审核时为空数组，但高风险场景不允许为空）。
- **修复**：
  1. `commit()` 内调用 `createClosureEngine().computeValidityClosure`；`getClaim` 从 `claim_revisions` 读；`availability` 由核心实现的 DB 查询提供（不是调用方回调）。
  2. 闭包结果直接写入 `release_members` / `release_counter_bindings`；不再接受调用方 `closure` 对象。
  3. `rebuildView` 与发布共用同一个闭包投影；`review_refs_json` 由实际审核行生成。
  4. advisory claims 从 patch 元数据读取，写 `release_advisory_claims`；**不得**写进 `release_members` 的 published 部分（F11/P4c）。
- **完成判据**：红测试绿；`p2a-05` 闭包测试仍绿；`p2a-07` advisory 检索仍绿。

### CC-05 人工审核与高风险 fail-closed（F1、F11）

- **优先级**：P0
- **红测试**：`cc-05-review-binding.test.mjs`
  - `normative` / `prescriptive` / `causal` / scope 扩张 / internal source → 无有效审核 → `PUBLISHABLE_REQUIRED`，claim 保持 `pending_review`。
  - 审核行必须同时匹配 `patch_hash + policy_hash + base_release_id + dependency_hash + approved_op_ids`；任一不符 → `review_reuse_invalid`，不得发布。
  - 针对别的 patch 的 approve 不得生效。
  - `human_reviews.channel` 不在可信通道白名单 → 不生效（默认白名单为空 = 全部不生效，直到 PR-02 真人通道验证完成）。
- **修复**：
  1. `commit()` 内调用 `policyRequiresReview()` + `effectiveReview()`；不得由调用方传 `effectiveReview`。
  2. 查询 `human_reviews`，按上述五元组匹配；`expires_at` 过期不生效。
  3. `releases.review_refs_json` 写实际命中的 review_id。
  4. 高风险 claim 的 lifecycle 只能由发布事务从 `pending_review` → `published`；无审核时停在 `pending_review`（当前实现直接置 published）。
- **完成判据**：红测试绿；`AT-07`（高风险无审核无 release）重新可执行。

### CC-06 发布事务只接受冻结/已验证 patch（F1 的周边）

- **优先级**：P0
- **红测试**：`cc-06-patch-state.test.mjs`：`patch.status='draft'` / `committed` → `PATCH_NOT_FROZEN`；`patch.content_hash` 与 `patch_ops` 聚合哈希不一致 → `PATCH_HASH_MISMATCH`。
- **修复**：步骤 1 校验 `patches.status ∈ {frozen, verified}`；用 `patchHash()` 复算 `content_hash`；op 集合必须是 patch 的子集且 `approved_op_ids` 可解释。
- **完成判据**：红测试绿；幂等重放仍返回原 receipt。

---

## 2. B2 检索与版本视图

### CC-07 `knowledge_search` 实现最小实体/主张/关系匹配（F5）

- **优先级**：P1（阻塞 EXP3）
- **红测试**：`cc-07-query-match.test.mjs`
  - 查询「生产计划」只返回含该实体/谓词/文本的主张；查询完全无关词返回空。
  - 命中的实体（subject/object）必须随 item 返回；关系（predicate）可作为过滤/排序依据。
  - 同义/别名匹配走显式 alias 表，不做模型猜测。
  - 排序稳定、可解释（`match_reasons`），同 query 两次结果 byte-equal。
- **修复**：
  1. 新增 `src/core/search-match.mjs`：CJK 二元组 + ASCII 词元归一化；匹配 `entities.canonical_name`/alias、`claim_revisions.expression_json` 的可读字段、predicate label。
  2. `search()` 先做候选集（release 视图内），再打分/排序；`limit` 在排序后截断。
  3. 不引入向量库/外部服务；纯函数、可单测。
- **契约**：`tools.json knowledge_search` 返回补 `matched_entities`、`match_reasons`（向后兼容，新增可选字段）。
- **完成判据**：红测试绿；查全率/查准率在 EXP2 的 20 条 gold query 上报告（不承诺固定数值）。

### CC-08 `stateAt(R)` 完整实现，检索改用 release 视图（F6、F7）

- **优先级**：P0（就 release 语义）
- **红测试**：`cc-08-state-at.test.mjs`
  - R1 发布 a；R2 发布 b；`stateAt(R2)` 同时含 a、b。
  - R1 后 a 升 rev2（candidate）；`stateAt(R1).claims[a].revision === 1`。
  - R3 将 a 标 superseded；`stateAt(R2)` 仍 published，`stateAt(R3)` 为 superseded。
  - advisory claim 不出现在 `stateAt(R)` 的 published 集合。
  - 两次 `stateAt(R)` 输出 byte-equal；中间 release 行删除 → `CHAIN_BROKEN`。
- **修复**：
  1. migration `007_release_lifecycle.sql`：`release_lifecycle_changes(release_id, claim_id, revision, lifecycle_status)`，发布事务写入。
  2. `stateAt` 折叠：claims 取最大 revision；lifecycle 取链上最晚变更；entities/scopes/bindings/evidence/snapshot/inference 从 `release_members` 折叠；advisory 排除。
  3. `rebuildView` 改为 `stateAt` 的确定性投影；`manifest_hash` 校验失败 → `REBUILD_MISMATCH`。
  4. `retrieval.search` 只读 `stateAt(selector)` 的结果，不读 `claims` 当前行。
- **完成判据**：`RLM-01..07` 可执行；红测试绿。

### CC-09 `outcomeForRun` 绑定当前 Run 的 receipt（F9）

- **优先级**：P1
- **红测试**：`cc-09-outcome-binding.test.mjs`
  - run:1 有 receipt，run:2 无 → `outcomeForRun('run:2')` 为 `null`。
  - run:2 自己有 receipt 且 0 搜索 → `reuse_only`。
  - run:2 有 receipt 但有搜索 → 不是 `reuse_only`。
  - 伪造 receipt（同 workspace 其他 run）不得影响。
- **修复**：migration `008_receipt_run.sql` 给 `receipts` 加 `run_id`（可空，回填能回填的）；`noChangeReceipt` 写入；`outcomeForRun` 按 `run_id` 查询。若暂不迁移，则用 `events(run_id, event_type='receipt_created', payload.receiptId)` 关联，但必须显式 join，不能全 workspace 取一条。
- **完成判据**：红测试绿；`p2a-07` 的 RP02 仍绿。

---

## 3. B3 范围语义

### CC-10 统一 `valueSubset`，补齐条件/时效/跨维度负例（F8）

- **优先级**：P1
- **红测试**：`cc-10-scope-subset.test.mjs`
  - `C=parent, P=child` → `isExpansion=true`（当前为 false）。
  - `C=child, P=parent` → `isExpansion=false`。
  - C 增加 `conditions` 而 P 没有 → 收窄，不判扩张；C 删除 P 的 condition → 判扩张。
  - C 的 `valid_time` 超出 P → 判扩张；C 在 P 内 → 不判。
  - 跨维度拼接（X1）仍判扩张；C07 仍不判（原断言保留）。
  - `gates.valueSubset` 与 `scope-match.valuesSubset` 对同一输入返回相同结果（性质测试，随机 100 组）。
- **修复**：
  1. 抽 `src/core/scope-subset.mjs`：`isWithin(a,b,closure)` 唯一定义；`valuesSubset` 只依赖它。
  2. `gates.mjs` 与 `scope-match.mjs` 都引用该模块；删除 `gates.mjs:164-174` 的内部实现。
  3. `isExpansion` 增加 `conditions` / `valid_time` 比较；比较规则写入 `gates.md §5`（新增小节，明确「收窄不算扩张、放宽才算」）。
- **完成判据**：红测试绿；`p2a-04` S11/X1/C07 仍绿。

---

## 4. B4 真实复用证据

### CC-11 独立 R1/R2 决策测试（F10）

- **优先级**：P1
- **红测试**：`cc-11-research-reuse.test.mjs`
  - 不预写 claim/evidence；R1 通过 FakeAgent（或真实 executor 的 fixture 版）产出 candidate → 验证 → 发布。
  - R2 使用新的 `ResearchSpec`（不同 task、相同/子集 scope），进入 `checking_existing`；核心根据已发布知识生成 gap report。
  - 仅当所有 required slot 被 published 且 `exact/compatible` 覆盖时，才允许 `noChangeReceipt`；否则必须进入 planning/researching。
  - receipt 的 `reused_claim_refs` 由核心从 gap report 派生，测试不得写死。
  - R2 不得读取 R1 的 candidate/needs_evidence 主张。
- **修复**：新增 `src/core/reuse.mjs`（gap report + reuse decision）；状态机 R04 的 `noChangeReceiptId` 由该模块产生；E2E 改为调用它。
- **完成判据**：红测试绿；原 `p2a-10` 保留为「组件链路」测试，但改名/注释说明它不证明自动复用。

---

## 5. B5 角色隔离

### CC-12 guard 改为 allowlist + fail-closed（F12）

- **优先级**：P0（P3a 前置）
- **红测试**：`tools/p2a1-guard-probes.mjs` 转成 `spec/v1/tests/p2a1/cc-12-guard.test.mjs`
  - 未知工具（`mcp__*`、`tools.subagent`、`agent_spawn` 等）→ 拒绝。
  - guard 注册抛错 → `apply()` 抛错，角色不启动。
  - 插件缺失 → 角色 preset 自检失败（不能静默继续）。
  - 角色允许清单之外的一切工具（含未来新增）默认拒绝。
- **修复**：
  1. guard 谓词改为：`allowed = ROLE_ALLOWLIST[mode]`；`if (!allowed.has(name)) deny`。denylist 只作为诊断，不作为安全边界。
  2. 工具名归一化：处理 `mcp__` 前缀、命名空间、别名；无法归一化 → 拒绝。
  3. `ctx.tools.guard` 注册失败 → 抛 `ISOLATION_UNAVAILABLE`，由 preset 层阻断启动。
  4. 角色启动时做自检：`ik_iso_status` 从 `ctx.tools` 的真实注册表枚举（不是硬编码 CANDIDATES），未在 allowlist 且可见 → 标记失败。
- **完成判据**：假 ctx 负例绿 + 真实 `ik-headless` 一次负例通过（记录证据文件）。

### CC-13 `ik_iso_attempt` 不得以宿主作用域执行（F12/G4）

- **优先级**：P1
- **红测试**：`cc-13-attempt-scope.test.mjs`：attempt 调用必须携带 agent/execution scope；无 scope → 拒绝；attempt 自身只能调用 allowlist 内工具。
- **修复**：删除该工具或改为只读诊断（只报告可见性，不执行）；若保留执行，必须传 `exec.agent` 并再过一次 allowlist。
- **完成判据**：红测试绿；真实探针不再出现「角色工具代执行宿主工具」路径。

### CC-14 隔离判据自动化（F12/G5）

- **优先级**：P1
- **红测试**：`cc-14-isolation-criteria.test.mjs`：注入一个未在 CANDIDATES 的假工具，`hostToolsPresent` 必须非空；否则判据失败。
- **修复**：从 `ctx.tools` 枚举真实工具表，与 allowlist 做差集；`isolation_summary` 输出 `unexpected_visible`；CI/探针判据读该字段，不读硬编码清单。
- **完成判据**：红测试绿；RUNBOOK 判据表更新（L2-ISO-1 改为「差集为空」）。

---

## 6. 依赖与执行顺序

```
CC-01 ─┬─ CC-02 ─┬─ CC-03 ─┬─ CC-04 ─┬─ CC-05 ── CC-06
       │         │         │         │
       └─────────┴─────────┴─────────┴─→ CC-08 ─→ CC-07 ─→ CC-09 ─→ CC-11
CC-10（独立，可与 B1 并行）
CC-12 ─→ CC-13 ─→ CC-14（独立）
```

- CC-01 是总开关：它改变了 `commit()` 的入参形状，后续测试/调用点必须一起改。
- CC-04 依赖 CC-02/CC-03 的绑定字段。
- CC-08 依赖 CC-04 的 `release_members` 语义。
- CC-11 依赖 CC-07/08/09。
- 每个 CC 合并前必须：红测试 → 实现 → 该 CC 测试绿 → 相关旧测试绿 → `node tools/verify-spec.mjs` 绿。

## 7. 不得做的事

- 不得把「测试通过数」当作门禁可信的证据；本 backlog 的验收单位是「负例转绿」，不是总数。
- 不得删改既有 `p2a-*` 断言来让新实现通过；如契约确实需要变，先写 ADR，再改契约与测试，并在本文件记录变更理由。
- 不得用模型判断替代 `publishable(op)` 的机检；不得用「调用方已确认」作为审核。
- 不得在 CC-12 完成前声称角色隔离成立；不得在 CC-05 完成前声称高风险 fail-closed 成立。