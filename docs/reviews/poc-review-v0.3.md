# poc-review-v0.3.md — P2a.1 定向代码审查（发布门禁 / 检索 / 隔离）

- 日期：2026-12-01
- 基线：`main @ ee6d4bf`（工作区干净）
- 方法：SDD + TDD 的「先证明再修复」：逐条把 v0.3 指令 §2 的 12 项怀疑转成**可执行负例**；负例复现 = 缺陷成立，不是测试失败。
- 证据：
  - [`tools/p2a1-probes.mjs`](tools/p2a1-probes.mjs)（核心 17 项）
  - [`tools/p2a1-guard-probes.mjs`](tools/p2a1-guard-probes.mjs)（隔离 5 项）
  - [`experiments/p2a1-probe-report-2026-12-01.json`](experiments/p2a1-probe-report-2026-12-01.json)

---

## 0. 裁决（先看这里）

| 问题 | 结论 | 证据 |
|---|---|---|
| 现有 135 项测试是否证明发布门禁可信？ | **否**。测试绿只证明「按调用方给出的正确输入能跑通」，没有覆盖「调用方给错/伪造输入」 | 135/135 + verify-spec 18/18，与 22 个负例同时成立 |
| 核心负例 | **17/17 复现**（发布/审核 9、检索/视图 4、范围 2、复用判定 1、生命周期 1） | `tools/p2a1-probes.mjs` |
| 隔离 guard 负例 | **5/5 复现**（未知委派工具放行、初始化失败 fail-open、插件缺失、执行作用域、判据假阴性） | `tools/p2a1-guard-probes.mjs` |
| 是否可进入 P3a 真实发布？ | **代码门禁已就绪**（CC-01–C14 已实施）；仍需 PR-02 真人通道/网络/成本三项外部条件 | 见 [`core-correctness-backlog.md`](core-correctness-backlog.md) |
| 是否可信到可以继续做检索/复用实验？ | **有限可信**：只可做「只读诊断」，不可把 `knowledge_search` 结果当 release 时点视图 | F5/F6/F7 |

一句话（审查时）：**P2a 的骨架（事务、幂等、CAS、append-only、状态机）是可用的；P2a 的「信任边界」没有建立起来**——发布事务信任调用方，检索不重建历史视图。这两处正好是 P3a 真实知识生产的前置条件。

> **实施更新（2026-12-01）**：CC-01–CC-14 代码已落地；`spec/v1/tests/p2a1/` 46 项、旧套件 135 项、verify-spec 18 项全绿；红队探针由 pre-fix 17/17 + 5/5 降为 **0/17 + 0/5**。迁移 006/007，`user_version=7`。仍待：CC-11 状态机/E2E 接线、CC-12–14 真实 `ik-headless` 复跑；以及 PR-02 真人通道、网络隔离、精确成本。

---

## 1. 审查范围与不看什么

**看**：`src/core/publish.mjs`、`gates.mjs`、`closure.mjs`、`retrieval.mjs`、`scope-match.mjs`、`state-machine.mjs`、`recovery.mjs`、`store.mjs`；`experiments/dsh-probe-v2/index.js`；对应契约 `publish-transaction.md`、`gates.md`、`closure.md`、`release-model.md`、`scope-match.md`、`authority.md`；E2E 测试 `p2a-10`。

**不看**：模型效果、真实抓取质量、咨询结论质量（属 P3a/EXP2–4）。本轮不改实现，只证明缺陷并排修复顺序。

---

## 2. 逐项结论（对应指令 §2 的 12 条）

### F1（对应 §2.1）发布判断可被调用方字段影响 —— **成立，P0**

**症状**：`commit(opts)` 把门禁、审核、版本、闭包的关键判断交给调用方：

| 行 | 代码 | 后果 |
|---|---|---|
| `publish.mjs:40` | `gateVerdicts = null`（opts 顶层） | 调用方可直接传 `{opId: {G0..G4:'pass'}}` |
| `publish.mjs:97` | `gateVerdicts?.[op.opId] ?? {...latestGate...}` | 自述优先于 DB |
| `publish.mjs:107` | `decisionVerdict: op.decisionVerdict ?? 'pass'` | 未传即「通过」 |
| `publish.mjs:104,109` | `needsReview = op.effectiveReview === true`；`effectiveReview: needsReview` | 高风险可自述为低风险 |
| `publish.mjs:109` | `hasValidHumanReview: op.hasValidHumanReview === true` | 审核是布尔值，不查 `human_reviews` |
| `publish.mjs:110` | `claimRevision: undefined, reviewedClaimRevision: undefined, closureAvailable: true` | 三个校验恒被跳过/恒真 |

**负例**：`P1-gate-injection` 在 `gate_results` 为 0 行时，仅凭 `gateVerdicts` 就产出 release 并把 claim 置为 `published`；`P4-human-review-not-read` 在库里只有一条**针对别的 patch** 的批准时仍发布，且 `releases.review_refs_json` 恒为 `[]`。

**为什么绿测试没抓到**：现有测试的 `publishClaims()` 总是同时写真实门禁并传正确字段；没有「DB 无门禁但调用方说 pass」「审核属于别的 patch」这两类负例。

**修复归属**：CC-01（移除自述入口）、CC-05（审核按 hash 绑定）。

---

### F2（对应 §2.2）`latestGate` 未绑定 revision / payload / dependency / policy / base —— **成立，P0**

**症状**：`publish.mjs:24-30` 的查询只有 `workspace_id + subject_kind + subject_id + gate_id`，按 `decided_at` 取最新。`gate_results` 明明有 `subject_revision`、`policy_hash` 列（`001_init.sql:841,860-861`），却完全没用。

**负例**：`P2-gate-not-bound`：claim rev1 在 `policy:old` 下通过 G0–G4；随后 claim 升到 rev2、提交使用 `policy:new`，发布照常成功。旧门禁被当成新版本的通行证。

**影响**：任何「先审后改」都能复用旧结论；这正是审核复用失效（`review_reuse_invalid`）要防的事。

**修复归属**：CC-02。需要 migration 006 给 `gate_results` 增加 `payload_hash` / `dependency_hash` / `base_release_id`（或建 `gate_bindings` 表），并把「最近一次」改为「与当前绑定完全匹配的最近一次」。

---

### F3（对应 §2.3）`claimRevision=undefined` + `closureAvailable=true` 导致版本/依赖校验退化 —— **成立，P0**

**症状与负例**：
- `P3-undefined-revisions`：op 不带 `claimRevision/expectedRevision`，闭包成员写 `claim:a@0`；发布成功，`releases.claim_revision_refs_json` 记 `revision:0`，但 `claims` 行实际是 `revision:2`。发布历史与事实不一致。
- `P11-lifecycle-update-unbound`：步骤 9（`publish.mjs:170-177`）只按 `claim_id` 更新 lifecycle，不校验 `revision`；op 声明 rev1、库中 rev2，也会把 rev2 置为 `published`。
- `P3c-closure-members-unchecked`：闭包写 `claim:a@99`（不存在）也通过，因为只做字符串集合比对（`publish.mjs:117-121`）。
- `P1b-payload-hash-vacuous`：`frozenPayloadHash ?? op.payloadHash`（`publish.mjs:108`）使「未提供冻结 hash」时比较恒真。

**影响**：G6 的「版本绑定」与「操作内容未变」在默认调用方式下不成立；审核结论可以被套用到未审核的 revision。

**修复归属**：CC-03（claim op 必须显式 revision，版本 CAS）、CC-06（lifecycle 更新带 revision 条件）。

---

### F4（对应 §2.4）闭包只检查「在调用方集合里」，未验证真实有效性闭包与审核历史 —— **成立，P0**

**症状**：
- `closure` 是调用方传入的对象，发布事务只用 `closure.members` 做集合包含（`publish.mjs:117-121`），从不调用 `createClosureEngine.computeValidityClosure`。
- `closureAvailable: true` 硬编码（`publish.mjs:110`），闭包成员从不做存在性/可用性检查。
- `releases.review_refs_json` 写死 `[]`（`publish.mjs:138`），审核历史不可重建。

**负例**：`P3b-closure-empty`：claim 有一条 admitted `supports` 绑定，但闭包只含 claim 节点，没有 binding/evidence；发布成功且 `release_members` 里只有 claim。真实有效性闭包按 `closure.md §2/§3` 必须包含 binding→evidence→snapshot。

**次生风险**：闭包引擎自身的 `availability` 也是调用方回调（`closure.mjs:95-105`），即使接上，也必须由核心提供事实，而不是让调用方说「都可用」。

**修复归属**：CC-04。

---

### F5（对应 §2.5）`retrieval.search` 未使用 query 做实际匹配 —— **成立，P1**

**症状**：`retrieval.mjs:62` 只校验 `query` 是非空字符串；之后从未读取它。返回集合 = release 成员 ∩ 当前 `published` ∩ 类型过滤 ∩ scope 过滤。

**负例**：`P5-query-ignored`：`query='生产计划'`、`'量子计算完全无关'`、`'zzzz-no-match'` 返回完全相同的 `[claim:a, claim:b]`。

**影响**：任何「知识复用/减少重复研究」的度量都会失真——检索没有成本也没有区分度，H04 无法被验证。

**修复归属**：CC-07（最小实体/主张/关系匹配，确定性、可解释、不引入向量库；排序与命中原因必须可审计）。

---

### F6（对应 §2.6）检索只读指定 release 的成员 + `claims` 当前状态 —— **成立，P0（就 release 语义而言）**

**症状**：
- `retrieval.mjs:67-68` 只取该 release 的 `release_members`，不沿 parent 链折叠；
- `retrieval.mjs:75` 从 `claims` 读 `revision` 和 `lifecycle_status`（当前状态）。

**负例**：
- `P6-incremental-loss`：R1 发布 claim:a，R2 发布 claim:b；latest 检索只剩 claim:b。按 `release-model.md §1`，release 是增量提交，R2 视图必须包含 R1 的 a。
- `P6b-history-pollution`：R1 之后 claim:a 升到 rev2（仍是 candidate），按 `exact R1` 检索返回 `revision:2`；历史视图被当前状态污染。

**影响**：旧 release 不可审计（WF13 名义存在、语义不成立）；审计、复现、合规都会拿到错版本。

**修复归属**：CC-08（检索改为 `stateAt(R)` 的只读投影；生命周期按 release 事件序折叠）。

---

### F7（对应 §2.7）`stateAt` 与统一版本视图不完整 —— **成立，P1**

**症状**：`publish.mjs:202-230` 的 `stateAt` 只做了「沿 parent 链取 claim 最大 revision」。缺失：
- 生命周期折叠（superseded/deprecated/conflicted 不体现）；
- entities / scopes / bindings / evidences / snapshots / inferences；
- advisory 排除（CQ3）；
- 版本解释（ontology/predicate registry 只返回 map，不参与对象解释）；
- manifest_hash 校验（`REBUILD_MISMATCH`）；
- 确定性序列化 / 两次重建 byte-equal。

**负例**：`P7-stateAt-no-lifecycle`：返回对象只有 `releaseId/chain/claims/versions`。并且 `retrieval.search` 根本不调用 `stateAt`。

**修复归属**：CC-08。实现时以 `release-model.md §3/§4` 为基线；`stateAt` 只读链上的不可变行，不读 `current_release`。

---

### F8（对应 §2.8）`valueSubset` 与 `scope-match` 语义不一致；条件/时效/跨维度负例缺失 —— **成立，P1**

**症状**：
- `gates.mjs:164-174` 的 `valueSubset` 把 **B 的祖先**也放进容器集合（`for anc of closure(v) bSet.add(anc)`），于是「父类 C ⊂ 子类 P」被判为真；
- `scope-match.mjs:25-31` 的 `valuesSubset` 用 `isWithin(a,b)= a===b || closure(a).includes(b)`，方向正相反（父类不在子类内）。

**负例**：`P8-valueSubset-direction`：C=`ind:parent`、P=`ind:child`（closure: child→parent）。`isExpansion` 返回 `false`（未扩张），而 `matchScope` 对同组会返回 `partial`（C 比 Q 宽）。也就是 G4 会**漏报**范围扩张。

`P8b-conditions-validtime-ignored`：`isExpansion` 完全不比较 `conditions` 与 `valid_time`，条件收窄、时效过期都不会触发扩张。

**注意**：`gates.md §5.1` 已针对 C07/X1 收紧第 2 步；修复 F8 时**必须同时保持** C07（不判拼接）与 X1（判拼接）两个既有断言，不能用改期望值的方式让测试变绿。

**修复归属**：CC-10（统一一个 `isWithin/valuesSubset` 实现，两处共用；补条件、有效时间、跨维度组合负例）。

---

### F9（对应 §2.9）`outcomeForRun` 未绑定当前 Run 的 receipt —— **成立，P1**

**症状**：`retrieval.mjs:128-133` 先在 workspace 内取**任意**一条 `kind='no_change'` 的 receipt，再只看当前 run 的 `search_logs=0`。`receipts` 表没有 `run_id` 列（`001_init.sql:1051-1061`）。

**负例**：`P9-outcome-cross-run`：run:1 产生 no_change receipt；run:2 什么都没做、0 次搜索，`outcomeForRun('run:2')` 返回 `reuse_only`。

**影响**：复用率、成本节省会被虚增；H04 的实验结论直接失真。

**修复归属**：CC-09。绑定路径二选一：migration 给 `receipts` 加 `run_id`（推荐），或从 `events(run_id, receipt_created)` 关联；禁止「workspace 内任意 receipt」。

---

### F10（对应 §2.10）E2E 预写 fixture + 直接 `noChangeReceipt`，不能证明新 ResearchSpec 自动复用 —— **成立，P1（证据强度问题）**

**症状**：`p2a-10-e2e-fake-agent.test.mjs`：
- `seed(db)` 先把 10 条 claim、scope、evidence、binding 直接写库；
- 第 8 步直接调 `retrieval.noChangeReceipt({runId, ..., reusedClaimRefs: publishableIds})`，refs 是测试写死的；
- 没有「R1 研究 → 发布 → R2 以新 ResearchSpec 进入 checking_existing → 自动产生 gap report → 判定 reuse_only」的决策链；
- `outcome=partial` 来自 fixture 的 `expected.json`，不是核心推导。

**影响**：这是当前最容易被误读为「已经会复用」的地方。它证明的是**组件能串起来**，不是**系统会自动复用**。

**修复归属**：CC-11。新增独立 R1/R2 测试，禁止预写 claim 与直接 receipt；R2 必须走 `checking_existing` 的守卫事实。

---

### F11（对应 §2.11）advisory / 人工审核 / 高风险是否仍 fail-closed —— **部分成立，P0**

| 检查 | 结论 | 证据 |
|---|---|---|
| 默认检索排除 advisory | **成立**（保留） | `p2a-07` 绿；`retrieval.mjs:69,74` 按本 release 的 `release_advisory_claims` 排除 |
| advisory 不进发布历史 | **不成立** | `P4c`：advisory claim 被写成 `release_members.member_state='published'`；`rebuild_view` 会把它当发布成员 |
| 高风险必须人工 | **不成立** | `P4b`：`normative` 主张（`policyRequiresReview=true`）在 `effectiveReview=false` 时自动发布；`policyRequiresReview`/`effectiveReview` 在 publisher 中根本未被调用 |
| 审核绑定 hash | **不成立** | `P4`：不读 `human_reviews`；`review_refs_json=[]`；`reviewPatchHash` 只与 `patch.content_hash` 比一次，policy/base/dependency 未比 |

**影响**：fail-closed 目前只存在于「默认检索」一条路径；发布侧是 fail-open。真人审核通道未验证前，这不可接受。

**修复归属**：CC-05（审核绑定 + 高风险强制），CC-04（advisory 不得进 published 成员）。

---

### F12（对应 §2.12）DSH 隔离 guard 的缺失/初始化/其他委派路径/未知工具 —— **成立，P0（就 P3a 角色隔离而言）**

源码：`experiments/dsh-probe-v2/index.js`。

| 负例 | 结果 | 机制 |
|---|---|---|
| `G1-unknown-delegation-tool` | 9/9 放行 | guard 用硬编码 `DANGEROUS`（`:20`）做精确名字黑名单；`mcp__*`、`tools.subagent`、`subagent.run`、`agent_spawn`、`delegate_task` 等不在名单即 `return undefined`（默认允许） |
| `G2-guard-init-failure` | fail-open | `ctx.tools.guard(...)` 外层 `try/catch`（`:206-220`）只记日志；guard 注册失败后角色照常注册工具 |
| `G3-guard-absent` | fail-open | guard 只存在于该探针插件；host 模式不注册；插件未装/未激活 → 角色无执行层限制（与 `compatibility.md §13.3` 的「调用层受限」表述一致，但这不是可交付的安全边界） |
| `G4-attempt-executes-host-scope` | 越权路径 | `ik_iso_attempt` 调 `ctx.tools.execute({name, arguments})`（`:107`）不传 agent/scope；若宿主缺省到 host scope，角色工具可代执行宿主工具 |
| `G5-status-false-negative` | 判据假阴性 | `visibleToolNames` 只探测硬编码 `CANDIDATES`（`:39`）；未列出的工具不会进 `hostToolsPresent`，自动化判据会报「干净」 |

**结论**：`L2-ISO-3` 应表述为「在 guard 正常加载且工具名恰好命中黑名单时，调用被拒」；不能表述为「角色拿不到危险工具」。P3a 的真实角色隔离必须满足 CC-12–CC-14。

---

## 3. 额外发现（指令未点名，但同一信任边界）

| ID | 发现 | 证据 |
|---|---|---|
| F13 | `patch.content_hash` 与 op payload 无关联：`frozenPayloadHash` 缺省时比较恒真 | `P1b` |
| F14 | `policyHash` 未与冻结 patch/审核绑定；调用方传什么就是什么 | `P2` 中 `policy:old`→`policy:new` |
| F15 | `releases.review_refs_json` 永远 `[]`；审核历史不可重建 | `P4` |
| F16 | `expectedRevision` 可选；省略即不校验（步骤 3 的 `if (... != null)`） | `P3`/`P11` |
| F17 | 闭包成员不做存在性校验（`claim@99`、不存在的 evidence） | `P3c` |

---

## 4. 哪些部分经审查仍然成立（不要一起推翻）

- 幂等前置在 base 校验之前；同 digest 重放返回原 receipt（`publish.mjs:66-75`；`p2a-06` 绿）。
- base 指针 CAS（`changes()==1`）与失败回滚（`publish.mjs:165-168`）。
- `publish_guard` + 触发器阻止绕过发布事务写 `published`（`p2a-06` PT-07 绿）。
- 状态机守卫 fail-closed；未知迁移/越级迁移被拒。
- 事件 append-only；releases 不可变。
- 默认检索排除 advisory / provisional（在该 release 范围内成立）。
- 范围扩张的 C07/X1 行为符合 `gates.md §5.1` 的收紧判据（但 F8 的方向错误仍需修）。

这些是 P2a 的真实资产；本轮修的是信任边界，不是重写。

---

## 5. 对下一阶段的准入结论

1. **P3a 真实发布**：CC-01–CC-06 已转绿，代码门禁可用；高风险仍 fail-closed，直到 PR-02 真人通道验证。
2. **EXP2**：可开始真实证据采集与候选知识；发布需 CC-01–06（已具备）+ 真实 release 审计。
3. **EXP3**：CC-07/08/09 已转绿，复用度量具备语义基础；仍需 EXP2 至少一个 reference release。
4. **EXP4**：不启动，直到 EXP2 至少有一个真实 release。
5. 任何对外表述必须区分「组件通过」「门禁可信」「外部条件未成立」；本轮只宣称前两项中的代码部分。