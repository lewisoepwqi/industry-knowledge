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
#   npm test        -> node --test (344 项确定性核心、信任边界与插件测试)
#   npm run probes  -> node tools/p2a1-probes.mjs && node tools/p2a1-guard-probes.mjs (0/17 + 0/5 红队负例)
#   npm run exp2:sample -- --if-present -> 有本地原件时执行 EXP2 的 110 项检查
```

## 作为 DSH 插件安装

### 从 GitHub 安装

仓库：<https://github.com/lewisoepwqi/industry-knowledge>

在 DSH 官方 **Plugins → Add plugin → Install a third-party plugin** 中粘贴固定 commit 的安装地址：

```text
git+https://github.com/lewisoepwqi/industry-knowledge.git#<完整 commit SHA>
```

`lib/client.js` 已提交进仓库，Git 安装不需要 `prepare`、`prepack` 或 pnpm 构建授权。请使用完整 commit，而不是分支名；更新时移除旧版后安装新 commit。

### 官方页面安装（推荐）

在仓库根目录执行 `npm ci && npm run verify:package && npm run pack:release`，得到 `dsh-industry-knowledge-0.3.2-poc.tgz`。然后：

1. 打开 DSH 左侧 **Plugins → Add plugin → Install a third-party plugin**。
2. 粘贴 tarball 的**绝对路径**（或已发布时的 npm 包名），确认风险并安装。
3. 插件启用后会在 `$DSH_HOME/data/industry-knowledge/<profile>/knowledge.sqlite` 自动创建本地知识库，无需点击或填写配置；状态未就绪时刷新页面或重启 DSH 即可重试。
4. 状态显示 **已配置** 后，打开 **行业知识** 面板或调用 `knowledge_search` 验证。

完整步骤、权限与故障排查见 [`docs/INSTALL.md`](docs/INSTALL.md)。安装包包含 Host、Client、locale、图标与迁移文件；`pack:release` 会先重建 Client 再打包。交付其他机器时请使用 tarball，本地目录安装仅用于开发。

### 命令行安装（本地开发）

`dsh plugin --profile <name> add "$PWD"` 把仓库根作为 bundle 装进目标 profile（本地目录以 `link:` 落盘）。开启 HMR 且 `hmr.root` 覆盖本仓库 `src/` 的 profile（见下节，web 已开）改 JS 后保存即热替换；未开 HMR 的 profile 仍需重启进程。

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

- `package.json` 的 `dsh.profile.bundles` 变化在开启 HMR 时会随 profile manifest watch 热应用（web 已开）；没开 HMR 的 profile 装完需重启进程：

```bash
dsh plugin --profile web add "$PWD"
# HMR 开启时无需重启；未开启时重启 dsh web
```

- 安装后打开 **Settings → Industry knowledge**：
  - **即时配置**：固定发布版本、`knowledge_search` 默认条数；保存后下一次操作生效。
  - **高级部署配置**：Owner 可编辑 `dbPath`、`workspaceId`、`research` 工作流/授权/来源/工厂管线/超时；`mode` 为只读部署策略，保存前会校验，保存后由 Loader 重挂载。活动研究 Run 或保存进行中时禁止保存。
  - **Open profile config**：打开原生 profile patch；Headless 或无法打开编辑器时仍可手工维护 YAML。
- host 插件默认未配 `dbPath`，`knowledge_search` 会报 `WORKSPACE_NOT_CONFIGURED`。Headless 部署可在 profile 的 `cordis.patch.yml` 覆盖（override 会整体替换 `config`，字段写全）：

```yaml
- id: dsh-ik-host
  config:
    mode: host
    dbPath: /abs/path/to/ik.sqlite
    workspaceId: workspace:default
```

### 本地调试热重载（web profile 已开）

`dsh-hmr` 默认只 watch profile 层配置（`package.json` 的 bundles、profile/home 的 `cordis.patch.yml`），插件源码要显式加 watch 根。在 profile 的 `cordis.patch.yml` 追加：

```yaml
- id: hmr
  disabled: false
  config:
    root:
      - "."
      - "/abs/path/to/dsh-industry-knowledge/src"
```

- 生效后改 `src/**` 保存即重新导入 `dsh-ik-host`（共用该模块的 preset entry 一起换），**不重启进程、不刷新页面**。2026-12-01 实测：临时改 `ik_iso_status` 返回的 `mode`，下一次工具调用即见新值；还原文件后又变回原值。
- 不在 watch 范围：bundle 自己的 `cordis.patch.yml` —— 它不是模块。改它需要触发一次 recomposition（改一行 profile patch，或在 Plugins 页 toggle 一次）或重启进程。
- `~/.dsh/remote-web-3080.log` 不打印 hmr 日志；验证看行为，或查 `/proc/<pid>/fdinfo` 里是否有目标目录的 inotify watch。
- `root` 是路径数组：新增其它 `link:` 包、或把代码挪到 `lib/` 时，要把对应目录追加进去。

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
| `experiments/` | 实验与探针 | [`exp1/`](experiments/exp1/README.md)、[`exp2/`](experiments/exp2/README.md)（含[首个真实样本 run-001](experiments/exp2/run-001/README.md)）、[`exp3/`](experiments/exp3/evaluation-spec.md)、[`exp4/`](experiments/exp4/transfer-spec.md)、`dsh-probe*` |
| `tools/` | 验收与红队脚本 | `verify-spec.mjs`、`p2a1-probes.mjs`、`p2a1-guard-probes.mjs`、`freeze-spec.mjs` |

---

## 核心设计原则

1. **发布是唯一入口**：Agent 无写库权限；所有状态迁移与发布事务由 `src/core/` 执行，只认 DB 内完整绑定的门禁与审核事实。
2. **高风险 fail-closed**：`normative` / `prescriptive` / `causal` / 内部来源 / 范围扩张在真人审核通道验证前一律停在 `pending_review`。
3. **历史可重建**：`stateAt(releaseId)` 仅折叠不可变 release 链，检索与复用判定不读活表可变状态。
4. **未知不按零算**：Token、成本、网络隔离与抓取失败率均诚实披露，不以假数据或模型常识补缺。
