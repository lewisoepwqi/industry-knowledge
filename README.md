# DSH 行业管理知识引擎 POC — 第一阶段（P0/P1）交付物

本仓库当前包含**规格输入**、**第一阶段交付物**与 **P2a 确定性实现**。

## 输入（只读基线，未修改）

| 路径 | 说明 |
|---|---|
| `spec/industry-knowledge-complete-v0.2/` | 完整规格库 V0.2（16 份文件）：PD01–PD06、D01–D08 为不可变更基线 |

## V0.3 设计与计划（2026-12-01）

P2a.1 定向审查用 22 个可执行负例复现了发布门禁/检索/隔离的信任边界缺陷（pre-fix：`tools/p2a1-probes.mjs` 17/17、`tools/p2a1-guard-probes.mjs` 5/5）。**既有 135/135 绿测试只证明组件链路，不证明门禁可信**。

**实施更新（2026-12-01）**：CC-01–CC-14 代码已落地（CC-11 核心决策 + R04 状态机已测，E2E 全链接线待；CC-12–14 假 ctx 已测，真实 `ik-headless` 复跑待）。`spec/v1/tests/p2a1/` **46/46**、旧套件 **135/135**、`verify-spec` **18/18**；修复后红队探针 **0/17 + 0/5**。迁移 006/007，`user_version=7`。真实发布仍受 PR-02 真人通道/网络/成本三项外部条件约束。

| 文件 | 内容 |
|---|---|
| [`poc-review-v0.3.md`](poc-review-v0.3.md) | 定向审查：F1–F17、证据行号、22 个负例、准入结论 |
| [`core-correctness-backlog.md`](core-correctness-backlog.md) | CC-01–CC-14：红测试 → 修复 → 验收顺序 |
| [`pilot-product-spec.md`](pilot-product-spec.md) | 试运行产品规格、H04/H05、范围与非目标 |
| [`p3a-integration-plan.md`](p3a-integration-plan.md) | 真实 Agent/搜索/抓取/PDF/三角色/发布/检索集成 |
| [`exp2-research-spec.md`](exp2-research-spec.md) | 半导体封测生产运营知识链、四套覆盖率、假设检验 |
| [`exp3-reuse-evaluation.md`](exp3-reuse-evaluation.md) | 只读 Consulting Agent、独立咨询任务、三组对照 |
| [`exp4-transfer-evaluation.md`](exp4-transfer-evaluation.md) | 跨行业迁移与错误泛化拦截 |
| [`acceptance-matrix-v0.3.md`](acceptance-matrix-v0.3.md) | V0.3 验收矩阵（增量，不改原语义） |
| [`STATUS-v0.3.md`](STATUS-v0.3.md) | **当前状态快照**：HEAD、测试计数、剩余项、下一步 |

---

## 状态（截至 2026-12-01：P1.1/P0.2 完成，P2a 组件测试绿；信任边界见 V0.3 审查）

- **P2a 确定性纵向切片已实现并通过**：`src/core/{store,state-machine,hashes,artifact-store,budget,gates,closure,publish,retrieval,scope-match,recovery,coverage}.mjs` + `src/agents/fake-agent.mjs`；
  `node --test spec/v1/tests/p2a-*.test.mjs` **135/135 通过**；`node tools/verify-spec.mjs` **18/18**；migration `user_version=5`（001..005）。
- 端到端证据：`p2a-10-e2e-fake-agent.test.mjs` 用 fixture 产出 `expected.json` 的裁决（7 pass / 3 needs_evidence）与可发布集合，覆盖度 7/10=0.7，并验证二次研究 `reuse_only`。
- **EXP1 run-001 已真实执行并收口**：2 个 unit / 9 个 slot；已核验主张 6 条（3 家企业：钜芯科技、气派科技、华润微），unit:02 为受限证据探针；正式覆盖率 0/9（EXP1 不发布，结构性原因），候选 5/9 仅作诊断。三轮独立审核共纠正 5 处问题。详见 [`experiments/exp1/run-001/SUMMARY.md`](experiments/exp1/run-001/SUMMARY.md)。
- 仍未成立（不得标通过）：角色隔离（仅调用层，`subagent/workflow` 仍可见）、真人审核通道、网络隔离、精确 token 计量。
- **PR-01 探针 v2 已执行三轮（2026-12-01）**：`experiments/dsh-probe-v2/` 的 L2-ISO-1/2/3 在调用层达成（`compatibility.md §13.3`）；残留 `subagent`/`subagent_fork`/`workflow` 可见性，隔离依赖 guard。P2a.1 进一步发现 guard 的 allowlist/初始化/判据缺口（`poc-review-v0.3.md` F12）。

## 状态（P1.1 / P0.2 原记录）

- Q1–Q12 已裁决（`adr/0009`）；`spec/v1/` 升到 **v1.1**，本期范围可冻结。
- **P0.2 真实探针已跑**（`compatibility.md §12`）：spawn+preset、结构化输出、角色专属工具边界、abort 迟到结果均有实测证据；同时发现**宿主级工具泄漏**（PR-01），角色隔离需三层实现。
- `verify-spec.mjs` **18/18 通过**（确定性、无模型）。
- 仍未验证/未成立：角色隔离（PR-01）、真人审核通道、网络隔离、精确成本计量 —— 见 `design-review-p1.1.md` §4。

## 交付物

| 文件 | 内容 | 对应 HANDOFF 要求 |
|---|---|---|
| [`compatibility.md`](compatibility.md) | 本地 DSH 真实版本、加载/卸载/激活实测、能力矩阵、阻塞项，**以及 P0.2 探针结果（§12）** | 第 1/3 项 |
| [`design-review-p1.1.md`](design-review-p1.1.md) | 定向对抗复核：III.1–III.10 逐项、PR-01–04、EXP1 缺口、blocker 关闭状态与延期清单 | 第 2 项 |
| [`scope-matrix.md`](scope-matrix.md) | 本期实现 / 延期 / 不实现 + 每项验收条件 | 第 5 项 |
| [`design-review.md`](design-review.md) | 三条独立对抗审查流的**综合裁决**：114 条发现、22 个 blocker、6 个结构性缺口、12 项待决问题（Q1–Q12） | 第 2 项 |
| [`review/`](review) | 三条审查流的原始证据（逐条含文件:行号与原文） | 第 2 项 |
| [`spec/v1/`](spec/v1/README.md) | 可执行规格：7 个 JSON Schema、本体 registry（62 谓词/15 类）、20 条 CQ 映射、5 套状态机、11 份契约文档、19 个工具契约、SQLite migration、synthetic fixture、L0 测试规格 | 第 3 项 |
| [`adr/`](adr) | 8 份架构决策记录（含被否决选项与 supersede 条件） | 第 3/4 项 |
| [`plan.md`](plan.md) | P0–P5 逐任务计划：依赖、输入输出、测试、风险、回滚 | 第 4 项 |
| [`acceptance-matrix.md`](acceptance-matrix.md) | 决策→规格→测试→证据矩阵：39 项回归断言化 + **121 项新增断言** + 分阶段评测统计口径 | 第 6 项 |
| [`experiments/exp1/`](experiments/exp1/README.md) | 首次真实研究探针规格：ResearchSpec、预算、执行协议、评测问题（**无研究结论**） | 第 7 项 |
| [`tools/verify-spec.mjs`](tools/verify-spec.mjs) | 确定性验收脚本（18 项，无模型无网络） | 证据 |

## 三条必须先看的结论

1. **本轮已按 Q1–Q12 关闭 10 项定向问题**，但四项能力**尚未成立**：角色隔离（宿主级工具泄漏）、真人审核通道、网络隔离、精确成本计量。未成立前不得在验收中标为通过。
2. **D01–D08 未被改动**；`spec/v1` v1.1 冻结的是**契约**，不是「已验证的系统」。
3. **P0.2 的关键实测**：`spawn+preset` 与结构化输出可用；角色专属工具有效但宿主工具会泄漏；`abort` 不保证终止子 Agent。

## 快速验证

```bash
dsh --version                       # 0.2.2-rc.5
node --input-type=module -e 'import {DatabaseSync} from "node:sqlite"; const db=new DatabaseSync(":memory:"); db.exec(require("node:fs").readFileSync("spec/v1/migrations/001_init.sql","utf8")); console.log(db.prepare("PRAGMA user_version").get())'
```

schema 元校验与实例校验的实测记录见 [`spec/v1/tests/L0-schema-evidence.md`](spec/v1/tests/L0-schema-evidence.md)。

## 尚未验证 / 待确认

- 角色隔离三层（PR-01）—— P2a/P3a 实施并实测
- 真人审核通道（Q11 有条件）—— 高风险知识当前 fail-closed
- 网络受控（B5）与精确用量计量（Q6）
- 真实行业与 gold set（P4 前由业务方确认；EXP1 已给出待确认的问题草案）