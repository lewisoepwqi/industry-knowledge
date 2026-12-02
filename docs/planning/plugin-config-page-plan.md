# dsh-industry-knowledge 配置页方案

> 调研基线：DSH `0.2.2-rc.5`，当前仓库 `dsh-industry-knowledge`。
> 详细证据与参数盘点见 [`DSH 插件配置页最佳实践调研`](../research/dsh-plugin-settings-best-practices.md)。
> 目标：把“只有状态和 YAML 片段”的设置页，升级为符合 DSH 原生插件模式的配置页，同时不破坏知识运行的可审计性与可重放性。
>
> **实施修订（2026-12-03）**：高级配置摘要改走 Owner-only `industryConfig.describe()`，移除无法证明 owner-only 的自定义 HTTP 摘要端点；`/api/ik/status` 仅增加非敏感 `mode`。`mode` 在网页内只读，避免保存后配置 Remote/API 消失。活动 Run 锁同时检查内存在途操作与数据库非终态 Run。高级冲突重试按 dirty paths 做三方合并。Host Remote 使用 `TypertRemoteService` + `ctx.typert.register({face:'host'})`，不是仅注册 Client contribution。

## 1. 结论先行

推荐采用 **DSH 原生 Config + volatile 字段 + `configForms` + 插件行配置 Slot** 的组合：

1. 为插件导出正式的 `Config` Schema，补齐默认值、类型和范围；资源存在性、权限与跨字段关系由 Host 校验函数处理（安装版 Schemastery 3.19.0 没有 `.check()`）。
2. 首期只把**即时生效且不破坏 Run 回放**的字段声明为 `.volatile()`：`releaseId` 与 `knowledge_search` 默认条数。`dbPath`、`workspaceId` 需要连接/缓存切换、权限与在途请求管理，放到二期受控编辑器。
3. 设置页继续保留现有 `settings.section`，同时注册 `plugins.row.config`，让 Plugins 页的 `dsh-ik-host` 行出现原生 Configure 入口；两个入口共享纯表单逻辑，但各自挂载独立草稿。
4. 页面复用同一个表单模型：打开不写盘、Save 时一次原子 `mutate`、携带 revision、失败保留草稿、Reset 恢复继承值。
5. `mode`、`dbPath`、`workspaceId`、研究授权、工作流、来源白名单、视觉模型、Docling 路径等**部署/运行配置**首期只读展示，并提供“打开 profile 配置”。普通字段保存会重挂载插件，但不会自动冻结正在运行的 Run。
6. 若“所有参数都可在网页内联保存”是硬目标，二期必须增加“高级部署配置编辑器”：通过 `configEditor.edit()` 保存普通字段，同时实现活动 Run 锁定或 Run 配置快照、Host 管理权限、连接切换与失败回滚。

## 2. 现状与差距

### 2.1 当前已有

- 设置页已注册在 `settings.section`，显示数据源状态、计数、打开面板、旧版页面和配置片段：[`src/client/index.jsx`](../../src/client/index.jsx#L120-L131)、[`src/client/settings.jsx`](../../src/client/settings.jsx#L37-L124)。
- Host 入口从 `config` 读取 `mode`、`dbPath`、`workspaceId`、`releaseId` 和 `config.research`：[`src/plugin/index.mjs`](../../src/plugin/index.mjs#L46-L65)。
- `research` 下已有工作流、授权会话、Run、来源清单、视觉模型、Docling、编译范围和工厂管线开关：[`src/plugin/index.mjs`](../../src/plugin/index.mjs#L176-L241)。

### 2.2 主要差距

- **没有导出 `Config` Schema**：参数类型、默认值、枚举和范围未在 Loader 层校验。
- **没有 volatile 字段**：DSH 设置服务不会把任何参数投影成可编辑表单。
- **设置页只读**：当前“配置片段”卡片仅展示和复制 YAML，不保存：[`src/client/settings.jsx`](../../src/client/settings.jsx#L112-L121)。
- **没有插件行配置入口**：Plugins 页无法直接配置 `dsh-ik-host`。
- **运行参数散落**：检索默认值、搜索结果数、超时、重试等仍硬编码，例如 [`src/plugin/index.mjs`](../../src/plugin/index.mjs#L151-L153)、[`src/plugin/index.mjs`](../../src/plugin/index.mjs#L232-L235)、[`src/providers/agent-executor.mjs`](../../src/providers/agent-executor.mjs#L105-L125)。

## 3. DSH 官方模式与证据

| 结论 | 一手证据 |
|---|---|
| 配置页只投影 `.volatile()` 字段；普通字段不进入设置 Schema | [`@deepseek-ai/dsh-settings/README.md`](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/settings/settings/README.md) 与安装版 [`dsh-settings/src/schema.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/schema.ts#L32-L47) |
| 自定义页面从 Plugins 页所有者接收 `form.state` 与 `form.mutate(ops, expectedRevision)` | 官方 [Cookbook: live configuration forms](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-settings-card.md#L38-L42)，安装版 [`adding-a-settings-card.md`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/docs/cookbook/adding-a-settings-card.md#L38-L42) |
| 表单命名空间是 profile 条目 id；写入带 revision，路径操作保留未返回的 secret | 安装版 [`dsh-settings/src/index.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/index.ts#L298-L340)、[`dsh-settings/src/index.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/index.ts#L378-L423) |
| Shell 设置页是“少数字段 + 暂存草稿 + Save/Discard + Reset”的简版范例 | [`ui-settings-shell/src/client/index.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-shell/src/client/index.ts#L36-L52)、[`ShellCard.tsx`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-shell/src/client/ShellCard.tsx#L20-L54) |
| Web Search 设置页展示多命名空间、动态控件、只读/不可用、冲突保留草稿、secret 控件等完整状态 | [`ui-settings-web-search/README.md`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-web-search/README.md#L28-L46)、[`WebSearchCard.tsx`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-web-search/src/client/WebSearchCard.tsx#L56-L132) |
| 外部 bundle 的配置应注册到 `plugins.bundle.config` 或 `plugins.row.config`，不是官方 `plugins.item` | [`ui-plugin-manager/src/client/slot-contract.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/src/client/slot-contract.ts#L144-L167) |
| `plugins.row.config` 的 key 是 `<package name>#<row id>` | [`ui-plugin-manager/src/client/config-ledger.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/src/client/config-ledger.ts#L30-L38) |
| Forge 是插件行配置的真实例子 | [`experimental-client-ui-forge/src/client/mount.ts`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-experimental-client-ui-forge/src/client/mount.ts#L412-L416) |
| 插件 UI 应使用宿主 theme token、Slot 和 locale；外部插件不要导入 Harness Client 包作为运行时模块 | 安装版 [`dsh-doc/references/practices.md`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/practices.md#L31-L38) |
| 当前版本没有 shipped 的自动 Schema 页面生成器，必须提供自定义页面 | [`dsh-settings/README.md`](../../../../.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/README.md#L37-L40) |

## 4. 参数分层

### 4.1 首版即时可调（volatile）

| 字段 | 当前路径 | 默认值 | 控件 | 生效语义 |
|---|---|---:|---|---|
| 固定发布版本 | `releaseId` | `null`，跟随 `current_release` | 下拉选择，含“跟随当前发布” | 改变交互式工具与只读 UI 的默认视图；不改变 Run baseline |
| 检索默认条数 | `search.defaultLimit`（新增） | `20` | 数字输入，1–50 | 下一次 `knowledge_search` 未显式传 `limit` 时使用 |

这两类字段不会改变正在运行的研究快照：Factory planning 使用 Run 的 `base_release_id`，reference workflow 也使用冻结 baseline；`defaultLimit` 只影响未显式覆盖的调用。`industry_knowledge.action=search` 也应统一读取该默认值，避免两个搜索入口口径不一致。

### 4.2 页面展示、profile 维护（ordinary）

| 分组 | 字段 |
|---|---|
| 实例与数据源 | `mode`、`dbPath`、`workspaceId` |
| 研究授权 | `research.runId`、`research.sessionId`、`research.workspaceDir`、`research.sources` |
| 工作流 | `research.workflow`、`research.compileScope` |
| 外部能力 | `research.visualModel`、`research.doclingDir` |
| 取证政策 | `research.discovery.domains`、`research.discovery.rights`、`research.discovery.coverage`、`research.discovery.strategy` |
| 工厂管线 | `research.groundedNarratives`、`research.segmentedExtraction`、`research.skipLegacyFreeExtraction`、`research.useDocumentProfile`、`research.diagramRelations` |
| 运行预算 | DB 中 `research_specs.budget_json`，不属于插件 Config |
| 工具调用参数 | `knowledge_search.limit`、`industry_knowledge.action/spec` 等，属于每次调用，不做成插件全局配置 |

这些字段要么决定工具注册/服务注入，要么可能被同一 Run 的后续 action 重新读取。普通字段保存会触发 Loader 重挂载，但**不会自动冻结 Run**；Factory digest 只能发现部分参数变化，不能替代 Run 配置快照。首期只读展示可避免运行中途改配置导致回放漂移；二期编辑器必须增加“活动 Run 禁止修改”或“Run 启动时持久化配置快照”的机制。

### 4.3 二期可选（仍需谨慎）

- `dbPath`、`workspaceId`：二期受控编辑器通过 `configEditor.edit()` 保存；同时实现连接切换、在途请求排空、API 缓存隔离与 Host 管理权限。不要只加 `.volatile()`。
- `research.discovery.maxResults`、`research.timeouts.*`、`research.maxSchemaRepairRetries`：只有在本 Run 启动时把配置快照写入 Run 元数据后，才适合开放为 volatile；否则保持 ordinary。
- 高级部署编辑器：通过 `configEditor.edit()` 保存普通字段，显示“将重挂载插件”，并保留 YAML 注释与其他插件配置。此功能不是首版必需。

## 5. Host 改造

### 5.1 新增正式 Config Schema

在 [`src/plugin/index.mjs`](../../src/plugin/index.mjs) 导出 `Config`，并新增 `@deepseek-ai/schemastery` 依赖（与 DSH 对齐为 `~3.19.0`）。结构建议：

```js
import z from '@deepseek-ai/schemastery'

export const Config = z.object({
  mode: z.union(['host', 'consulting', 'verifier', 'compiler', 'researcher']).default('host'),
  dbPath: z.union([z.string(), z.const(null)]).default(null),
  workspaceId: z.string().default('workspace:default'),
  releaseId: z.union([z.string(), z.const(null)]).default(null).volatile(),

  search: z.object({
    defaultLimit: z.number().step(1).min(1).max(50).default(20).volatile(),
  }).default({}),

  research: z.object({
    workflow: z.union(['reference', 'factory']),
    runId: z.string(),
    sessionId: z.string(),
    workspaceDir: z.string(),
    sources: z.array(z.dict(z.any())),
    visualModel: z.object({
      provider: z.string(),
      model: z.string(),
    }).default(null),
    doclingDir: z.string(),
    compileScope: z.dict(z.any()).default(null),
    groundedNarratives: z.boolean().default(false),
    segmentedExtraction: z.boolean().default(false),
    skipLegacyFreeExtraction: z.boolean().default(false),
    useDocumentProfile: z.boolean().default(false),
    diagramRelations: z.boolean().default(false),
    discovery: z.object({
      domains: z.array(z.string()),
      rights: z.dict(z.any()),
      coverage: z.string(),
      strategy: z.string(),
    }).default(null),
  }).default(null), // 必须保留“未配置”语义，避免 object 隐式 {} 打开 research
})
```

> 具体 Schemastery 语法以实现时的真实版本校验为准；重点是普通字段与 volatile 字段的边界，而不是示例代码的逐字复制。安装版 3.19.0 没有 `z.record()`、`z.unknown()` 和 `.check()`；自由对象可用 `z.dict(z.any())`，但 `sources`、`rights`、`compileScope` 上线前应替换为仓库现有的精确 Source/Scope schema。

### 5.2 读取 volatile 值

- 把 `config.releaseId` 改为在操作开始时读取 `config.releaseId.get()`。
- 把 `args.limit ?? config.search.defaultLimit.get()` 作为检索默认值；`industry_knowledge.action=search` 也统一使用该值。
- API handler 的 `getConfiguredReleaseId` 也改为读取 `.get()`，保证工具与 UI 看到同一口径。
- 对需要一致快照的请求，在入口处一次性捕获 `releaseId` 和 `defaultLimit`，不要在同一请求中反复读取。
- `dbPath`、`workspaceId` 首期仍为普通字段，不进入 `configForms`；二期高级编辑器再实现连接切换、引用计数排空与 `(dbPath, workspaceId)` 缓存隔离。

### 5.3 保持普通字段兼容

- 保留现有 YAML 路径和默认值，不做数据库迁移。
- `mode`、`dbPath`、`workspaceId`、`research.*` 继续按普通配置处理，保存后由 Loader 重挂载。
- `research`、`visualModel`、`compileScope`、`discovery` 显式 `.default(null)`，避免 Schemastery object 缺省变成 `{}` 而意外启用试点或视觉通道。
- 现有直接调用 `plugin.apply(ctx, rawConfig)` 的单测必须改为先通过真实 `Config(rawConfig)` 解析，避免把 plain object 当成 Volatile 引用。

### 5.4 配置摘要与安全边界

普通字段不会进入 Client 的 `configForms`。首期曾计划新增 `GET /api/ik/config`，实施评审确认自定义 `webServer.register` handler 无法取得 DSH Peer/owner 身份，因此改为：

- Owner-only `industryConfig.describe()` 返回完整可编辑配置、revision、活动 Run 数和保存状态；Client 高级编辑器只挂载该 Remote。
- `/api/ik/status` 仅增加非敏感 `mode`，继续提供 workspace/release/计数；`dbPath` 与 `workspaceDir` 只返回文件名掩码，不返回完整宿主路径。
- 自定义 HTTP 路由不返回 deployment 配置摘要。

Remote 与摘要安全要求：

- `industryConfig` 只允许 `peer.principal.kind === 'owner'`。
- `sessionId`、完整宿主路径、来源 URI/签名 URL 不进入日志；状态 API 的既有 dbPath 行为保持兼容。
- 未来若出现 secret，必须走 credentials 或 `role('secret')`，不能进入普通 Config。
- `mode` 为部署策略，网页内只读；修改 mode 仍须 profile patch，避免 Host API/Remote 随角色模式切换消失。

## 6. Client 改造

### 6.1 依赖与注册

在 [`package.json`](../../package.json#L18-L29) 的 `dsh.client.inject` 增加：

- `@deepseek-ai/dsh-client-ui-settings`
- `@deepseek-ai/dsh-client-ui-plugin-manager`
- 若提供“打开 profile 配置”，再增加 `@deepseek-ai/dsh-api-remotes`

在 [`src/client/index.jsx`](../../src/client/index.jsx#L48-L50) 保留顶层 `slots/locale` 注入，使用可选 `ctx.inject(['configForms'], child => ...)` 只包装配置入口，避免 Settings 服务缺失时侧栏、状态页和工具卡一起失效：

```js
ctx.inject(['configForms'], child => {
  child.configForms.whileServed(['dsh-ik-host'], () => {
    // 注册 settings.section 与 plugins.row.config
  })
})
```

`plugins.row.config` 的 key 固定为：

```text
dsh-industry-knowledge#dsh-ik-host
```

### 6.2 共享表单模型与草稿生命周期

新增 `src/client/configForm.js`，职责：

- 订阅 `ctx.configForms.get('dsh-ik-host')` 的 snapshot。
- 每个挂载表面（Settings section 或 Plugins row page）拥有独立 draft；卸载即丢弃，不写 localStorage。
- 维护 baseline revision、dirty/invalid/saving/failed 状态；后台快照更新不得静默覆盖 dirty 字段。
- Save 时把变更编译为有序 path ops，并调用 `form.mutate(ops, revision)`。
- `configForms.mutate()` 只返回布尔值：失败后比较当前 snapshot revision 与 baseline；revision 变化归类为冲突，否则为一般拒绝。首版不承诺精确 Host 错误码或原始诊断。
- 冲突恢复提供三种操作：查看最新已保存值、基于新 revision 重试、放弃草稿；重试时只把用户实际修改的 dirty paths 合并到最新配置，不覆盖外部对未编辑字段的修改。
- Reset 暂存为 `unset`，文案使用“恢复继承值”，不一定是 schema 默认值。
- Discard 丢弃本地草稿；页面打开、刷新、切换 tab 都不写盘。

### 6.3 两个入口，一套 UI

- **Settings → Industry knowledge**：保留现有状态卡和计数，下面嵌入共享表单逻辑。
- **Plugins → dsh-industry-knowledge → dsh-ik-host → Configure**：注册 `plugins.row.config`，渲染同一表单逻辑。
- 两个入口不共享未保存草稿；每个挂载表面独立创建 draft，卸载即丢弃。若后续只保留一个编辑入口，建议 Plugins row config 作为唯一编辑位，Settings section 退化为状态摘要 + 跳转。

### 6.4 控件与状态

- 数字：`inputmode="numeric"`，带 min/max/step、行内错误和单位提示。
- 发布版本：`select`，选项来自 `/api/ik/releases`；包含“跟随当前发布”。
- Reset：字段旁显示“已覆盖 / 恢复继承值”。
- 保存成功后显式刷新 status/releases；主面板已挂载时也要刷新旧计数与旧 release，不能只更新设置页。
- 全局状态：loading、ready、unavailable、read-only、dirty、invalid、saving、save failed、conflict。
- 只读或 namespace 不可用时禁用保存，并解释原因。
- 可访问性：`aria-invalid`/`aria-describedby`、保存与冲突 `aria-live`、失败后焦点、键盘全流程、窄屏与触控目标。
- 全部使用 `--dsw-alias-*` token；复用现有 [`src/client/styles.css`](../../src/client/styles.css) 的控件语言，不导入 `@deepseek-ai/dsh-client-ui-primitives`。

## 7. 页面结构

```text
Industry knowledge
┌ 数据源状态 ───────────────────────────────────────────┐
│ configured / unconfigured · workspace · dbPath         │
│ active release · latest release · counts               │
└───────────────────────────────────────────────────────┘

Configuration
┌ Data source (read-only) ────────────────────────────────┐
│ SQLite path  /abs/path/ik.sqlite                        │
│ Workspace     workspace:default                        │
└───────────────────────────────────────────────────────┘
┌ Release ───────────────────────────────────────────────┐
│ Active release  [Follow current ▾]  [Overridden] [Reset]│
└───────────────────────────────────────────────────────┘
┌ Search ────────────────────────────────────────────────┐
│ knowledge_search default limit  [20]  1–50             │
└───────────────────────────────────────────────────────┘
┌ Deployment (read-only) ────────────────────────────────┐
│ mode · workflow · runId · sessionId · workspaceDir     │
│ visualModel · doclingDir · discovery policy            │
│ [Open profile config]                                  │
└───────────────────────────────────────────────────────┘

                              [Discard]  [Save]
```

未配置 `dbPath` 时，顶部显示引导横幅；即时偏好仍可保存，但明确提示检索尚不可用。

## 8. 实施阶段

### Phase 1：Schema 与 Host 语义

- 增加 Schemastery 依赖和 `Config`。
- 重构 volatile 读取，保持普通字段行为不变。
- 为 Owner-only `industryConfig.describe()` 提供普通配置摘要；`/api/ik/status` 仅增加 mode 与路径掩码。
- 更新单测，确保真实 Schema 校验覆盖默认值、枚举、范围和 volatile 引用。
- 验收：现有 YAML 无需修改；`npm run check` 通过。

### Phase 2：配置页与插件行入口

- 实现共享表单模型，支持 `releaseId` 与 `knowledge_search` 默认条数的草稿、保存、丢弃与恢复继承值。
- 改造 `settings.jsx`，注册 `plugins.row.config`；两个入口独立 draft。
- 补齐 zh/en 文案、theme token 样式、可访问性与状态反馈。
- 验收：打开不写盘；Save 后即时生效；Reset 恢复继承；冲突保留草稿；Plugins 行出现 Configure。

### Phase 3：高级配置入口

- 增加“打开 profile 配置”，调用 `remote.settings.openSettingsDocument()`；不提供可能被误用的完整 YAML 替换片段。
- 实现受控 Host 管理 Remote 与 `configEditor.edit()`，保存全部 ordinary 字段；`mode` 只读。
- 高级编辑器包含：Host owner 权限、数据库非终态 Run 锁、保存 mutex、保存前资源校验、失败回滚、冲突 dirty-path 三方合并。
- 明确区分“即时生效”“保存后重挂载”“JavaScript 模块代替换才需要重启”。

### Phase 4：真实验证与发布

- 先在隔离 profile + demo SQLite 上完成保存、冲突、回滚、重挂载与重启测试；最后才对 3080 做只读冒烟，不把日常 profile 当首次试验场。
- 验证 light/dark、中英文、无 slot crash、无 Console 错误。
- 重新构建 `lib/client.js` 并刷新页面；不要假设 Client HMR 一定运行。
- 更新 `package-lock.json`，验证 Schemastery 是运行时 `dependencies`，并在干净 link 安装中确认可解析。
- 全量验证只走仓库 `npm run check`，不与 CI 抢资源。

## 9. 测试计划

1. **真实 Schema 测试**：用 `Config(raw)` 解析，覆盖缺省值、非法 mode、越界 limit、nullable path、volatile `.get()`；特别覆盖 `research` 的 absent、`null`、`{}` 三种语义，确保默认不启用试点能力。
2. **Host 行为测试**：未传 limit 时使用新默认值；显式 limit 优先；两个搜索入口口径一致；releaseId 改变后下一次查询生效；同一请求使用一致快照；Run 创建后修改 releaseId，回放仍使用原 `base_release_id`、原 digest 和原 artifact。
3. **配置摘要 API 测试**：严格 allowlist；路径、sessionId、来源 URI 脱敏；只读方法不修改 profile 或 DB；非 owner 调用被拒。
4. **表单模型测试**：dirty 计算、set/unset ops、expectedRevision、布尔失败 + revision 变化推断冲突、冲突恢复、discard、read-only/unavailable；每个挂载表面独立 draft，卸载不残留。
5. **Client 契约测试**：`settings.section` 与 `plugins.row.config` 同时注册；key 正确；`whileServed` 撤销后页面消失；Settings 服务缺失时侧栏/状态页/工具卡仍可用。
6. **DSH 真实冒烟**：隔离 profile 中保存后检查 profile patch、插件实例身份、下一次工具调用、刷新与重启恢复；无效值不写盘；最后对 3080 只读冒烟。
7. **UI 检查**：theme token、无 Harness Client 运行时 import、light/dark、无 slot crash、`aria-invalid/describedby`、`aria-live`、键盘与窄屏。

## 10. 迁移与回滚

- **向后兼容**：所有新字段都有默认值；旧 `cordis.patch.yml` 不改也能运行。
- **无 DB 迁移**：只改插件 Config 与 Client。
- **回滚**：恢复旧 `src/plugin/index.mjs` 和 `lib/client.js`；旧 YAML 仍可读。新增 volatile 字段会被旧代码忽略。
- **HMR 边界**：Host JS 在 profile watch 覆盖 `src/` 时可热替换；Client 产物变化必须运行 `npm run build:client`，并刷新当前 GUI。是否自动热更新取决于 `pnpm run dev:web` watcher，不能仅凭 HMR receiver 存在就承诺。

## 11. 明确不建议

- 直接读写或过滤用户的 `cordis.patch.yml`。
- 把 secret 放进普通 Config；未来密钥应走 `credentials` 与 `role('credential-ref')`。
- 用 iframe 提供设置页。
- 外部插件运行时导入 `@deepseek-ai/dsh-client-ui-primitives`。
- 把研究 Run 的授权、白名单、预算或工厂开关做成可随意热改的全局 volatile 字段。
- 误以为普通字段保存/重挂载会自动冻结正在运行的 Run。
- 在两个 Slot 入口之间共享同一份未保存草稿。
- 只添加 Config Schema 就假设 DSH 会自动生成页面；当前版本没有 shipped 自动生成器。

## 12. 待确认项

1. 首版是否接受“版本与检索默认条数可即时保存，数据源/工作区/研究授权/工厂管线仍为部署配置”的范围？
2. 若“各个参数都能在网页保存”是硬目标，是否启动二期高级部署配置编辑器，并同时接受活动 Run 锁定/配置快照、Host 管理权限与连接切换的实施成本？
3. 工厂管线开关是否值得在实现 Run 配置快照后开放为 volatile？
4. `/api/ik/*` 是否全部处于 Host 的统一认证边界？多用户部署开放任何配置保存前必须确认。
