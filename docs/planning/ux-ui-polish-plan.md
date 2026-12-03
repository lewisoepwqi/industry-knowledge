# UX/UI 打磨与右栏产物副驾 · 实施计划

- 日期：2026-12-03
- 目标：在现有 AI-native 底座协议（`render_judgment_card`、`render_comparison_matrix`、`render_deliverable_card`、`knowledge_diff`、`knowledge_research`）之上，集中打磨 **右栏产物副驾 + 智能自动展开**、**卡片信息减噪**、**文案去技术腔**、**交互反馈** 与 **Agent 正文协同减噪**。
- 约束：
  1. 严格遵守 [ADR 0011](../adr/0011-in-host-readonly-ui.md)：所有样式只消费 `--dsw-alias-*` 语义 token，**严禁**任何 hex（`#...`）、`rgb()`、`white/black` 字面量；不接管宿主外壳、不硬 `inject` 可选服务。
  2. 中英文词条（`src/client/locales.js`）必须 100% 齐全，不出现硬编码中文。
  3. 改完客户端源码后必须执行 `npm run build:client` 更新 `lib/client.js`，并确保 `npm_config_cache=/tmp/npm-cache npm run check` 与 `node tools/poc-walkthrough.mjs` 全部通过。

---

## 工作流 1：右栏升级为「知识产物副驾」+ 智能自动打开

**涉及文件**：`src/client/index.jsx`、`src/client/artifactTab.jsx`（新增）、`src/client/surface.js`、`src/client/toolViews.jsx`

1. **注册右栏产物页签类型 `dsh-ik-artifact`**（`src/client/index.jsx`）：
   - 在 `ctx.inject(['sidebarRightTabs'], scope => ...)` 中注册 `dsh-ik-artifact`（`multiple: false`，避免每次新产物开一堆重复 Tab），同时注册 `sidebar.right.pane.tab` 与 `sidebar.right.pane.tab.title`（`key: 'dsh-ik-artifact'`）。
   - 提供 `openArtifact({ kind, title, payload, callId })` 回调（通过 `ctx.get('sidebarRight')?.openTab('dsh-ik-artifact', { params: { kind, title, payload, callId } })` 打开；若 `sidebarRight` 不可用则安全降级静默返回 `{ ok: false }`，绝不抛错）。
   - 同时保留 localStorage 绑定表（参考 `claimBindings.js`）缓存最近一次产物，防止宿主刷新后参数丢失。

2. **实现 `ArtifactTab` 与右栏内「产物 ⇄ 原文」无缝下钻**（`src/client/artifactTab.jsx`）：
   - 支持渲染 5 类产物：
     - `comparison_matrix`：横向对比矩阵（可滚动表格、状态徽章、每格点「看原文」、一键「复制 Markdown」）；
     - `deliverable_card`：可交付简报（`[知识]/[推理]/[缺口]` 标签、待审提醒、建议访谈问题、一键「复制 Markdown 简报」）；
     - `research_result`：研究沉淀待审清单（列出本次新增的 `pending_review` 条目，支持逐条看原文与当场「签字发布 / 退回」）；
     - `release_diff`：版本影响变更（30 秒摘要、4 类计数、变更列表）；
     - `judgment_card`：完整判断卡（结论、范围、证据、缺口「去补」）。
   - **内联下钻原文**：在 `ArtifactTab` 内点击任意一条「看原文」，直接在当前右栏切换渲染 `<ClaimTab>` 详情，并在顶部显示一个醒目的 **「← 返回产物」** 按钮，点一下即可回到刚才的产物视图。
   - 顶部工具栏右侧提供一个小巧的 **「自动跟随新产物」** 开关（`localStorage` 持久化，默认开启 `true`）。

3. **智能自动打开与防刷屏护栏**（`src/client/toolViews.jsx`）：
   - 在 `ToolView` 中，当 `phase === 'result'` 且 `!block.isError` 时，通过 `useEffect` 判断是否自动打开右栏：
     - **触发自动打开的工具**：
       - `render_comparison_matrix`
       - `render_deliverable_card`
       - `knowledge_research`（仅 `value?.mode === 'execute'`）
       - `knowledge_diff`（仅 `Number(value?.counts?.total ?? 0) > 0`）
       - `render_judgment_card`（当 `localStorage` 中「自动跟随新产物」为开启状态时）
     - **绝不自动打开的工具**：`knowledge_search`、`industry_knowledge`、`ik_iso_status`、`knowledge_research(mode === 'preview')`。
     - **去重与历史回放护栏**：按 `props.callId`（无 `callId` 时用 `toolName + JSON.stringify(value).slice(0, 80)` 兜底）记录到 `sessionStorage` 集合中；**已经自动展开过的 `callId` 绝不重复强弹**（刷新页面或切回历史会话时不会乱弹）。
   - 在每张支持推右栏的工具卡上，始终保留一个清晰的 **「在右栏查看」** 按钮，方便用户关闭右栏后随时手动点回。

---

## 工作流 2：对话卡片减噪与隐藏内部 ID

**涉及文件**：`src/client/toolViews.jsx`、`src/client/claimTab.jsx`、`src/client/KnowledgeTab.jsx`

- **正面隐藏 `claim:ir.xxx` / `ev:ir.xxx` 等内部编号**：
  - 判断卡、搜索卡、研究结果卡、交付简报卡、主面板列表行正面不再直接平铺 `claim:ir.xxx` 等机器 ID，改为在按钮的 `title` 属性或右栏/详情最底部的「溯源信息」中保留。
- **强化视觉层级**：
  - 第一眼只突出：**状态徽章（能不能直接引用） → 核心结论/陈述 → 适用范围 → 主动作按钮（看原文 / 去补 / 在右栏查看 / 复制 Markdown）**。

---

## 工作流 3：文案全面“去技术腔”

**涉及文件**：`src/client/locales.js`

- 清理面向顾问的 `zh` / `en` 文案中的工程术语：
  - 将「有采信证据 / Admitted support」「Claim」「Release」等替换为「有原文依据 / Verified quote」「结论 / Finding」「版本 / Version」等自然咨询用语；
  - 为各状态补充更清晰的“可引用程度”提示（如「已核验（可直接写进交付）」「待人工确认（仅供内部参考）」）。

---

## 工作流 4：交互反馈与视觉精修

**涉及文件**：`src/client/KnowledgeTab.jsx`、`src/client/claimTab.jsx`、`src/client/toolViews.jsx`、`src/client/styles.css`

1. **审核签字交互增强**：
   - 在「签字发布 / 退回」上方增加一个可选的单行审核备注输入框（placeholder：`可选：填写审核意见或退回原因`）；
   - 操作成功后展示内联成功反馈提示（如 `已签字发布到最新版本`），2.5 秒后自动淡出或保留到下次切换。
2. **研究进度条可视化**：
   - `ResearchProgressBody` 改为清晰的横向 5 步里程碑指示（规划 → 检索 → 编译 → 核验 → 沉淀），当前步骤高亮。
3. **CSS 规范**：所有新增/调整样式写入 `src/client/styles.css`，严格只用 `--dsw-alias-*` 变量。

---

## 工作流 5：Agent 正文与右栏产物协同减噪

**涉及文件**：`src/plugin/index.mjs`、`cordis.patch.yml`

- 更新 `render_judgment_card`、`render_comparison_matrix`、`render_deliverable_card`、`knowledge_diff` 的工具 `description` 及 `cordis.patch.yml` 的 `ik-consulting` 提示词：
  - 告知 Agent「完整结构化表格/简报/判断卡已自动呈现于右侧知识副驾栏，对话正文只需给出 2–3 句核心导读与下一步建议，不要把整张大表或完整条目再重复输出一遍」。

---

## 验收标准

1. `spec/v1/tests/p3a/client-ui.test.mjs` 更新断言，覆盖新增 `dsh-ik-artifact` 右栏页签类型、body/title slot 注册以及全部 `TOOL_VIEW_KEYS`。
2. `src/client/styles.css` 无任何 hex（`#`）或 `rgb(`/`rgba(` 字面量。
3. `npm run build:client` 后 `npm_config_cache=/tmp/npm-cache npm run check`（含 `verify`、`test`、`probes`、`exp2:sample`、`build:client --check`、`verify:package`）与 `node tools/poc-walkthrough.mjs` 全部通过。
