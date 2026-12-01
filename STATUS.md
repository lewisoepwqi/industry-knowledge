# STATUS.md — 当前状态快照

- 记录时间：2026-12-01（Asia/Shanghai）
- 分支：`main`（本地跟踪引用与 `origin/main` 一致，0/0；未做 fetch 复核）
- 用途：仓库唯一活状态快照（Single Source of Truth）；动态数字与阶段状态以本文件为准。

---

## V0.4 实施状态（2026-12-01）

集中式最佳实践调研已结项，执行 [修订计划](docs/research/best-practices/10-v0.4-revised-plan.md)。本节记录 V0.4，以下 Wave 0–4 记载历史基线。

| 维度 | 当前结果 |
|---|---|
| 工程实现 | M0 的指标、AnswerSlot 充分性、证据准入与发布版本绑定、只读查询、抓取边界、未知 Agent 调用回收及回滚再发布已修复。M2 的 `industry_knowledge` 已接通查询、证据追溯、缺口、许可清单导入和按需研究；草案在现有 ArtifactStore 留存可恢复的检查点，两条试点事实已由确定性编译和独立精确核验进入现有 Publisher；固化接入既有 Run/Unit 状态机。试点实际走完研究、冻结候选、独立核验、发布和覆盖评估；提交后 SIGKILL 与同键重放均实测通过。未知模型、搜索、抓取调用进入对账，重复键禁止再次派发。 |
| 真实集成 | 隔离 DSH Web 宿主查询成功，四种 preset 在执行层拒绝越权工具与通用文件读取。统一入口在真实隔离 DSH Web 完成查询、缺口与许可清单导入。已使用 DSH 保存的百炼凭证完成两次 Researcher → 独立 Verifier。第二次仅暴露结构化提交，两条草案保存，同键重放返回同一结果。真实受控抓取已重验下载两份披露并通过出站负例；隔离 DSH Search 返回 10 条许可域内候选，重放命中缓存。模型调用硬预算的 1 次拒绝与 2 次放行均已实测。百炼响应 ID 和用量已记录，采用不保存响应的适配器时远端历史回查返回 HTTP 400。 |
| 知识资产 | 钜芯与气派的披露 PDF 已导入，分别核对物理第 67、36 页，独立 Verifier 已核验两条草案，原件和短引文哈希已重验；已绑定 G0–G4 并在隔离库发布 `release:workspacereferencev04.r2`，重放仍返回原 receipt。真实 DSH Web 查到两条已发布主张并返回原件定位，复开 PDF 核对通过。 |
| 业务价值 | 持续生产运营知识资产与组织安排决策简报各自验收。正式试点覆盖为 partial（充分复用 0/2）；M3 已记录策略成本分项、补证重跑和耗时，货币成本暂无结果。已完成 [M0–M2 阶段复核](experiments/v0.4/stage-review.md) 与 [M3 三项真实连续任务](experiments/v0.4/m3/results.md)。已增量发布 r3、保留 r2，充分复用 0/5，插单及改排产审批仍安全保留缺口。实际同范围事实矛盾未观测，盈亏平衡条件尚无可估样本。M4 四组真实运行已完成，收到的一份盲评表含 32 个评阅单元并已解盲。C/D 留出题均分均为 4.81；D 简报 4.00、C 3.75，D 时间和 Token 更低，B 有一项严重迁移错误。C 相对 D 的咨询增益尚未得到本次对照支持。当前仍为内部工程验证，客户侧验证暂缓。[M4 实跑与盲评](experiments/v0.4/m4/blind-score-analysis.md) |

复现命令、运行版本、红绿记录及原始工件见 [V0.4 实施记录](experiments/v0.4/README.md)。

## 1. 阶段位置

| 阶段 | 状态 | 证据 / 说明 |
|---|---|---|
| P0.1 / P0.2 兼容性与 Runtime 探针 | 完成 | [compatibility.md](docs/architecture/compatibility.md) §12/§13 |
| P1.1 规格修订（Q1–Q12） | 完成 | [spec/v1/README.md](spec/v1/README.md)、[0009-approved-decisions-q1-q12.md](docs/adr/0009-approved-decisions-q1-q12.md) |
| P2a 确定性纵向切片 | 完成（135/135） | `spec/v1/tests/p2a-*.test.mjs` |
| P2a.1 定向审查与修复 | 完成（CC-01–C14 + CC-11e） | [poc-review-v0.3.md](docs/reviews/poc-review-v0.3.md)、[core-correctness-backlog.md](docs/planning/core-correctness-backlog.md) |
| Wave 0 审计补漏与工程整理 | 完成（54/54 P2a.1+Wave0） | `cc-15-wave0-audit.test.mjs`、`src/plugin/role-guard.mjs`、`package.json`、`verify-spec` v7 |
| **Wave 1 P3a 工程底座** | **工程实现+单测完成（6/6）；真实运行待外部凭证** | `src/providers/{parser,agent-executor,search,fetch,importer}.mjs`、`src/core/orchestrator.mjs` |
| **Wave 2 EXP2 知识链工具** | **工程实现+单测完成（1/1）；首个真实样本已验收；真实多企业采集待公网运行** | `src/core/{coverage-v3,knowledge-pack}.mjs`、[experiments/exp2/research-spec.json](experiments/exp2/research-spec.json)、[experiments/exp2/run-001/](experiments/exp2/run-001/README.md) |
| **Wave 3 EXP3 只读咨询与复用** | **工程实现+单测完成（3/3）；盲评待 EXP2 release 与专家** | `src/agents/consulting-agent.mjs`、`src/core/{reuse,eval-metrics}.mjs`、[experiments/exp3/task-rc1.json](experiments/exp3/task-rc1.json) |
| **Wave 4 EXP4 跨行业迁移引擎** | **工程实现+单测完成（1/1）；实景迁移待 EXP3 完成后** | `src/core/transfer.mjs`、[experiments/exp4/ems-negatives.json](experiments/exp4/ems-negatives.json) |
| EXP1 真实研究 | 完成 | [experiments/exp1/run-001/SUMMARY.md](experiments/exp1/run-001/SUMMARY.md) |

---

## 2. Wave 1–4 新增模块摘要

- **Wave 1（P3a 工程底座）**：
  - [parser.mjs](src/providers/parser.mjs)：基于本机 `pdftotext` 的 PDF 文本层/页码提取（空页/扫描件标记 `requiresVisualReview=true`）、静态 HTML 抽取（SPA 空壳拒为 `DYNAMIC_PAGE_UNSUPPORTED`）与 `verifyQuote` 原文核验；2026-12-01 真实公告样本暴露中文词内换行问题，已改为在 CJK 字符/标点之间折叠换行空白（拉丁词间空格保留）。
  - [agent-executor.mjs](src/providers/agent-executor.mjs)：强制 `provider='spawn'` 冷会话、结构化输出最多 1 次修复重试、abort/超时 `dispose()` 丢弃迟到结果、未知用量记 `counted_with_unknown_usage`（不按 0 计）。
  - [search.mjs](src/providers/search.mjs) / [fetch.mjs](src/providers/fetch.mjs) / [importer.mjs](src/providers/importer.mjs)：域名 allowlist、幂等去重、内容寻址快照、失败分类、`realpathSync` 防符号链接逃逸与 `rights.usage_scope` 必填校验。
  - [orchestrator.mjs](src/core/orchestrator.mjs)：`buildRunReport`（带诚实披露块）与 `rollbackPointer`（不删历史 release，单事务回退 `current_release`）。
- **Wave 2（EXP2 工具）**：
  - [coverage-v3.mjs](src/core/coverage-v3.mjs)：Evidence / Candidate / Verified / Published 四套独立覆盖率。
  - [knowledge-pack.mjs](src/core/knowledge-pack.mjs)：基于 `stateAt(releaseId)` 的确定性 Industry Knowledge Pack 导出器（byte-equal）。
  - 首个真实样本：[experiments/exp2/run-001/](experiments/exp2/run-001/README.md) 取深交所通富微电募集说明书 PDF 第 35 页（印刷页 1-1-34），登记文件 SHA-256、目标页文本哈希、5 条逐字证据与 6 条仅限通富微电的 candidate claim；审批权不入库，留给访谈问题 Q-EXP2-TF-01。
- **Wave 3（EXP3 咨询与复用）**：
  - [reuse.mjs](src/core/reuse.mjs)：升级为两段式判定（支持 `requiredEntities` 与只读 `semanticVerifier` 防 CJK 二元组词面误判）。
  - [consulting-agent.mjs](src/agents/consulting-agent.mjs)：5 个只读/草案工具（拒写/拒公网 `UNAUTHORIZED`）+ `validateConsultingOutput`（100% `[K]/[I]/[G]/[P]/[H]` 标签与 `[K]` 真实/未过期校验）。
  - [eval-metrics.mjs](src/core/eval-metrics.mjs)：`computeReuseMetrics`（未知成本与已知成本分离，提速降质判 `not_supported`）。
- **Wave 4（EXP4 迁移）**：
  - [transfer.mjs](src/core/transfer.mjs)：`evaluateTransfer`（blocking 差异强制 `reject`、无证据强制 `unknown`、adaptable 降级 `adapt`）与 `scoreTransferBatch`。

- **DSH 正式插件包（根目录可安装）**：
  - [package.json](package.json)（`exports` / `files` / `dsh.bundle.patch`）、[cordis.patch.yml](cordis.patch.yml)（`host` + `ik-consulting` / `ik-verifier` / `ik-compiler` / `ik-researcher` 4 个 preset）与 [src/plugin/index.mjs](src/plugin/index.mjs)（`host` 只读检索 + 角色 `restrict` + `role-guard` fail-closed + `consulting` 5 工具）。
  - 实测（2026-12-01 10:35 复验）：`dsh plugin --profile ik-poc add "$PWD"` 成功，`dsh --profile ik-poc --dump-config` exit 0，组合树含 `dsh-ik-host` + `ik-consulting`/`ik-verifier`/`ik-compiler`/`ik-researcher` 4 个 preset；ik-poc 依赖 `dsh-industry-knowledge: link:`。单测 [plugin-entry.test.mjs](spec/v1/tests/p3a/plugin-entry.test.mjs) 3/3 通过。
  - 修复（2026-12-01 11:15）：`agent-preset-registry-ik` 从 bundle patch 中**移除**，改由可选 overlay [cordis.registry.patch.yml](cordis.registry.patch.yml) 提供给没有 `agentPresets` 的 profile。此前的 `disabled: !!js ctx.get('agentPresets') != null` 被证明不可靠：web 重启后该 row 仍是 `fiberPhase: failed`（`service "agentPresets" has been registered`），GUI 因此提示移除；原因是 `disabled` 在挂载决策时求值，web-app 的注册表服务此时尚未 provide。4 个 `preset-ik-*` 不受影响，它们在 web 上均为 active（注册进 web-app 自带注册表）。
  - web 实装（2026-12-01 10:46，11:10 重启）：`dsh plugin --profile web add "$PWD"` 已写入 web 的 dependencies 与 `dsh.profile.bundles`；web 上 `dsh-ik-host` 与 4 个 preset 均 active。`dbPath` 未配（`knowledge_search` 报 `WORKSPACE_NOT_CONFIGURED`）。移除 registry row 的改动需**再重启一次** 3080 进程才生效。
  - 调试热重载（2026-12-01 11:52，web 进程 pid 4078010 未重启）：web profile 的 `cordis.patch.yml` 追加 `hmr` 的 `root: [".", "/home/lewis/coding/dsh-industry-knowledge/src"]`。`dsh-hmr` 默认 `root: []` 只 watch 配置层，加根后 `src/**` 保存即重导入 `dsh-ik-host`（与 preset 共用同一模块）。实测：临时把 `ik_iso_status` 返回的 `mode` 改成 `host#hmr-probe-1647`，保存后下一次工具调用即返回新值；还原文件后又变回 `host`，工作树 clean。补充两点更正：① profile patch 的改动会由 hmr 自身热应用，**不需要重启**；② 需要 recomposition 或重启的只是 bundle 自己的 `cordis.patch.yml`（不是模块，不在 watch 范围）。日志 `~/.dsh/remote-web-3080.log` 不打印 hmr 行，验证靠行为或 `/proc/<pid>/fdinfo` 的 inotify watch。

---

## 3. 可复现的验证

```bash
npm run check
# 等价于：
node tools/verify-spec.mjs                                                            # 18 passed, 0 failed (46 tables, v7)
node --test spec/v1/tests/*.test.mjs spec/v1/tests/p2a1/*.test.mjs spec/v1/tests/p3a/*.test.mjs  # 204 tests / 204 pass / 0 fail
node tools/p2a1-probes.mjs                                                            # 0/17 reproduced
node tools/p2a1-guard-probes.mjs                                                      # 0/5 reproduced
node tools/exp2-sample-check.mjs                                                      # EXP2 真实样本 110/110 checks
```

- `npm run check` 已把 EXP2 真实样本验收串在最后；该脚本离线运行，需要本机 `pdftotext`。
- 测试分布：135（P2a）+ 54（P2a.1 / Wave 0）+ 15（Wave 1–4 & DSH 插件 `spec/v1/tests/p3a/`，含真实 PDF 换行回归）= **204 项**。
- 红队证据：[experiments/p2a1-probe-report-2026-12-01.json](experiments/p2a1-probe-report-2026-12-01.json)。
- 迁移版本：`user_version=7`（001..007）；`PRAGMA foreign_key_check` 由 `openStore/migrate` 与 `verify-spec` 保证。

---

## 4. 外部实景前置条件（尚未实景运行，不得伪称已完成）

| 项 | 当前状态 | 所需外部条件 |
|---|---|---|
| CC-12–14 真实 `ik-headless` 复跑 | 仅假 ctx 负例 | 隔离 profile + 模型凭证实跑并落盘证据 |
| P3a 真实端到端采集与发布 | 工程底座已测；未连外部模型/公网 | 模型凭证 + 受控搜索源 + 3–5 份真实来源 |
| PR-02 真人审核通道 | 未验证（高风险 fail-closed） | 可信 principal + 1–2 位领域专家 |
| EXP2 / EXP3 / EXP4 真实运行产出 | EXP2 已有首个真实样本（通富微电 p35，6 条 candidate）；EXP3/EXP4 仍待真实 release | 多企业 OSAT 独立来源、真实 reference release、顾问盲评 |

---

## 5. 文件索引

| 主题 | 文件 |
|---|---|
| 产品与简报 | [pilot-product-spec.md](docs/product/pilot-product-spec.md)、[BUSINESS-BRIEF.md](docs/product/BUSINESS-BRIEF.md)、[scope-matrix.md](docs/product/scope-matrix.md) |
| 架构与集成 | [compatibility.md](docs/architecture/compatibility.md)、[p3a-integration-plan.md](docs/architecture/p3a-integration-plan.md)、[docs/adr/](docs/adr/0001-plugin-form-and-layering.md) |
| 规划与验收 | [plan.md](docs/planning/plan.md)、[core-correctness-backlog.md](docs/planning/core-correctness-backlog.md)、[acceptance-matrix.md](docs/planning/acceptance-matrix.md)、[acceptance-matrix-v0.3.md](docs/planning/acceptance-matrix-v0.3.md) |
| 审查记录 | [poc-review-v0.3.md](docs/reviews/poc-review-v0.3.md)、[design-review-p1.1.md](docs/reviews/design-review-p1.1.md)、[design-review.md](docs/reviews/design-review.md) |
| 实验规格 | [EXP1](experiments/exp1/README.md)、[EXP2](experiments/exp2/README.md)、[EXP3](experiments/exp3/evaluation-spec.md)、[EXP4](experiments/exp4/transfer-spec.md) |
| EXP2 真实样本 | [run-001](experiments/exp2/run-001/README.md)（通富微电 p35，`npm run exp2:sample`） |
| 红队探针 | [tools/p2a1-probes.mjs](tools/p2a1-probes.mjs)、[tools/p2a1-guard-probes.mjs](tools/p2a1-guard-probes.mjs)、[experiments/p2a1-probe-report-2026-12-01.json](experiments/p2a1-probe-report-2026-12-01.json) |
