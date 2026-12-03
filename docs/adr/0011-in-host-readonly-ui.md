# ADR 0011 · 界面驻留在宿主座位内（P0 已验证）

- 状态：已接受（2026-12-02，P0 探针通过）
- 关联：[UI 融合方案](../planning/ui-integration-plan.md)、[P0 探针](../../experiments/ui-probe/README.md)、[design-review](../reviews/design-review.md) §6
- 取代：design-review §6 中「独立 Web UI 维持不做」的**执行边界**（仍不做独立应用/端口，但允许宿主内只读座位）

## 背景

2026-12-02 上线的只读前端是一个宿主内模态 + `iframe /ik` 的自包含 SPA。它能用，但：

- iframe 收不到宿主主题、暗色、`ctx.locale`；
- 自建顶栏/Tab/配色与宿主 chrome 重复，21 处硬编码颜色；
- 入口只有侧栏脚部按钮，主张不可寻址，对话里检索完看不到结果。

DSH 的扩展规则要求功能插件通过 slot 贡献 React 内容，样式只消费 `--dsw-alias-*`，语言走 locale 服务；官方插件实践明确反对"Host 输出 HTML 页面再 iframe 嵌入"。同生态的 FF-FDE 走了另一条路（vendored DSH + overlay 工作台），证明上限的同时也暴露了 fork、全局 CSS/DOM hack 与第三方侧栏依赖的代价。

## 决策

`dsh-industry-knowledge` 的只读界面驻留在**宿主既有座位**内，停在该插件的产品定位（DSH 的一个能力面），不接管外壳：

1. **主工作台**：`sidebar.panellist`（id `dsh-ik`）+ `main`（key 必须逐字相同，无条件注册）。
2. **会话内详情**：`sidebar.right.pane.tab` 类型 `dsh-ik-claim`（含 body/title 两个 keyed 座位）。
3. **对话内结果**：`tool.call.toolview`，按工具 wire name 注册结果卡。
4. **设置与引导**：`settings.section` + `settings.section.icon`。
5. 数据面保留 `/api/ik/*` 接口（含只读查询与审核提交）；`/ik` 旧版静态页已于 2026-12-03 下线，不再作为诊断/外链入口（修订见文末）。

明确的禁止项：

- 不新增独立端口或独立应用；
- 不注册 `shell.overlay` 工作台，不自绘全局导航/backdrop；
- 不写 `document.body.dataset` 或全局 CSS，不用 `querySelector` 点击宿主控件；
- 不依赖 `better-sidebar` 等第三方插件的私有座位/服务；
- 不硬 `inject` 可选服务（`exports.inject` 只留 `slots` / `locale`）。

## 被否决的选项

| 选项 | 否决理由 |
|---|---|
| 保留 iframe 模态 | 主题、暗色、locale、焦点、可寻址全部丢失；与官方扩展规则冲突 |
| `conversation.view` 作主页 | 知识资产是全局的，不应绑定某个会话；会话内需求由右栏承担 |
| `shell.overlay` 自绘工作台（FF-FDE 路线） | 需要 fork 或强依赖宿主内部约定；升级即碎；与宿主导航重复 |
| Vendored DSH 独立产品 | 超出插件定位；维护与升级成本不可接受 |

## 后果

- 客户端需要一个小构建（esbuild）产出 `window.__ModuleLoader__.load` 工件；改完需重启 Host 进程生效（`pnpm run dev:web` 同时运行才免刷新）。
- 右栏打开必须从**会话内**发起：P0 实测从全局面板调 `sidebarRight.openTab` 会抛 `no session surface is mounted`。面板内的"在右栏打开"要么先打开会话并等一帧，要么只保留在工具卡/会话头路径。
- 工具结果卡读到的是 `block.content`（`output.render` 产出的文本）、`block.args.chunks` 与 `block.meta`；结构化字段需要从文本解析或调整工具 `render`。
- 右栏正文通过 `useTabInfo().tab.navigation.params` 读取打开参数，props 上没有 `tab`/`navigation` 字段。

## 证据

- 契约测试：`node --test experiments/ui-probe/test/contract.test.mjs`（3/3）。
- 运行验证：`experiments/ui-probe/README.md`，含 4 个座位截图与逐项结果。
- 验证环境：DSH 0.2.2-rc.5、Node 24.19、独立 profile `ik-ui-probe`、3081 端口；未触碰 3080。
## 修订 2026-12-03：下线 `/ik` 旧版静态页

P4 曾把 `/ik` 保留为诊断/外链入口。全面审查发现旧页与原生面板各维护一份数据装配和展示逻辑，且随包发布，存在语义分叉风险，决定直接删除：

- 删除 `src/ui/index.html`、`src/ui/app.js`、`src/ui/styles.css` 与 `/ik` 前缀路由；
- `src/ui/api.mjs` 迁至 `src/plugin/http-api.mjs`，`/api/ik/*` 行为不变（原生面板与审核 POST 依赖该接口）；
- 设置页与插件详情页的「打开旧版只读页」入口移除；
- 插件卸载/重挂时只注销 `/api/ik`，API 缓存释放逻辑保留。

回滚：静态资源、路由与客户端产物作为一组提交整体 revert。
