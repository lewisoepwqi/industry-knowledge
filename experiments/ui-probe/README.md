# P0 座位探针 · 结果报告

- 日期：2026-12-02
- 目标：在真实 DSH Web 宿主上验证 [UI 融合方案](../../docs/planning/ui-integration-plan.md) 的四个界面座位与参数通道，作为 P1 动工前的去风险步骤
- 结论：**通过**。四个座位全部可注册、可打开；参数与工具结果的数据形状已实测确认；发现 3 处方案需要修正的约束

## 环境

| 项 | 值 |
|---|---|
| DSH | `0.2.2-rc.5`（Host 与 Client 同版） |
| Node | `24.19.0` |
| profile | `ik-ui-probe`，由 `--from-default-profile web` 生成，只装本探针 |
| 端口 | `3081`（**未触碰日常 3080**） |
| 浏览器 | `google-chrome --headless=new` + CDP（`tools/cdp.mjs`） |
| 临时会话 | 已归档（测试完成后从活动列表移除） |

## 结构

```
experiments/ui-probe/
  package.json          # @local/dsh-ik-ui-probe：bundle patch + dsh.client
  cordis.patch.yml      # 只插入一行宿主 row
  plugin/index.mjs      # 注册 ik_probe_echo（产生真实工具结果）
  client.js             # 四个座位 + 手写 h()（P0 不引入构建）
  test/contract.test.mjs# 假 loader/ctx 的注册契约测试（3/3）
  tools/cdp.mjs         # Chrome CDP 小驱动（text/labels/eval/click/wait/shot/type）
  evidence/*.png        # 面板 / 右栏 / 设置页截图
```

## 复现

```bash
# 1. 独立 profile（不碰 web）
dsh --profile ik-ui-probe --from-default-profile web --dump-config >/dev/null
dsh plugin --profile ik-ui-probe add "$PWD/experiments/ui-probe"

# 2. 启动（前台或后台；只监听本机）
dsh --profile ik-ui-probe --port 3081 --no-open

# 3. 打开启动日志里的带 token 链接，或
#    google-chrome --headless=new --remote-debugging-port=9222 \
#      --user-data-dir=/tmp/ik-chrome-profile "http://127.0.0.1:3081/?token=…"

# 4. 契约测试
node --test experiments/ui-probe/test/contract.test.mjs
```

## 逐项结果

| 座位 | 断言 | 结果 |
|---|---|---|
| `sidebar.panellist` + `main` | 侧栏出现 `IK probe`，点击后主列渲染 `IK probe · P0`；`main.key === panellist.id` | ✅ |
| 主题 token | 面板/卡片背景、文字、描边、强调色取自 `--dsw-alias-*`，计算样式非空 | ✅ |
| `sidebar.right.pane.tab` | 类型注册 + body/title keyed 座位；点击会话头 `Knowledge probe` 打开页签，正文出现 | ✅ |
| 右栏参数 | `openTab(kind, { params })` 的 `claimId` 经 `useTabInfo().tab.navigation.params` 到达正文（`claim:probe:header` / `claim:probe:tool`） | ✅ |
| `tool.call.toolview` | 新建会话调用 `ik_probe_echo`，卡片按 wire name 命中，`Phase: result`，读到 `isError/args/content` | ✅ |
| 工具卡 → 右栏 | 卡片按钮打开右栏，claimId 变为 `claim:probe:tool` | ✅ |
| `settings.section` + icon | 设置导航出现 `IK probe`，点击渲染探针设置页 | ✅ |
| 卸载/清理 | 归档临时会话；停 3081 后 3080 不受影响 | ✅ |

![主面板](evidence/ik-p0-panel.png)
![右栏页签](evidence/ik-p0-tab.png)
![设置页](evidence/ik-p0-settings.png)

## 关键发现（P1 必须按这个改）

1. **右栏正文不通过 props 拿参数。**
   body 收到的 props 只有 `sessionId`、`useTabInfo` 等标准钩子，没有 `tab` / `navigation`。正确路径是：
   ```js
   const info = props.useTabInfo()
   const params = info.tab.navigation.params ?? {}
   ```
   返回值结构：`{ sidebar: {expanded, fullscreen}, panel: {id, isFloating}, tab: TabRecord & {visible, navigation, signal, actions} }`。

2. **全局面板里不能开右栏。**
   主面板打开时没有挂载的会话表面，`ctx.get('sidebarRight').openTab()` 抛 `sidebarRight: no session surface is mounted`。右栏入口只能放在会话内（工具卡、会话头、或先 `uiWorkspace.openSession` 并等一帧）。P1 的面板详情默认内联展示，不承诺"面板 → 右栏"。

3. **工具结果的数据形状与方案假设不同。**
   `result` 阶段的 `block` 是 `ToolResultNode`：
   - `content: ContentBlock[]`：工具 `output.render` 产出的文本（我们的 IK 工具目前就渲染 `JSON.stringify(v)`，可直接解析）；
   - `args: { chunks: string[], sealed: boolean }`：参数是分片文本，需要 `chunks.join('')` 再 `JSON.parse`；
   - `meta?: unknown`：本探针为 `null`，不能依赖它拿结构化输出；
   - `isError`、`call`、`subCalls` 等。
   因此 P1 的工具卡要写一个容错解析器：优先 `meta`，否则解析 `content` 里的 JSON 文本，再否则显示纯文本摘要。

4. **折叠的工具组 `innerText` 为空、`textContent` 有值。**
   自动化断言要用 `textContent`（`tools/cdp.mjs` 的 `wait` 目前用 `innerText`，P1 验证脚本应改）。

5. **locale / label 生效方式确认。**
   `label: () => t('panel.title')` 在英文宿主显示 `IK probe`，中文宿主应显示「IK 探针」；侧栏图标只交一颗 SVG，宿主包 button/aria-label/Tooltip，验证一致。

## 清理

```bash
# 停探针（只杀该进程，不影响 3080）
pkill -f "^node .*dsh --profile ik-ui-probe"

# 不再需要时移除探针与 profile
dsh plugin --profile ik-ui-probe remove @local/dsh-ik-ui-probe
rm -rf ~/.dsh/profiles/ik-ui-probe
```

> 本包只用于 `ik-ui-probe`；不要装进日常 `web` profile（会多一个侧栏入口与一个诊断工具）。
## P1 验证（2026-12-02）

P0 之后，真实插件（不是探针）按方案完成 P1：`src/plugin/client.js` 删除，`src/client/**` 经 esbuild 产出 `lib/client.js`，主面板改为 `sidebar.panellist` + `main`，三 Tab 原生渲染。

### 准备 demo 库

```bash
node experiments/ui-probe/tools/make-fixture.mjs
# → experiments/ui-probe/fixtures/ik-ui-demo.sqlite（被 .gitignore 忽略，不入库）
```

库内含 `workspace:ui-demo`、`release:workspaceuidemo.r2`（2 条主张）与 `r3`（+1 条新增）、2 个主体、2 条证据。

### profile 指向 demo 库

`~/.dsh/profiles/ik-ui-probe/cordis.patch.yml` 追加：

```yaml
- id: dsh-ik-host
  name: dsh-industry-knowledge
  config:
    mode: host
    dbPath: /home/lewis/coding/dsh-industry-knowledge/experiments/ui-probe/fixtures/ik-ui-demo.sqlite
    workspaceId: workspace:ui-demo
```

然后 `dsh --profile ik-ui-probe --port 3081 --no-open`，打开日志里的 token 链接。

### 结果

| 检查 | 结果 |
|---|---|
| 侧栏出现 `Industry knowledge`，点击打开主面板 | ✅ |
| 面板读 `workspace:ui-demo · release:workspaceuidemo.r3`，3 条主张 | ✅ |
| 基线默认 `r2`，「Added only」筛出 1 条新增 | ✅ |
| 详情：陈述 / Scope（Entity、Industry、Valid time）/ 证据 / 来源 | ✅ |
| 证据页：未挂载原件时显示 `Not verified` 与提示，不伪造复开 | ✅ |
| 生产 Tab：Run 选择器 + 5 步漏斗 + 空表状态 | ✅ |
| 缺口 Tab：四套覆盖率 + 空问题槽状态 | ✅ |
| 主题：面板背景/文字取 `--dsw-alias-*`；无 slot 错误、无 crash | ✅ |
| 未配置 `dbPath`：面板显示配置片段与 profile 路径 | ✅（代码路径） |
| 全仓 `npm run check` | ✅ 299/299 tests、110/110 verify、build check |
| `client-ui.test.mjs` | ✅ 5/5 |

截图：[知识页](evidence/ik-p1-knowledge.png) · [生产页](evidence/ik-p1-pipeline.png) · [缺口页](evidence/ik-p1-gaps.png)

> 验证结束后 3081 已停，3080 未动。P2 继续用同一 profile 验证右栏与工具卡。

## P2 验证（2026-12-02）

P2 在同一 profile 上验证右栏页签与工具结果卡（真实插件 + demo 库）。

### 结果

| 检查 | 结果 |
|---|---|
| 真实调用 `knowledge_search`（query=OSAT） | ✅ 命中 3 条，卡片列出 claim id、采信状态与「Open in right tab」 |
| 工具卡 → 右栏 | ✅ 打开 `dsh-ik-claim` 页签，claimId=`claim:factory.ui.1` |
| 右栏内容 | ✅ 陈述 / Scope（Entity、Industry、Valid time）/ 证据 / 来源 |
| 页签标题 | ✅ `Claim · claim:factory.ui.1` |
| 右栏 → 主面板 | ✅ 主面板打开并自动选中该主张（pending claim 通道） |
| 主面板 → 返回对话 | ✅ `Back to chat` 回到会话，右栏保留 |
| 刷新恢复 | ✅ 重新加载页面后页签仍显示 claim 1（localStorage 绑定） |
| 稳定性 | ✅ 无 `[data-slot-error]`、无 crash |

截图：[会话 + 工具卡 + 右栏](evidence/ik-p2-conversation.png) · [主面板定位到主张](evidence/ik-p2-panel.png)

### 实现要点

- 右栏参数：`useTabInfo().tab.navigation.params`；恢复：`claimBindings.js` 以 tab id 为键写 localStorage。
- 工具结果：`parseToolOutput` 依次尝试 `block.meta` → `block.content` 拼文本后 `JSON.parse` → 纯文本；参数用 `block.args.chunks.join('')`。
- 深链：`surface.js` 保存一次待选 claim，主面板挂载或已挂载时消费并切到详情。
- 测试会话：验证完成后已归档；3081 已停，3080 未动。

## P3 验证（2026-12-02）

设置页与引导：

| 检查 | 结果 |
|---|---|
| 设置导航出现「Industry knowledge」并打开独立一节 | ✅ |
| 状态卡 | ✅ `workspace:ui-demo`、dbPath、当前 r3、最新 r3 |
| 计数 | ✅ 3 主张 / 2 实体 / 1 运行 / 1 原件 / 3 发布 |
| 配置片段 | ✅ 完整 `dsh-ik-host` YAML；复制在无用户手势的 headless 环境被拒（真实点击走剪贴板 API；已有 textarea 回退） |
| 打开知识面板 | ✅ 从设置页切到主面板 |
| 旧版只读页 | ✅ `/ik` 链接保留 |
| 未配置态 | ✅ 复用面板同款指引（代码路径，P1 已验证） |

截图：[设置页](evidence/ik-p3-settings.png)

> 插件详情页状态块与会话头状态 chip 未做（方案中的可选 P4 项）。3081 已停，3080 未动。

## P4 验证（2026-12-02）

| 检查 | 结果 |
|---|---|
| Tab 键盘 | ✅ 焦点在 `Knowledge` 时按 → 切到 `Production`，roving tabindex 正确 |
| 列表键盘 | ✅ 首条聚焦后按 ↓ 选中第二条并跟随焦点 |
| 窄屏（820×900） | ✅ 默认只显示列表；点主张后切到详情并露出返回；再返回列表 |
| 暗色主题 | ✅ 面板 `rgb(35,35,36)`、卡片 `rgb(21,21,23)`、文字近白；token 自动跟随 |
| 列表分页 | ✅ 超过 100 条显示「显示更多」（fixture 数据量小，代码路径） |
| 文案区分 | ✅ 「未挂载原件」与「原页中未定位到该引文」分开 |
| `/ik` | ✅ 保留为诊断/外链，设置页标注为旧版只读页 |

截图：[暗色面板](evidence/ik-p4-dark.png) · [窄屏详情](evidence/ik-p4-narrow.png)

> 可选未做：会话头状态 chip、插件详情页状态块。3081 已停，3080 未动。

## 可选入口（2026-12-03）

| 入口 | 结果 |
|---|---|
| 会话头 chip | ✅ 显示 `IK · workspaceuidemo.r3 · 3`，aria-label 完整；点击打开主面板 |
| 插件详情块 | ✅ 仅当 subject 是 `dsh-industry-knowledge` 时显示；含 workspace / release / dbPath / 计数与两个入口 |
| 负例 | ✅ 其他包的详情 subject 返回 null（契约测试） |

截图：[会话头 chip](evidence/ik-p5-chip.png) · [插件详情块](evidence/ik-p5-plugin-detail.png)
