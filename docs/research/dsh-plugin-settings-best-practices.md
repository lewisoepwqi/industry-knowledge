# DSH 插件配置页最佳实践调研与 dsh-industry-knowledge 方案

- 调研日期：2026-12-03（Asia/Shanghai）
- 目标仓库：`/home/lewis/coding/dsh-industry-knowledge`，调研时工作树干净
- 一手运行环境：npm 全局安装 `@deepseek-ai/dsh@0.2.2-rc.5`，Node `v24.19.0`
- DSH 安装根：`/home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/`
- 范围：只读调研；未修改 profile、未安装插件、未运行重型测试。唯一写入文件是本报告。

> **结论先行**：当前插件不是“没有设置页”，而是已有一个**只读状态页 + 手工复制 YAML**的设置页。推荐保留现有 `settings.section` 入口，升级为“草稿表单 + 显式保存 + Host 校验 + 实时生效/重挂载语义明确”的原生页面。DSH 的标准设置管线只编辑 `.volatile()` 字段；`mode`、`research` 等生命周期/安全字段不能直接套用该管线，应走 `configEditor.edit()` 的受控管理入口或继续作为部署配置。不要手写 profile YAML，也不要把密钥放进 Config。
>
> **评审后修订**：本报告 5.2 节曾把 `dbPath/workspaceId` 列为首期 volatile 候选；后续架构/UX 评审认为它们还涉及连接切换、在途请求、缓存隔离与 Host 管理权限，因此最终实施方案 [`plugin-config-page-plan.md`](../planning/plugin-config-page-plan.md) 将首期即时字段收敛为 `releaseId` 与 `knowledge_search` 默认条数，`dbPath/workspaceId` 移到二期受控编辑器。原计划中的自定义 `/api/ik/config` HTTP 摘要也因无法证明 owner-only 而移除，改由 Owner-only `industryConfig.describe()` 提供。调研结论与最终方案以此修订为准。

## 1. 证据口径

本报告按以下优先级取证：

1. 本机安装的 DSH 源码、包 README、随包文档；
2. `dsh-doc` skill 的安装版参考文档；
3. 当前仓库实际入口、配置读取点、设置页与测试。

下文 `[IK …]` 链接指向当前仓库，`[DSH …]` 链接指向上述安装根。行号均对应调研时读取的文件。官方文档中的 GitHub 链接只作为补充阅读，不覆盖本机 `0.2.2-rc.5` 的实现事实。

## 2. 仓库现状盘点

### 2.1 包、Host、Client 与设置页

| 项目 | 现状 | 证据 |
|---|---|---|
| 包形态 | ESM bundle；Host 导出 `.` 为 `src/plugin/index.mjs`，Client 导出 `./client` 为 `lib/client.js` | [IK package.json:2–28][ik-package] |
| Client 构建 | esbuild 打成 `window.__ModuleLoader__.load(...)`；React 外部化；提交 `lib/client.js` 并用 `--check` 检查新鲜度 | [IK build-client.mjs:18–62][ik-build-client] |
| Host 入口 | `export const name`、`inject = ['tools','subagents','agents']`、`apply(ctx, config = {})`；**没有导出 `Config` schema** | [IK index.mjs:34–52][ik-host] |
| bundle patch | `dsh-ik-host` 只配 `mode: host`；另插入 4 个 agent preset | [IK cordis.patch.yml:1–74][ik-patch] |
| 配置依赖 | `package.json` 只有 esbuild devDependency，没有运行时 `@deepseek-ai/schemastery` 依赖 | [IK package.json:33–46][ik-package] |
| Client 入口 | 注册侧栏、主面板、右栏、设置节、会话头状态、插件详情状态和工具卡 | [IK client/index.jsx:48–156][ik-client] |
| 设置页注册 | `settings.section` 与 `settings.section.icon` 的 id 都是 `dsh-ik` | [IK client/index.jsx:120–131][ik-client] |
| 设置页内容 | 读取 `/api/ik/status`、`/api/ik/releases`；显示路径/workspace/release/计数；打开面板；打开旧 `/ik`；复制 YAML | [IK settings.jsx:28–124][ik-settings] |
| 设置页写能力 | **无**。没有输入控件、保存/丢弃、脏状态、schema 校验或写请求 | [IK settings.jsx:37–124][ik-settings] |
| 数据 hook | `useJson` 只发 GET，路径/token 变化时重读；明确是只读端点 | [IK data.js:35–65][ik-data] |
| 状态 API | `configured` 仅由 `dbPath` 存在且文件存在决定；返回 `dbPath`、`workspaceDir`、release 与计数 | [IK api.mjs:90–125][ik-api] |
| 现有文案 | 明确引导用户手改 `cordis.patch.yml`，并写“改动需重启宿主进程生效” | [IK locales.js:29–48][ik-locales]、[IK README.md:51–59][ik-readme] |

### 2.2 当前 Host 实际读取的全部配置参数

以下清单来自 Host 入口的完整读取点，而不是只来自 README。当前没有 schema，因此这些字段实际上都是“约定”；未知键不会被主动拒绝，类型错误多数会延迟到工具执行时才暴露。

| 参数 | 当前默认值 | 用途/读取点 | 敏感性与生命周期 |
|---|---|---|---|
| `mode` | `'host'` | 决定 Host 只读模式或 `consulting/verifier/compiler/researcher` 角色模式 | 安全边界；改变工具注册与隔离方式，**必须重挂载** |
| `dbPath` | `null` | 只读 SQLite 路径；不存在时抛 `WORKSPACE_NOT_CONFIGURED` | 宿主文件路径；改变后必须关闭旧连接、打开新库 |
| `workspaceId` | `'workspace:default'` | 所有查询、release 指针与计数的作用域 | 可能跨工作区读取；多用户部署需权限约束 |
| `releaseId` | `null` | 非空时锁定 release；否则读 `current_release` | 查询偏好；适合按操作读取 |
| `research` | 未设置 | 存在即启用 Host 模型预算监听；携带试点写入授权与 Factory 编译参数 | 高风险生命周期配置；包含会话身份与目录 |
| `research.workflow` | 未设置 | `'factory'` 注入 attachments/web 并开放 plan/discover/compile；`'reference'` 走参考工作流；其他值走普通 research | 改变依赖与工具能力，**必须重挂载** |
| `research.runId` | 无 | 授权运行 ID | 安全标识 |
| `research.workspaceDir` | `null` | 原件/artifact 目录，同时供旧 `/api/ik` 读取原件 | 宿主路径；安全标识 |
| `research.sessionId` | 无 | 只允许该活动会话调用 research/import/plan/discover/compile | **授权边界**，不能由 Agent 自报 |
| `research.sources` | 无 | `import` 只接受清单中的 `sourceId`，其余字段传给 importer | 可能包含带签名 URL、内部路径与授权信息 |
| `research.visualModel` | 无 | 创建视觉子 Agent 的 `agentOptions` | 模型路由配置；不得存明文密钥 |
| `research.doclingDir` | `null` | 读取 `<snapshotId>-p<page>.json` 的离线 Docling 目录 | 宿主路径 |
| `research.compileScope` | 未设置 | Factory 编译的 `targetScope` | 业务范围；对象结构需约束 |
| `research.groundedNarratives` | `false` | 启用坐标叙述抽取 | 行为开关 |
| `research.segmentedExtraction` | `false` | 启用分段抽取 | 行为/成本开关 |
| `research.skipLegacyFreeExtraction` | `false` | 跳过旧自由抽取链 | 行为/召回开关 |
| `research.useDocumentProfile` | `false` | 启用 DocumentProfile | 行为开关 |
| `research.diagramRelations` | `false` | 启用图形关系通道 | 行为/成本开关 |
| `research.discovery` | 无 | 传给 `discoverFactoryEvidence`；代码读取 `domains`、`rights`、`coverage`、`strategy` | 网络域许可与版权授权；**安全策略** |

主要证据：基础字段与依赖注入见 [IK index.mjs:46–65][ik-host]；试点授权、导入、编译与 discovery 见 [IK index.mjs:176–240][ik-host]；旧 API 的目录读取见 [IK index.mjs:265–301][ik-host]。`sources` 的实际输入形状见 [IK importer.mjs:27–74][ik-importer]；`discovery` 的实际消费见 [IK factory-discovery.mjs:33–67][ik-discovery]；权限判定见 [IK evidence-access.mjs:1–17][ik-rights]。

### 2.3 bundle/preset 层的可配置参数

这些不是 `dsh-ik-host` 的 Config，但同样属于用户可在 profile patch 中调整的参数：

| 参数 | 当前值/默认 | 证据 |
|---|---|---|
| `agent-preset-registry-ik.default` | `ik-consulting`（仅无注册表的 base/headless overlay） | [IK cordis.registry.patch.yml:9–13][ik-registry] |
| 每个 preset 的 `id`、`name`、`description`、`order` | `ik-consulting/verifier/compiler/researcher`；order 90–93 | [IK cordis.patch.yml:11–74][ik-patch] |
| `persona.prefix` | 4 段固定角色提示词 | 同上 |
| preset 内 IK 行的 `mode` | `consulting/verifier/compiler/researcher` | 同上 |

建议设置页只编辑 `dsh-ik-host` 的运行时配置；preset 的 `mode` 与 persona 属于组合/安全策略，继续由 profile patch 管理，页面最多显示只读摘要。

### 2.4 硬编码、缺失项与当前问题

| 类别 | 具体项 | 证据/影响 |
|---|---|---|
| 硬编码检索默认值 | `knowledge_search.limit ?? 20`；工具 schema 允许 1–50 | [IK index.mjs:119–153][ik-host] |
| 硬编码 discovery 结果数 | `discoveryWeb.search({ query, maxResults: 10 }, ...)` | [IK index.mjs:230–235][ik-host] |
| 硬编码角色白名单 | `DANGEROUS_TOOLS`、`ALLOWED_BY_MODE` | [IK role-guard.mjs:6–17][ik-guard]；这是安全策略，不建议暴露成普通表单开关 |
| 硬编码 Agent 超时/重试 | 默认 `timeoutMs = 30000`；结构化输出最多 2 次尝试 | [IK agent-executor.mjs:105–126][ik-executor] |
| 硬编码规划限制 | 最多 24 units；规划调用 90s | [IK factory-plan.mjs:28–35][ik-plan]、[IK factory-plan.mjs:66–70][ik-plan] |
| 硬编码筛选/可视化超时 | 筛选 75s；图形定位/复读 95s；视觉编译 150–170s | [IK factory-screen.mjs:17][ik-screen]、[IK factory-diagram-evidence.mjs:61–113][ik-diagram]、[IK factory-visual-evidence.mjs:174–228][ik-visual] |
| 硬编码抓取预算 | 默认 15s、16 MiB | [IK fetch.mjs:39–40][ik-fetch] |
| 硬编码文档切分/概要预算 | 分段 1800 字符、表批 2000 字符、DocumentProfile 多级页数/字符上限 | [IK grounded-narrative.mjs:156][ik-grounded]、[IK generic-table.mjs:6][ik-table]、[IK document-profile.mjs:5–14][ik-profile] |
| 缺失 schema | 无 `Config` 导出，无类型/范围/默认值/必填约束 | [IK index.mjs:34–52][ik-host] |
| 缺失保存通道 | Client 没有 `configForms`/`remote.settings` 注入，Host 没有配置管理 Remote/命令 | [IK client/index.jsx:48–50][ik-client]、[IK index.mjs:34–52][ik-host] |
| 缺失运行时可读性 | 多数配置在 `apply` 时解构成常量；即使改 schema 也不能只加 `.volatile()` 而不改代码 | [IK index.mjs:47–65][ik-host] |
| 缺失管理语义 | 没有“保存即生效”“需重挂载”“只读部署”“冲突”“恢复默认”的状态 | [IK settings.jsx:74–124][ik-settings] |
| 文案不准确 | 当前统一写“重启宿主进程”；DSH 的配置保存会通过 Loader 应用，代码模块代替换才一定需要重启 | [IK locales.js:40][ik-locales]、[DSH config-editor README:10–12][dsh-config-editor-readme] |
| 信息暴露面 | `/api/ik/status` 返回宿主路径与 `workspaceDir`；插件自身没有额外鉴权逻辑 | [IK api.mjs:90–125][ik-api]；是否所有 Web 路由统一受 Host 认证需另行验证 |

**重要迁移陷阱**：不能简单给 `research` 加 `.default({})`。当前逻辑用 `config.research` 的真值决定是否启用模型预算；本机 Schemastery 3.19.0 的 object 在缺省时会自动变成 `{}`，这会无意打开原本未配置的试点能力。应保留“未配置”状态，例如 `.default(null)`，并补充回归测试。该行为已用只读 Node 探针验证。

## 3. DSH 0.2.2-rc.5 的正式机制

### 3.1 Config schema：默认值、校验与 volatile

- 插件导出同名的 Schemastery `Config`；Loader 在 `apply` 前校验并填默认值。普通对象不是合法 schema。[DSH config tutorial:5–51][dsh-config-tutorial]
- 不同部署可能变化的参数应放进 Config，而不是硬编码。[DSH plugin config:78–100][dsh-plugin-config]
- `.volatile()` 字段通过稳定引用的 `.get()` 读取；仅 volatile 变化不会重挂载插件，并发出 `loader/volatile-update`。普通字段变化走正常更新生命周期。[DSH config tutorial:70–95][dsh-config-tutorial]
- 序列化 schema 会保留类型、默认值、角色与 volatile 标记，供设置表单使用。[DSH config tutorial:93–95][dsh-config-tutorial]
- 官方推荐按操作读取 volatile 值；需要一致快照的请求在一次操作开始时捕获。[DSH settings cookbook:7–30][dsh-settings-cookbook]

**本机版本不一致项**：`dsh-doc` 的 cookbook 提到 `.check()` 做跨字段校验，但安装的 `@deepseek-ai/schemastery@3.19.0` 接口没有 `check`；只读探针也确认 `typeof schema.check === 'undefined'`。[DSH schemastery interface:135–205][dsh-schemastery] 因此本方案不把 `.check()` 当作可执行依赖。跨字段/资源校验应放在 Host 的保存入口和/或 `apply` 校验函数中；标准 `settings.mutate` 只保证完整 schema 校验，不保证自定义资源检查。

### 3.2 标准设置服务只投影 volatile 字段

- `settings` 从活动 profile 条目投影 Config，普通字段被排除；没有 volatile 字段的条目不进入设置描述符。[DSH settings README:10–12][dsh-settings-readme]、[DSH settings schema.ts:33–47][dsh-settings-schema]
- 表单命名空间是 profile 条目 id；本插件对应 `dsh-ik-host`，不是包名，也不是 4 个 preset 的 id。[DSH settings subsystem:7–15][dsh-settings-subsystem]
- `describe()` 返回 `schema/value/base/user/revision/applies:'live'/secrets`；`base` 是继承层，`user` 中字段的存在表示用户覆盖，即使值等于默认值。[DSH settings types.ts:22–45][dsh-settings-types]
- `mutate(ns, ops, expectedRevision)` 用路径操作修改已存 section，避免客户端用不完整视图整体覆盖掉未返回的秘密；每次写入验证完整 Config，并拒绝过期 revision。[DSH settings subsystem:11–15][dsh-settings-subsystem]、[DSH settings index.ts:363–423][dsh-settings-index]
- 非 volatile 路径会被明确拒绝：`Config field "..." is not volatile`。[DSH settings index.ts:383–410][dsh-settings-index]

**对当前插件的直接含义**：只加 schema 不会让 `dbPath/workspaceId/releaseId` 自动出现在标准表单里；它们目前也不是 volatile。必须同时改造 Host 读取方式，或者使用 `configEditor` 的完整配置保存通道。

### 3.3 Host 保存：configEditor，而不是手写 patch

官方要求插件不得读取、过滤、重写 active profile 的 `cordis.patch.yml`；应调用 `ctx.configEditor.edit(entry, current => next)`。[DSH dsh-doc configuration:1–12][dsh-doc-config]

`ConfigEditor.edit()` 的实际语义：

1. 与 profile 其他变更/HMR 串行；
2. 重新读取当前 patch，避免覆盖外部修改；
3. 对候选完整 Config 执行 `fiber.resolveConfig(next)`；
4. 保留其他 patch 行及 YAML 表达式；
5. 若 home patch 或命令行 overlay 会覆盖写入，则拒绝；
6. 以原子替换写 profile patch（文件模式 `0600`）；
7. 通过 Loader reconciliation 应用；失败则恢复旧文档与旧 patch。[DSH config-editor index.ts:87–152][dsh-config-editor]

普通字段保留 Loader 正常生命周期； volatile 字段走原地更新。[DSH config-editor README:33–41][dsh-config-editor-readme] 因此页面应区分：

- **实时生效**：仅 volatile 字段变化，下一次操作读取新值；
- **保存并重挂载**：普通字段变化，工具/监听器/连接重建；
- **需要重启**：替换了已安装包的 JavaScript 模块代，而非普通配置编辑。[DSH dsh-doc host-plugin:71–75][dsh-doc-host]

### 3.4 Client 注册、表单底座与控件

- 当前官方插件配置页位于侧栏 **插件**页：`plugins.item` 是官方插件列表项，`plugins.row.config` 是某一行自己的配置页，`plugins.bundle.config` 是整个 bundle 的配置页。[DSH plugin-manager README:87–99][dsh-plugin-manager]
- `settings.section` 仍是正式扩展点，适合功能自己的设置分区；图标必须使用与 section 相同的 id。[DSH settings slot contract:46–65][dsh-settings-slots]、[DSH ui-settings README:42–47][dsh-ui-settings-readme]
- Client 包通过 `ctx.configForms.get(entryId)` 获取共享表单；`set/unset/mutate` 自动携带 revision、串行写入并把成功应答折回共享镜像。[DSH config-form.ts:109–147][dsh-config-form]、[DSH config-form.ts:280–293][dsh-config-form]
- `whileServed([entryId], register)` 让页面只在 Host 服务该 namespace 时存在，避免部署缺少 owner 时留下不可用入口。[DSH ui-settings README:38–40][dsh-ui-settings-readme]
- 共享镜像在 `settings/document-updated` 与 `connection/reset` 时刷新；刷新失败保留上一份好快照并显示错误。[DSH settings-mirror.ts:158–195][dsh-settings-mirror]
- `dsh.client.inject` 只影响激活顺序，不是运行时 import。第三方插件**不要** `require('@deepseek-ai/dsh-client-ui-primitives')`；应复制其控件 markup/CSS/行为到本地并改用插件自己的类名。[DSH dsh-doc practices:31–36][dsh-doc-practices]

推荐控件映射：文本输入用于路径/ID；数字输入用于整数上限；原生 `select` 或复制官方 Menu 行为用于枚举；开关使用 `role="switch"` + `aria-checked`；数组/对象使用可增删的行编辑器或高级 JSON 编辑器；每个字段提供标签、帮助、错误、覆盖标记与“恢复默认”。

### 3.5 校验与错误提示

- 浏览器可用 `ctx.settingsSchema.rehydrate/validate` 校验草稿；Host 再验证完整 Config，包括无法序列化的检查。[DSH ui-settings README:49–51][dsh-ui-settings-readme]、[DSH schema.ts:45–67][dsh-client-schema]
- Host 拒绝后，共享表单刷新最新值；冲突不应静默覆盖草稿。[DSH config-form.ts:129–155][dsh-config-form]
- 官方页面的字段错误是本地化文案；Host 原始诊断作为补充，而不是把所有英文 Schema 错误直接糊给用户。[DSH ShellCard.tsx:26–52][dsh-shell-card]
- 自定义跨字段校验应包括：绝对路径/文件可读、workspace 存在、release 属于 workspace、Factory 参数组合完整、sources 路径在 workspace 内、discovery 域与 rights 许可一致、visualModel 与 attachments 可用性。

### 3.6 密钥、敏感字段与 i18n

- `.role('secret')` 会让 settings 响应移除值，只返回路径与 `set` 是否存在；但官方仍要求秘密值走 credentials，而不是 Config。[DSH settings redact.ts:1–8][dsh-redact]、[DSH dsh-doc configuration:12][dsh-doc-config]
- `apiKeyEnv` 应使用 `.role('credential-ref')`，真正密钥通过 `ctx.credentials.set/describe` 管理；密钥轮换在下次操作生效，无需重启。[DSH credentials README:46–61][dsh-credentials]、[DSH web-search-deepseek index.ts:71–82][dsh-web-search-host]
- 当前 IK 没有明文密钥字段，这是优点。未来若增加外部搜索/模型密钥，应只保存引用，不增加 `apiKey` Config。
- UI 文案走 Client locale。当前 IK 已有 `dsh-ik` 的 zh/en 字典，可继续扩展；schema description 不能替代按钮、错误、状态与确认框翻译。[IK client/index.jsx:14–32][ik-client]、[IK locales.js:1–3][ik-locales]

### 3.7 未保存更改、刷新与持久化

- 官方插件配置页只在保存时写入；离开页面丢弃暂存修改。[DSH plugin-manager README:87–99][dsh-plugin-manager]
- 官方 Models 编辑器把 revision 固定在卡片打开时；冲突保留草稿并显示诊断；后台刷新不覆盖仍打开的草稿。[DSH models README:36–38][dsh-models-readme]、[DSH ProviderEditor.tsx:218–222][dsh-provider-editor]
- 保存成功后应采纳 Host 返回的 `user` 子树与新 revision，再清除 dirty；失败/冲突保留草稿。[DSH config-form.ts:129–147][dsh-config-form]
- 配置持久化到 Host profile patch，不是 localStorage；页面刷新后从 `describe()` 恢复。localStorage 只适合非权威的导航/展开状态。[DSH settings subsystem:5–15][dsh-settings-subsystem]
- DSH 设置是**同一 profile 的所有认证浏览器共享的 Host 偏好**，不是每浏览器或每用户配置。[DSH ui-settings README:32–36][dsh-ui-settings-readme]

## 4. 真实设置页案例

### 案例 A：官方终端设置页（最接近 IK 的简单参数页）

- Host 将 `cwd/timeoutMs/maxTimeoutMs/maxOutputBytes/maxSpillBytes/graceMs` 全部声明为 volatile，并在每次命令解析时 `.get()`。[DSH bash-local index.ts:40–54][dsh-bash-config]、[DSH bash-local index.ts:100–107][dsh-bash-config]、[DSH bash-local index.ts:120–167][dsh-bash-config]
- Client 用 `configForms.get('bash-sandbox'/'pwsh-sandbox')`，通过 `whileServed` 注册 `plugins.item`。[DSH ui-settings-shell index.ts:43–52][dsh-shell-index]
- 页面用 `SettingsFormModel` 维护草稿，只暴露两个字段；保存/丢弃由统一表单壳处理。[DSH shell-card-controller.ts:38–66][dsh-shell-controller]
- 字段显示生效值、覆盖标记、恢复默认、数字错误；不可写时禁用。[DSH ShellCard.tsx:20–53][dsh-shell-card]

**可借鉴**：小规模参数页不需要自造传输层；Host 按操作读取 volatile；Client 管草稿；普通字段不要混进实时表单。

**是特例**：终端页直接 import 官方 `ui-primitives`，这是仓库内伴生包的做法。第三方 IK 应按当前 dsh-doc 的约束复制控件，不导入该包。

### 案例 B：官方网页搜索与获取设置页（条件表单、跨 namespace、凭据）

- 一个页面同时编辑 `web`、`web-deepseek-api`、`web-search-deepseek` 三个 namespace；每个 namespace 一个 `SettingsFormModel`，保存时统一协调。[DSH web-search controller:232–327][dsh-web-search-controller]
- 下拉框列出 Host 注册的提供方；已选但未加载的 id 保留并标注；读取失败保留旧列表并提供重试。[DSH WebSearchCard.tsx:146–186][dsh-web-search-card]、[DSH web-search controller:481–499][dsh-web-search-controller]
- 无效编辑或保存失败时禁用提供方切换，防止隐藏字段丢失；切换提供方不会保存任何东西。[DSH WebSearchCard.tsx:56–61][dsh-web-search-card]
- 旧搜索密钥通过 `remote.credentials.set/describe` 写入/回读，完整值从不进入 Client；密钥草稿绑定输入时的引用，引用变化或控件隐藏时丢弃草稿。[DSH web-search controller:396–419][dsh-web-search-controller]、[DSH web-search controller:526–555][dsh-web-search-controller]
- 计费等高级 YAML 覆盖只读展示并锁定控件，不假装可编辑。[DSH WebSearchCard.tsx:219–238][dsh-web-search-card]

**可借鉴**：条件显示、失败保护、凭据只写、Host 列表作为选项真源。

**是特例**：该页依赖多个官方 namespace 与 `remote.web`/`remote.credentials`；IK 初期不需要为模仿它而拆分过多服务。

### 案例 C：官方 Models 页（密钥与冲突处理的参考）

- API Key 输入使用 `autocomplete="new-password"`；已保存密钥只显示 Host 掩码，完整值不读入 Client；只有未保存草稿可显示/隐藏。[DSH ApiKeyInput.tsx:29–66][dsh-api-key-input]
- 保存使用 `settings.mutate` 的 set/unset 路径操作，并携带打开卡片时的 revision；冲突与普通拒绝分开呈现。[DSH operations.ts:76–91][dsh-model-operations]、[DSH ProviderEditor.tsx:345–380][dsh-provider-editor]
- 保存设置与写入凭据是不同阶段；凭据失败后可只重试该阶段，页面明确说明部分提交结果。[DSH models README:50–52][dsh-models-readme]

**可借鉴**：敏感信息只写、掩码回显、revision 冲突、部分提交说明。

### 官方推荐与个别插件做法的边界

| 结论 | 性质 |
|---|---|
| Config 用 Schemastery；默认值放 schema；可调参数不要硬编码 | 官方推荐 |
| 标准设置表单只编辑 volatile；普通配置用 configEditor | 官方推荐 |
| 保存显式、离开丢弃草稿、冲突保留草稿、恢复继承值 | 官方推荐 |
| 密钥走 credentials，Config 只存引用 | 官方推荐 |
| 插件 UI 使用 slots、locale、主题 token，不接管 root | 官方推荐 |
| 当前官方插件配置页放在 Plugins 的 `plugins.item/row.config` | 官方当前 IA 做法 |
| 直接 import `ui-primitives` | 官方伴生包特例；第三方不应照搬 |
| 一个页面编辑多个 namespace、动态提供方列表、密钥与设置分阶段提交 | 官方复杂页特例；按需借鉴 |
| 手写/重写 profile YAML | 明确否决 |

## 5. 推荐方案

### 5.1 信息架构：保留现有入口，避免双表单

**首选**：保留已经上线的 `settings.section` id `dsh-ik`，把当前状态页升级为可编辑页。该 slot 是正式扩展点，且用户已有认知；不要同时再维护第二套独立草稿。

若后续要求完全对齐 DSH 0.2.2 的官方插件 IA，再把同一表单组件注册到 `plugins.row.config`，key 为 `dsh-industry-knowledge#dsh-ik-host`，并让 `settings.section` 退化为状态摘要 + 打开插件配置的入口。不要在两个位置各存一份草稿。[DSH plugin-manager README:87–99][dsh-plugin-manager]

页面结构建议：

1. **数据源**：`dbPath`、`workspaceId`、当前/最新 release、连接状态与计数；
2. **检索行为**：默认结果数、discovery 单次结果数；
3. **试点研究（高级/管理）**：workflow、run/session/workspace、sources、discovery、Docling、编译开关、visualModel；
4. **安全与生效说明**：全局配置、当前用户权限、哪些保存后重挂载、哪些实时生效；
5. **操作区**：保存、丢弃、恢复默认、重新检测；只读部署显示原因与打开 profile 配置入口。

### 5.2 参数分组与控件映射

| 分组 | 参数 | 控件 | 建议生效方式 | 备注 |
|---|---|---|---|---|
| 数据源 | `dbPath` | 文本 + 路径格式/存在性校验 + 重新检测 | volatile；Host 动态切换并关闭旧连接 | 可信 POC 可编辑；多用户远程部署需管理权限 |
| 数据源 | `workspaceId` | 文本或 Host 返回的 workspace 选择器 | volatile | 不允许 Agent 工具修改 |
| 数据源 | `releaseId` | “跟随当前发布” + release 下拉框 | volatile | 清空即恢复继承/当前指针 |
| 检索 | `searchDefaultLimit`（新增） | 1–50 整数 | volatile | 默认 20，保持现有行为 |
| 检索 | `discoveryMaxResults`（新增） | 1–50 整数 | volatile | 默认 10，保持现有行为 |
| 研究授权 | `research.workflow` | 下拉：未启用/reference/factory | 普通字段，保存并重挂载 | 高风险 |
| 研究授权 | `research.runId` | 文本 | 普通字段，保存并重挂载 | 安全标识 |
| 研究授权 | `research.sessionId` | 文本 + 当前会话校验 | 普通字段，保存并重挂载 | 不建议让普通用户随意改 |
| 研究授权 | `research.workspaceDir` | 目录文本 | 普通字段，保存并重挂载 | 宿主路径 |
| 导入 | `research.sources` | 可增删行：sourceId/sourceFamilyId/relativePath/rights/URI | 普通字段，保存并重挂载 | signed URL 不写入日志 |
| 发现 | `research.discovery.domains` | 标签输入 | 普通字段，保存并重挂载 | 校验域与 rights |
| 发现 | `research.discovery.rights` | 结构化权限编辑器 | 普通字段，保存并重挂载 | 默认拒绝，不做“全部允许”快捷按钮 |
| 发现 | `research.discovery.coverage/strategy` | 下拉 | 普通字段，保存并重挂载 | 现有代码只区分 `all_domains` 与 `fixed`；完整枚举需产品确认 |
| 编译 | `research.doclingDir` | 目录文本 | 普通字段，保存并重挂载 | 可空 |
| 编译 | `research.compileScope` | 高级对象/JSON 编辑器 | 普通字段，保存并重挂载 | 保存前按 Scope 规则校验 |
| 编译 | `research.visualModel` | 模型选择器或高级 JSON | 普通字段，保存并重挂载 | 只存路由/选项，不存密钥 |
| 编译开关 | groundedNarratives/segmentedExtraction/skipLegacyFreeExtraction/useDocumentProfile/diagramRelations | Switch | 普通字段，保存并重挂载 | 默认全部 false |
| 只读策略 | `mode`、preset 配置、角色白名单 | 只读摘要 + profile 配置入口 | 不提供普通表单编辑 | 防止设置页削弱隔离 |

**安全默认**：`dbPath`、`workspaceId`、`research.sessionId` 等不是“无害 UI 偏好”。本次调研未发现标准 settings 的字段级或用户级 ACL，且已确认同一 profile 的认证浏览器共享配置。若部署是远程多用户，应先实现 Host 侧管理权限校验；做不到就让这些字段只读，仅靠 CSS 隐藏控件不构成安全边界。[DSH ui-settings README:32–36][dsh-ui-settings-readme]

### 5.3 Config schema、默认值与迁移

建议新增运行时依赖 `@deepseek-ai/schemastery`，版本与当前 DSH 对齐为 `~3.19.0`；不能假设链接安装的插件能解析 DSH 安装树里的裸模块。[IK package.json:44–46][ik-package]、[DSH package.json:94][dsh-package]

以下是**保持现有行为的 schema 骨架**，不是要求现在改代码：

```js
import Schema from '@deepseek-ai/schemastery'

const Id = Schema.string().min(1)
const Int = (min, max) => Schema.number().step(1).min(min).max(max)

const Rights = Schema.object({
  access_level: Schema.string(),
  use_scope: Schema.string(),
  retention: Schema.string(),
  expires_at: Schema.string(),
})

const Source = Schema.object({
  sourceId: Id.required(),
  sourceFamilyId: Id.required(),
  relativePath: Id.required(),
  rights: Rights.required(),
  origin: Schema.string().default('project_internal'),
  role: Schema.string().default('primary'),
  canonicalUri: Schema.string(),
  publishedAt: Schema.string(),
})

const Discovery = Schema.object({
  domains: Schema.array(Id).required(),
  rights: Rights.required(),
  coverage: Schema.string(),
  strategy: Schema.string(),
}).default(null)

const AnyObject = Schema.object({}).default(null)

export const Config = Schema.object({
  mode: Schema.union(['host', 'consulting', 'verifier', 'compiler', 'researcher']).default('host'),

  // 实时区：Host 必须改为每次操作 .get()，不能继续捕获常量。
  dbPath: Schema.string().volatile(),
  workspaceId: Schema.string().default('workspace:default').volatile(),
  releaseId: Schema.string().volatile(),
  searchDefaultLimit: Int(1, 50).default(20).volatile(),
  discoveryMaxResults: Int(1, 50).default(10).volatile(),

  // 管理区：普通字段，保存后由 Loader 重挂载。
  // .default(null) 防止 object 的隐式 {} 意外启用 research。
  research: Schema.object({
    workflow: Schema.string(),
    runId: Id,
    workspaceDir: Schema.string(),
    sessionId: Id,
    sources: Schema.array(Source),
    visualModel: AnyObject,
    doclingDir: Schema.string(),
    compileScope: AnyObject,
    groundedNarratives: Schema.boolean().default(false),
    segmentedExtraction: Schema.boolean().default(false),
    skipLegacyFreeExtraction: Schema.boolean().default(false),
    useDocumentProfile: Schema.boolean().default(false),
    diagramRelations: Schema.boolean().default(false),
    discovery: Discovery,
  }).default(null),
})
```

本机 Schemastery 3.19.0 的只读探针已验证该骨架：空配置得到 `mode=host`、`workspaceId=workspace:default`、limit 20、discovery 10，`research` 保持未配置；非法 mode、越界数字与错误布尔类型均被拒绝。

迁移策略：

1. **不重命名字段、不引入 configVersion**：现有 key 原样保留，默认值等于当前代码默认值；
2. 不主动重写用户 patch；读取旧配置后由 schema 补默认值；
3. 为 `research` 增加“未配置 vs 空对象”的回归测试，避免模型预算/试点能力被默认打开；
4. 对旧的额外键做兼容测试。Schemastery object 会保留未知键，但页面保存时必须用路径 `mutate`，不要整体 `replace`；
5. 若未来把 `research.sources` 或 `discovery` 拆成独立存储，再做显式版本迁移；本期不需要数据迁移。

### 5.4 Host 与 Client 改造点

**Host**

1. 导出 `Config` 与 `validateResolvedConfig(config)`；schema 管类型/范围，Host 管路径、workspace/release 关系、权限与依赖可用性；
2. 将 `dbPath/workspaceId/releaseId/searchDefaultLimit/discoveryMaxResults` 改为 `config.field.get()` 按操作读取；
3. `getDb` 在路径变化时关闭旧只读连接；`/api/ik` 的缓存也要以 `(dbPath, workspaceId)` 为键，避免读到旧工作区；
4. 保持 `mode/research` 普通字段；改变它们时让 Loader 正常重挂载；
5. 新增受控配置管理服务（第二阶段）：
   - `describeAdmin()` 返回脱敏配置、可写性、revision、当前生效状态；
   - `validate(candidate)` 返回字段级错误；
   - `save(candidate, expectedRevision)` 调 `configEditor.edit()`；在 edit 回调内比对打开页面时的 revision/配置哈希，不一致即抛冲突，因为 `configEditor.edit()` 本身没有 `expectedRevision` 参数；
   - 所有授权/确认动作保持 user-only，不暴露为 Agent 工具；
6. 不写 profile YAML，不通过 Agent 工具开放配置保存。

**Client**

1. `package.json.dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-settings`；若迁到 Plugins IA，再增加 `@deepseek-ai/dsh-client-ui-plugin-manager`；
2. Client `inject` 增加 `configForms`；用 `ctx.configForms.get('dsh-ik-host')`，缓存 controller 并在 dispose 时释放订阅；
3. 在本地 `ui.jsx` 扩展 `Field/NumberField/Select/Switch/FormFooter`，不 import `ui-primitives`；
4. 设置页维护 `draft/dirty/invalid/saving/error/conflict`；保存用一次 `mutate(ops, openedRevision)`；
5. 保存成功后采纳返回值、清除 dirty、重新读取 status；失败保留草稿并展示 Host 诊断；
6. “恢复默认”提交 `unset`，不要提交空字符串；数组清空要区分“恢复继承”和“显式空列表”；
7. 所有新文案进入 `locales.js` 的 zh/en；错误按字段本地化，原始 Host 错误放可展开详情；
8. 模块卸载、连接重置、namespace 不再服务时停止迟到请求，避免旧响应覆盖新状态。

### 5.5 保存与生效语义

| 操作 | 页面反馈 | Host 行为 |
|---|---|---|
| 修改字段 | 显示 dirty；保存可用性随校验变化 | 不写文件 |
| 保存实时字段 | “已保存，下次操作生效” | `settings.mutate` → 完整 schema 校验 → patch 持久化 → volatile 更新 |
| 保存普通字段 | “已保存，插件正在重新挂载” | `configEditor.edit` → Loader reconciliation；等待完成后再报成功 |
| 保存失败 | 保留草稿；字段错误就地显示；可重试 | 文件与运行值均不变 |
| revision 冲突 | 保留草稿；提示外部已修改；提供重新加载/对比 | Host 拒绝过期写入 |
| 恢复默认 | 显示为待保存变更 | `unset` 恢复继承层 |
| 只读部署 | 禁用保存，显示原因与 profile 配置入口 | 不尝试写入 |
| 页面刷新 | 从 Host 恢复已保存值；未保存草稿按官方语义丢弃 | 不依赖 localStorage |

### 5.6 敏感信息

- 当前参数中没有明文密钥；保持这一状态。未来密钥使用 credentials 引用，Config 只存 `apiKeyEnv` 一类引用。
- 不把 `research.visualModel` 当自由密钥容器；若 DSH agent options 未来允许秘密字段，必须在 Host 保存前剥离并拒绝。
- `sources[].url/canonicalUri` 可能含签名查询参数；页面默认掩码，日志与错误不得回显完整值。
- `dbPath/workspaceDir/sessionId` 作为敏感宿主元数据处理：状态 API 最小化返回，自定义管理 describe 做字段级脱敏。
- 自定义保存 endpoint 必须复用 Host 的认证/授权边界；插件自行新增的 `/api/ik/*` 路由不能绕过它。当前路由是否统一受认证需在实施阶段核实。

## 6. 验证计划

本期只调研，未运行以下测试；实施时按风险选择，不绕过仓库自带重任务排队入口。

### 6.1 Schema/Host 单测

- 默认配置与当前行为一致：host、workspace:default、limit 20、discovery 10、research 未启用；
- 非法 mode、非整数/越界 limit、错误 sources/rights、缺失 run/session/workspace 组合均被拒绝；
- `dbPath` 相对路径、不存在、旧 schema、不可读分别在保存或激活时给出明确错误；
- volatile 更新不重建 plugin fiber；下一次工具调用读到新值；
- 普通字段更新重挂载，旧 SQLite/监听器/slot 注册全部清理；
- 切换 dbPath/workspaceId 后旧缓存不泄漏到新查询；
- home patch/CLI overlay 覆盖时保存被拒绝，文件不变；
- 无效候选、Loader 应用失败时 profile 文档回滚；
- 原有 4 个 preset 与角色 guard 行为不变。

### 6.2 Client/表单测试

- 初次加载、空配置、已配置、只读、namespace 不可用、读取失败六种状态；
- dirty、保存中、成功、失败、冲突、恢复默认；
- 两个标签页并发编辑产生冲突，后写不覆盖先写；
- 保存失败与外部刷新不丢失草稿；
- 数值校验、条件字段、隐藏字段草稿保护；
- 刷新页面读取 Host 持久化值；未保存草稿不冒充已保存；
- zh/en、键盘、焦点、`aria-live`、窄屏、明暗主题；
- 描述符/状态响应/控制台不含秘密值。

### 6.3 真实页面验收

在隔离 profile + demo SQLite 上验证：保存路径/workspace/release → 状态卡更新 → 下一次 `knowledge_search` 命中新工作区 → 刷新页面仍保持 → 重启后仍保持。最后才在目标 profile 上线；不要用正在运行的 3080 做首次试验。

## 7. 分阶段实施与上线

### 阶段 0：配置契约与回归基线

- 加 Schemastery 运行时依赖、`Config`、Host 校验函数；
- 固定默认值、未知键兼容与 research 空值语义；
- 补 schema/Host 测试，暂不改 UI。

**验收**：旧 patch 不需修改；现有测试与行为不变。

### 阶段 1：数据源与检索参数可编辑

- Host 实时区改造；
- 现有 `settings.section` 升级为草稿表单；
- 接 `configForms`，实现保存/丢弃/恢复默认/冲突；
- 增加状态重新检测与保存生效提示。

**验收**：不重启即可切换 release/limit；刷新与重启后保持。`dbPath/workspaceId` 的即时切换按最终方案移到二期受控编辑器。

### 阶段 2：高级研究配置管理

- 实现受控 Host 管理 Remote 与 `configEditor.edit()`；
- sources/discovery/编译开关/模型配置表单化；
- 明确普通字段保存后重挂载；高风险操作二次确认；
- 多用户部署先补管理权限，否则高级区只读。

**验收**：普通字段保存后工具与依赖重建；失败回滚；未授权调用被拒。

### 阶段 3：IA、i18n 与发布打磨

- 决定保留 `settings.section` 还是迁移到 `plugins.row.config`；
- 若进入 Plugins IA，补包级 locale `meta.title/meta.description` 与图标导出；
- 完成 zh/en、可访问性、暗色/窄屏、错误文案；
- 更新 README 中“必须手改 YAML/必须重启”的过时说明。

### 上线步骤

1. 在隔离 profile 备份 `cordis.patch.yml` 与依赖清单；记录当前 DSH 版本；
2. 合并代码，构建并检查 `lib/client.js` 新鲜度；
3. 跑仓库既有相关测试与完整排队入口，不临时拼重测试命令；
4. 隔离 profile 安装新包版本，验证 schema、保存、重挂载、刷新、重启与权限负例；
5. 观察工具注册、SQLite 连接与 slot 无泄漏/重复；
6. 再更新目标 profile；配置编辑与 JavaScript 模块代替换分别确认是否需重启；
7. 保留回滚：恢复旧包版本与旧 patch，验证旧配置仍可读取；
8. 上线后记录实际验证项与未验证项，不把“slot 注册成功”当成“页面可用”。

## 8. 不确定项与实施前必须核实的问题

1. **`.check()` 文档与安装版不一致**：cookbook 提到，但 Schemastery 3.19.0 接口/探针均无此方法；不要直接依赖。[DSH settings cookbook:30][dsh-settings-cookbook]、[DSH schemastery interface:135–205][dsh-schemastery]
2. **标准 settings 的资源级校验深度**：已确认会做完整 schema 校验；自定义 `apply`/资源检查是否在某条配置 hook 中同步执行，本报告未验证。需要预校验时，显式实现 Host 保存入口。
3. **远程多用户权限 API**：本报告确认设置是 profile 级共享，但未核实当前 profile 的 remote peer 权限模型与管理员判定 API。不能先做无保护的普通字段保存 endpoint。
4. **`/api/ik/*` 的认证边界**：插件自身没有鉴权；是否全部由 Host webserver/remote access 统一认证，需要读实际组合或做隔离环境验证。
5. **`research.discovery.coverage/strategy` 的完整枚举**：实现只区分 `all_domains` 与 `fixed`，未找到封闭枚举；schema 骨架暂用 string，最终值域需产品/测试确认。
6. **`research.visualModel/compileScope` 的完整结构**：当前直接透传 DSH/Scope 对象；本报告未把它们误写成过度严格的 schema。实施前应复用仓库现有 Scope schema 或 DSH 的模型选项真源。
7. **设置壳关闭时的脏草稿拦截**：官方插件页明确“离开丢弃”，但未验证 `settings.section` 外壳是否提供关闭前确认 hook。最低要求是显式保存/丢弃与失败保留草稿；不要承诺未验证的导航拦截。
8. **运行时 Inspect 限制**：`cordis_inspect_query` 带输入参数时被工具层拒绝，故未取得 live Client slot 树；slot 与 API 结论来自安装版源码、README 与 dsh-doc，不冒充 live 验证。

## 9. 最终建议（最重要的五条）

1. **先补 `Config`，但不要把“有 schema”误当成“有设置页”**：DSH 标准表单只投影 volatile；当前 Host 还把配置捕获成常量，必须一起改造。
2. **实时参数与生命周期参数分两区**：首期 `releaseId/limit` 走 `configForms.mutate`；`dbPath/workspaceId/mode/research` 走二期受控 `configEditor.edit()`，并同时解决连接切换、活动 Run 锁定/配置快照与重挂载语义。
3. **保留 `settings.section` 作为一期入口，统一表单状态**：显式保存/丢弃、revision 冲突、恢复继承、失败保留草稿；不要继续让用户复制 YAML。
4. **敏感与授权字段按部署配置对待**：DSH 设置是 profile 全局共享；多用户部署先做 Host 管理权限，密钥永远走 credentials，sessionId/路径/签名 URL 不进入日志。
5. **借鉴 Shell 的简单表单 + Web Search 的条件/失败保护 + Models 的密钥只写**，但第三方不要 import 官方 `ui-primitives`；用本地控件、宿主主题 token 和现有 zh/en locale。

---

## 来源索引

[ik-package]: </home/lewis/coding/dsh-industry-knowledge/package.json#L1-L47>
[ik-patch]: </home/lewis/coding/dsh-industry-knowledge/cordis.patch.yml#L1-L74>
[ik-registry]: </home/lewis/coding/dsh-industry-knowledge/cordis.registry.patch.yml#L1-L13>
[ik-host]: </home/lewis/coding/dsh-industry-knowledge/src/plugin/index.mjs#L34-L301>
[ik-client]: </home/lewis/coding/dsh-industry-knowledge/src/client/index.jsx#L14-L156>
[ik-settings]: </home/lewis/coding/dsh-industry-knowledge/src/client/settings.jsx#L28-L124>
[ik-data]: </home/lewis/coding/dsh-industry-knowledge/src/client/data.js#L35-L65>
[ik-api]: </home/lewis/coding/dsh-industry-knowledge/src/ui/api.mjs#L90-L125>
[ik-locales]: </home/lewis/coding/dsh-industry-knowledge/src/client/locales.js#L29-L48>
[ik-readme]: </home/lewis/coding/dsh-industry-knowledge/README.md#L51-L59>
[ik-build-client]: </home/lewis/coding/dsh-industry-knowledge/tools/build-client.mjs#L18-L62>
[ik-importer]: </home/lewis/coding/dsh-industry-knowledge/src/providers/importer.mjs#L27-L74>
[ik-discovery]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-discovery.mjs#L33-L67>
[ik-rights]: </home/lewis/coding/dsh-industry-knowledge/src/core/evidence-access.mjs#L1-L17>
[ik-guard]: </home/lewis/coding/dsh-industry-knowledge/src/plugin/role-guard.mjs#L6-L17>
[ik-executor]: </home/lewis/coding/dsh-industry-knowledge/src/providers/agent-executor.mjs#L105-L126>
[ik-plan]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-plan.mjs#L28-L70>
[ik-screen]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-screen.mjs#L17>
[ik-diagram]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-diagram-evidence.mjs#L61-L113>
[ik-visual]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-visual-evidence.mjs#L174-L228>
[ik-fetch]: </home/lewis/coding/dsh-industry-knowledge/src/providers/fetch.mjs#L39-L40>
[ik-grounded]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-grounded-narrative.mjs#L156>
[ik-table]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-generic-table.mjs#L6>
[ik-profile]: </home/lewis/coding/dsh-industry-knowledge/src/core/factory-document-profile.mjs#L5-L14>

[dsh-package]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/package.json#L94>
[dsh-config-tutorial]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/docs/cordis-tutorial/05-config.zh.md#L5-L95>
[dsh-plugin-config]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/docs/user/develop/basic/config.zh.md#L78-L100>
[dsh-settings-cookbook]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/docs/cookbook/adding-a-settings-card.zh.md#L5-L42>
[dsh-settings-subsystem]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/docs/subsystems/settings.zh.md#L5-L15>
[dsh-settings-readme]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/README.zh.md#L10-L49>
[dsh-settings-schema]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/schema.ts#L33-L47>
[dsh-settings-types]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/types.ts#L22-L45>
[dsh-settings-index]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/index.ts#L363-L423>
[dsh-config-editor-readme]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-config-editor/README.zh.md#L10-L41>
[dsh-config-editor]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-config-editor/src/index.ts#L87-L152>
[dsh-doc-config]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/configuration.md#L1-L12>
[dsh-doc-host]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/host-plugin.md#L58-L75>
[dsh-doc-practices]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/practices.md#L22-L36>
[dsh-plugin-manager]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/README.zh.md#L87-L99>
[dsh-settings-slots]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings/src/client/contract/slots.ts#L46-L65>
[dsh-ui-settings-readme]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings/README.zh.md#L28-L51>
[dsh-config-form]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings/src/client/config-form.ts#L109-L293>
[dsh-settings-mirror]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts#L158-L195>
[dsh-client-schema]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings/src/client/schema.ts#L45-L67>
[dsh-redact]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-settings/src/redact.ts#L1-L8>
[dsh-credentials]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-credentials/README.zh.md#L10-L97>
[dsh-web-search-host]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-search-deepseek/src/index.ts#L71-L82>
[dsh-schemastery]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/schemastery/src/index.ts#L135-L205>
[dsh-bash-config]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-bash-local/src/index.ts#L40-L167>
[dsh-shell-index]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-shell/src/client/index.ts#L43-L52>
[dsh-shell-controller]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-shell/src/client/shell-card-controller.ts#L38-L66>
[dsh-shell-card]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-shell/src/client/ShellCard.tsx#L20-L53>
[dsh-web-search-controller]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-web-search/src/client/web-search-card-controller.ts#L232-L555>
[dsh-web-search-card]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-web-search/src/client/WebSearchCard.tsx#L56-L238>
[dsh-api-key-input]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-models/src/client/ApiKeyInput.tsx#L29-L66>
[dsh-model-operations]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-models/src/client/operations.ts#L76-L91>
[dsh-provider-editor]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-models/src/client/ProviderEditor.tsx#L218-L380>
[dsh-models-readme]: </home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-settings-models/README.zh.md#L36-L52>
