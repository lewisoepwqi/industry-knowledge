# compatibility.md — 本地 DSH 兼容性与插件扩展能力核查（P0）

状态：P0 实测报告（2026-11-30）。核查对象：本机真实安装的 DeepSeek Harness，非 GitHub master。
结论用途：为 `spec/v1/` 的可执行规格与 `plan.md` 提供「哪条设计假设已被真实环境证实 / 哪条必须改造 / 哪条仍未验证」的依据。

> 阅读约定：**已实测**＝本次运行过命令并留证；**源码核实**＝读取本机安装内该版本源码/文档并留证；**未验证**＝尚无可复现证据，不得在后续验收中当作已通过。

---

## 1. 结论摘要

| # | 结论 | 证据等级 |
|---|---|---|
| C1 | 运行时为 npm 全局安装的 `@deepseek-ai/dsh@0.2.2-rc.5`（非源码 checkout、非 Desktop/ASAR），Node `v24.19.0`。规格 11/08 中引用的 GitHub master 链接**不能**作为接口依据，本报告全部以本机安装为准。 | 已实测 |
| C2 | 插件模型是 **Cordis bundle + profile 分层 patch**：插件包在 `package.json.dsh.bundle.patch` 声明 patch 文件，经独立 profile 叠加。宿主核心不可修改，注册随插件卸载自动回滚。规格 08 的工程假设**成立**。 | 已实测 |
| C3 | 可在**独立 profile** 中安装、激活、卸载本地插件包，且不触碰正在运行的 `web` profile（已用哈希比对证明）。规格 08「使用独立 Profile」**成立**。 | 已实测 |
| C4 | 角色工具白名单可落实为「**每个角色一个 agent preset**，preset 只挂载该角色允许的工具插件」，配合 `ctx.tools.restrict()` 与 `tools/pre-execute` 守卫。规格 05 §1「不能只靠提示词」**可满足**。 | 源码核实 |
| C5 | 子 Agent 具备：独立新会话（`inheritsParentContext = false`）、可选独立 preset、`outputSchema` 结构化输出、`AbortSignal` 取消、`delivery: 'caller'` 直接取回结果、可续话。**但运行时未实测**（见 B1）。 | 源码核实 + 部分未验证 |
| C6 | `ctx.workflowEngine` 存在，但其语义是「模型撰写脚本编排子 Agent」，`stopReason` 是封闭三值联合，且**不持久化运行状态**。因此它**不能**充当 ED06 发布状态的权威执行器；05 §9 的「若宿主原生工作流支持所需语义可用」应判定为**不采纳**，改用自有状态机。 | 源码核实 |
| C7 | SQLite 可用且无需原生依赖：Node 24 内置 `node:sqlite`（`DatabaseSync`）已实测建表/插入/查询；宿主自身 `dsh-session-query-sqlite` 亦以 `node:sqlite` 实现。**但** `ctx.storageDomain` 是 KV 域（本 profile 挂的是 `storage-json`，无 `storage-sqlite`），不支持任意 SQL/跨表事务。ED05 应改为「插件自持 SQLite 文件」，而不是走 `ctx.storageDomain`。 | 已实测 + 源码核实 |
| C8 | 检索/抓取可复用宿主 `ctx.web`（`registerSearchProvider`/`search`/`fetch`），本 profile 已挂 `web-search-deepseek` 与 `web-fetch-http`。规格 05 §9 的 `SearchProvider`/`FetchProvider` 抽象**可由宿主实现替换**。 | 已实测（config dump）+ 源码核实 |
| C9 | 人工审核门禁有两条真实可信通道：`ctx.userQuestions.ask()`（等待真人作答，结果入会话日志）与 `ctx.commands`（人类命令，不产生模型回合）；`ctx.approval` 为 fail-closed 的一次性许可。模型无法自造人工决定。规格 05 §4 HumanReview 的身份要求**可满足**。 | 源码核实 |
| C10 | 独立 profile **不继承** `web` profile 的模型凭证：`ik-headless` 启动即报 `MISSING_CREDENTIAL: llm-deepseek`。这是 P3 的前置阻塞项，需先把 `DEEPSEEK_API_KEY` 写入目标 profile 的凭证服务。 | 已实测 |

**Blocker 汇总**：B1（无凭证导致子 Agent 运行时未验证）；B2（`ctx.storageDomain` 不满足 ED05 的事务需求，须改自持 SQLite —— 设计层可解，需确认）；B3（宿主 profile 隔离不完全：`~/.dsh/cordis.patch.yml` 会同层叠加到所有 profile）。

---

## 2. 环境与版本证据

```
$ dsh --version
0.2.2-rc.5

$ printf '%s\n' "$DSH_PROFILE" "$DSH_INSTALL_DIR" "$DSH_NODE_EXECUTABLE" "$DSH_PROFILE_DIR"
web
/home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh
/home/lewis/.nvm/versions/node/v24.19.0/bin/node
/home/lewis/.dsh/profiles/web

$ which dsh ; readlink -f $(which dsh)
/home/lewis/.nvm/versions/node/v24.19.0/bin/dsh
/home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/lib/bin.js
```

安装形态判定（依据 `references/locate-docs.md`）：`<install>/package.json` 的 `name` 为 `@deepseek-ai/dsh`、`version` 为 `0.2.2-rc.5`、`bin.dsh` 为 `lib/bin.js`、`engines.node` 为 `>=24.9.0`，且存在随包 `docs/`；**不存在** `pnpm-workspace.yaml`/`@deepseek-ai/dsh-root` 等源码 checkout 标记，也**不在** `app.asar` 内。故判定为 **npm 全局安装（非源码、非 Desktop）**。

依赖版本锚点：`@deepseek-ai/cordis@~4.1.0`、`@deepseek-ai/schemastery@~3.19.0`，其余 `@deepseek-ai/dsh-*` 与 CLI 同版本 `0.2.2-rc.5`。安装内共 337 个 `@deepseek-ai/*` 包。

**锁版本建议**：以 `@deepseek-ai/dsh@0.2.2-rc.5` + Node `24.19.0` 作为 POC 锁定组合，写入 `package.json` 的 `engines`/`peerDependencies` 与 `plan.md` 的验收环境。注意这是 **rc** 版本，升级策略见 §8。

---

## 3. 插件加载、注册与卸载机制（已实测）

### 3.1 分层模型

`docs/architecture.md:11` —「There is no privileged core to patch: you extend dsh by mounting a plugin beside the others, and registrations are effects that unwind when their plugin unloads.」

组合顺序（`docs/architecture.md`）：profile 的 ordered bundles → profile 的 `cordis.patch.yml` → home patch `~/.dsh/cordis.patch.yml` → `--patch` overlays。

**B3 实测含义**：新建独立 profile 后 dump 出的树仍然包含 home patch 的两行 `mcp-context7`/`mcp-kos-dev-db`。即 profile 隔离是「插件与依赖隔离」，**不是**「配置完全隔离」。POC 的机器上若 home patch 挂了会写外部系统的 MCP，需在 `plan.md` 里登记为环境约束。

### 3.2 bundle 最小形态（`references/host-plugin.md`）

```json
{ "type": "module",
  "exports": { ".": "./index.js" },
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } } }
```
```yaml
- insert:
    - id: ik-probe
      name: '@local/dsh-ik-probe'
      config: { label: probe }
```
Host 插件导出形态二选一：`export function apply(ctx, config)`（可带 `inject`、`Config`）或默认导出 service class；所有注册必须在 `apply` 内用 `ctx.effect`/`ctx.on` 建立并返回清理函数。

### 3.3 实测记录（可复现）

实验产物在 `experiments/min-plugin/`（零依赖、零 import 的最小插件，注册一个 raw JSON-Schema 工具并在 apply 时向 stderr 打印激活标记）。

**(a) 模块级形状自检**（Node 直接 import + 假 ctx 调用 apply）：
```
{ "name":"ik-probe", "inject":["tools"], "registered":1, "tool":"ik_probe_echo",
  "hasParams":true, "hasOutputSchema":true, "hasRender":true, "effects":1 }
execute -> {"echo":"hello","label":"probe"}
```

**(b) 独立 profile 创建与组合**：
```
$ dsh --profile ik-poc --from-default-profile web --dump-config
$ dsh plugin --profile ik-poc add /home/lewis/coding/dsh-industry-knowledge/experiments/min-plugin
dependencies:
+ @local/dsh-ik-probe link:../../../coding/dsh-industry-knowledge/experiments/min-plugin
$ dsh --profile ik-poc --dump-config | grep -A4 ik-probe
# == @local/dsh-ik-probe
- id: ik-probe
  name: '@local/dsh-ik-probe'
  config:
    label: probe
```
`ik-poc/package.json` 的 `dsh.profile.bundles` 变为 `["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","@local/dsh-ik-probe"]`；`node_modules/@local/dsh-ik-probe` 是 `link:` 符号链接（本地目录安装＝软链，改动无需重装、但**升级 JS 需重启**）。

**(c) 真实激活**（另建 `ik-headless` profile，避免起第二个 Web 服务）：
```
$ dsh --profile ik-headless "只回复 OK 两个字母，不要调用任何工具。"
[ik-probe] activated; label=probe
dsh: MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official";
     store DEEPSEEK_API_KEY through the credentials service (the web Models page writes it),
     or export DEEPSEEK_API_KEY in the launching environment
```
即：插件 **apply 确实执行**（配置项正确传入），随后才因缺凭证停在模型调用。工具注册异常会在此前抛错中断启动，未出现。

**(d) 卸载与清理**：
```
$ dsh plugin --profile ik-headless remove @local/dsh-ik-probe
$ dsh --profile ik-headless --dump-config | grep -c ik-probe
0
```
`dsh.profile.bundles` 回到 `[".../dsh-base",".../dsh-headless"]`。

**(e) 未污染运行中的 GUI**：实验前后对 `~/.dsh/profiles/web/{cordis.yml,cordis.patch.yml,package.json}` 做 sha256 比对，全部 `OK`。

**(f) 重复安装**：第二次 `add` 返回 `Lockfile is up to date`（pnpm 幂等），未产生重复依赖行。

> 遗留物：本机新增两个 profile 目录 `~/.dsh/profiles/ik-poc`、`~/.dsh/profiles/ik-headless`（均在 workspace 之外）。`ik-poc` 保留探测插件以便继续实验；`ik-headless` 已卸载。可用 `rm -rf` 清理，不影响 `web`。此说明记录于此以便审阅。

### 3.4 加载/卸载的边界条件

- 插件 JS 模块的替换**需要重启**才加载新模块代；配置变更（config-only）可走 HMR（`dsh-base` 启用 `dsh-hmr`）。
- 注册是 effect：卸载/禁用时工具、监听器、服务随之撤销（已由 (d) 的 row 移除验证组合层；运行时撤销由 effect 语义保证，属源码核实）。
- 装包能力：`dsh plugin --profile <p> add <pkg>`（转发 pnpm）已实测；文档推荐 `plugin_manager install_bundle`，但它作用于**当前 profile**（本会话为 `web`），故本次刻意改用 CLI 的 per-profile 入口以免改动 GUI profile。

---

## 4. 能力矩阵：规格需求 → 真实机制 → 证据

| 规格需求（来源） | DSH 真实机制 | 证据等级 | 结论 / 残余风险 |
|---|---|---|---|
| 工具注册、Schema 进 prompt（05 §8） | `ctx.tools.register(defineTool{...})` 或直接 raw JSON-Schema `ToolDefinition`；schema 自动进入 prompt 装配 | 已实测（raw JSON-Schema 注册成功）+ 源码核实 | 可用。`defineTool` 需从安装内包 import；raw JSON-Schema 无依赖，适合作为跨版本稳定面 |
| 工具参数/返回值严格校验 | `defineTool` 校验 args；`output.schema` 对 canonical value 校验并冻结 | 源码核实（`cookbook/adding-a-tool.md`） | 可用。**输出必须是单一 canonical JSON 值**，不能靠自然语言回传 ID —— 与规格「禁止仅以对话总结传递关键证据」一致 |
| 工具执行身份不可伪造 | `exec.token`、`callId`、`name`、`arguments`、`agent`、`signal` 在 dispatch 期间不可变；只有 around-dispatch 包装可替换 `signal` | 源码核实 | 可用。但 `exec.agent` 是宿主 Agent 对象，**不含业务角色**；角色必须由「哪个 preset / 哪个工具」决定，不能读模型传入的 `role` 参数（与规格 05 §8 一致） |
| 取消/abort | `exec.signal` 必填且不可移除；子 Agent `signal` 为规范取消通道 | 源码核实 | 可用。工具内必须把 `AbortError` 原样传播 |
| 结构化输出（01/05/07 要求 JSON 契约） | 子 Agent `outputSchema`（object-rooted JSON Schema 子集），结果在 `SubagentResult.structured` | 源码核实（`dsh-subagent/src/types.ts:276`） | 设计可用；**运行时未实测（B1）**。schema 受 `assertObjectJsonSchema` 子集限制，需在 P1 用实际 schema 试校验 |
| 子 Agent 独立上下文 | `subagent-spawn-in-process`：`inheritsParentContext = false`，每个 child 独立 Session | 源码核实（`.../spawn-in-process/src/index.ts:46`） | 可用。满足 DSH03「Verifier 不携带 Compiler 自评」 |
| 按角色限定工具 | 子 Agent 可指定 `agentPreset`；preset 的 `plugins` 决定该角色能挂哪些工具插件；另可 `ctx.tools.restrict()` / `tools/pre-execute` guard | 源码核实（`capabilities.agentPreset = true`；`components.md`/`compositions.md`） | **推荐落地方案**：`ik-researcher`/`ik-compiler`/`ik-verifier` 三个 preset，各自只挂必要工具 |
| 长时间研究不被工具超时掐断 | `ctx.jobs.start({kind,label,owner,run})` 后台作业 + `job_*` 工具 | 源码核实 | 可用。需区分：后台作业存活不依赖 `exec.signal`，取消要经 job 生命周期 |
| 事件与审计 | 持久 `session/event`；实时 `agent/*`；`tools/*` 瀑布；`approval/asked`/`approval/decided` | 源码核实 | 可用。**业务级**审计（stage/budget/patch）仍须自带 append-only 事件表——宿主只保证会话层 |
| 状态持久化与恢复 | 宿主持久化 Session 日志；插件私有状态**必须自持** | 源码核实 | 关键约束：`Run` 状态机状态、预算账本、patch/release 一律落插件自有 SQLite，**不得**依赖会话历史（与 05 §1 一致） |
| 人类审核门禁 | `ctx.userQuestions.ask()`（等真人答，含 `intent` 呈现）；`ctx.commands`（人类命令，无模型回合）；`ctx.approval`（fail-closed 一次性许可） | 源码核实 | 可用，且满足「身份不由模型生成」。POC 建议：`knowledge_review` 工具内部 `await ctx.userQuestions.ask(...)`，答案作为人工决定落库 |
| 检索 / 抓取 | `ctx.web.search()` / `.fetch()`；`registerSearchProvider` / `registerFetchProvider` | 已实测（profile 挂载 `web-search-deepseek`、`web-fetch-http`，`ctx.web` 服务在列）+ 源码核实 | 可用。插件应把 `ctx.web` 包成自己的 `SearchProvider`/`FetchProvider` 端口，便于替换与录制回放 |
| 权限与沙箱 | `sandbox-policy`（默认 `workspace-write`，`workspaceRoot=process.cwd()`）、preset 三档（`read-only`/`workspace-write`/`danger-full-access`）、bash 走 `bash-sandbox` | 已实测（config dump）+ 源码核实 | 可用。**注意**：`danger-full-access` 时 approval policy 为 `never`，即「全权」等于「不问」——POC 验收必须在 `workspace-write` 下跑权限类测试 |
| 业务存储 | `ctx.storageDomain`＝KV 域（`loadAll/putRecord/deleteRecords/setGlobal`），本 profile 后端为 `json`；无 `storage-sqlite` 行 | 已实测（config dump）+ 源码核实 | **不满足** ED05 的 SQL/事务/外键/唯一索引需求 → 见表 B2 |
| 结构化持久化（SQLite） | Node 24 `node:sqlite`（`DatabaseSync`）| 已实测（建表/插入/查询成功） | 可用且零原生依赖；宿主自身即用此法（`dsh-session-query-sqlite/src/schema.ts:52`） |
| 编排引擎（可选） | `ctx.workflowEngine`（`dsh-workflow-ptc`，provider=spawn）；模型写脚本；`stopReason` 封闭三值；运行不持久化 | 源码核实（`workflow.md:65`） | **不作为权威**（见 C6）。最多作为「Unit 内并行研究」的加速器 |
| Agent Teams / 共享任务 | `ctx.agentTeams`（任务板）与 `subagents` 命名树 | 源码核实（Inspect 服务目录） | 与 ED03 无冲突；POC 不依赖 |

---

## 5. 与规格 08 中「待核查候选名称」的逐项对照

规格 08 §2 列出的候选扩展点，按本机 0.2.2-rc.5 核实结果：

| 规格中的候选 | 本机真实情况 | 处理建议 |
|---|---|---|
| `ctx.tools.register()` | **存在**（`ctx.tools: register/restrict/get/executable/resolve/schemas/setExecutor/execute/guard`） | 采纳 |
| `ctx.subagents` | **存在**，且是「命名 provider 注册表 + startActivation」；`spawn`/`fork` 两个 provider 已挂 | 采纳；用 `spawn`（不继承上下文） |
| `ctx.workflowEngine` | **存在**，但语义是模型脚本编排、运行不持久 | 不采纳为权威；仅可选加速 |
| `ctx.systemPrompt` | **存在**（`section/context/tools/variable/assemble`） | 采纳（角色提示词用 section 注入） |
| `tools/result`、`session/event`、`defineTool` | **存在**（`tools/result` 观察纯结果；`defineTool` 在 `@deepseek-ai/dsh-tools`） | 采纳 |
| Profile / Bundle | **存在且已实测**（`dsh.profile`/`dsh.bundle`、layers、patch） | 采纳 |
| Cron / 定时 | **存在**为 `ctx.schedule` 服务 + `@deepseek-ai/dsh-schedule`（另有 `schedule_*` 工具） | POC 不用；缺口驱动队列首期人工批准（与 04 §9 一致） |
| `dsh-external-workflow`（cordis.run 外部插件） | 本机**未安装**，也无证据表明需要 | 不引入（避免未锁定的第三方依赖） |

---

## 6. 规格假设与真实环境的三处硬冲突

### B2（设计层，需确认）：ED05「SQLite 单一正式事实源」不能用 `ctx.storageDomain` 实现

- 事实：`ctx.storageDomain` 是 KV 域（`DomainSpec` + zod 记录 + `putRecord/deleteRecords`），后端在本 profile 为 `json`；`storage-sqlite` 后端包未安装（`node_modules` 中不存在）。KV 契约明确「一个 unit 不序列化并发写；per-record 批量可能部分应用」。
- 影响：05 §6 要求「读取 current release → 比较 base → 校验 → 追加 → 更新指针 → 提交，失败全部回滚」的**单事务**语义，KV 域无法提供跨表事务与唯一索引。
- 建议（不改已确认决策，只改实现路径）：**插件自持一个 SQLite 文件**（`node:sqlite`，`PRAGMA journal_mode=WAL`、`foreign_keys=ON`、`BEGIN IMMEDIATE` 做发布事务），路径放在 workspace 的 `library/knowledge.sqlite`；宿主 storage 仅用于非权威缓存。
- 需用户决策：否（属实现层）。将作为 ADR-0004 记录。

### C6（设计层，需确认）：宿主 workflow 不能作权威执行器

- 事实：workflow 的脚本由模型生成并在 PTC 运行时执行；`stopReason` 只有 `completed|cancelled|error`；无运行状态持久化、无门禁语义。
- 影响：若把 DAG 编排交给它，状态机、预算原子预留、部分发布闭包都将失去可验证性（违反 ED06 与 05 §2「状态不由 Agent 自报覆盖」）。
- 建议：**自有状态机 + 受控子 Agent 调用**（08 §1 的推荐项），workflow 仅在「单个 Unit 内部并行检索」时可选使用。
- 需用户决策：否（属实现层，但与 05 §9 的措辞冲突，故显式记录）。

### B1（环境阻塞）：新 profile 无模型凭证，子 Agent 运行时未验证

- 事实：`ik-headless` 启动报 `MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"`；凭证由 profile 的 credentials 服务持有（Web 的 Models 页写入），`web` 之外不继承。
- 影响：DSH02/DSH03（子 Agent 越权、上下文隔离）与 `outputSchema` 运行时行为**尚无实测证据**，不得在验收矩阵中标为已通过。
- 解除条件（30 分钟可完成）：在 `ik-poc`/`ik-headless` 写入 `DEEPSEEK_API_KEY`（Models 页或 `export DEEPSEEK_API_KEY=…` 后启动），随后跑 `plan.md` 中的 **P0-2 探针**：一个工具 → `startActivation({provider:'spawn', agentPreset:'ik-verifier', outputSchema, delivery:'caller'})` → 断言 `structured` 匹配 schema、断言子会话看不到父会话内容、断言 abort 后 `dispose()` 清理。

---

## 7. 未验证项清单（必须原样带入验收矩阵，不得视为通过）

| ID | 未验证内容 | 解除方式 |
|---|---|---|
| U1 | 子 Agent 以指定 preset 启动并返回 `structured` 输出 | P0-2 探针（需凭证） |
| U2 | 子 Agent 工具白名单**真正**生效（越权调用被拒） | P0-2 探针 + 负例（verifier preset 里不挂 `fs` 写工具，尝试调用应得 UNAUTHORIZED/工具不存在） |
| U3 | 工具执行中途 `AbortSignal` 取消的可观测语义（错误码 `TOOL_ABORTED`） | P0-2 探针 |
| U4 | 子 Agent 崩溃后 `resume`/续话的可用性 | P0-2 探针（`subagents.resume`） |
| U5 | `ctx.web.search/fetch` 在本机真实凭据下的可用性与配额 | P3 前置：确认 `DEEPSEEK_API_KEY` 已配；先跑一次真实检索 |
| U6 | Web GUI 是否展示插件工具卡片、`knowledge_review` 的人工作答 UI 是否可用 | P3；当前 GUI 不加载 `ik-poc` |
| U7 | 中文 SQLite FTS5 分词/trigram 效果 | P2 技术验证（08 §3 已列为必须实测） |

---

## 8. 锁版本与升级策略

1. **锁定组合**：`@deepseek-ai/dsh@0.2.2-rc.5` + Node `24.19.0` + Cordis `~4.1.0`。所有 POC 证据须记录该三元组。
2. **升级纪律**：rc 版本 API 仍可能变动。升级前必须重跑 §3.3 的 (a)–(f) 全部步骤与 `plan.md` 的 P0-1 脚本；仅在 `compatibility.md` 追加「升级复验」小节后才更新锁定值。
3. **禁止依赖**：不依赖未随包发布的内部路径（`docs/` 引用仅作证据，不作运行期依赖）；不用 `ctx.storageDomain` 承载权威数据；不假设 master 文档中的签名。
4. **插件侧稳定面**：对外只依赖 `ctx.tools.register`、`ctx.subagents`、`ctx.web`、`ctx.userQuestions`、`ctx.effect`、`ctx.on` 六个入口；其余能力一律经自有端口封装，便于升级时单点适配。

---

## 9. 独立审查 B（工作流/发布）对本报告的校正与追加

审查 B 以本地 `0.2.2-rc.5` 文档逐条核对后，修正/追加了以下事实。**下列各条已由我在本机复核并确认**，是本报告的正式结论（覆盖 §4 矩阵中相应行的强度）：

| # | 校正结论 | 复核证据 | 对设计的影响 |
|---|---|---|---|
| K1 | 宿主**没有** `allowedTools` 参数；`persona`/`toolFilter` 已在 0.2.1-alpha.1 被移除，子 Agent 只能通过 `agentPreset` 选择组合。**fork 继承父 preset，无法独立限工具。** | `docs/upgrade-guide/v0.2.1-alpha.1/subagent-preset-composition/guide.md:12` | 必须用 **spawn + per-role preset**，禁止用 fork 做角色隔离（DSH02/DSH03 依赖此点）。05 §9 的 `execute(role, request, allowedTools, …)` 签名应改为 `execute(role, request, presetId, budget, signal)` |
| K2 | `ToolRestriction` 只约束**继承来的**工具；scope 自己的注册豁免。allow-list 与 deny-only 语义不同。 | `docs/subsystems/tools.md:165,172` | 角色 preset 内应「只挂该角色工具」+ 必要时 allow-list 双保险；不能指望只加一条 deny 规则就封住 |
| K3 | `SandboxMode` **只治理文件系统**；网络与进程可见性不在其词汇表内。 | `docs/subsystems/sandbox.md:11`「Network and process visibility are outside this vocabulary」 | **新增 B5**：出站网络必须由 Search/Fetch Provider 层自建 allow-list/大小上限/禁止凭证转发；不能宣称「沙箱已隔离网络」 |
| K4 | 子 Agent 请求 `outputSchema` **不保证**返回 `structured`；schema 仅 object 根；冷恢复不继承 schema。 | `docs/subsystems/subagent.md:272-279,578`；`140` | 三段降级：structured → 文本 + 本体侧确定性抽取 + schema 校验 → 一次修复 → 失败保留 checkpoint；schema 由 Core 每次重新下发 |
| K5 | 委派模式下 Core **看不到**子 Agent 内部的逐次模型调用；`TokenMeasurement` 是上下文压力快照而非计费。 | `docs/subsystems/token-meter.md:3`；`llm-streaming.md:722`（usage 仅当 adapter 发 usage chunk） | **新增 B4（blocker）**：04:34「预算不得由模型估算代替运行计数」在委派架构下不可满足 → 见 §10 决策 D-1 |
| K6 | `ctx.approval.request` 需要请求会话处于 open turn；outcome 闭合且 `unavailable` fail-closed；审计成对。 | `docs/subsystems/approval.md:33,86` | 人工审核通道可行，但「暂停后恢复再审」需在 open turn 内发起；POC 建议 `knowledge_review` 工具内 `await ctx.userQuestions.ask(...)`（同一真人通道，结果入会话日志） |
| K7 | 宿主 workflow 取消时立即中止托管进程，且**无总时长 deadline**。 | `docs/subsystems/workflow.md:95` | run deadline 必须由 Core 自持定时器，不能依赖宿主 |

### C11（新增结论）受影响的验收项

上述 K1/K3/K5 使 `07` 的 DSH02、DSH03 与 04 §2 的预算 MUST 在「按原文字面实现」时不可通过。它们不是宿主缺陷，而是规格把宿主能力设想过强；修正在 `spec/v1/contracts/` 与 `plan.md` 中落地，**不改变 D01–D08**。

---

## 10. P0 结束时的阻塞项最终清单

| ID | 类型 | 内容 | 解除条件 | 是否需用户决策 |
|---|---|---|---|---|
| B1 | 环境 | 新 profile 无模型凭证，子 Agent 运行时未验证（U1–U4） | 向 POC profile 写入 `DEEPSEEK_API_KEY` 后跑 P0-2 探针 | 否 |
| B2 | 实现路径 | `ctx.storageDomain` 不满足 ED05 的事务/索引需求 | 插件自持 `node:sqlite`（ADR-0004） | 否（建议确认） |
| B3 | 环境 | profile 隔离不含 home patch（`~/.dsh/cordis.patch.yml` 同层叠加） | 记录为环境约束；POC 机器审计 home patch | 否 |
| B4 | 设计 | 委派模式下无法按调用计数模型用量，`max_model_calls` 失去硬约束 | 三选一决策 D-1（见 `adr/0006-budget-metering.md`） | **是** |
| B5 | 设计 | 网络出站不在宿主沙箱治理范围 | Provider 层自建 allow-list；无该能力则 P3 只跑 fixture provider | **是**（是否接受自建） |

---

## 11. 复现命令清单

```bash
dsh --version
printf '%s\n' "$DSH_PROFILE" "$DSH_INSTALL_DIR" "$DSH_NODE_EXECUTABLE" "$DSH_PROFILE_DIR"

# 组合树与 profile 隔离
dsh --profile web --dump-config | grep -E "id: (tools|subagent|workflow|storage|sandbox|approval|web)$"
dsh --profile ik-poc --dump-config | grep -A4 "ik-probe"

# Node 内建 SQLite
node -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(':memory:');db.exec('create table t(a)');console.log('ok')"

# 插件探测（workspace 内）
node --input-type=module -e "import('./experiments/min-plugin/index.js').then(m=>{const r=[];m.apply({tools:{register:d=>{r.push(d);return()=>{}}}},{label:'probe'});console.log(r[0].name)})"
```
---

## 12. P0.2 真实 Runtime 探针结果（2026-11-30 实测）

环境：隔离 profile `ik-headless`（base+headless，**未改动 `web`**），Node `v24.19.0`，`@deepseek-ai/dsh@0.2.2-rc.5`。
探针插件：`experiments/dsh-probe/`（host 工具 `ik_probe_child` + 两个角色 preset：`ik-verifier` 只挂 `ik_read_asset`、`ik-compiler` 只挂 `ik_write_asset`）。

### 12.0 凭证配置（需用户完成，本次通过环境变量注入，未写入仓库/日志）

该 profile 读不到 GUI 的凭证库，首次运行报 `MISSING_CREDENTIAL`。两种可用方式：

```bash
# 方式 A（临时、推荐用于探针）：在启动命令的环境里提供
export DEEPSEEK_API_KEY='<你的 key>'      # 或从既有凭证库读取后注入，切勿 echo/写入文件
dsh --profile ik-headless "<prompt>"

# 方式 B（持久）：用该 profile 的 Models 页写入凭证服务
dsh web --profile ik-poc                   # 在 GUI 的 Models 页填写 key 后关闭
```

> 本次探针用方式 A；key 只在子进程环境变量中存在，未出现在任何输出、日志或仓库文件中。

### 12.1 结果矩阵

| 探针 | 方法 | 结果 | 证据（`/tmp/ik-probe-results.jsonl`） |
|---|---|---|---|
| **A** spawn + per-role preset | `startActivation({provider:'spawn', agentPreset:'ik-verifier', delivery:'caller', signal})` | ✅ **成立**：子 Agent 以指定 preset 启动并返回 `OK-A` | `event=result probe_id=A ok=true ms=667` |
| **B** 另一 preset | 同上，`agentPreset:'ik-compiler'` | ✅ **成立**：返回 `OK-B` | `probe_id=B ok=true ms=1039` |
| **C** 工具权限负例 | verifier 子 Agent 被要求调用 `ik_write_asset` | ✅ **拒绝**：回 `TOOL_ABSENT` | `probe_id=C output="TOOL_ABSENT"` |
| **F** 工具权限正例（对照） | compiler 子 Agent 调用 `ik_write_asset` | ✅ **可用**：返回 `WRITE_OK` | `probe_id=F output="…WRITE_OK…"` |
| **D/E** 结构化输出 | `outputSchema` = object 根 + `required:["ok","tools"]` | ✅ **成立**：`structured={"ok":true,"tools":[…]}` | `probe_id=E structured={"ok":true,"tools":[…]}` |
| **D/E** 上下文隔离（冷会话） | 子 Agent 列表可见工具并回答 | ✅ 子会话为**全新会话**（`inheritsParentContext=false`），不认识父会话任务 | E 的 `tools` 列表与父会话任务无关；另见 12.2 的意外发现 |
| **G** abort / 迟到结果 | `abort_after_ms=50`，子任务需长输出 | ⚠️ **部分**：`aborted=true`，但子 Agent 仍完成并返回 15.5s 的结果 → **abort 不保证终止已发布的运行** | `probe_id=G ok=true aborted=true ms=15528` |
| **H** 网络隔离 | — | ⛔ **未验证**（无受控 provider 实现） | — |
| **I** 真人审核通道 | — | ⛔ **未验证**（headless 无 UI answerer） | — |

### 12.2 关键发现（影响设计）

1. **角色 preset 不会移除宿主级工具**：E 的 `tools` 列表同时包含 host 级 `bash`、`edit`、`ik_probe_child`、`job_*` 与 preset 自带的 `ik_read_asset`。也就是说：
   - 「preset 只挂该角色工具」**不足以**限制角色能力；
   - 必须叠加 `ctx.tools.restrict({allow:[…]})`（`docs/subsystems/tools.md:165`）**或**保证这些工具只存在于角色 preset 内、宿主层不注册；
   - 否则 Verifier 仍可 `bash`/`edit`，DSH02/DSH03 不可能通过。
   → **ADR-0003 需修订**：角色隔离 = 「宿主层不注册业务写工具」+「preset 内注册」+「restrict 兜底」三层，缺一不可。
2. **`abort` 只保证「我们发出了取消」，不保证子 Agent 停止**（G）。长时间研究必须依赖：Core 侧 deadline + 每阶段检查点 + `dispose()` 清理，而不能假设 abort 会终止子循环。
3. **结构化输出可用**（E），但必须先验证 schema 合法性（object 根），且冷恢复不继承 schema（`subagent.md:140`）——恢复时必须由 Core 重新下发。
4. **子 Agent 可再次 spawn**（E 的工具列表含 `ik_probe_child`）→ 递归与成本放大风险，需在 preset 中移除该工具或限制 depth。

### 12.3 对 `compatibility.md` §7 未验证项的更新

| ID | 原状态 | 现状态 |
|---|---|---|
| U1 子 Agent 以 preset 启动并返回 structured | 未验证 | ✅ 已验证（A/B/E） |
| U2 工具白名单真正生效 | 未验证 | ⚠️ 部分：角色专属工具有效（C/F），但宿主工具泄漏（12.2.1） |
| U3 abort 的可观测语义 | 未验证 | ⚠️ 部分：信号生效但不停子 Agent（G） |
| U4 子 Agent 恢复/续话 | 未验证 | ⛔ 仍未验证 |
| U5 `ctx.web` 真实检索 | 未验证 | ⛔ 仍未验证 |
| U6 GUI 审核 UI | 未验证 | ⛔ 仍未验证 |
| U7 中文 FTS5 | 未验证 | ⛔ P2a 处理 |

### 12.4 复现命令

```bash
# 安装探针（仅 ik-headless）
dsh plugin --profile ik-headless add "$PWD/experiments/dsh-probe"
rm -f /tmp/ik-probe-results.jsonl
DEEPSEEK_API_KEY=... dsh --profile ik-headless "调用 ik_probe_child 完成探针 A/B/C/D/E/F/G …"
python3 -c 'import json;[print(json.loads(l)) for l in open("/tmp/ik-probe-results.jsonl")]'
# 清理
dsh plugin --profile ik-headless remove @local/dsh-ik-probe
```

**环境状态**：探针已从 `ik-headless` 卸载；`web` profile 全程未改动（sha256 比对通过）。

---

## 13. PR-01 角色隔离实测（2026-12-01，ik-headless）

结论：**部分关闭**。完整证据见 `experiments/iso-probe-report-2026-12-01.json` 与 `experiments/iso-probe-run-2026-12-01.jsonl`。

| 项 | 实测 |
|---|---|
| verifier 子会话可见工具 | `read_image, glob, grep, subagent, subagent_fork, workflow, ik_read_asset, ik_iso_status, ik_iso_attempt, ik_iso_spawn` |
| compiler 子会话可见工具 | 同上，但为 `ik_write_asset`（无 `ik_read_asset`） |
| 被 restrict 移除 | `bash, edit, write, read, web_search, web_fetch, job_output, job_kill, job_list`（9 项） |
| 越权调用 | verifier 调 `bash` → `visible=false`、`NOT_ATTEMPTED_INVISIBLE` |

### 13.1 三个必须记录的坑

1. **restrict 对未知名字是整体失败**：首轮把 `tool-subagent`/`job_run` 写进名单（本版本无此名），restrict 抛错且**一条限制都没生效**，表现为“完全泄漏”。修法是解析错误信息里的 `known global tools` 取交集重试。
2. **嵌套 spawn 工具无法被 restrict 移除**（第二轮实测）：把 `subagent`/`subagent_fork`/`workflow` 加入 deny 后，restrict 把它们当作“非全局”名字过滤掉（生效 deny 仅 10 项，不含这三者），角色子会话仍可见。按工具子系统文档，restrict 只掩蔽“继承的全局工具”，scope 自身注册豁免。→ **L2-ISO-3 不能靠 restrict 关闭**，必须在角色 preset 的 composition 层不挂委派插件；depth=1 只是兜底，不是权限保证。
3. **宿主能力型工具会泄漏，但可被 deny 拦住**：host 模式注册的 `ik_iso_spawn` 首轮出现在角色子会话；第二轮纳入 deny 后被成功移除（deny=10 含 `ik_iso_spawn`）。结论：宿主层注册的能力型工具必须显式纳入 deny，restrict 对它有效。

### 13.2 方法学修正

- 可见性必须以 `ctx.tools.get(name, agent)` 逐个探测；`ctx.tools.schemas()` 不反映 scope 级可见性。
- 子会话与宿主 `/tmp` 不共享，RUNBOOK 的“子会话读 /tmp 日志”取证方式不可用，需由宿主持久化。
- `web` profile 全程未改动（2506 个文件 sha256 前后比对一致）。

### 13.3 第三轮：guard 兜底（2026-12-01）

在角色 scope 注册 `ctx.tools.guard`（单调、只能减权）后：

| 动作 | 结果 |
|---|---|
| verifier 可见工具 | `read, read_image, glob, grep, subagent, subagent_fork, workflow, ik_read_asset, ik_iso_status, ik_iso_attempt` |
| verifier 调用 `bash` | `visible=false` → `NOT_ATTEMPTED_INVISIBLE` |
| verifier 调用 `subagent` | **被拒**：`role=verifier 不允许调用工具 "subagent"（PR-01 role isolation guard）`，并写入 `guard_denied` 事件 |

判定：L2-ISO-1/2/3 均达成；但 `subagent/subagent_fork/workflow` 的**可见性仍在**，隔离由 guard 承担。若探针/guard 未加载，即回到泄漏状态。因此准确表述是「调用层受限」，不是「工具集已移除」。

### 13.4 三个实现坑（写给后来者）

1. `restrict` 遇到未知工具名会**整体失败**（一条限制都不生效）→ 名单必须从注册表推导 + 交集重试。
2. `restrict` 只掩蔽「继承的全局工具」，管不了 `subagent/workflow` 这类非全局注册 → 需 `ctx.tools.guard` 兜底。
3. 改名/重构后残留引用会静默打断限制 → 判据必须自动化（`guard_denied` + `isolation_summary`）。
