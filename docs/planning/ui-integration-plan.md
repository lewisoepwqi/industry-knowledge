# DSH 界面融合方案（行业知识插件）

- 日期：2026-12-02
- 状态：P0–P4 + 可选入口（会话头 chip / 插件详情块）全部完成（2026-12-03）
- P0 证据：[ADR 0011](../adr/0011-in-host-readonly-ui.md)、[experiments/ui-probe](../../experiments/ui-probe/README.md)
- 范围：把 `dsh-ik-host` 的只读前端从「宿主内弹窗 + iframe 小应用」改造成宿主原生的多处界面座位
- 关联：[STATUS.md](../../STATUS.md) 2026-12-02「DSH 内嵌只读前端上线」、[design-review.md](../reviews/design-review.md) §6「独立 Web UI 维持不做」

---

## 0. 结论

现状不是"融合"，而是"在 DSH 里开了一个小应用"：侧栏按钮 → 全屏模态 → `iframe /ik` → 自己的一套顶栏、Tab、配色与语言。它能用，但和宿主是两张皮。

建议改成 **3 个界面座位 + 1 个设置页 + 1 个数据面**：

| 层 | 宿主座位 | 承担的职责 | 替代关系 |
|---|---|---|---|
| 主工作台 | `sidebar.panellist` + `main`（键 `dsh-ik`） | 全局浏览：知识库 / 版本 Diff / 生产漏斗 / 缺口 | 替代现在的全屏模态 |
| 会话内详情 | `sidebar.right.pane.tab`（类型 `dsh-ik-claim`） | 单条主张 + 原文证据 + 溯源，和对话并排看 | 新增 |
| 对话内结果 | `tool.call.toolview`（`knowledge_search` / `knowledge_get` / `ik_search`） | 检索结果卡片，"在右栏打开 / 打开知识面板" | 新增（融合收益最大） |
| 设置与引导 | `settings.section`（`dsh-ik`） | 数据源状态、未配置引导、打开面板 | 新增 |
| 数据面 | `/api/ik/*`（保留） | 只读数据；不新增写接口 | 不变 |

约束：全部用 React slot 渲染，只用 `--dsw-alias-*` 主题 token 与宿主版式；不引入 Tailwind / 组件库 / 宿主 primitives 包；不改 `main` 之外的宿主组件，不 append `document.body`。

P0 结果（2026-12-02）：四个座位已在真实宿主（DSH 0.2.2-rc.5、独立 profile、3081 端口）验证可注册、可打开、参数可到达；三条方案约束已按实测修正（见 §3.2、§3.3、§3.5），证据见 [P0 报告](../../experiments/ui-probe/README.md)。

补充：已复核同生态的 [FF-FDE Delivery Workbench](https://github.com/fufankeji/FF-FDE-Delivery-Workbench)（把 DSH 0.2.2-rc.5 vendored 进仓库、另加一套 FDE 工作台界面）。它证明 DSH 能承载"工作台级"集成，也暴露了 fork + 外壳接管的代价。本方案取它的导航与返回栈纪律，不走接管路线，理由见 §2.2。

分期：P0 决策 + 座位探针，P1 主工作台，P2 对话融合，P3 设置与引导，P4 打磨。P1 结束即可删除弹窗与 iframe。

---

## 1. 现状诊断

### 1.1 实现了什么

- 客户端（P1 前，已删除）：`src/plugin/client.js`（186 行）向 `sidebar.footer.action` 注册一个按钮；点击后用 `ReactDOM.createPortal` 在 `document.body` 上盖一层 `position: fixed; z-index: 9999` 的模态，里面是 `<iframe src="/ik">`。现由 `src/client/**` + `lib/client.js` 取代（ADR 0011）。
- 页面：`src/ui/{index.html,app.js,styles.css}` 是一个自包含 SPA（468 + 48 + 161 行），自带顶栏（品牌、版本选择、统计胶囊）、三段 Tab、三栏布局。
- 数据：[api.mjs](../../src/ui/api.mjs)（486 行）提供 `/api/ik/status|releases|claims|runs|gaps|evidence/:id/page|pdf`，只读，逻辑完整。
- 宿主路由：[index.mjs](../../src/plugin/index.mjs) 272–295 行注册 `/api/ik` 与 `/ik` 静态页。

数据层是干净的，问题集中在表现层的承载方式。

### 1.2 为什么说它没融合

| 现象 | 代价 |
|---|---|
| iframe 文档 | 收不到宿主主题、暗色切换、`ctx.locale`；DSH 插件实践明确要求"不要由 Host 提供 HTML 页面再 iframe 嵌入" |
| 21 处硬编码颜色（`#ffffff`、`#2563eb`、`#f6f7f9`…），无暗色分支 | 与宿主亮/暗主题必然错位；对比度、描边、圆角都不受主题管理 |
| 自建顶栏 + Tab 栏 | 与宿主 chrome 双重，模态一开像"站中站" |
| 全屏遮罩 `z-index: 9999` + 自管 Esc | 与宿主浮层、焦点、快捷键体系并行；打开时对话完全不可见 |
| 入口只有侧栏脚部按钮 | 没有导航语义、没有深链、会话里检索完看不到结果 |
| 无法把"某条主张"作为可寻址对象打开 | 只能"打开整个应用再找" |

### 1.3 与既有决策的关系

[design-review.md](../reviews/design-review.md) 曾裁定"独立 Web UI 维持不做"。本次不推翻它：**不新增独立端口、不新增独立应用**，只把只读视图嵌进宿主既有座位；`/ik` 曾保留为诊断/外链入口，已于 2026-12-03 全面审查后下线（见 ADR 0011 修订）。建议在 P0 补一份 ADR（`docs/adr/0011-in-host-readonly-ui.md`）记录这个边界，避免以后被理解成"又做了一套 Web UI"。

---

## 2. GitHub 调研：同类插件怎么做

### 2.1 DSH 生态内的参照

| 参照 | 做法 | 可借用 | 要避开 |
|---|---|---|---|
| [官方 Slots 文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/slots.zh.md) | 功能插件只通过 `ctx.slots.register()` 贡献 UI；`main` 是 keyed 槽，"由侧栏 entry id 选中"；`sidebar.panel.icon` factory 拥有 `sidebar.panellist`；每个父 slot 只能有一个声明者 | 座位/基数/scope 的选型语言；`main` 与 `sidebar.panellist` 的配对关系 | 不要声明别人的 child slot，不要复用宿主已占用的 key |
| [官方 Web UI 样式参考](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/web-styling.zh.md) | 只用 `--dsw-alias-*` 语义 token；中性描边 0.5px；高层表面用 `--dsw-elevation-*` 而非 border；`light-dark()` 处理明暗差异；禁止 hex/颜色函数字面量 | 直接当成视觉验收标准 | 自建色板、自建滚动条、自建菜单材质 |
| [mneme](https://github.com/slow-stack/mneme)（本机已装 `@modusensus/dsh-mneme`） | 第一个把"数据浏览器"做成宿主一等公民的第三方插件：`sidebar.panellist` 图标 + `main` 整页；右栏 tab 类型 + body/title；老宿主回落 `footer.action` 浮层；设置页内再嵌一块 | 完整座位组合、生命周期写法、`h()` 手写 React、locale 注入 | 它的体量（单文件 ~900KB）；它踩过的坑见 2.5 |
| [dsh-plugin-catalog](https://github.com/1447714306-sys/dsh-plugin-catalog) | 侧栏面板（`sidebar.panellist`）里做搜索、排序、分类、卡片；同一份数据再开一个模型工具入口 | "面板 + 工具"双入口；面板内检索/排序的密度 | 卡片堆叠过多时侧栏窄；它把说明文本塞进卡片，信息层级偏平 |
| [dsh-panel-layout](https://github.com/devome/dsh-panel-layout) / [im-bridge 变更记录](https://github.com/eighteentang/dsh-plugin-im-bridge) | 侧栏面板是一条全局列表，只有 `id/order/label`，没有分组；`order` 撞车会插进别人面板之间；第三方整体取 100+ 档 | `order` 取高位段（建议 120），并写进契约 | 不要用 20/30 这类社区常用档位 |

### 2.2 整包式工作台参照：FF-FDE Delivery Workbench

这是用户提供的同生态项目，值得单列，因为它代表"界面融合"的另一个极端：**不是插件，是把 DSH 变成自家产品的工作台**。

**形态**：仓库里 vendored 一份 `upstream/deepseek-harness/`（锁定 0.2.2-rc.5），在 monorepo 内新增 `packages/fde/*`（Host 能力）与 `packages/client/ui-fde-*`（界面），改 `packages/bundle/web-app/cordis.patch.yml` 装配，React + TypeScript + Vite，与宿主共用构建链；另装第三方 `dsh-better-sidebar` 承载右侧文件/编辑器/Git/预览坞。

**界面结构**：

| 表面 | 它的实现 |
|---|---|
| 总览 / 项目中心 / 实验室 / 技能中心 | `shell.overlay` 上自绘 backdrop + 一级导航 rail；`sidebar.footer.action` 放"返回工作台"与实验室入口；打开时 `ctx.layout.selectPanel(null)` |
| 项目内阶段工作台 | `conversation.view` 的 `fde-stage-workbench`（order `-1000`），另有 API/架构/观测/评估四个 view，按项目与阶段**条件注册** |
| 会话运行态 | `sidebar.right.pane.tab` 的 `fde-runtime-output`；`conversation.session.header.utilities` 的运行控制 |
| 右侧工程坞 | `betterSidebar.registerTab`（文件/编辑器/Git/预览），绕开宿主右栏自成一套 |
| 宿主原生功能 | 自绘 rail 里用 `renderFactorySlot('sidebar.panels')` 嵌宿主的 panel 菜单，不复用宿主侧栏 |
| 视觉与布局 | 自有皮肤/背景设置；`document.body.dataset.fdeWorkbench` 驱动全局 CSS，按 `activePanelId` 在"工作台/原生面板"间切换 |

**值得抄的五点**：

1. **页面控制器 + 返回栈**：`ProjectPageController` 保存 `{open, view, nativeReturn}`；去原生面板时 `suspendForNative()`，回来时 `returnFromNative()`；实验室再维护自己的返回链。界面"从哪来、回哪去"是显式状态，不靠浏览器历史。
2. **状态驱动的条件注册**：`ctx.effect` 订阅 sessions/workspaces/stage，按可见性 reconcile `conversation.view` 的注册与卸载，避免常驻死入口。
3. **一个数据模型，多处投影**：同一套 stage/surface/source controller 喂给 overlay、conversation view、右栏与 header；组件只拿 hooks 与回调，不各自拉数据。
4. **显式的人工边界**："文件可读 ≠ 证据有效 ≠ 人工验收"，在 UI 上分开呈现。对应我们的"物理复开成功 ≠ 主张可信"。
5. **导航全部走服务**：`layout.selectPanel`、`conversation.selectView`、`uiWorkspace.openSession`、`sidebarRight.openTab`，不用 URL 路由。

**不要抄的四点**：

1. **接管外壳**：自绘 rail + backdrop + `body.dataset` 全局样式，还用 `document.querySelectorAll('[data-dsh-toggle-cluster] button')` 找到并点击宿主按钮来收右栏。它成立的前提是"整个 app 是我的"；插件这么做会在宿主升级时碎。
2. **把第三方 `better-sidebar` 当核心依赖**：右侧工程坞和部分座位来自它（`sidebar.panels` / `sidebar.workspaces.projectContext` 在本机 0.33.0 的实时 slot 树里并不存在）。插件级方案必须能在原生宿主上独立工作。
3. **硬 `inject` 一长串服务**：它 `inject = ['slots','locale','sessions','workspaces','conversation','layout','projectMetadata','uiWorkspace','sidebarRight','sidebarRightTabs']`。自打包可行；外装插件少一个服务就整条 entry pending。
4. **条件注册没有兜底**：view 随状态出现/消失，持久化状态可能指向已撤下的 view；它用控制器承担了这部分复杂度，不能只抄"条件注册"四个字。

**结论**：FDE 证明 DSH 的融合上限很高，但代价是 fork、全局 CSS/DOM 约定和第三方侧栏依赖。我们的插件是 DSH 的一个能力面，不是另一个产品外壳，所以采用它的**导航/返回栈纪律**，不采用它的**接管方式**。这反过来强化了 §3 的座位选择。

### 2.3 生态外的成熟做法

| 参照 | 做法 | 对我们的含义 |
|---|---|---|
| [VS Code Views UX 指南](https://code.visualstudio.com/api/ux-guidelines/views) | 视图放进 Sidebar/Panel；能用 Tree View 就别用 Webview；每个 View 必须有图标；View 数量越少越好；名称要短 | 主工作台 = 一个 View，不要为三个 Tab 各开一个入口；数据列表优先树/列表而不是富文本页 |
| [Obsidian Views](https://docs.obsidian.md/Plugins/User+interface/Views) | 自定义视图继承 `ItemView`，注册 view type，挂到 workspace leaf（主区或侧栏），ribbon/command 作为入口 | "视图类型 + 宿主容器 + 入口"三段式；视图身份要与入口成对 |
| [JupyterLab CSS Patterns](https://jupyterlab.readthedocs.io/en/stable/developer/css.html) | 所有包消费主题包定义的 `--jp-*` 变量，功能包不依赖主题包实现；主题可整体替换 | 与 DSH 的 token 契约同构：只消费语义层，才能被主题替换 |
| [MCP Apps (SEP-1865)](https://modelcontextprotocol.org/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) | 工具声明 `ui://` 资源，宿主在沙箱 iframe 渲染，配合主题/尺寸桥接；工具与资源两次注册 | "工具结果里带 UI"已是跨生态标准；但 iframe 是给无法原生渲染的宿主用的，DSH 能渲染 React，就不该退回去用 iframe |

### 2.4 六个共同结论

1. **一个功能是一个座位，不是一个应用。** 入口在宿主导航里，内容在宿主版式里，主题/语言/焦点归宿主。
2. **主页面 + 侧栏详情 + 行内结果，共享同一数据模型。** 三处是同一套视图模型的不同投影，不是三套 UI。
3. **视图身份必须可恢复。** 面板 id、右栏 tab 类型 id、持久化布局记录要么一致，要么有绑定表兜底。
4. **注册即效应。** 随插件卸载一起消失；可选服务用软探测，不要硬 `inject`。
5. **入口和视图成对出现。** 只注册 tab 类型没有打开入口，等于不存在（mneme v0.13.0 的真实事故）。
6. **接管层级要与产品定位匹配。** 装饰/座位级（插件）→ 工作台级（overlay + 自绘导航，需 fork 或强依赖宿主内部约定）→ 产品级（vendored DSH，如 FF-FDE）。越往上控制力越强、升级成本越高；本插件停在座位级。

### 2.5 值得抄的坑（来自 mneme 的源码注释与测试）

- `sidebar.panellist` 的 `id` 必须与 `main` 的 `key` 逐字相同；否则宿主 `layout.selectPanel(id)` 抛 `main panel ... is not registered`。
- `main` 必须**无条件**注册：布局里可能持久化着 `activePanelId`，撤掉 `main` 会让宿主在选面板时抛错；可以按功能开关撤图标，但不能撤 `main`。
- 中列容器只提供 `min-width: 0` 与 `overflow: hidden`，注册者必须自己铺满并自管滚动；右栏打开时中列变窄。
- 硬 `inject` 可选插件会让整个 entry 永久 pending（"1 entry did not activate"），软依赖要用内层探测/`ctx.get`。
- 侧栏图标只交一颗图形，不要再包一层按钮（会出现两个可聚焦元素）。
- 面板 `order` 撞车会被插到别人面板中间；第三方应整体取高位段。

---

## 3. 目标信息架构

```
┌────────────┬──────────────────────────────┬──────────────┐
│ 左侧栏      │ 主列：行业知识面板（main）      │ 右栏：主张详情 │
│            │ ┌──────────────────────────┐ │ ┌──────────┐ │
│ 会话…       │ │ 标题 + workspace/版本状态  │ │ │ 主张      │ │
│            │ │ [知识] [生产] [缺口]       │ │ │ 证据/原文  │ │
│ …          │ ├──────────────────────────┤ │ │ 溯源/PDF   │ │
│ [知识库] ◀──┤ │ 列表 + 详情（可折叠）       │ │ └──────────┘ │
└────────────┴─┴──────────────────────────┴─┴──────────────┘
                     ▲ 深链/打开
       对话里的工具结果卡（knowledge_search / knowledge_get）
```

### 3.1 主工作台（`main` key = `dsh-ik`）

宿主没有为全局面板提供顶栏，所以面板自己画一条**紧凑工具栏**（不是品牌顶栏）：

- 左：标题「行业知识」+ 次级信息（`workspaceId · 当前 Release`，弱化色，单行省略）。
- 右：刷新、打开设置页（`layout.selectPanel` 到设置？不跳转，改为在面板内展示配置；见 3.4）、溢出菜单。
- 下面三段式 Tab：`知识` / `生产` / `缺口`，沿用宿主 Tab 的尺寸与选中态，不另起视觉。

**知识**（默认）

- 顶部一行筛选：搜索框、企业 chips、`只看新增` 开关、基线（对比版本）选择。
- 左列主张卡：主体、时点、模态、diff 徽章、一句话陈述；点击选中。
- 右侧详情：主张全文、Scope 维度、证据列表（引用、页码、物理复开 badge、PDF 链接）、发布/修订信息。
- 窄于约 920px 时切换为"列表 → 详情"钻取（详情顶部返回），不并排。

**生产**

- Run 选择器（多个 Run 时）+ 五步漏斗（Plan / Discover / Compile / Verify / Ledger）+ 计数与耗时；下方按步展开事件/回执。
- 全宽单列，最大内容宽度约 960px，避免漏斗被拉成超宽。

**缺口**

- 四套覆盖率卡片 + 缺口账本表格（分组、条数、原因）；表格在窄宽度下横向滚动，不换行挤字。

### 3.2 右栏详情（`sidebar.right.pane.tab`，类型 `dsh-ik-claim`）

- 打开方式：工具结果卡「在右栏打开」、主面板主张「在右栏打开」、将来的引用链接。
- 单列窄版（右栏 300–420px）：主体/时点/模态 → 陈述 → Scope → 证据（引用 + 页码 + 复开状态 + PDF）→ 发布信息 →「在主面板打开」。
- 页签标题：`主张 · <主体>`（过长截断），标题槽 `sidebar.right.pane.tab.title`。
- **参数读取（P0 实测）**：正文 props 上没有 `tab` / `navigation`，必须用 `props.useTabInfo()`，参数在 `info.tab.navigation.params`；`navigation.revision` 每次重新导航递增。恢复时同样先读它，再回落到本地绑定表。
- **恢复**：宿主只持久化布局记录、不持久化打开参数，需要用一张"tab → 最近一次 claimId/releaseId"绑定表（localStorage，按 tab id 键），恢复后再读。
- 右栏是 session 作用域：它属于"当前会话里正在看的东西"，与全局面板的浏览状态解耦。

### 3.3 工具结果卡（`tool.call.toolview`）

| 工具 | 卡片内容 | 动作 |
|---|---|---|
| `knowledge_search` | 命中数、实体 chips、前 3 条主张（主体/时点/陈述截断/复开状态） | 每条「在右栏打开」；「打开知识面板」 |
| `knowledge_get` | 单条主张 + 一条证据引用 + 复开状态 | 「在右栏打开」「在主面板打开」 |
| `ik_search` | 结果计数 + 前 3 条（引用哈希/页码） | 「在右栏打开」 |
| `ik_iso_status` | 模式、工具数、枚举状态（轻量行） | 无 |

- 必须处理 `preparing` / `start` / `result` 三阶段：未出结果时给一行紧凑骨架，出结果后再渲染卡片。
- **结果形状（P0 实测）**：`result` 阶段的 `block` 是 `ToolResultNode`，结构化输出不在 `meta`（探针为 null）。可用数据是 `block.content`（`output.render` 产出的文本，IK 工具当前是 `JSON.stringify(v)`）、`block.args.chunks`（参数分片，需 join + JSON.parse）、`block.isError`。卡片要写容错解析：`meta` → `content` 里的 JSON 文本 → 纯文本摘要。
- 数据形状不认识时回退到通用工具行，**绝不抛错**（组件抛错会让整个 slot 条目显示错误占位）。
- `WORKSPACE_NOT_CONFIGURED` 等错误映射为带 CTA 的卡片（"去设置"），不把原始错误直接糊在对话里。

### 3.4 设置页（`settings.section` id `dsh-ik`）

- 只读状态：`dbPath`、`workspaceId`、当前 Release、主张/实体/Run/原件计数、最近一次发布。
- 操作：重新检测、打开知识面板、复制配置片段（指向 `cordis.patch.yml` 的 `dsh-ik-host.config`）。
- 未配置态：明确写"在 profile 的 `cordis.patch.yml` 配置 `dbPath`，保存后按宿主提示重载"，不假装可用。
- 配一个 `settings.section.icon`（线稿图标，与侧栏同一套）。

### 3.5 入口规则

- **唯一常驻入口**：左侧栏 `sidebar.panellist` 的 `dsh-ik` 图标（`order: 120`，排在宿主自带 0/10 与社区常用档之后）。
- 删除现在的 `sidebar.footer.action` 按钮；目标宿主（0.2.x）都有 `panellist`，不再做老宿主回落。若以后要兼容更老宿主，再按 mneme 的探测法补回退，且保证同一时刻只有一个入口。
- **会话上下文入口（P3，可选）**：`conversation.session.header.utilities` 放一个紧凑状态 chip：`IK · <release> · <n 条>`，点击打开面板并定位到该 Release；只在已配置、且当前 workspace 有发布时出现。这是"知识跟着项目走"的最轻表达，比再加一个侧栏入口划算。
- **返回语义**：从工具卡/右栏打开面板时，记住 `layout.panelInfo.activePanelId`，面板头部提供"返回对话"；用户点侧栏会话时面板自然让位（宿主行为），不拦截。借鉴 FF-FDE 的返回栈，但不做它的外壳接管（§2.2）。
- **右栏只能从会话内打开（P0 实测）**：主面板打开时没有挂载的会话表面，`sidebarRight.openTab()` 抛 `no session surface is mounted`。因此"在右栏打开"只放在工具卡与会话头；面板内的详情默认内联，不承诺面板 → 右栏。
- `/ik`：已于 2026-12-03 下线；`/api/ik/*` 保留为数据面。

---

## 4. 视觉与交互规范

### 4.1 颜色与材质

| 用途 | 取值 |
|---|---|
| 面板底色 | `--dsw-alias-bg-layer-1`（整页）/ `--dsw-alias-bg-base`（卡片内部） |
| 卡片、浮层 | `--dsw-alias-bg-layer-2` / `--dsw-alias-bg-overlay` |
| 中性描边 | `--dsw-alias-border-l1`（0.5px）/ 强调 `--dsw-alias-border-l2` |
| 文本 | `--dsw-alias-label-primary` / `--dsw-alias-label-secondary` |
| 强调、状态 | `--dsw-alias-brand-primary` / `--dsw-alias-state-{success,warn,error,idle}-primary` |
| 高层表面阴影 | `--dsw-elevation-panel` / `--dsw-elevation-prominent`（与 0.5px border 二选一，不叠加） |

- 禁止 hex、`rgb()`、`white/black` 字面量与自建色板；明暗差异只在 token 不够时用 `light-dark()`。
- 徽章（原 `.pill`）改为"弱底 + 语义文字"的 chip：底用 `color-mix(in srgb, <token> 12%, transparent)` 或直接 `--dsw-alias-bg-layer-2`，字用语义 token；不使用现在的固定浅底色。
- 圆角、行高、间距统一走宿主规范（[ui-radius](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/ui-radius.zh.md)），不自造 `--radius: 10px`。

### 4.2 排版与密度

- 字号只用 12 / 12.5 / 13 / 14，全部与行高成对；数字列用 `font-variant-numeric: tabular-nums`。
- 列表行高 32–36px；间距 4/8/12/16 的 4 倍数；内容区最大宽度 960px（生产/缺口），知识页用满宽（列表 + 详情）。
- 长文本一律 `overflow-wrap: anywhere`；单行信息 `text-overflow: ellipsis`，且 hover 有 title。

### 4.3 状态

- 加载：骨架行（列表 3 行、详情 2 块），不转圈盖整页。
- 空：解释"为什么空"（没有发布 / 筛选无命中 / 未配置），给出下一步动作。
- 错误：一行语义 + 可展开的原始信息；401/404/未配置各有专用文案。
- 刷新：面板重新可见（visibilitychange / 重新挂载）时静默重取；不轮询。

### 4.4 交互与可达性

- Tab 用 `role="tablist"` / `role="tab"` / `aria-selected`，左右方向键切换；列表用 `aria-current`。
- 所有图标按钮有 `aria-label` 与 tooltip；焦点样式用宿主 `:focus-visible`。
- Esc 只关闭自己的临时层（如展开的证据），不抢宿主的 Esc。
- 触屏：hover-only 的操作必须有常显或长按等价入口；`@media (hover: hover)` 包住 hover 规则。
- 尊重 `prefers-reduced-motion`。

### 4.5 图标

- 侧栏/设置统一 24 网格、1.8px 描边、`currentColor` 的线稿图标；不要现在的蓝色方块 "IK" 徽章（侧栏图标是单色导航语义）。
- 建议图形：一叠文档 + 一个节点（"知识库"），或"书页 + 放大镜"；与 mneme 的翻书图标区分。

---

## 5. 技术方案

### 5.1 客户端结构与构建

P1 已按本结构落地（2026-12-02）：`src/plugin/client.js` 已删除，`src/client/**` 经 esbuild 产出 `lib/client.js`，由 `package.json` 的 `exports["./client"]` 指向。新 UI 有 6 个 surface、共享数据层与样式，单文件会到 2k 行以上，所以采用拆源码 + 小构建：

```
src/client/             # P1 已落地
  index.jsx            // exports.apply / exports.inject，注册清单
  Panel.jsx            // 主面板：页头、Tab、状态/未配置引导
  KnowledgeTab.jsx     // 筛选 + 列表 + 详情 + 证据
  PipelineTab.jsx      // 生产漏斗与轨迹
  GapsTab.jsx          // 覆盖率与缺口账本
  ui.jsx               // 本地控件：Tabs、Chip、Empty、Skeleton、ErrorBox、Icon
  data.js              // fetch 封装、useJson、错误分类
  format.js            // 纯函数：diff/覆盖率/时间/截断/高亮（可单测）
  locales.js           // zh / en 字典
  styles.css           // 注入 <style>（前缀 .ik-）
lib/client.js          // esbuild 产物（提交入库，宿主从这里加载）
# P2 新增：claimTab.jsx / toolViews.jsx / EvidenceCard.jsx / surface.js / claimBindings.js
# P3 新增：settings.jsx
```

- `surface.js` 只管导航状态：`{ panelOpen, releaseId, selectedClaimId, lastPanelId }`；工具卡/右栏点"打开面板"时先把 `layout.panelInfo.activePanelId` 记成 `lastPanelId`，面板头的"返回对话"用它回去；不碰 DOM、不接管布局。

- 构建：`esbuild`（devDependency）把 `src/client/index.js` 打成 CJS bundle，`external: ['react','react-dom','react/jsx-runtime']`，再用一个小包装器塞进 `window.__ModuleLoader__.load({ id, factory })`；factory 保持无副作用，`apply` 里注册的一切都挂在 `ctx.effect` 上。
- `package.json`：`exports['./client'] → ./lib/client.js`；`files` 增加 `lib/`；`dsh.client.inject` 只用于**激活顺序**（`@deepseek-ai/dsh-client-ui-sidebar`、`@deepseek-ai/dsh-client-ui-sidebar-right`），不 import 它们的运行时。
- 加 `npm run build:client` 与 `--check`（重新构建到临时目录比对哈希），并在 `npm run check` 里跑，防止 `lib/client.js` 落后于源码。
- 备选（零构建）：沿用 mneme 的 `h()` 手写单文件。省掉工具链，但 2k 行单文件 + 无 JSX 的可读性差；只在"绝对不想引入 devDependency"时选。

### 5.2 注册清单

| slot | id / key | order | 说明 |
|---|---|---|---|
| `sidebar.panellist` | `dsh-ik` | 120 | 侧栏图标（唯一常驻入口） |
| `main` | `dsh-ik` | — | 主面板；**无条件注册** |
| `sidebar.right.pane.tab` | `dsh-ik-claim` | — | 右栏详情正文（keyed） |
| `sidebar.right.pane.tab.title` | `dsh-ik-claim` | — | 右栏页签标题（keyed） |
| `sidebarRightTabs.register` | id/kind `dsh-ik-claim` | — | 类型注册（`multiple: true`，可同时开多条） |
| `tool.call.toolview` | `knowledge_search` / `knowledge_get` / `ik_search` / `ik_iso_status` | — | 对话内结果卡（keyed） |
| `settings.section` | `dsh-ik` | 120 | 设置页 |
| `settings.section.icon` | `dsh-ik` | 120 | 设置导航图标 |

要点：

```js
// 硬依赖只留 slots + locale；其余服务软探测，避免 entry 永久 pending
exports.inject = ['slots', 'locale']

exports.apply = (ctx) => {
  const t = ctx.locale.bind('dsh-ik')
  ctx.effect(() => ctx.locale.register('dsh-ik', { zh, en }), 'dsh-ik: locale')

  // 侧栏图标 + 主面板：id 与 key 必须逐字相同
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: 'dsh-ik', order: 120, label: () => t('panel.title'),
  }, PanelGlyph))
  ctx.slots.register({ name: 'main', key: 'dsh-ik' }, MainPanel)   // 无条件

  // 右栏：类型注册 + 正文/标题两处 keyed 座位
  const tabs = ctx.get('sidebarRightTabs')
  if (tabs) {
    tabs.register({ id: 'dsh-ik-claim', kind: 'dsh-ik-claim', multiple: true,
      title: () => t('claim.tab'), priority: 'extension' })
    ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
      { name: 'sidebar.right.pane.tab', key: 'dsh-ik-claim', inject: (sessionId) => ({ sessionId }) }, ClaimTab))
    ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
      { name: 'sidebar.right.pane.tab.title', key: 'dsh-ik-claim' }, ClaimTabTitle))
  }
  // 打开：ctx.get('sidebarRight')?.openTab('dsh-ik-claim', { params: { claimId, releaseId } })
}
```

- 打开主面板：`ctx.get('layout')?.selectPanel('dsh-ik')`（工具卡/右栏的"打开知识面板"）；服务缺失就隐藏按钮。
- 打开右栏：`ctx.get('sidebarRight')?.openTab(...)`；缺失就只保留"在主面板打开"。
- 右栏类型注册要幂等（宿主对重复类型 id 会抛）；类型与正文分别兜异常，生命周期不同。

### 5.3 数据面

- 保留 `/api/ik/*`，不改写语义；客户端只读。
- 建议新增一个 `GET /api/ik/claims/:id`（单条详情，右栏用，避免为一条主张拉整版列表）；可选 `GET /api/ik/config`（若 `status` 已够用就不加）。
- 客户端 `data.js`：`fetch` + `AbortController`；按 `(releaseId, compareReleaseId, entityId, q)` 做内存缓存；错误分类为 `unconfigured` / `not_found` / `http` / `network`；面板可见或重新挂载时静默刷新。
- 不在渲染里 `innerHTML`；当前引文高亮用字符串拼接 + `esc()`，React 版改为"按引文切段渲染 `<mark>`"，避免 XSS 面。
- 大列表：当前 30 条主张，无虚拟化需求；视图模型预留 `pageSize`（默认 50，"显示更多"），超过 300 条时再评估。

### 5.4 生命周期与兼容

- 样式用 `ctx.effect` 注入/移除 `<style>`（前缀 `.dshik-`），不读写宿主 DOM 主题属性，不新增第二个渲染根。
- 所有注册都挂在 `ctx` 或其 inject 回调上；卸载即移除面板、图标、tab、卡片、设置页。
- **不做外壳接管**：不自绘全局导航/backdrop、不写 `body.dataset` 或全局 CSS、不 `querySelector` 宿主控件再 `.click()`、不依赖 `better-sidebar` 的私有座位。所有导航只走 `layout` / `sidebarRight` / `conversation` 的公开服务（FF-FDE 的反面教材，§2.2）。
- `main` 无条件注册；图标/设置入口可按配置开关（若将来有"仅团队"开关）。
- 宿主版本目标：0.2.x（当前 `0.2.2-rc.5`）。老宿主不做回落。
- 生效方式：客户端 bundle 由宿主在启动时扫描/提供，**改完需重启 3080 进程**；只有 `pnpm run dev:web` 同时跑着时客户端插件才免刷新热更。提案阶段不要承诺"保存即生效"。

### 5.5 测试与验收

- 纯函数（format/diff/覆盖率/错误分类）→ `node --test`，与现有 294 项同风格。
- 注册契约：用假 `window.__ModuleLoader__` 加载 `lib/client.js`，假 `ctx` 记录 `slots.register` 调用，断言 8 个座位齐全、`main.key === panellist.id`、`inject` 只含 `slots/locale`、卸载后全部 dispose。
- 构建新鲜度：`build:client --check` 比对产物哈希。
- 视觉验收（人工/截图）：亮/暗、中/英、三 Tab、未配置、空、错误、右栏恢复、工具卡三阶段、键盘 Tab 顺序。
- 现有 `plugin-ui.test.mjs` 继续覆盖 `/api/ik` 与 `/ik` 路由；新增客户端测试不替换它。

---

## 6. 分阶段计划

| 阶段 | 内容 | 验收 | 规模 |
|---|---|---|---|
| **P0 决策 + 探针**（✅ 2026-12-02） | ADR 0011；4 个座位 + 参数通道 + 工具结果形状；发现右栏只能从会话内打开 | [P0 报告](../../experiments/ui-probe/README.md)：图标/面板/右栏/工具卡/设置页全部通过，契约测试 3/3 | 已完成 |
| **P1 主工作台**（✅ 2026-12-02） | 构建链 + `main`/`panellist` + 知识 / 生产 / 缺口三 Tab + token + locale；删除弹窗与 iframe | `client-ui.test.mjs` 5/5；`npm run check` 299/299；独立 profile 实测 3 条主张与 Diff；无硬编码色 | 已完成 |
| **P2 对话融合**（✅ 2026-12-02） | 右栏 claim tab（含绑定表）+ 5 个工具结果卡 + 打开/返回动作 | 真实 `knowledge_search` 命中 3 条；卡片 → 右栏 → 主面板 → 返回对话通过；刷新后页签恢复 | 已完成 |
| **P3 设置与引导**（✅ 2026-12-02） | `settings.section` + 图标 + 数据源状态 + 配置片段/复制 + 打开面板/旧页 + 未配置引导 | 独立 profile 实测状态与计数正确、打开面板成功；未做会话头 chip 与插件详情块（可选，留 P4） | 已完成 |
| **P4 打磨**（✅ 2026-12-02） | Tab/列表键盘、窄屏钻取、列表分页、live region、证据文案区分、暗色实测；`/ik` 后于 2026-12-03 下线 | 键盘/窄屏/暗色实测通过；无 slot 错误；全仓 300/300 | 已完成 |
| **可选入口**（✅ 2026-12-03） | 会话头状态 chip + 插件详情页状态块 | chip 显示 `IK · r3 · 3` 并可打开面板；详情块只对本插件显示 | 已完成 |

顺序理由：先证明座位成立（P0），再迁移已有信息架构（P1），然后做真正产生"融合感"的对话侧（P2）；设置页依赖状态接口，放后面。

---

## 7. 风险与回退

| 风险 | 影响 | 应对 |
|---|---|---|
| 中列宽度随右栏/侧栏变化 | 三栏知识页被挤坏 | 容器 `min-width:0; overflow:hidden`，自己铺满；<920px 切钻取；用百分比/`minmax()`，不写死宽度 |
| `order` 与其他插件撞车 | 图标插到别人面板中间 | 取 120 档并写进契约；不依赖顺序做分组 |
| `main` key 与 `panellist` id 不一致 | 点图标抛 `main panel ... is not registered` | 常量单一来源 + 契约测试断言两者相等 |
| 布局持久化了 `activePanelId` | 撤 main 会抛错 | main 无条件注册（mneme #562 教训） |
| 重复入口 | 侧栏两个"知识" | 只注册 panellist；删 footer 按钮；不做双入口 |
| 构建产物过期 | 改了源码 GUI 不变 | `build:client --check` 进 `npm run check`；产物入库 |
| 宿主 token 不在 `Theme.listTokens` 里 | 引用了不存在的变量 → 样式透明/继承错 | 只用已验证 token；新增 token 先跑 inspect 确认；测试里断言用到的 token 都在允许清单 |
| 右栏参数不持久化 | 刷新后详情空白 | localStorage 绑定表（tab id → claimId/releaseId），恢复后回读 |
| 工具卡在 `start` 阶段拿不到 args | 卡片闪错/空白 | 三阶段分别渲染；结果未到只给骨架；解析失败回退通用行 |
| 生效需重启 3080 | 用户以为没生效 | 文档与状态页写清；开发时用独立端口验证，不赌 HMR |
| 与"不做独立 Web UI"的旧决策冲突 | 评审争议 | ADR 0011 明确"仅宿主内只读座位，不新增独立应用/端口" |
| 照搬 FF-FDE 的工作台外壳 | 宿主升级即碎；与宿主导航重复 | 停在座位级；只借返回栈与状态驱动注册；不接管 `document` 与布局 |
| 依赖 `better-sidebar` 私有座位 | 该插件升级/卸载后入口消失 | 不作为核心依赖；只用原生 slot，必要时软探测 |

---

## 8. 待确认的决策

1. **主工作台位置**：`main` 全局面板（推荐）还是 `conversation.view`（会话内视图）？推荐前者：知识资产是全局的，不该绑定某个会话；后者会占掉对话视图切换位。FF-FDE 用前者承载全局页、后者承载项目阶段页，正好说明"全局资产 → main，会话阶段 → view"。
2. **`/ik` 去留**：2026-12-03 决定直接删除，`/api/ik/*` 保留。
3. **构建方式**：esbuild 构建（推荐，源码可拆可测）vs 零构建单文件（不引入 devDependency）。
4. **命名与图标**：侧栏叫"行业知识"还是"知识库"；图标用"文档+节点"还是"书+放大镜"。
5. **侧栏档位**：120（推荐）还是 200/300，是否需要给未来的第二个面板留位。
6. **是否要"在对话中提问"反向入口**（P4）：从主张跳回对话并预填问题。
7. **是否需要工作台级接管**（FF-FDE 路线，overlay + 自绘导航）：推荐否。除非产品目标从"DSH 的知识能力面"变成"独立的交付工作台"，否则 fork、全局 CSS 与 DOM hack 的成本不划算。

---

## 9. 参考

- DSH Slots：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/slots.zh.md>
- DSH Web UI 样式参考：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/web-styling.zh.md>
- DSH 圆角规范：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/ui-radius.zh.md>
- ADR 0011（本仓库）：[0011-in-host-readonly-ui.md](../adr/0011-in-host-readonly-ui.md)
- P0 探针（本仓库）：[experiments/ui-probe](../../experiments/ui-probe/README.md)
- FF-FDE Delivery Workbench：<https://github.com/fufankeji/FF-FDE-Delivery-Workbench>
  - 客户端入口：<https://github.com/fufankeji/FF-FDE-Delivery-Workbench/blob/main/upstream/deepseek-harness/packages/client/ui-fde-project/src/client/index.ts>
  - 页面控制器（返回栈）：<https://github.com/fufankeji/FF-FDE-Delivery-Workbench/blob/main/upstream/deepseek-harness/packages/client/ui-fde-project/src/client/page-controller.ts>
  - 自绘导航：<https://github.com/fufankeji/FF-FDE-Delivery-Workbench/blob/main/upstream/deepseek-harness/packages/client/ui-fde-project/src/client/WorkbenchNavigation.tsx>
  - 装配清单：<https://github.com/fufankeji/FF-FDE-Delivery-Workbench/blob/main/upstream/deepseek-harness/packages/bundle/web-app/cordis.patch.yml>
- mneme：<https://github.com/slow-stack/mneme>
- dsh-plugin-catalog：<https://github.com/1447714306-sys/dsh-plugin-catalog>
- dsh-panel-layout：<https://github.com/devome/dsh-panel-layout>
- better-sidebar：<https://github.com/omdsh-dev/DSH-better-sidebar>
- awesome-dsh-plugins：<https://github.com/jqueryscript/awesome-dsh-plugins>
- VS Code Views UX：<https://code.visualstudio.com/api/ux-guidelines/views>
- Obsidian Views：<https://docs.obsidian.md/Plugins/User+interface/Views>
- JupyterLab CSS Patterns：<https://jupyterlab.readthedocs.io/en/stable/developer/css.html>
- MCP Apps (SEP-1865)：<https://modelcontextprotocol.org/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp>