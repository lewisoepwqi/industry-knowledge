# 优化计划（2026-12）

- 状态：修订版 r5（r4 聚焦复审意见已并入）；W0 已提交
- r1 → r2：第一轮审查（3 Blocker / 8 Major / 3 Minor）。
- r2 → r3：放弃自建文件锁与临时文件挂载，改用 SQLite 事务；回滚改整库快照。
- r3 → r4：按第三轮复审修订。W1 的备份、预检与升级统一到同一维护锁；补齐执行态与预留后崩溃窗口；`effective.json` 增加代次、状态与固定版本；W2 用 attempt 代号做提交所有权校验，重放键改用稳定的 release 选择语义，进度按 requestKey 查询。

## 已拍板（2026-12-03）

1. 正式库使用约定的默认位置，建库全程不需要用户参与。
2. 研究产出默认自动存为「待审」，只有冲突或超阈值才询问。
3. 旧版只读页 `/ik` 直接删除。
4. 根目录 `esg.pdf`、`leg.htm`、`esg.txt` 移到 `experiments/` 保留。
5. Git 只承载代码：`docs/deliverables/` 不入库，交付物正文存进知识库。
6. W0–W2 连续实施、统一汇报；每阶段单独提交、单独验收。
7. W3 及其后单独放行。

## 总体顺序

| 阶段 | 主题 | 依赖 | 放行方式 | 状态 |
|---|---|---|---|---|
| W0 | 仓库清理与 `/ik` 页面下线 | 无 | 本轮连续实施 | ✅ 已提交 7213020 |
| W1 | 正式库零参与（含安全升级与恢复） | W0 | 本轮连续实施 | ✅ 已实施 |
| W2 | 工具入口对齐与服务端幂等 | W1 | 本轮连续实施 | ✅ 已实施 |
| W1b | 历史资产（K01/K03 r3）导入 | W1 | 单独放行 | ⏸ 源已归档；合并待多工作区/导入器 |
| W3a | 真人审核边界 | W2 | 单独放行 | ✅ 已实施 |
| W3b | 默认沉淀闭环 | W2、W3a | 单独放行 | ✅ 已收口 |
| W3c | 交付物资产化 | W3b | 单独放行 | ✅ 已实施 |
| W4 | 路由护栏与去内部化 | W2 | 后续 | ✅ 首版（提示词层） |
| W5 | 抓取与检索增强 | W3b | 后续 | ✅ 首版 |
| W6 | 衡量与文档 | W3c | 后续 | 🔄 文档/指标/本体完成；K02/成本待办 |
| W7 | 主面板信息架构重设计 | W3c | 单独放行 | ✅ 已实施 |
| W8 | 证据纪律、纠错传播与对外放行 | W3c | 单独放行 | ✅ 已实施（v13） |
| W9 | 研究方法论引擎、对抗复核与客户附件融合 | W8 | 单独放行 | ✅ 已实施（v14） |
| W10 | 轻量关系图谱、多册 HTML 研报与成本可观测 | W9 | 单独放行 | ✅ 已实施（v15） |

**W10 实施记录（2026-12-04）**：migration v15（`015_relations_and_telemetry.sql`）新增 `entity_relations` 轻量图谱表（禁止自环）并为 `research_requests` 增加 10 个可空遥测列（未知保持 NULL，绝不按 0 计）；新增 `entity-graph.mjs`（SQLite 递归 CTE 1–3 跳关系查询 + Mermaid 导出）、`deliverable-templates.mjs`（三类标准咨询交付物自动编排）、`html-renderer.mjs`（高可读单文件 HTML 渲染器，含 sticky 目录、结论条、修订警示卡与 XSS 转义）、`telemetry.mjs`（成本/效能汇总）；`index.mjs`、`http-api.mjs`（`/api/ik/graph`、`/api/ik/telemetry`、`/api/ik/deliverables/:id/html`）及 `tools/ik-deliverable.mjs`（`--render-html`）已贯通。验证：443/443 测试、110/110 spec。

**W9 实施记录（2026-12-04）**：migration v14（`014_methodology_and_conflicts.sql`）新增 `boundary_cards`（边界/反误区知识卡）与 `conflict_ledger`（冲突台账）；新增 `research-planner.mjs`（多视角 playbook 规划并融入 `previewInteractiveResearch`）、`critic-review.mjs`（四维对抗复核：接地/证据纪律/概念误用与过度外推/结构化冲突）、`methodology.mjs`（边界卡/冲突台账/DRL 一键导出）；`importer.mjs` 与 `tools/ik-import-client.mjs` 支持不可变 `SRC-*` 编码与 `client_fact` 导入；`role-guard.mjs` 新增只读 `critic` 模式；`index.mjs` 与 `http-api.mjs` 暴露对应工具与只读接口。验证：438/438 测试、110/110 spec。

**W8 实施记录（2026-12-04）**：migration v13（`013_evidence_discipline.sql`）为 `sources` 新增 `evidence_tier`/`effective_status`/`effective_date`/`superseded_by_source_id`/`source_lineage_id`，为 `evidence` 新增 `reading_depth`，为 `deliverable_versions` 新增 `audience`/`preflight_report_json`；`gates.mjs` 新增 `evaluateEvidenceDiscipline`（同源去重、废止规则拦截、仅索引入口校验）；`deliverables.mjs` 新增纠错反向传播（`inspectDeliverableStaleRefs`）与对外放行预检（`runDeliverablePreflight`，`audience='client_ready'` 时阻断未审主张、废止规则、内部标识泄漏及无边界绝对承诺）；`interactive-research.mjs`、`deliverable_save`、`tools/ik-deliverable.mjs` 及 `DeliverablesTab`/`DeliverableTab` 面板已贯通。验证：433/433 测试、110/110 spec、打包 162 文件。

**W3b 首版实施记录（2026-12-03）**：`knowledge_research` 默认直接 execute（`research.autoPersist` 可关闭）；findings 增加 subject/predicate/value/unit/period 并入库到 claim slots；新增重复/矛盾/口径不同/无法判定分类；矛盾或超过 20 条（含 10 分钟会话累计）返回 `needs_confirmation`，确认后带 `confirmConflicts=true` 写入；重复项跳过；migration v9 `persisted_count`。验证：384/384 测试、110/110 spec、打包 137 文件。收口补充：重复项对 pending_review 主张追加证据（published 重复项不改历史，仍跳过）；migration v10 `reserved_count` 在领取请求时占位，并发请求不会同时越过 20 条阈值。已知限制：published 重复项不追加证据。

**W3a 实施记录（2026-12-03）**：HTTP 审核写入关闭；只有本地 TTY 命令 `tools/ik-review.mjs` 能写 `verified_human`；publisher 只接受 `verified_human`；客户端签字按钮禁用并提示本地命令。验证：审核边界测试与全仓检查。

**D0 实体归一（2026-12-03，首轮真实研究后追加）**：交互研究为 `entityName` 创建 provisional 实体与 revision；人工审核把关联实体加入同一 patch，随主张发布；回填首轮 4 个实体为 `release:workspacedefault.r3`。验证：380/380 测试。

**W2 实施记录（2026-12-03）**：migration v8 `research_requests`；请求领取/租约/attempt 所有权/接管、业务与回执同事务；预览返回 requestKey；进度按 requestKey 查询并拒绝跨会话歧义；consulting `knowledge_get` 支持待审与可空 release，锁定历史 release 时排除待审；gaps 支持单 query。验证：379/379 测试、110/110 spec、打包 134 文件。

**W1 实施记录（2026-12-03）**：维护协议、预检、备份、排他升级、`effective.json`、`openReadyStore`、状态四态与启动自动重试已落地；新增 `workspace-maintenance.test.mjs` 与 `effective-config.test.mjs`。验证：373/373 测试、110/110 spec、打包 132 文件。

**通用验收**：每项用固定夹具（空库、v6、v7、未来版本、损坏库各一份独立文件），明确角色，断言返回值、错误码和数据库差量。并发与崩溃用例写成可重复的测试，不靠人工观察。

---

## W0 仓库清理与 `/ik` 页面下线（已实施）

**已完成**
- `/ik` 静态页与路由删除；`src/ui/api.mjs` 迁至 `src/plugin/http-api.mjs`，`/api/ik/*` 行为不变；卸载只注销 `/api/ik`，缓存释放保留。
- 根目录原件移至 `experiments/sources/` 且不入库；`docs/deliverables/`、`.tmp-research/` 不入库；`lib/client.js` 标记为生成文件。
- 设置页、插件详情页、`locales.js` 的旧页入口与文案移除；ADR-0011 与 UI 方案已修订。
- 验证：360/360 测试、110/110 spec、打包 131 文件、无 `src/ui/`、`http-api.mjs` 在包内。

**收口前剩余**
1. **成组提交**：入口导入、测试、客户端产物、`.gitignore`、`.gitattributes`、文档一起提交，避免只提交 rename 与删除导致入口指向旧路径。
2. **补强测试**：路由测试挂载 → 卸载 → 再挂载，断言不残留；包测试显式断言 `src/plugin/http-api.mjs` 必带、`src/ui/` 禁入。
3. **文档清理**：`docs/planning/ui-integration-plan.md` 中仍残留的旧路由验收描述与失效链接（约 41、363 行）。
4. **回滚**：上述文件与客户端产物的成组 revert。

---

## W1 正式库零参与

**现状**：约定路径与 profile 解析已存在；Host 会定时初始化；`initializeWorkspace` 用 `O_EXCL` 预留文件名。问题：
1. 初始化成功后写回 profile 配置；
2. 依赖 `configEditor`/`typert`；
3. 已有库用 `openQueryStore` 打开，要求版本完全相等；写连接直接迁移，没有备份；
4. `countActiveRuns` 失败时返回 0；`awaiting_review` 被误算为活动；
5. 查不到 `current_release` 指针时会合成 `release:genesis`。

### W1.1 有效配置、跨实例传递与身份

- **用户配置**：profile 原始值。`dbPath` 为空表示约定位置；启动**不写回**。
- **有效配置**：Host 解析一次，工具、`/api/ik`、校验、状态共用。空路径取 `defaultWorkspacePath()`，空 workspace 取 `workspace:default`。
- **两个写者**：只有 Host 维护路径可以创建和升级库；业务写入口（试点写入、交互研究、审核）只能用 `openReadyStore()`：要求文件存在、版本等于代码版本、不处于维护状态，**永不自动迁移**。版本不匹配时返回「正在升级，请稍后重试」。
- **`effective.json`**（`$DSH_HOME/data/industry-knowledge/<profile>/`，0600，原子写）：
```json
{ "schemaVersion": 2, "generation": 7, "state": "ready|disabled|error",
  "dbPath": "…", "workspaceId": "workspace:default",
  "releaseSelector": "latest|release:…", "updatedAt": "…" }
```
  - Host 在每次有效配置变化时写：初始化成功、切换自定义/默认、禁用、进入错误态、固定 release 变化，`generation` 递增。
  - 只读角色的优先级：自己的显式 `dbPath` > `effective.json`（仅 `state=ready`）> 否则报 `ikConfig/effective-unknown`。**没有指针时不回退默认库**（避免默认库与自定义库同名 workspace 串库）；只有用户显式指定默认库时才使用。
  - 同一 profile 只允许一个 Host 发布指针。发布时持有 `effective.lock`（O_EXCL + 陈旧接管），写入后校验内容；读者按**完整内容哈希**判断变化，不只比较 generation。两个 Host 同时发布视为部署错误，后发布者失败并保留原指针。
  - 只读角色记录已加载的 `generation`；发现变化时关闭旧连接、重解目标。固定 release 从 `releaseSelector` 读取，自己的显式 `releaseId` 优先。
  - 指针损坏或目标未知：停止查询并给出诊断，不用默认库顶替。
- **workspace 身份**：以 `dbPath + workspaceId` 共同确认，不只看名字。
  - 库里无 workspace → 仅当满足 W1.2 的「可认领新库」条件时补 genesis。
  - 恰好一个且匹配 → 复用。
  - 不匹配/多个 → `ikConfig/workspace-id-mismatch`，带已有 ID；跨身份接管留给 W1b。

| 情形 | 行为 |
|---|---|
| `autoSetup=true`、空路径 | 约定位置，自动建库或升级 |
| `autoSetup=false`、空路径 | `disabled`，设置页可开启 |
| 自定义路径有效 | 使用并走维护协议 |
| 自定义路径失效 | `error`，不回退默认 |
| 自定义 workspace 且库内不存在 | 新库按该 ID 建；已有库报身份不符 |
| 现有 profile 指向演示库 | 照常使用，标记 `demo:true`，提示一次 |

### W1.2 维护协议：预检、备份、升级、恢复

**维护权**：同一时刻只有一个 Host 维护者。维护连接先取得 `BEGIN IMMEDIATE` 写事务，**在锁内**完成全部检查与动作：
1. 重读 `user_version`、workspace 列表、`current_release`、执行中的 run、`research_requests.running`。
2. 版本已是最新 → 校验后结束，不迁移。
3. 版本更旧 → 在同一连接持有写事务期间，用**独立连接**执行 `VACUUM INTO` 备份（同一连接不能在事务内 VACUUM；独立连接因写入被锁而看到同一一致状态）。备份连接必须能打开旧版本，**不能复用 `openQueryStore`**（它要求版本完全相等），改用只读 `DatabaseSync` + `integrity_check`。验证备份：版本等于旧版本、workspace 与 `current_release` 一致。
4. 在同一事务内执行全部待升级迁移（一次升级一个排他事务），更新 `user_version`，做 `foreign_key_check`，提交前断言必备不变量（workspace 数、指针、关键表行数）。
5. 提交后只读复核：版本、完整性、指针。
6. 迁移失败：事务回滚，旧库可用，备份保留。
7. 提交后复核失败（版本、完整性或指针不符）：进入 `maintenance-error` 状态并写标记文件，`openReadyStore` 拒绝所有新业务写入；保留备份，按 W1 回滚流程整库恢复。补一个「提交成功但复核失败」的夹具用例。

**业务写者**：取得写事务后必须复核 `user_version` 与 workspace 身份，再执行写入；不能在升级前通过开库检查、升级后才拿到写事务。

- 连接级 PRAGMA 留在事务外；`busy_timeout` 在维护期间放宽到 60 秒。WAL 下 `IMMEDIATE` 已阻塞其它写者，读者仍可读；维护结束前业务写入口会收到忙或版本不匹配。
- **执行态白名单**（阻止升级）：`created`（非 genesis 占位）、`scoping`、`checking_existing`、`planning`、`researching`、`compiling`、`verifying`、`assessing`、`committing`。`awaiting_review` 允许升级。
- **按版本判定 schema**：`research_requests` 到 v8 才存在。预检先读版本，v6/v7 只查 `runs`；v8 起才查 `research_requests.status='running'`。预期存在的表缺失才报「结构不完整」，不能因为旧版本没有新表而误报。
- 预检自身失败（打不开、损坏）→ 报错停止，**绝不返回 0**；`countActiveRuns` 改为基于 `inspectStore`，检查失败向上抛。

**新建与崩溃恢复**
- 新建：`O_EXCL` 预留成功 → 写 `knowledge.sqlite.init.json` 标记（pid、workspace、时间、规范路径、`dev`/`ino` 文件身份）→ 建 schema → genesis 单事务 → 删除标记。标记在独占创建**之后**写；仅凭「标记存在」不能证明文件归属，必须同时匹配文件身份。
- 预检分类（先看文件与版本，再看 schema）：

| 文件状态 | 处理 |
|---|---|
| 不存在 | 新建 |
| 零字节 / 无业务表，默认受管路径 | 认领为新库：建 schema + genesis |
| 零字节 / 无业务表，自定义路径且标记与 `dev`/`ino` 匹配 | 认领为新库 |
| 零字节 / 无业务表，自定义路径且无标记或身份不符 | `ikWorkspace/unrecognized`，保留文件并报错 |
| 完整 IK schema、无 workspace | 在单事务内补 genesis |
| 部分 schema 或含外来表 | `ikWorkspace/partial-schema`，不修改 |
| 有 workspace 但缺 `current_release` | `ikWorkspace/pointer-missing`，不再合成 genesis |
| 版本更高 | `ikWorkspace/version-too-new` |
| 损坏 | `ikWorkspace/corrupt` |

- 并发初始化：后到者遇到忙或主键冲突 → 重新预检；必须核实请求的 workspace 与真实 `current_release` 才能返回 `ready`，不能只看「有 workspace」。两个初始化者使用不同 workspace 时，后到者报身份不符。**任何失败都不删除库文件。**
- 现有代码在查不到指针时合成 `release:genesis` 的行为要移除。

### W1.3 状态、重试与引导

- `/api/ik/status` 的 `state` 四态；`configured === (state === 'ready')` 固定为契约。**非 ready 时不查询业务表**，只返回状态、错误码和诊断；ready 时查询失败则降级为 `error` 而不是 500。
- 后台初始化不依赖 `configEditor`/`typert`。失败后 Host 按退避自动重试（3 次）；仍然失败则停在 `error`。
- 重试入口：Remote 可用 → 调用 `autoSetup` 并显示进度；不可用 → 显示「刷新页面查看」或「重启 DSH」，并说明后台已重试。`SetupGuide` 的重试逻辑先抽成 `useWorkspaceInit` 再删组件。
- 配置服务 `describe/save` 的活动计数改为尽力展示：不可读时显示「未知」，不阻塞诊断；维护预检仍严格失败。
- 删除「一键完成配置」与首次引导；高级配置「创建空白知识库」按有效配置判断；中英文文案同步。

### W1 验收

- 干净 profile、零点击：`ready`，库存在，启动期间 `configEditor.edit` 0 次，profile 文件字节不变，`effective.json` 0600 且 `generation` 递增。
- 缺少 `configEditor`/`typert` 也能初始化；失败时按退避重试，UI 不出现无法执行的重试。
- Host 与 consulting 在默认、自定义、禁用、错误、固定 release 五种情形下目标一致；自定义切回默认后 consulting 关闭旧连接；两个同名 workspace、不同库交换启动顺序时不会串库；指针损坏时报错不降级。
- 两个进程同时初始化：一个 workspace，两边最终一致，失败方不删文件。
- 崩溃窗口：预留后、schema 提交后、genesis 提交前各杀一次；重启后分别认领、补 genesis 或给出明确错误。
- 旧库（v6 夹具）：维护锁内备份 → 升级 v7；备份与升级点对应同一状态；升级后行数、指针、历史视图不变。
- 备份前后各有一个业务写者进入：写者被阻塞或升级后看到新版本，不得出现「备份缺少升级前已确认写入」。
- 执行中 run 的九种状态逐一阻止升级；仅 `awaiting_review` 允许；`research_requests.running` 也阻止。
- 损坏库、未来版本库、部分 schema、有 workspace 无指针：各自报对应错误，原文件字节不变。
- 迁移中途杀进程：重启后要么旧版本可读，要么已完成升级；备份可恢复。
- 目录只读 → `error` → 恢复权限 → 自动重试或重启/刷新 → `ready`。
- 自定义路径失效、workspace 不符：报错且不回退。

### W1 回滚（维护协议的一部分）

1. 停止该库的**所有**写者与读者：Host、consulting、其它 Host 进程；暂停附件写入。
2. `PRAGMA wal_checkpoint(TRUNCATE)` 并检查返回值；busy 则中止，不复制。
3. 关闭维护连接后复制：库文件、残留 `-wal`/`-shm`、`workspaceDir` 附件、`effective.json`；写 `manifest.json`（源库身份、workspace、版本、附件根、各文件 SHA-256）。
4. 恢复：停止全部进程 → 删除目标库的旧 sidecar → 用备份替换 → 校验身份与版本 → 启动旧版。
5. 演练：v7 → v8 → 新增待审 + 证据 → 回滚 v7（旧版实际读到升级前记录）→ 用回滚前快照 + 新版复开新增待审、原件和 v8 回执。

---

## W1b 历史资产导入（已核查，暂缓合并）

**核查记录（2026-12-03）**：源库仍在 `/tmp/ik-v05-k03-continuous`，已归档到 `~/.dsh/data/industry-knowledge/archive/k01-r3/`（v7、workspace:k01、r3 30 主张/3 实体、12 个证据 blob 完整、SHA-256 `c10550…`）。不直接合并：正式库是单工作区 `workspace:default`，genesis/release 主键全局固定；合并需要多工作区支持或新导入器。详见 [ARCHIVE.md](../../experiments/v0.5/k03/k01-continuous-accumulation/ARCHIVE.md)。

- K03 回执绑定 `workspace:k01`；r3 建立在 r2（28 主张 / 3 实体）之上；原件复开依赖 `workspaceDir` 与外置 blob。
- 开工前确定源库、附件、目标 workspace 身份、已有数据合并策略。
- 验收（副本）：r2 28/3、r3 30/3、两条增量原件可复开、二次导入零新增；通过后切换，保留原库与 profile 指向。

---

## W2 工具入口对齐与服务端幂等

### W2.1 工具入口与可见性

- Host `industry_knowledge(action="trace")` 已传 `includePending:true`（约 `index.mjs:444`）；真正缺口在 consulting 工具（约 `615–633`）：`knowledge_get` 只收 `claimId`，输出要求 `releaseId` 为字符串。
- 修复：`knowledge_get` 增加 `includePending`；`releaseId` 允许 null；增加 `lifecycleStatus`；同步说明。
- **可见性规则**：
  - 未锁定（latest）：search/get 都可以按 `includePending` 看待审项。
  - 锁定历史 release：**只返回该 release 的已发布主张，待审项一律排除**（保守规则，避免草稿被后续修改后泄露新内容）。实现时把原始选择语义（latest / exact）传到底层，不能先解析成 ID 再一律按 exact 处理；search 与 get 共用判断，并保留受证据限制条目的过滤。以后若需要历史待审，另立 revision 截止规则。
  - 跨 workspace 不可见；已驳回记录本轮不可见，不提供参数。
  - search 与 get 共用同一判断函数。
- **gaps**：显式 `query` → 单 question spec；不做隐式推断；报错附可照抄示例。

### W2.2 研究执行的服务端幂等

**请求身份**
- 会话身份取 `exec.agent.id`；写库前断言存在。
- `preview` 返回 `requestKey`（UUID），预览卡保存并在 execute 带回。
- 直接 execute 由服务端派生：`sha256(sessionId + question + scopeHint + gaps + findings 规范化 + releaseSelector)`。`releaseSelector` 是**输入语义**（`latest` 或显式 ID），不是解析后的 `baseReleaseId`；首次占用时把实际解析结果写入 `research_requests.base_release_id`，重放复用它。显式不同基线 → 不同 key。
- 卡片提交与剪贴板两条路径都必须携带 `requestKey`。

**表与状态**（migration v8）
```sql
CREATE TABLE research_requests(
  workspace_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  run_id TEXT NOT NULL,
  base_release_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','completed','failed')),
  attempt INTEGER NOT NULL DEFAULT 1,
  lease_expires_at TEXT NOT NULL,
  receipt_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, session_id, request_key)
);
```
- **领取**（短 `BEGIN IMMEDIATE`）：`INSERT ... ON CONFLICT DO NOTHING`。
  - 插入成功 → 分配 `runId`、`attempt=1`、租约 120 秒、解析并保存 `base_release_id`。
  - 已存在且 `content_hash` 不同 → `IDEMPOTENCY_CONFLICT`（抓取前拒绝）。
  - `completed` → 返回回执，零抓取。
  - `running` 且租约有效 → 返回进行中与 `runId`，零抓取。
  - `running` 且租约过期 → 原子接管：`attempt+1`、新租约；**本次 attempt 是所有权代号**。
  - `failed` → 重试，`attempt+1`。
- **所有权校验**：续租、标失败、业务提交都执行
  `UPDATE research_requests SET ... WHERE workspace_id=? AND session_id=? AND request_key=? AND status='running' AND attempt=?`，要求影响行数 = 1，否则整笔回滚。旧执行者（attempt 过期）不能提交业务，也不能把 `completed` 改成 `failed`。
- **到期不等于失权**：租约到期只是允许他人接管；所有权在接管事务提交时转移。到期但无人接管时，原执行者仍可续租和提交。验收补「已到期、尚未接管」一例，固定该语义。
- **业务与回执同事务**：`executeInteractiveResearch` 接受外部 `runId`/`requestKey`/`attempt`，在现有 `BEGIN IMMEDIATE` 开头做所有权校验，业务写入与 `status='completed' + receipt_json` 一起提交。
- 外部抓取在事务外，允许重复；验收断言业务记录恰好一组，并记录抓取次数。
- `confirmed` 缺失 → `CONFIRMATION_REQUIRED`，不占请求、不抓取；已确认重放返回原回执。
- **进度关联**：`research_requests` 是权威来源。新增 `/api/ik/runs/active?requestKey=…&sessionId=…`，服务端用可信会话与有效 workspace 绑定完整主键查询；不传或无法确认会话时不返回其它会话的记录。返回 `runId/status/attempt`；预览卡用已知 `requestKey` 轮询；直接 execute 无预览时只显示「研究中」。两个会话故意使用同一个 key 时，各自只能看到自己的记录。卡片若保留阶段进度，需按同一请求与 attempt 提供阶段数据；否则同步简化为请求状态。内存 `activeRuns` 仅作展示缓存。

**migration v8 清单**
- `src/core/store.mjs` 的 `MIGRATIONS` 增加 `{ version: 8, file: '008_research_requests.sql' }`。
- `tools/verify-spec.mjs` 两处清单（约 147–165、303–305），并修正约 182 行写死的 v7 显示。
- `tools/verify-package.mjs` 必需文件增加 008。
- `spec/v1/tests/p2a-01-store.test.mjs:77` 期望改为 8。
- `spec/v1/migrations/README.md` 最新版本、备份路径、排他升级与版本历史。
- 用真实 v7 副本演练 v7→v8，核对唯一约束、既有数据、空请求表与回执；用最终安装包启动一次。

### W2 验收

- Host search → trace、consulting `knowledge_search` → `knowledge_get` 都能拿到待审项；锁定历史 release 时待审项被排除（用「草稿创建于 release 前、修改于 release 后」样本验证）；跨 workspace、已驳回按规则不可见。
- gaps 只传 `query` 可用；缺参报错含示例。
- 幂等交错：
  - 双击 / 两进程并发 → 一组业务记录。
  - 占用后未抓取退出、抓取后未提交退出 → 可重试，最终一组记录。
  - 提交后响应丢失 → 重放返回回执，零抓取；中途推进 release 仍命中同一回执（语义 key 含 `latest`，首次基线已持久化）。
  - 同键异内容 → 冲突，零抓取。
  - A 超时被 B 接管；A 先恢复、后恢复、异常退出三种交错 → 只有一组业务记录，最终回执一致，`completed` 不会倒退。
  - `confirmed` 缺失 → 拒绝零抓取；已确认重放 → 原回执。
- 进度：两个会话、两张卡同时运行，各自只收到自己的进度；无预览的直接执行只显示研究中。
- v7→v8：备份、升级、约束、数据、回执通过；安装包含 008。

**回滚**：按 W1 快照流程；v8 只新增一张表。

---

## W3a 真人审核边界（W3b 前置）

- 审核身份只取宿主认证；真人动作绑定具体提案 + revision + 决定 + 身份来源；Agent 可调用的 owner 通道不能单独写 `verified_human`；`identity_assurance` 不足时停在待审；HTTP 与 Remote 落库时复核同一提案；有真人决定但独立门禁未过也不能发布。
- 验收：未授权、仅 owner 无真人决定、确认后提案变化、门禁未过四类负例；真人批准/驳回可追溯；ADR-0007 更新。

## W3b 默认沉淀闭环

- findings 增加 `subject`、`predicate`、`value`、`unit`、`period`、`disclosedAt`（可空），保留 `entityName` 兼容。
- 三层限额：输入硬上限 50、去重后超过 20 触发确认、确认后 50；按 `(workspace, session)` 持久化占额，同事务判额与占额，重放不重复计数，提案过期/取消释放。
- **判定顺序**：先确认期间、单位、范围可比 → 再判断值等价。同期间不可换算单位 → 「无法判定」，不询问；部分重叠期间 → 「口径不同」；合并/单体范围暂缺 → 标「范围未结构化」，不参与去重。
- 重复 → 追加待审关联证据，不改历史 release；明确矛盾 → 询问，绑定提案与比较对象 revision，确认时复查并**重新检查新增的比较对象**；口径不同/无法判定 → 入待审并标注。
- 引文未核验/抓取失败仍可入待审，带 `verification: insufficient`。
- 默认直接执行，复用 W2.2；`research.autoPersist` 可关闭回显式 preview；自动入库与冲突确认不改 `human_reviews`、`releases`、`current_release`。
- 验收：20/21、并发 11+10、同值异单位、同期间不可换算、部分重叠、合并/单体、无期间、未核验引文、预览后新增比较对象各一组；重放 `5256b487` 第 2 轮。

## W3c 交付物资产化（已实施）

**实施记录（2026-12-03）**：migration v11 新增 `deliverables` / `deliverable_versions` / `deliverable_claim_refs`；新增 Host-only `deliverable_save` 工具、`tools/ik-deliverable.mjs` 与 `/api/ik/deliverables` 只读接口；首份简报已登记为 `deliv:c378ef3a4420`：v1（11 条引用）后随补证更新为 v2（13 条引用，release r6）。验证：386/386 测试、110/110 spec、打包 142 文件。



- `render_deliverable_card` 保持只读；新增 Host 专用 `deliverable_save`。
- 登记资产 ID、版本、正文、哈希、workspace、引用主张 revision、可空 release、核验状态、推理前提；写文件成功但登记失败按哈希幂等重试。
- 回填 5 份：哈希校验、二次导入零重复、缺失引用标「无法追溯」、恢复演练后删本地文件。

---

## W4 路由护栏与去内部化（首版）

**实施记录（2026-12-03）**：Host `knowledge_*` 工具描述加入“只使用知识工具与公开网页、不读插件仓库/不直接开库、正文不出现内部字段”的护栏；consulting preset 增加展示策略；面板标题改为“已发布主张/实体数”，版本下拉改为 `v<seq> · 日期`，移除 gaps/tool 卡中的原始 releaseId；ADR-0012 记录“提示词层护栏、运行时强制延后”。验证：387/387 测试、110/110 spec、打包 143 文件。运行时禁止文件访问仍待宿主执行层单独立项。



- 针对 Host 主对话；本轮只验收「固定样本中没有读取」，用提示词、工具描述、工作目录建议达成；运行时强制禁止单独立项。
- 内部用词黑名单 + 卡片可展开详情。

## W5 抓取与检索增强（首版）

**实施记录（2026-12-03）**：抓取失败细分为 `forbidden` / `not_found` / `rate_limited` / `server_error` / `pdf_parser_unavailable` / `pdf_no_text_layer` / `parse_failed`，每条未核验 finding 自动生成“需人工核对”的结构化缺口；`knowledge_search` 与 `industry_knowledge` 支持 `queries` 批量检索，返回分组与 `matchedQuery`。PDF 继续使用本机 `pdftotext`。**3xx 跳转决策**：保持默认拒绝（`maxRedirects=0`），因为每一跳都要重新做 DNS/公网地址/allowlist 校验，当前证据不足以证明放开后的收益大于 SSRF 风险；如需开启，另立 ADR 并补每一跳的负例测试。验证：388/388 测试、110/110 spec、打包 143 文件。



- 先定位失败入口；PDF 解析依赖本机 `pdftotext`；受控 fetch 当前拒绝 3xx，放开需单独拍板。
- 测试文本 PDF、扫描件、缺解析器、403、允许/拒绝跳转；批量检索按企业分组校验召回。

## W6 衡量与文档（部分完成）

**实施记录（2026-12-03）**：STATUS 压到 60 行并归档历史；CONTEXT 补全 11 个核心术语；新增 `docs/README.md` 导读与首轮指标。本体侧由 ADR-0013 启用 Metric/Risk/Control/PracticeCase/ManagementPattern/ManagementProblem 及 8 个谓词，CQ13 转 ready；真实样本已发布 Metric/Control 各 1 个（r7，15 条已发布、8 个实体）。K02 召回基线已汇总到 `docs/metrics/k02-baseline.md`（历史数据，未重跑）；成本/采纳仍需真实使用数据。



- 沿用 `eval-metrics.mjs` 口径，在 W3c 定义尝试、采纳、分母为零、重复引用；补新增入库、耗时、采纳。
- 完成一次真人审核闭环（含驳回/补证）。
- K02 叙述 9/115、图形 3/20 基线保留，补目标问题覆盖率。
- STATUS 压缩到 60 行内并修正矛盾；补 CONTEXT 术语；合并验收矩阵；新增 `docs/README.md`；Metric 启用前修订 ADR-0009。

---

## 审查意见对照表（r3 → r4）

| 复审意见 | 处理 |
|---|---|
| B1 备份/预检/升级不在同一状态 | 维护连接先取写事务，锁内重读并检查；用独立只读连接做 `VACUUM INTO`；同一事务迁移；提交后复核 |
| B1 活动状态漏 scoping/checking_existing | 活动白名单覆盖九种执行态，并检查 `research_requests.running` |
| B1 只预留文件名后崩溃无法恢复 | 增加 init 标记；预检区分零字节受管/外来、完整 schema 无 workspace、部分 schema、无指针等 |
| B1 回滚需整库维护权 | 停所有读写者、检查 checkpoint 返回值、复制 sidecar、manifest 绑定身份与版本、恢复演练 |
| M5 旧执行者仍可提交 | 以 attempt 为所有权代号；续租/失败/提交都做条件更新并要求影响一行 |
| M2 effective.json 缺代次/状态/固定 release | 增加 generation、state、releaseSelector；每次变化写入；读者按代次重连；自定义切回默认/禁用/错误均有行为 |
| M3 非 ready 查询与重试执行者 | 非 ready 不查业务表；后台退避重试；Remote 不可用时刷新/重启；describe/save 不因计数失败阻塞 |
| M5 重放键随 release 改变 | 语义 key 使用 `latest`/显式 releaseSelector；首次解析的基线持久化并复用 |
| M5 进度卡拿不到 runId | 服务端以 research_requests 为权威，新增按 requestKey 查询；直接执行不承诺细粒度进度 |
| M4 历史待审可见性 | 锁定历史 release 时待审一律排除；search/get 共用判断 |
| B3 分类重叠 | 先比期间/单位/范围，再判值；同期间不可换算 → 无法判定；确认时重查新增比较对象 |
| M1 W0 需成组提交 | W0 已提交 `7213020`；重挂载测试、包内断言、文档残留作为 W1 首个提交的前置小项完成 |
| r4 B1 备份连接读不了旧版本 | 备份改用只读 `DatabaseSync`，不复用 `openQueryStore` |
| r4 B1 提交后复核失败无恢复 | 增加 `maintenance-error` 标记、拒绝写入与整库恢复分支及用例 |
| r4 B1 旧版本预检查不存在的表 | 预检按 `user_version` 决定是否查询 `research_requests` |
| r4 B3 init 标记证明力 | 标记改为 `O_EXCL` 成功后写，并记录 `dev`/`ino`；自定义空文件无标记走保守分支 |
| r4 M2 冷启动串库与并发发布 | 无指针不回退默认库；单 Host 发布 + `effective.lock`；读者按内容哈希重载 |
| r4 M5 到期未接管语义 | 明确到期只开放接管，所有权转移以接管提交为准 |
| r4 M5 进度键跨会话 | 完整键 + 可信会话绑定；两会话同 key 验收 |
| r4 M4 release 选择语义 | 原始 latest/exact 传到核心，共用可见性判断 |
| M8 阶段顺序 | W1 用 v6→v7；W2 用真实 v7→v8 与最终安装包；修正 verify-spec 的 v7 显示 |
