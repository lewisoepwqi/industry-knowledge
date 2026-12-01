# STATUS.md — 当前状态快照（Wave 0–4 工程底座完成后）

- 记录时间：2026-12-01（Asia/Shanghai）
- 分支：`main`（本地跟踪引用与 `origin/main` 一致，0/0；未做 fetch 复核）
- 用途：仓库唯一活状态快照（Single Source of Truth）；动态数字与阶段状态以本文件为准。

---

## 1. 阶段位置

| 阶段 | 状态 | 证据 / 说明 |
|---|---|---|
| P0.1 / P0.2 兼容性与 Runtime 探针 | 完成 | [compatibility.md](docs/architecture/compatibility.md) §12/§13 |
| P1.1 规格修订（Q1–Q12） | 完成 | [spec/v1/README.md](spec/v1/README.md)、[0009-approved-decisions-q1-q12.md](docs/adr/0009-approved-decisions-q1-q12.md) |
| P2a 确定性纵向切片 | 完成（135/135） | `spec/v1/tests/p2a-*.test.mjs` |
| P2a.1 定向审查与修复 | 完成（CC-01–C14 + CC-11e） | [poc-review-v0.3.md](docs/reviews/poc-review-v0.3.md)、[core-correctness-backlog.md](docs/planning/core-correctness-backlog.md) |
| Wave 0 审计补漏与工程整理 | 完成（54/54 P2a.1+Wave0） | `cc-15-wave0-audit.test.mjs`、`src/plugin/role-guard.mjs`、`package.json`、`verify-spec` v7 |
| **Wave 1 P3a 工程底座** | **工程实现+单测完成（6/6）；真实运行待外部凭证** | `src/providers/{parser,agent-executor,search,fetch,importer}.mjs`、`src/core/orchestrator.mjs` |
| **Wave 2 EXP2 知识链工具** | **工程实现+单测完成（1/1）；真实采集待公网运行** | `src/core/{coverage-v3,knowledge-pack}.mjs`、[experiments/exp2/research-spec.json](experiments/exp2/research-spec.json) |
| **Wave 3 EXP3 只读咨询与复用** | **工程实现+单测完成（3/3）；盲评待 EXP2 release 与专家** | `src/agents/consulting-agent.mjs`、`src/core/{reuse,eval-metrics}.mjs`、[experiments/exp3/task-rc1.json](experiments/exp3/task-rc1.json) |
| **Wave 4 EXP4 跨行业迁移引擎** | **工程实现+单测完成（1/1）；实景迁移待 EXP3 完成后** | `src/core/transfer.mjs`、[experiments/exp4/ems-negatives.json](experiments/exp4/ems-negatives.json) |
| EXP1 真实研究 | 完成 | [experiments/exp1/run-001/SUMMARY.md](experiments/exp1/run-001/SUMMARY.md) |

---

## 2. Wave 1–4 新增模块摘要

- **Wave 1（P3a 工程底座）**：
  - [parser.mjs](src/providers/parser.mjs)：基于本机 `pdftotext` 的 PDF 文本层/页码提取（空页/扫描件标记 `requiresVisualReview=true`）、静态 HTML 抽取（SPA 空壳拒为 `DYNAMIC_PAGE_UNSUPPORTED`）与 `verifyQuote` 原文核验。
  - [agent-executor.mjs](src/providers/agent-executor.mjs)：强制 `provider='spawn'` 冷会话、结构化输出最多 1 次修复重试、abort/超时 `dispose()` 丢弃迟到结果、未知用量记 `counted_with_unknown_usage`（不按 0 计）。
  - [search.mjs](src/providers/search.mjs) / [fetch.mjs](src/providers/fetch.mjs) / [importer.mjs](src/providers/importer.mjs)：域名 allowlist、幂等去重、内容寻址快照、失败分类、`realpathSync` 防符号链接逃逸与 `rights.usage_scope` 必填校验。
  - [orchestrator.mjs](src/core/orchestrator.mjs)：`buildRunReport`（带诚实披露块）与 `rollbackPointer`（不删历史 release，单事务回退 `current_release`）。
- **Wave 2（EXP2 工具）**：
  - [coverage-v3.mjs](src/core/coverage-v3.mjs)：Evidence / Candidate / Verified / Published 四套独立覆盖率。
  - [knowledge-pack.mjs](src/core/knowledge-pack.mjs)：基于 `stateAt(releaseId)` 的确定性 Industry Knowledge Pack 导出器（byte-equal）。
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
node --test spec/v1/tests/*.test.mjs spec/v1/tests/p2a1/*.test.mjs spec/v1/tests/p3a/*.test.mjs  # 203 tests / 203 pass / 0 fail
node tools/p2a1-probes.mjs                                                            # 0/17 reproduced
node tools/p2a1-guard-probes.mjs                                                      # 0/5 reproduced
```

- 测试分布：135（P2a）+ 54（P2a.1 / Wave 0）+ 14（Wave 1–4 & DSH 插件 `spec/v1/tests/p3a/`）= **203 项**。
- 红队证据：[experiments/p2a1-probe-report-2026-12-01.json](experiments/p2a1-probe-report-2026-12-01.json)。
- 迁移版本：`user_version=7`（001..007）；`PRAGMA foreign_key_check` 由 `openStore/migrate` 与 `verify-spec` 保证。

---

## 4. 外部实景前置条件（尚未实景运行，不得伪称已完成）

| 项 | 当前状态 | 所需外部条件 |
|---|---|---|
| CC-12–14 真实 `ik-headless` 复跑 | 仅假 ctx 负例 | 隔离 profile + 模型凭证实跑并落盘证据 |
| P3a 真实端到端采集与发布 | 工程底座已测；未连外部模型/公网 | 模型凭证 + 受控搜索源 + 3–5 份真实来源 |
| PR-02 真人审核通道 | 未验证（高风险 fail-closed） | 可信 principal + 1–2 位领域专家 |
| EXP2 / EXP3 / EXP4 真实运行产出 | 规格与确定性引擎已就绪 | 真实 OSAT 公告采集、真实 reference release、顾问盲评 |

---

## 5. 文件索引

| 主题 | 文件 |
|---|---|
| 产品与简报 | [pilot-product-spec.md](docs/product/pilot-product-spec.md)、[BUSINESS-BRIEF.md](docs/product/BUSINESS-BRIEF.md)、[scope-matrix.md](docs/product/scope-matrix.md) |
| 架构与集成 | [compatibility.md](docs/architecture/compatibility.md)、[p3a-integration-plan.md](docs/architecture/p3a-integration-plan.md)、[docs/adr/](docs/adr/0001-plugin-form-and-layering.md) |
| 规划与验收 | [plan.md](docs/planning/plan.md)、[core-correctness-backlog.md](docs/planning/core-correctness-backlog.md)、[acceptance-matrix.md](docs/planning/acceptance-matrix.md)、[acceptance-matrix-v0.3.md](docs/planning/acceptance-matrix-v0.3.md) |
| 审查记录 | [poc-review-v0.3.md](docs/reviews/poc-review-v0.3.md)、[design-review-p1.1.md](docs/reviews/design-review-p1.1.md)、[design-review.md](docs/reviews/design-review.md) |
| 实验规格 | [EXP1](experiments/exp1/README.md)、[EXP2](experiments/exp2/research-spec.md)、[EXP3](experiments/exp3/evaluation-spec.md)、[EXP4](experiments/exp4/transfer-spec.md) |
| 红队探针 | [tools/p2a1-probes.mjs](tools/p2a1-probes.mjs)、[tools/p2a1-guard-probes.mjs](tools/p2a1-guard-probes.mjs)、[experiments/p2a1-probe-report-2026-12-01.json](experiments/p2a1-probe-report-2026-12-01.json) |
