# DSH 行业管理知识引擎 POC

> 让咨询顾问在一个行业里，把「找资料 → 判断可信 → 写成可复用知识 → 用在新客户情境」变成一条**可审计、可复用、缺口可见**的确定性流水线。

当前状态、测试计数与剩余阻塞项见唯一活状态快照：**[`STATUS.md`](STATUS.md)**。

---

## 快速验证

要求：Node `>= 24.19.0`（内置 `node:sqlite`）、`dsh 0.2.2-rc.5`（P3a 真实运行阶段）。

```bash
npm run check
# 依次执行：
#   npm run verify  -> node tools/verify-spec.mjs (18 项契约/schema/migration v7 检查)
#   npm test        -> node --test (203 项确定性核心、信任边界与插件测试)
#   npm run probes  -> node tools/p2a1-probes.mjs && node tools/p2a1-guard-probes.mjs (0/17 + 0/5 红队负例)
```

## 作为 DSH 插件安装

`dsh plugin --profile <name> add "$PWD"` 把仓库根作为 bundle 装进目标 profile（本地目录以 `link:` 落盘，改 JS 后重启进程生效）。

**隔离 profile（POC 默认）**

```bash
dsh plugin --profile ik-poc add "$PWD"
dsh --profile ik-poc --dump-config | grep -A 6 dsh-ik-host
# 卸载：
dsh plugin --profile ik-poc remove dsh-industry-knowledge
```

**web-app 系 profile（含当前 GUI 的 `web`）**

- bundle 本身**不插入** `agent-preset-registry`：web-app 自带该实例（默认 preset `standard`），再插一个会报 `service "agentPresets" has been registered`，并留下一个 failed entry（GUI 会提示移除）。4 个 `preset-ik-*` 仍会注册进 web-app 已有的注册表。
- 没有 `agentPresets` 的 profile（`base` / `headless` 等）另加注册表 overlay：

```bash
dsh --profile ik-headless --patch /path/to/cordis.registry.patch.yml "..."
```

- 装完必须重启进程，`package.json` 的 `dsh.profile.bundles` 变化不热生效：

```bash
dsh plugin --profile web add "$PWD"
# 然后重启 dsh web
```

- host 插件默认未配 `dbPath`，`knowledge_search` 会报 `WORKSPACE_NOT_CONFIGURED`；需要检索时在 profile 的 `cordis.patch.yml` 覆盖（override 会整体替换 `config`，字段写全）：

```yaml
- id: dsh-ik-host
  config:
    mode: host
    dbPath: /abs/path/to/ik.sqlite
    workspaceId: workspace:default
```

---

## 仓库目录结构

| 目录 / 文件 | 定位 | 说明 |
|---|---|---|
| [`STATUS.md`](STATUS.md) | 活状态快照 | 阶段状态、测试计数、已关闭信任边界、未完成项与下一步 |
| [`package.json`](package.json) | 工程入口 | `npm test` / `verify` / `probes` / `check` |
| [`spec/v1/`](spec/v1/README.md) | 可执行规格（权威契约） | 8 个 JSON Schema、本体 registry（16 类 / 64 谓词 / 20 CQ）、状态机、11 份契约、SQLite migrations `001..007`、fixture 与 L0/P2a/P2a.1 测试 |
| `spec/industry-knowledge-complete-v0.2/` | 只读历史基线 | 完整规格库 V0.2（PD01–PD06、D01–D08 不可变基线） |
| `src/core/` | 确定性核心 | 存储、状态机、哈希、产物库、预算、门禁、闭包、发布事务、release 视图、检索、范围匹配、复用判定 |
| `src/plugin/` | DSH 插件与隔离 | [`role-guard.mjs`](src/plugin/role-guard.mjs)（allowlist 角色隔离与注册表枚举） |
| `src/agents/` | 测试替身 | `fake-agent.mjs` |
| `docs/product/` | 产品与业务 | [`pilot-product-spec.md`](docs/product/pilot-product-spec.md)、[`BUSINESS-BRIEF.md`](docs/product/BUSINESS-BRIEF.md)、[`scope-matrix.md`](docs/product/scope-matrix.md) |
| `docs/architecture/` | 架构与集成 | [`compatibility.md`](docs/architecture/compatibility.md)、[`p3a-integration-plan.md`](docs/architecture/p3a-integration-plan.md) |
| `docs/adr/` | 架构决策记录 | ADR-0001 至 ADR-0010 |
| `docs/planning/` | 计划与验收矩阵 | [`plan.md`](docs/planning/plan.md)、[`core-correctness-backlog.md`](docs/planning/core-correctness-backlog.md)、[`acceptance-matrix.md`](docs/planning/acceptance-matrix.md)、[`acceptance-matrix-v0.3.md`](docs/planning/acceptance-matrix-v0.3.md) |
| `docs/reviews/` | 审查证据 | [`poc-review-v0.3.md`](docs/reviews/poc-review-v0.3.md)、[`design-review-p1.1.md`](docs/reviews/design-review-p1.1.md)、[`design-review.md`](docs/reviews/design-review.md) 与 `review/` |
| `experiments/` | 实验与探针 | [`exp1/`](experiments/exp1/README.md)、[`exp2/`](experiments/exp2/research-spec.md)、[`exp3/`](experiments/exp3/evaluation-spec.md)、[`exp4/`](experiments/exp4/transfer-spec.md)、`dsh-probe*` |
| `tools/` | 验收与红队脚本 | `verify-spec.mjs`、`p2a1-probes.mjs`、`p2a1-guard-probes.mjs`、`freeze-spec.mjs` |

---

## 核心设计原则

1. **发布是唯一入口**：Agent 无写库权限；所有状态迁移与发布事务由 `src/core/` 执行，只认 DB 内完整绑定的门禁与审核事实。
2. **高风险 fail-closed**：`normative` / `prescriptive` / `causal` / 内部来源 / 范围扩张在真人审核通道验证前一律停在 `pending_review`。
3. **历史可重建**：`stateAt(releaseId)` 仅折叠不可变 release 链，检索与复用判定不读活表可变状态。
4. **未知不按零算**：Token、成本、网络隔离与抓取失败率均诚实披露，不以假数据或模型常识补缺。
