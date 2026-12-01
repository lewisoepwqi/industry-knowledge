# STATUS-v0.3.md — 当前状态快照（P2a.1 完成后）

- 记录时间：2026-12-01 09:05（Asia/Shanghai）
- 分支：`main`
- HEAD：本文件所在提交（`git log -1 --oneline`；前一条为 `102049e`）
- 远端：`origin/main` 落后本地 **3 个提交**（`5ce5a76`、`102049e`、本状态提交），**未推送**
- 工作区：干净
- 用途：给下一个会话/接手人一个**可核对**的现状入口；细节以对应文件为准，本文只做索引与结论。

---

## 1. 阶段位置

| 阶段 | 状态 | 证据 / 说明 |
|---|---|---|
| P0.1 / P0.2 兼容性与 Runtime 探针 | 完成 | `compatibility.md` §12/§13 |
| P1.1 规格修订（Q1–Q12） | 完成 | `spec/v1/`、`adr/0009` |
| P2a 确定性纵向切片 | 完成（135/135） | `spec/v1/tests/p2a-*.test.mjs` |
| P2a.1 定向审查 | 完成 | `poc-review-v0.3.md`（22 个负例 pre-fix 全复现） |
| P2a.1 实施（CC-01–C14） | 完成（有保留项，见 §5） | `core-correctness-backlog.md` §0.0；46/46 |
| EXP1 真实研究 | 完成 | `experiments/exp1/run-001/SUMMARY.md` |
| P3a 真实集成 | **未开始** | `p3a-integration-plan.md` |
| EXP2 行业深化 | 未开始（可先做候选证据采集） | `exp2-research-spec.md` |
| EXP3 复用/咨询 | 未开始（依赖 EXP2 release） | `exp3-reuse-evaluation.md` |
| EXP4 跨行业迁移 | 未开始 | `exp4-transfer-evaluation.md` |

---

## 2. 最近两个提交

| Commit | 内容 |
|---|---|
| `5ce5a76` | V0.3 设计与计划：8 份文档 + `tools/p2a1-probes.mjs` / `tools/p2a1-guard-probes.mjs` + pre-fix 证据 |
| `102049e` | P2a.1 实施：CC-01–C14；36 文件，+2797/−1078；migration 006/007，`user_version=7` |

`102049e` 的主要改动：

- `src/core/publish.mjs`：`commit()` 只收 `patchId + approvedOpIds [+ idempotencyKey]`；门禁五元组绑定；真实有效性闭包；审核五元组 + 受信 channel；patch 哈希复算；lifecycle CAS。
- `src/core/release-view.mjs`（新）：`stateAt(R)` 完整 release 视图（增量折叠、生命周期、实体/绑定/证据/快照、advisory 排除）。
- `src/core/retrieval.mjs`：query 实际匹配；检索改读 release 视图；`outcomeForRun` 绑定 `receipts.run_id`。
- `src/core/search-match.mjs`（新）：确定性 CJK/ASCII 匹配。
- `src/core/scope-subset.mjs`（新）+ `gates.mjs` / `scope-match.mjs`：统一包含语义；补 conditions / valid_time 放宽判据。
- `src/core/reuse.mjs`（新）：`gapReport → reuse_only / research`；R04 接线测试通过。
- `experiments/dsh-probe-v2/index.js`：guard 改 allowlist、默认拒绝、注册失败 `ISOLATION_UNAVAILABLE`、attempt 携带 agent scope、状态从注册表枚举。
- `src/core/store.mjs` + `spec/v1/migrations/006_gate_bindings.sql`、`007_receipt_run_lifecycle.sql`。
- 旧测试 `p2a-06/07/10` 改为「DB 事实驱动」，断言意图保留。

---

## 3. 可复现的验证

```bash
node --test spec/v1/tests/p2a-*.test.mjs     # 135 tests / 135 pass / 0 fail
node --test spec/v1/tests/p2a1/*.test.mjs     # 46 tests / 46 pass / 0 fail
node tools/verify-spec.mjs                    # 18 passed, 0 failed
node tools/p2a1-probes.mjs                    # 0/17 reproduced（pre-fix 17/17）
node tools/p2a1-guard-probes.mjs              # 0/5 reproduced（pre-fix 5/5）
```

- 红队证据：`experiments/p2a1-probe-report-2026-12-01.json`（同时保留 pre-fix `5ce5a76` 与 post-fix 结果）。
- 迁移版本：`user_version=7`（001..007）；`PRAGMA foreign_key_check` 由 `openStore/migrate` 保证。
- 测试计数：135（旧）+ 46（P2a.1）= 181；不把「总数」当门禁可信的唯一证据，验收以负例与 CC 测试为准。

---

## 4. 已关闭的信任边界（可对外表述）

1. 调用方不能通过 `gateVerdicts` / `decisionVerdict` / `effectiveReview` / `hasValidHumanReview` / `frozenPayloadHash` / `closure` 影响发布判断。
2. 门禁只认与 `claim revision + payload_hash + dependency_hash + policy_hash + base_release_id` 完全绑定的最近一行；旧 revision/旧 policy 不可复用。
3. 闭包由核心计算，binding/evidence/snapshot 必须真实存在；contradicts 只进发布历史；provisional 实体不能随 published claim 发布。
4. 高风险（normative/prescriptive/causal/内部来源/范围扩张）默认停在 `pending_review`；`trustedReviewChannels` 默认空，PR-02 未验证前不会自动放行。
5. 检索只返回 release 视图中的 published；旧 release 返回当时 revision；跨 Run 的 no_change receipt 不再误判。
6. query 参与匹配；无关查询返回空。
7. 范围扩张方向修正；条件/有效时间放宽会判扩张。
8. guard 未列出的工具默认拒绝；guard 注册失败阻断角色启动。

---

## 5. 仍未完成（不得标「已关闭」）

| 项 | 状态 | 下一步 |
|---|---|---|
| CC-11 E2E 全链（R1 研究→发布→R2 新 ResearchSpec 全链） | 核心决策 + R04 已测；全链未接 | 把 `createReuse` 接入 E2E，补 R1/R2 真实链路 |
| CC-12–C14 真实 `ik-headless` 复跑 | 仅 fake ctx 负例 | 用隔离 profile + 凭证跑一次真实负例，落证据 |
| PR-02 真人审核通道 | 未验证 | 需要可信 principal + 审核人；在此之前高风险 fail-closed |
| 网络强隔离 | 未成立 | P3a 只跑 allowlist/fixture，报告写「未隔离」 |
| 精确 token/费用 | 不可得 | `budget_mode=counted_with_unknown_usage`，给区间，不按 0 |
| advisory release 通道 | 未实现 | `releases` 无 `release_kind` 列；当前只做 reference |
| P3a 真实 Agent/Search/Fetch/PDF | 未开始 | 按 `p3a-integration-plan.md` P3a-01..12 |
| EXP2 真实 release | 未开始 | 先做候选证据采集；发布需真实审计 |

---

## 6. 外部条件（业务方）

- **真人审核人**：高风险知识发布的前置；没有它只能停在 `pending_review`。
- **真实内部资料**：Function / Role / Competency 层公开披露不足；没有访谈/内部制度只能标 gap。
- 两项都不具备时，代码侧继续做 P3a 的受控 provider 与 EXP2 的公开证据采集，但不宣称「真实发布/复用收益」。

---

## 7. 建议的下一步顺序

1. `ik-headless` 复跑 PR-01 探针（新 allowlist guard），关闭 CC-12–14 的真实证据。
2. 接 CC-11 E2E 全链，补 R1/R2 测试。
3. P3a-01…03：真实 AgentExecutor、Search/Fetch provider（allowlist + 日志 + 预算）、PDF/HTML parser。
4. EXP2：按 `exp2-research-spec.md` 采集 3–5 家可比企业证据，先出四套覆盖率与缺口清单。
5. 只有出现真实 reference release 后，才启动 EXP3 的复用/咨询对照；EXP4 继续等待。

---

## 8. 文件索引

| 主题 | 文件 |
|---|---|
| 审查结论 | [`poc-review-v0.3.md`](poc-review-v0.3.md) |
| 修复欠账与状态 | [`core-correctness-backlog.md`](core-correctness-backlog.md) |
| 产品规格 | [`pilot-product-spec.md`](pilot-product-spec.md) |
| P3a 集成 | [`p3a-integration-plan.md`](p3a-integration-plan.md) |
| EXP2/3/4 | [`exp2-research-spec.md`](exp2-research-spec.md)、[`exp3-reuse-evaluation.md`](exp3-reuse-evaluation.md)、[`exp4-transfer-evaluation.md`](exp4-transfer-evaluation.md) |
| 验收 | [`acceptance-matrix-v0.3.md`](acceptance-matrix-v0.3.md) |
| 红队证据 | [`tools/p2a1-probes.mjs`](tools/p2a1-probes.mjs)、[`tools/p2a1-guard-probes.mjs`](tools/p2a1-guard-probes.mjs)、[`experiments/p2a1-probe-report-2026-12-01.json`](experiments/p2a1-probe-report-2026-12-01.json) |

> 维护规则：本文件只记录「已用命令验证过」的事实；改动实现或测试计数时同步更新 §3，不把计划写成现状。