# plan.md — 分阶段实施计划（P1.1 / P0.2 / P2a / EXP1 / P3a / P2b·P3b / P4 / P5）

- 基线：`spec/industry-knowledge-complete-v0.2/` + Q1–Q12 裁决（`adr/0009`）+ `spec/v1/`（v1.1）
- 方法：SDD + TDD；**先红后绿**；每个任务记录需求 ID、输入输出、测试、风险、回滚
- 宿主：`@deepseek-ai/dsh@0.2.2-rc.5` + Node `24.19.0`（锁版本）
- 纪律：未执行测试不得声明通过；所有「通过」必须附命令与输出

---

## 0. 当前状态

| 阶段 | 状态 | 证据 |
|---|---|---|
| P0.1 兼容性（版本/加载/卸载） | 完成 | `compatibility.md` §3 |
| P0.2 真实 Runtime 探针 | 完成（三层隔离调用层达成；残留项见 §4） | `compatibility.md` §12/§13 |
| P1.1 定向规格修订 | 完成 | `spec/v1/` v1.1、`design-review-p1.1.md` |
| P2a 确定性纵向切片 | 完成（135/135，verify-spec 18/18） | `spec/v1/tests/p2a-*.test.mjs` |
| P2a.1 定向审查与修复 | 完成（CC-01–C14；46/46；负例 post-fix 0/17+0/5；migration v7） | `poc-review-v0.3.md`、`core-correctness-backlog.md`、`STATUS-v0.3.md` |
| EXP1 真实研究探针 | 完成（6 条已核验；strict 0/9；candidate 5/9） | `experiments/exp1/run-001/SUMMARY.md` |
| P3a / EXP2 / EXP3 / EXP4 | 未开始（P3a 代码前置已具备；外部条件见 STATUS） | `STATUS-v0.3.md` |

---

## 1. P1.1：定向修订（本轮）

目标：关闭阻塞本期正确性的 blocker，其余明确延期；**核心契约冻结后**才进入 P2a。

| ID | 任务 | 依赖 | 输出 | 完成判据（真实命令） | 回滚 |
|---|---|---|---|---|---|
| P1.1-01 | 与 Q1–Q12 对齐（本体 16 类、advisory、K1、预算向量、双计量、停止判据、N/A 授权、评测统计、独立性、真人通道、跨 run） | 用户裁决 | `adr/0009`、`spec/v1` 相应文件 | 每项在 ADR 有结论；`spec/v1/README.md` §3 无「待决」 | 保留上一版快照 |
| P1.1-02 | 修正 scope-match 包含方向 + S2；扩张算法防交叉组合 | — | `contracts/scope-match.md`、`gates.md §5` | `L0-SCOPE-*` 7 用例 + 扩张 3 用例通过 | git 回退 |
| P1.1-03 | 幂等检查前置于 base 校验 | — | `publish-transaction.md` | `L0-PUB-02`：已提交后重放返回原 receipt 而非 STALE_BASE | 同上 |
| P1.1-04 | 门禁显式允许条件（替掉「非 fail」） | — | `gates.md §3` | `L0-GATE-*`：gate_verdict=not_applicable 不算通过 | 同上 |
| P1.1-05 | 有效性闭包 vs 发布历史分离；反证保留 | — | `closure.md`、`release.schema.json`、migration 002 | `L0-CLOS-06/07` | 同上 |
| P1.1-06 | 哈希改用 JCS + 精确小数 + 固定向量 | — | `hashes.md` §1/§5 | `L0-HASH-T1`（TV1–TV8 逐字匹配） | 同上 |
| P1.1-07 | 预算双计量 + 三层额度 + 超预留/unknown | — | `budget.md §3/§6`、`research.schema.json.metrics` | `L0-BUD-*`、`L1-BUD-*` | 同上 |
| P1.1-08 | release 模型：增量 + 完整清单 + 可重建 | — | `contracts/release-model.md` | `L0-RLM-01..07`（需 P2a 实现后跑 L1） | 同上 |
| P1.1-09 | 关闭 G-1/G-2/G-3；Q3 release_kind；schema/registry/migration 一致 | — | `template-registry.json`、`predicates.json` v1.1、`inference.schema.json`、migration 002 | `verify-spec` 静态检查全绿 | 同上 |
| P1.1-10 | 消除 P1→P2 循环依赖 | — | 本节 | P1 退出不再要求 FakeAgent；改由 `tools/spec-eval.mjs` 做确定性评估 | 同上 |
| P1.1-11 | 补齐关键断言（本轮审查项） | — | `tests/L0-p1.1.md` | 该文件每条断言可执行 | 同上 |

### P1.1 退出条件（**不依赖 P2**）

1. `tools/verify-spec.mjs` 全绿（JSON 解析、schema 元校验、谓词闭合、枚举单一来源、CQ 注册完整、migration 001+002 可执行、fixture hash 复算、JCS 向量）。
2. `tools/spec-eval.mjs` 在 fixture 上产出与 `expected.json` 一致的裁决分布（**纯确定性**：不调用模型、不使用 FakeAgent，只把契约规则应用到 fixture 数据）。
3. `design-review-p1.1.md` 的 blocker 全部关闭或登记延期（含理由、影响、启用条件）。
4. `scope-matrix.md` 中「本期实现」的每一项都有对应验收条件。

> 说明：P1.0 曾把「fixture 端到端由 FakeAgent 跑通」列为 P1 退出条件，而 FakeAgent 属 P2 —— 这是循环依赖。P1.1 把它拆为：P1 只做**确定性规则评估**；**FakeAgent 端到端**属 P2a 退出。

---

## 2. P0.2：真实 Runtime 探针（与 P1.1 并行）

前置：用户在 `ik-poc` profile 配置模型凭证（步骤见 `compatibility.md` §12）。**不得**写入仓库或日志。

| ID | 探针 | 期望证据 | 失败时的降级 |
|---|---|---|---|
| P0.2-A | spawn + per-role preset | 子 Agent 用指定 preset 启动，返回结构化结果 | 若 provider 不支持 preset → 记录，角色隔离降级为 Core 侧单次调用 |
| P0.2-B | 工具权限负例 | verifier 子 Agent 看不到写类工具（`NOT_FOUND`/`UNAUTHORIZED`） | 若 host 工具全局可见 → 必须用 preset 内注册 + `restrict`，否则阻断 P3a |
| P0.2-C | 冷会话/上下文隔离 | 子会话 seed=0，不知道父会话内容 | 若 fork 才可用 → 禁止 fork 承载角色 |
| P0.2-D | structured output / 降级 | object 根 schema 返回 `structured`；非 object 根被拒；文本 JSON 可抽取 | 三次降级链（见 `compatibility.md` K4） |
| P0.2-E | abort / timeout / dispose / 迟到结果 | abort 后子 Agent 终止、`dispose()` 清理、迟到结果不写库 | 无 abort → 阻断长任务接入 |
| P0.2-F | 模型调用与用量计量 | 观察 `agent_invocations` 可数、`llm_calls` 是否可见 | 不可见 → `budget_mode=delegated_estimate` |
| P0.2-G | 真人审核来源与权限隔离 | 只有真人通道能写 `human_reviews`；Agent 调 CLI 不算 | 无法区分 → 高风险 fail-closed（`authority.md` §1.1） |
| P0.2-H | 搜索/原文获取/受控网络 | provider allow-list 生效；绕过尝试被拒 | 无法强制 → 只跑 fixture provider，声明「未隔离」 |

退出：`compatibility.md` §12 的 8 项各标「已验证/阻塞/降级」，并附真实命令与输出摘要。

---

## 3. P2a：确定性最小纵向切片（SDD+TDD 主战场）

目标：用 synthetic fixture 跑通一条**完整纵向链**，证明核心正确性；不接真实模型与网络。

链路：`ResearchSpec → FakeResearcher → Snapshot/Evidence → FakeCompiler → Patch → FakeVerifier → G0–G6 → SQLite 原子发布 → Release → 检索 → 二次研究复用`

| ID | 任务 | 依赖 | 测试（先写） | 风险 | 回滚 |
|---|---|---|---|---|---|
| P2a-01 | Repository + 状态机执行器 | P1.1-02..06 | `L0-SM-*`（28 迁移）、`L0-REPO-*` | 守卫遗漏 | 表驱动可改 |
| P2a-02 | ArtifactStore + envelope + GC dry-run | P1.1-06 | `L0-ART-*`、`L0-HASH-*` | 半写 | 孤儿清理 |
| P2a-03 | 预算账本（双计量、三层额度、超预留） | P1.1-07 | `L0-BUD-*`、`L1-BUD-*` | 超发 | 触发器拦截 |
| P2a-04 | 门禁 G0–G6 + `gate_results` | P1.1-04 | `L0-GATE-*` | 门禁漏放 | 规则即数据 |
| P2a-05 | 依赖闭包 + 反证历史 | P1.1-05 | `L0-CLOS-*` | 闭包算错 | 最小不动点可测 |
| P2a-06 | 发布事务（幂等前置、CAS、回滚） | P1.1-03/08 | `L0-PUB-01..12` | 孤儿 release | 备份还原 |
| P2a-07 | 检索与二次复用 | P2a-06 | RP02、`L1-REUSE-*` | 复用误判 | 保守拒绝复用 |
| P2a-08 | 崩溃恢复扫描 | P2a-06 | `L1-CRASH-*`（每阶段边界 + committing 中途） | 判据不全 | 手动修复脚本 |
| P2a-09 | coverage/stop_reason/outcome | P2a-03 | `L0-COV-*`、RP03/RP08/BG-04b | 分母被操纵 | N/A 授权 |

**P2a 退出**：上述 L0 全绿；fixture 端到端在 FakeAgent 下产出 `expected.json` 的裁决与 `publishable_claim_ids`；故障注入（崩溃/并发/篡改/伪造）全通过；`rebuild_view` 可重现。

**P2a 明确不做**：丰富导出、多审核人、自动 rebase、复杂 staging 治理、全部 CQ、图/向量库、UI。

---

## 4. EXP1：真实知识生产探针（与 P2a 并行，文件交接）

- 交付：`experiments/exp1/`（`research-spec.json`、`budget.json`、`protocol.md`、`evaluation-questions.md`、`README.md`）。
- 范围：半导体封测（OSAT）服务企业；生产运营价值链 → 生产计划职能 → 活动 → 组织模式 → 岗位职责与能力；**1–2 个 Research Unit**。
- 不依赖插件与数据库；**不自动发布**；只产出真实来源、证据、候选主张、patch、验证报告、缺口、成本。
- 成功判据（写入 EXP1 README）：可验证的真实 claim（可定位证据 + 独立验证通过）+ 缺口清单 + 真实成本；不达标则诊断（schema 过重/抽取失败/复用失败/Verifier 假阳性/评测偏差）。

---

## 5. P3a：真实最小端到端集成

前置：P0.2 通过（至少 A/B/C/D/E）、P2a 退出、EXP1 有可用产出。
任务：把真实研究 Agent 接入确定性核心；角色 preset 硬化；网络策略落地；真实来源归档。
退出：**首个可验证、可复用的真实行业知识资产**（有证据、有 scope、可检索、可二次复用），并通过 L2 的角色隔离/恢复/取消断言。

## 6. P2b / P3b：按结果决定补齐范围

只有 P2a/EXP1/P3a 的实测暴露需求时，才补齐：预算精细化、恢复自动化、并发、审核队列、覆盖度治理、导出。**不得**自动恢复原全部建设范围。补什么由 `scope-matrix.md` 的「延期项 + 启用条件」决定。

## 7. P4 / P5

- P4：探索性实验（真实行业、小样本），只报描述性统计与失败案例，不作统计结论。
- P5：预注册正式统计验收（Wilson 区间；误拒绝零错误 n≥35；事实一致率零缺陷 n≥73；高风险全量普查 + 3/n 上界）。

---

## 8. 关键路径

```
P1.1 ─┬─> P2a ──────────────┐
      │                     ├─> P3a ─> P2b/P3b ─> P4 ─> P5
P0.2 ─┴─> (凭证/探针) ───────┤
EXP1 ───────────────────────┘
```

可并行：P1.1 与 P0.2、EXP1；P2a 与 EXP1。

## 9. 风险登记（本轮更新）

| 风险 | 缓解 | 触发后 |
|---|---|---|
| 凭证不可用 | P0.2 提供用户步骤；探针脚本幂等可重跑 | 标「环境阻塞」，不宣称已隔离 |
| 探针证明工具无法按角色限制 | preset 内注册 + restrict + 核心复核 | 阻断 P3a，改受控单次调用 |
| EXP1 暴露 schema 过重 | 记录真实抽取失败点 | 收窄 IR（需 ADR），不扩大实现 |
| 真实来源权利受限 | 只用可公开引用的片段 | 缺口记录 + 访谈建议 |
| P2a 需求膨胀 | scope-matrix「本期实现」清单为界 | 新增需求先写延期项 |

## 10. 任务记录模板（强制）

```
任务ID / 需求ID（PD/D/ED/Q/RP/IR/WF/DSH/AT/CQ/L0/L1/RLM）
输入 artifact 与 hash / 输出 artifact 与 hash
依赖 / 并行 / 写作用域
测试（先失败的 ID）→ 命令 → 输出摘要
风险 / 回滚方式
完成证据（DB 查询或文件 hash）
```