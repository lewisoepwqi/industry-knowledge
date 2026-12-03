# STATUS.md — 当前状态快照

- 记录时间：2026-12-03（Asia/Shanghai）
- 分支：`main`（本地跟踪引用与 `origin/main` 一致，0/0；未做 fetch 复核）
- 用途：仓库唯一活状态快照（Single Source of Truth）；动态数字与阶段状态以本文件为准。

---

## 优化批次（2026-12-03 起，进行中）

计划：[docs/planning/optimization-plan-2026-12.md](docs/planning/optimization-plan-2026-12.md)（Codex 复审 r2 后修订，W0–W2 为连续实施范围，W1b/W3+ 单独放行）。

- **W0 完成**：下线 `/ik` 旧版静态页与路由，`src/ui/api.mjs` 迁至 `src/plugin/http-api.mjs`（`/api/ik/*` 不变）；根目录 `esg.pdf`/`leg.htm`/`esg.txt` 移至 `experiments/sources/` 且不入库；`docs/deliverables/`、`.tmp-research/` 不入库；`lib/client.js` 标记为生成文件。验证：`npm run check` 360/360 测试、110/110 spec、打包 131 文件且不含 `src/ui/`。未提交。
- **W1 完成**：零点击自动建库/升级；`effective.json` 跨实例传递有效配置；维护协议（只读预检、锁内备份、单事务升级、提交后复核、失败进入维护错误态）；`openReadyStore` 禁止业务写自动迁移；状态四态、后台退避重试与旧版入口移除。验证：373/373 测试、110/110 spec、打包 132 文件。未提交。
- **W2 完成**：migration v8 `research_requests`；服务端幂等（requestKey、租约、attempt 所有权、接管）；业务与回执同事务；进度按 requestKey 查询；consulting `knowledge_get` 支持待审项与可空 release，锁定历史版本时排除待审；gaps 支持单 query。验证：379/379 测试、110/110 spec、打包 134 文件。未提交。
- **真实宿主冒烟通过**：隔离 profile `ik-smoke-20261203` 零点击建库、六个 API 200、`/ik` 404、重启后库哈希不变；证据见 `experiments/ui-probe/evidence/ik-smoke-20261203.md`。浏览器点击与真实旧库升级未覆盖。
- **首轮真实业务闭环完成**：主题「松鹤免疫及可比 CAR-T 企业的流程体系与组织治理」；2 次研究、14 条待审 → 人工批准 9 条发布为 `release:workspacedefault.r2`、驳回 2 条、保留待审 3 条；正式库切到 profile 默认路径，3080 已重启使用新库。简报：`docs/deliverables/2026-12-03-songhe-process-governance-formal.md`（本地，不入库）。已知缺口：交互研究未生成 entity 记录，面板实体数为 0。
- **D0 实体归一完成**：交互研究创建 provisional 实体与 revision；人工批准时实体与主张同 patch 发布；旧库回填 4 个实体并发布 `release:workspacedefault.r3`；`/api/ik/claims` 支持按实体名回退解析。验证：380/380 测试、110/110 spec。
- **W3a 完成**：HTTP 审核写入关闭（403）；新增本地 TTY 审核命令 `tools/ik-review.mjs`，只有它能写入 `verified_human`；publisher 只接受 `verified_human` 审核；页面签字按钮禁用并提示本地命令。验证：381/381 测试、110/110 spec、打包 135 文件。
- **W3b 首版完成**：研究默认自动存待审；结构化 findings + 重复/矛盾/口径不同/无法判定分类；矛盾或超过 20 条（含 10 分钟会话累计）返回 `needs_confirmation`，确认后写入；migration v9 `persisted_count`。验证：384/384 测试、110/110 spec、打包 137 文件。收口：重复项对 pending_review 主张追加证据；migration v10 `reserved_count` 并发占额；published 重复项不改历史，仍跳过。验证：385/385 测试、110/110 spec、打包 139 文件。
- **首轮审核完成**：人工批准 2 条（ICG318/华西海圻、科济董事会），驳回守衡 1 条；当前 `release:workspacedefault.r5`，11 条已发布、0 条待审、3 条驳回、5 个已发布实体。两条新批准通过本地 TTY 通道写入 `verified_human`。
- **W3c 完成**：migration v11 交付物/版本/引用主张三表；新增 `deliverable_save` 工具、`tools/ik-deliverable.mjs` 与 `/api/ik/deliverables`；首份简报登记为 `deliv:c378ef3a4420`：v1 后随补证更新为 v2（13 条主张引用，内容哈希 `sha256:e88b8a28…`）。验证：386/386 测试、110/110 spec、打包 142 文件。
- **补证完成**：守衡更正版与驯鹿（瑞财经原文）已批准，typo 草案已驳回；当前 `release:workspacedefault.r6`，**13 已发布 / 0 待审 / 4 驳回 / 6 实体**；简报已登记为 v2（13 条引用）。港澳台法人独资仍是唯一未补证据。
- **下一步**：W1b 历史资产导入可选；港澳台法人独资待工商原文。

---

## 当前方向（2026-12-01）

当前处于行业知识资产建设阶段。[V0.5 Industry Knowledge Factory 计划](docs/planning/v0.5-knowledge-factory.md) 已确认并开始实施。V0.5a 已完成六个优先域的 12 轮真实取证，保留 7 条可复开的候选。V0.5b 已试跑编译与独立核验，最近一轮 9 条草案中 4 条获机器核验支持，5 条证据不足，新增发布主张为 0。K02 已冻结 8 份原件及 21 个抽样页，双 Agent 已完成独立初标，9 项集中人工裁决已回收并应用到 89 条事实行。606 条初标已完成分卷裁决，产生 183 条评分基准候选；K02 首轮盲跑已完成，183 条候选基准上的召回上限为 6.01%，未通过 80% 门槛，逐条精确率尚未评分。已修复数值编译与范围筛选，已知两页回归达到表格 20/20、越范围候选 0；整批同输入回归召回上限为 16.94%，跨页范围与口径绑定已在五个已知页复验，复开 6 个跨页锚点。分部统计主体在登记表 1.3.0 已支持；固定提议重放接纳 18 条，首次真实重跑接纳并复开 12 条。Kulicke 已知分部净营收表的程序逐列抽取达到 18/18。MPI 已知供应商审计表的两站点、三维度覆盖结果已复验 6/6。治理条款、其他表型、新留出复验与视觉图表仍待验证。K03 已登记任务顺序，运行依赖 K02 验收及 K01 正式发布。[K01 实跑](experiments/v0.5/k01/results.md) · [K02 标注](experiments/v0.5/k02/annotation-guide.md) · [K03 协议](experiments/v0.5/k03/protocol.md)。K02 扩展版真实开发回归召回上限 60.11%，最新代码固定输出离线重放仍低于 80%。MPI 第 37 页定点回归 47/47。视觉探针匹配 13/13 个有裁决读数，额外误填了一个已暂挂读数并被拒收。第二留出批 8 份、22 页已完成双盲标与分卷裁决，175 条评分基准候选保留隔离。[K02 最新验证](experiments/v0.5/k02/protocol.md)。最新修复在 ChipMOS 把身份和业务范围证据前置，已知页配对从 0/5 恢复到 5/5，Powertech 同表续文已接入，业务范围判定继续核验。K02 仍沿用原验收标准。K02 旧样本完成逐条语义审查，首次召回 65.03%，语义修正及分开执行的图文证据合并评分为 148/183（80.87%）。该开发分数触达门槛但不是正式评价，统一编译以 Powertech 第 91 页复验，20 条表格统计和 3 条可复开的图形候选进入同一回执。2018 年测试读数仍挂起，2020 年封装旧裁剪被退回。旧探针的 2015–2021 区间在此运行仍有漏抽。第二留出 22 页已跑完、封存和逐条独立评阅，精确率 8/12，召回 1/175，实体归一及关系各 8/12，候选严重错误 4 项，K02 未通过。发布样本未生成，K01 正式发布和 K03 等待 K02 通过。[第二留出报告](experiments/v0.5/k02/holdout-02/unified-blind-report.md)。[统一编译回归](experiments/v0.5/k02/unified-visual-powertech-regression.json)。[图文开发评分](experiments/v0.5/k02/mixed-dev-semantic-score.json)。M4 归档为探索性实验，暂停咨询盲评、客户试点与咨询功能扩展。下文保留各历史阶段的工程与实验结论。

### 2026-12-02 目标进展

**DSH 内嵌只读前端上线（P1 前，已被原生面板取代）**：已完成原生 DSH Web 前端集成（`src/ui/{api.mjs,index.html,app.js,styles.css}` + `src/plugin/client.js` + `package.json` `dsh.client` 声明），安装插件后在 DSH 侧边栏点击「行业知识」即可弹出知识与过程浏览器（也可直接访问 `/ik`），无需额外启动命令或独立端口。支持：Release 切换与版本 Diff（`r2 → r3`）、企业/关键词筛选、原件物理页高亮复开与 PDF 预览、生产过程漏斗（Plan/Discover/Compile/Verify/Ledger）及四套覆盖率/缺口账本。已通过 `npm run check`（`294/294` 单测）及真实 DSH Web 冒烟实测（0 failed fibers，`/ik` 与 `/api/ik/*` 全部 200 OK，实时读取 `release:workspacek01.r3` 30 条主张与 2 条新增 diff）。

**V2 界面融合 P1 完成（原生面板）**：旧 `iframe /ik` 模态已下线，客户端改为 `src/client/**` 源码 + esbuild 产物 `lib/client.js`（`npm run build:client`，`npm run check` 内含产物新鲜度校验）。`sidebar.panellist` + `main` 注册「行业知识」全局面板，知识 / 生产 / 缺口三 Tab 全部原生 React 渲染，只用 `--dsw-alias-*` token 与 zh/en locale；未配置 `dbPath` 时给出配置引导。P0 已验证的右栏与工具卡留给 P2，设置页留给 P3。验证：`spec/v1/tests/p3a/client-ui.test.mjs` 5/5，全仓 `npm run check` 299/299 测试 + 110/110 verify 通过；独立 profile `ik-ui-probe` + demo 库 `experiments/ui-probe/fixtures/ik-ui-demo.sqlite` 实测 3 条主张、r3→r2 新增 1 条、三 Tab 无 slot 错误；3080 未动。[方案](docs/planning/ui-integration-plan.md) · [ADR 0011](docs/adr/0011-in-host-readonly-ui.md) · [P1 截图](experiments/ui-probe/evidence/)。

**V2 界面融合 P2 完成（对话内融合）**：新增右栏页签 `dsh-ik-claim`（类型 + body/title 两处 keyed 座位；参数经 `useTabInfo().tab.navigation.params`，刷新后由 localStorage 绑定恢复，标题显示 `Claim · <id>`）与 5 个工具结果卡（`knowledge_search` / `knowledge_get` / `industry_knowledge` / `ik_search` / `ik_iso_status`，按 `meta → content JSON → 文本` 容错解析）。工具卡「Open in right tab」直接打开主张详情；右栏「Open in main panel」带主张 id 跳主面板并自动选中；主面板新增「返回对话」。`/api/ik/claims` 支持 `claimId` 过滤，右栏不再拉整版列表。验证：`client-ui.test.mjs` 6/6、全仓 `npm run check` 300/300；独立 profile 真实调用 `knowledge_search` 命中 3 条，卡片 → 右栏 → 主面板 → 返回对话全链路通过，刷新后页签恢复 claim；无 slot 错误、无 crash；3080 未动。[P2 截图](experiments/ui-probe/evidence/ik-p2-conversation.png)。

**V2 界面融合 P3 完成（设置与引导）**：新增 `settings.section` + `settings.section.icon` 的「行业知识」设置页：数据源状态（dbPath / workspace / 当前与最新 release / 主张·实体·运行·原件·发布五类计数）、打开知识面板、打开旧版只读页 `/ik`、可复制的完整配置片段与重启提示；未配置时给出 `dbPath` 配置指引。插件详情页状态块（可选项）未做，留待 P4 视需要补。验证：`client-ui.test.mjs` 6/6（含 settings 契约）、全仓 `npm run check` 300/300；独立 profile 设置页实测 `workspace:ui-demo`、r3、3 主张 / 2 实体 / 1 运行 / 1 原件 / 3 发布，点击「打开知识面板」成功；无 slot 错误；3080 未动。[P3 截图](experiments/ui-probe/evidence/ik-p3-settings.png)。

**V2 界面融合 P4 完成（打磨）**：Tab 支持左右方向键/Home/End（roving tabindex）；主张列表支持上下键/Home/End 选中并跟随焦点；窄屏（<900px）切换为列表 → 详情钻取并显示返回；列表超过 100 条分页「显示更多」；加载状态用 `role=status aria-live`；证据原页区分「未挂载原件」与「引文未定位」两种文案；暗色主题实测（面板 `rgb(35,35,36)`、卡片 `rgb(21,21,23)`、文字近白）。`/ik` 保留为诊断/外链入口，设置页标注为旧版只读页。会话头状态 chip（`IK · <release> · <n>`，点击打开面板）与插件详情页状态块（仅对 `dsh-industry-knowledge` 显示）已补齐。验证：全仓 `npm run check` 300/300；窄屏/暗色/键盘实测通过；无 slot 错误。[P4 暗色](experiments/ui-probe/evidence/ik-p4-dark.png) · [窄屏](experiments/ui-probe/evidence/ik-p4-narrow.png)。

**配置页与高级配置编辑器完成（2026-12-03）**：新增正式 Schemastery `Config`、`releaseId`/检索默认条数 volatile 表单、`settings.section` 与 `plugins.row.config` 双入口、Owner-only `industryConfig` Remote 高级编辑器（mode 只读、dbPath/workspaceId/research/工厂管线/超时）、`configEditor.edit()` 保存与 revision 冲突、数据库非终态 Run 保存锁、资源校验与脱敏。Client 使用本地控件和主题 token，保存失败/冲突保留草稿，冲突重试按 dirty paths 三方合并，支持恢复继承值与打开 profile 配置。验证：`npm run check` 338/338 测试、18/18 verify、110/110 EXP2、Client 产物新鲜度通过；隔离 profile 真实 RPC 完成 describe → validate → save → describe，revision 更新且 profile patch 持久化；活动 Run 与 mode 变更负例被拒。另修复 Client 启动失败：`dsh.client.inject` 补齐 `tool.call.toolview` 的声明包 `@deepseek-ai/dsh-client-ui-tool`，并增加 manifest 回归测试；Remote 命名空间改为安全读取，挂载后通过显式 `remote.industryConfig` 子注入访问，避免 Cordis Reflect 的 inject 守卫导致设置页崩溃；高级配置使用稳定 namespace facade，避免 Remote 代理身份变化导致表单模型反复重建和草稿重置；高级保存成功后不再读取已重挂载失效的旧 Context，而是用本次候选配置与继承值返回 revision，避免“已保存却提示失败”。

**官方页面安装与首次配置引导完成（2026-12-03）**：插件包升级为 `0.3.1-poc`，移除 `private`，补齐 npm 展示元信息、中英文 locale、原创图标与官方页面安装文档；`pack:release` 先显式重建 Client 再打包，`verify:package` 先检查产物新鲜度，再验证 tarball 包含全部 Host/Client、7 份 migration、ontology、locale、图标与安装文档。Client 新增官方 `plugins.bundle.activation` 启用引导、`plugins.bundle.config` 详情配置与 Settings/主面板的统一配置跳转；未配置、路径失效与已就绪状态分开反馈。新增 Owner-only `initializeWorkspace` Remote，可在页面创建不覆盖已有文件的空白 SQLite 知识库（`release:genesis`），自动填入草稿后再由用户显式保存配置。验证：`npm run check` 340/340 测试、18/18 verify、0/17 + 0/5 红队、110/110 EXP2、Client 新鲜度与 126 文件打包检查通过；实际 `npm pack` 生成 tarball，并由 DSH `0.2.2-rc.5` 的 `dsh plugin add` 在隔离 profile `ik-install-smoke-20261203` 安装成功，组合配置包含 host 与 4 个 preset；从已安装 tarball 实际执行空库创建与 `release:genesis` 查询通过。安装文档见 [`docs/INSTALL.md`](docs/INSTALL.md)。最终交付包为 `dist/dsh-industry-knowledge-0.3.1-poc.tgz`（126 文件，348,113 bytes，SHA-256 `0efc5a65f46f0189e4b1faff3d99e6fa7251888516c391f28440ccaa52da7497`）。GitHub 安装准备已补齐：`package.json` 声明 repository/homepage/bugs 与 `engines.dsh: >=0.2.2-rc.5 <0.3.0`，README 与安装文档提供固定 commit 的官方页面 Git spec；仓库继续提交预构建 `lib/client.js`，不添加 `prepare` 或 `prepack`，避免 Git 安装要求构建授权。首次 GitHub 实测发现 pnpm 会把 `prepack` 视为 Git 构建脚本并拒绝安装，已改为显式 `pack:release` 命令。提交 `4dd6a6f` 已通过 DSH `0.2.2-rc.5` 的固定 commit Git 安装实测：无需构建授权，组合配置包含 host 与 4 个 preset，从 GitHub 安装副本执行空库创建与 `release:genesis` 查询通过。浏览器视觉与点击流程因当前无浏览器控制未验证。

**零配置自动初始化完成（2026-12-03）**：插件包升级为 `0.3.2-poc`。Host 在 `dbPath` 未配置且 `autoSetup` 开启时，自动在 `$DSH_HOME/data/industry-knowledge/<profile>/knowledge.sqlite` 创建 `release:genesis` 工作区并通过 `configEditor.edit()` 保存默认路径与工作区；已有数据库只校验复用，不覆盖。Client 将首次配置收敛为 **一键完成配置**，自动初始化期间轮询状态，高级部署配置与即时偏好收进 **高级设置（可选）**，默认不再展示长表单。针对截图中的 `industryConfig/describe` 404，Client 对瞬态 transport/404 增加有界重试，且高级表单改为展开后才挂载，避免首屏依赖该 Remote。自动配置的 running/ready/error 状态由 `/api/ik/status` 共享给启用引导与配置面板，错误按活动 Run、冲突、权限、数据库不兼容等工作区分类反馈；成功后显示工作区并可由读屏 announce。验证：`npm run check` 344/344 测试、18/18 verify、0/17 + 0/5 红队、110/110 EXP2、Client 新鲜度与 126 文件打包检查通过；干净隔离 web profile 实际启动后自动生成数据库、写入 profile patch，状态返回 `configured:true` 与 `autoSetup:ready`。最终交付包为 `dist/dsh-industry-knowledge-0.3.2-poc.tgz`（126 文件，353,506 bytes，SHA-256 `763d1923fdf179849b5bf1a5cca07b04cb9febda04a4390e04a649ec55aeaac7`）。浏览器视觉与点击流程因当前无浏览器控制未验证。

**K03 同库持续积累完成**：基于 K01 正式发布 `release:workspacek01.r2` 在同一 Workspace 推进 `run:k03.r1`（增量接入 `JCET Group Co., Ltd.` p.43 与复用 `通富微电子股份有限公司` p.12；修复跨 Run `DocumentProfile` `callKey` 冲突与 `factory-publish.mjs` `op_id` 跨版本主键冲突），成功发布 **`release:workspacek01.r3`**（`claims` `28 → 30`、`entities` 保持 `3` 零重复、`removed = 0`）。`stage-round.mjs` 与 `idem:k03-r1-v05` 幂等重放均零差量，旧版 `r2` 视图保持 `28/3`，新增 `2/2 (100%)` 物理复开，受控同范围冲突负例被 `PUBLISHABLE_REQUIRED` 安全拦截。至此 **V0.5（K01 + K02 A+B + K03）主链全线实测收口**。[K03 持续积累报告](experiments/v0.5/k03/k01-continuous-accumulation/README.md)。

**K01 首个正式发布完成**：新增 `factory-publish.mjs` 确定性发布桥接（`292/292` 单测全过），并在隔离 K01 六域工作区上运行 A+B 路线编译（`DocumentProfile + Docling + GenericTableCompiler + researchFocus GroundedNarrative`，31 次模型调用 / 275,279 tokens / 771s）：产出 51 条候选（叙述 10 + 表格 41），独立核验 `45 supported` / `6 contradicted`，按门禁过滤 17 条缺时点项后正式发布 **`release:workspacek01.r2`**（**28 条主张 + 3 个企业实体**）。工作区 `query` 可达 **28/28 (100%)**，PDF 原件物理复开 **28/28 (100%)**，连续两次 `exportKnowledgePack` 导出字节一致（因原件取证授权为 `local_copy`，`export` 再分发视图按契约保持 0 越权导出）。已归档至 [K01 正式发布](experiments/v0.5/k01/formal-release/README.md)，可直接在其上推进 **K03 同库持续积累**。

**Holdout-03 独立盲测与 A+B 路线收口**：已在基线提交 `b4e76d5b8dfc5ea58fd4fcaab208982a57ac7e85` 上以零特化三原语 v3 完成 Holdout-03（8 份未见公开 PDF、17 页、268 条 `include` 金标）单次盲测与三组独立只读盲评（封存输出 SHA-256 `4b8dd19892d12ce1338bd2ad8fa090cf65013b24ac9a8bb430d0a6f25eb1f2e7`，17/17 页 0 页面级错误，128 次模型调用 / 557,633 tokens / 377s）：**严重错误 `0/76`**、**全维度准确 `75/76`（98.68%）**、**证据复开 `76/76`（100%）**、**主体与范围 `76/76`（100%）**，随机页穷举召回 **`63/268`（23.51%）**（表格 `51/133`、图形 `3/20`、叙述 `9/115`）。据此正式采用 **A+B 路线**：K02 精度/复开/零严重错误闸门已通过，不再要求随机抽页 80% 穷举召回；`factory-compile-entry.mjs` 与 `factory-grounded-narrative.mjs` 已切入 `researchFocus` 问题驱动定向抽取 + `DocumentProfile` + `Docling` 通用表格管线，推进 **K01 正式发布** 与 **K03 同库持续积累**。[Holdout-03 盲测评分](experiments/v0.5/k02/holdout-03/three-primitives-v3-blind-score.json) · [Holdout-03 盲测报告](experiments/v0.5/k02/holdout-03/three-primitives-v3-blind-report.md)。

第三批留出冻结 8 份原件、17 页。两组独立 Agent 初标提交 552 条事实行，合并裁决整理出 268 条纳入候选，尚无编译输出。[第三批准备](experiments/v0.5/k02/holdout-03/README.md)。长电科技第 43 页真实回归产出 18 条表格候选，原件边界和坐标均可重开。UTAC 第 40 页真实运行产生 6 条经独立复核的风险候选。8 份已见原件的 21 页固定模型提议回放候选从 12 条增加到 46 条，属于开发回归。[候选回归](experiments/v0.5/k02/holdout-02/jcet-photovoltaic-candidate-regression.json)。K03 跨版本核对和按运行追踪已通过 V0.4 两次连续发布及同版本零增量回归，真实试验依赖 K02 通过和 K01 正式发布。[K03 回归](experiments/v0.5/k03/v04-audit-baseline.json)。 新增独立空库配对审计。叙述补充路径在两份已见原件中经独立核查获得 1 条唯一新增旧标签，原文坐标和筛查规则已实测。圈层图的自动定位与复读在一张已见图验证 3/3，记录仍待视觉审核。[开发对照](experiments/v0.5/k02/holdout-02/evidence-followup-results.md#同页叙述与图形定位)。 培训双栏和年度实绩对照两页新增 22 条经独立复核的唯一匹配，旧批固定提议回放现为 68 条候选。K03 隔离库真实重放已验证零重复写入。 图形范围核对让 Globetronics 三项圈层关系进入候选并经独立核准。三份已见报告中的发行人指代试验确认五项原文事实，完整匹配三项旧标签。K03 增加基线主张复用计分和明确实体引用追踪。 已见批次进一步试验复合披露拆分和结构关系证据，历史 4 项严重错误在固定提议回放中均被拦下；当前原始候选 66 条。跨报告开发真跑启动，第三批保持隔离。K03 新增实体复用评分和同范围冲突提交负例。

旧批 8 份、22 页新一轮文本开发真跑已封存并逐条独立计分，64/64 候选事实正确，范围 63/64，唯一匹配 61/175（34.86%），严重错误 0。叙述 23/108、表格 38/64、图形 0/3。该轮关闭可选图形与坐标叙述路径，四页自由抽取超时。长电科技常规职能误用报告年份已用原模型提议重放修正。K03 历史库副本已验证从 r3 登记后续任务、相同输入重放和零新增发布。[开发计分](experiments/v0.5/k02/holdout-02/live-cohort-development-score.json) · [K03 登记测试](experiments/v0.5/k03/v04-next-round-staging.json)。Unisem 第 66 页分段真跑 2/3 返回，固定提议重放恢复 9/9 份待核草稿的原件坐标复开，仍为 0 条候选。[引文损失回归](experiments/v0.5/k02/holdout-02/unisem-segmented-extraction-regression.json)

Unisem 第 66 页已将可复开草稿送入叙述类型映射和独立核验。固定 8 项提议比较自动补证和开发用参考补证，两组各有 4 条正确候选、2 条完整匹配。保留草稿身份、引文和拒收轨迹。旧批整批分数仍为 61/175。[固定草稿配对](experiments/v0.5/k02/holdout-02/unisem-fixed-draft-mapping.json)

在相同 8 条模型提议上保留并列设施及共同属性后，Unisem 第 66 页自动补证组从 2 条增至 5 条独立确认的完整匹配，参考补证组为 2 条，均无严重错误。长电第 55 页 17 条冻结叙述的主体保持原样。[共享主体回归](experiments/v0.5/k02/holdout-02/shared-subject-fixed-proposals.json) · [独立评分](experiments/v0.5/k02/holdout-02/shared-subject-independent-review.json)

已完成三原语端到端集成（Docling 阅读块与网格 + `DocumentProfile` + `GenericTableCompiler`，跳过旧超时路径；283/283 单测通过）。在 3 张核心代表页（`utac p29`、`jcet p55`、`globetronics p23`，共 71 条基准）的集成实跑与独立盲评中，29 次调用 **0 超时、0 Schema 错误**，产出 **44/44 全对候选（0 严重错误）**，唯一命中从上一轮的 **17/71（纯图文 14/71）跃升至 35/71（49.30%）**——其中零特化的 `utac p29` 首次完整命中 `2024`+`2025` 双年度全部 20 条 Scope 3 数据（20/30），`jcet p55` 升至 13/21（61.9%）。随后完成 `DocumentProfile` 版面空白压缩、全篇简称收集与复合括号多别名展开（`285/285` 单测通过），`globetronics p23` 单页复测 `GTB` 稳定入库，纯文本候选从 2 条增至 7 条（0 严重错误，唯一命中由 2/20 翻倍至 4/20）。随后使用离线 Docling 对 Holdout-02 全量 22 页执行三原语 + 图形通道集成重跑（`skipLegacyFreeExtraction: true`，197 次调用、161 条候选、22 页 0 页面级错误）：3 组独立盲评合计唯一命中 **51/175（29.14%）**（`utac` 23/47 含第 40 页气候风险表、`jcet` 13/62、`globetronics` 7/20 含第 23 页 7/20、`unisem` 6/40、`hana` 2/5），全维度准确 **127/161**；严重错误 **20 项**全部集中于 `globetronics:73`（14 项）与 `unisem:223`（6 项）两张财务附注表（其余 20 页 0 严重错误），且关闭旧链导致 `jcet:43`/`jcet:7` 等召回低于上一轮基线 `74/175（42.29%）`。针对这两类根因已完成通用表护栏（分段子标题传播 + 损坏数字列头/纯财务附注表拦截）与通用召回修复（冒号/竖线分隔表格引文复开 + 隐式发行人培训/ESG 绩效条目支持），通过 `288/288` 单测，并在 `jcet:43` + `unisem:152` + `utac:70` 三页复测中取得 **13/14 全维度准确、0 严重错误**、唯一命中由 5 升至 10（`jcet:43` 4→8、`unisem:152` 1→2）。随后完成 Holdout-02 全量 22 页 v2 集成重跑（`133` 次调用、118 条候选、`globetronics:73`/`unisem:223`/`hana:172` 均已跳过）：唯一命中从 v1 的 **51/175（29.14%）跃升至 72/175（41.14%）**（纯叙事 `34/108` 超过旧统一基线 `32/108`，表格 `38/64`，图形 `0/3`），其中 `utac` 31/47、`jcet` 19/62、`unisem` 11/40、`globetronics` 9/20（0 严重错误）、`hana` 2/5；严重错误由 20 降至 **8 项**（`inari:180` ESOS 期权表 4 项、`jcet:43` 合并单元格 2 项、`unisem:66`/`utac:29` 叙事遗漏指标词各 1 项）。随后完成 ESOS 拦截、`doclingToTableGrids` 垂直合并行主体 `mergedRowHeaders` 传播及空洞系动词拦截，在 `inari:180`+`jcet:43`+`unisem:66`+`utac:29` 4 页复测中取得 **39 条唯一命中**、`inari:180`/`unisem:66`/`jcet:43` 表格/`utac:29` 表格全部 `0` 严重错误，并据此将 `bind()` 护栏进一步扩展至 `bareMetricOrPassiveAction`（单测 `289/289` 通过）。随后完成 Holdout-02 全量 22 页 v3 集成重跑（`133` 次调用、91 条候选、`22` 页 0 页面级错误）：3 组独立盲评确认 **严重错误清零（`0/91`）**、`fact` 与 `evidence` 均 **`91/91` (100%)**，唯一命中 **`61/175`（34.86%）**（表格 **`40/64`** 创历史新高、图形 **`3/3`**、叙述 `18/108`；`jcet` 22/62、`utac` 25/47、`unisem` 10/40、`globetronics` 3/20、`hana` 1/5）；第三批保持隔离未启动。[三原语集成盲评](experiments/v0.5/k02/holdout-02/integrated-3page-validation-review.json) · [简称修复盲评](experiments/v0.5/k02/holdout-02/profile-alias-fix-globetronics-p23-review.json) · [22 页三原语 v3 计分](experiments/v0.5/k02/holdout-02/unified-development-three-primitives-v3-score.json) · [4 页零错复测盲评](experiments/v0.5/k02/holdout-02/zero-errors-4page-review.json) · [上一轮 22 页基线](experiments/v0.5/k02/holdout-02/unified-development-batched-narrative-score.json) · [Spike 1 实测](docs/research/best-practices/spikes/spike1-docling-layout-results.md)

## V0.4 实施状态（2026-12-01）

集中式最佳实践调研已结项，当时执行 [修订计划](docs/research/best-practices/10-v0.4-revised-plan.md)。本节记录 V0.4，以下 Wave 0–4 记载历史基线。

| 维度 | 当前结果 |
|---|---|
| 工程实现 | M0 的指标、AnswerSlot 充分性、证据准入与发布版本绑定、只读查询、抓取边界、未知 Agent 调用回收及回滚再发布已修复。M2 的 `industry_knowledge` 已接通查询、证据追溯、缺口、许可清单导入和按需研究；草案在现有 ArtifactStore 留存可恢复的检查点，两条试点事实已由确定性编译和独立精确核验进入现有 Publisher；固化接入既有 Run/Unit 状态机。试点实际走完研究、冻结候选、独立核验、发布和覆盖评估；提交后 SIGKILL 与同键重放均实测通过。未知模型、搜索、抓取调用进入对账，重复键禁止再次派发。 |
| 真实集成 | 隔离 DSH Web 宿主查询成功，四种 preset 在执行层拒绝越权工具与通用文件读取。统一入口在真实隔离 DSH Web 完成查询、缺口与许可清单导入。已使用 DSH 保存的百炼凭证完成两次 Researcher → 独立 Verifier。第二次仅暴露结构化提交，两条草案保存，同键重放返回同一结果。真实受控抓取已重验下载两份披露并通过出站负例；隔离 DSH Search 返回 10 条许可域内候选，重放命中缓存。模型调用硬预算的 1 次拒绝与 2 次放行均已实测。百炼响应 ID 和用量已记录，采用不保存响应的适配器时远端历史回查返回 HTTP 400。 |
| 知识资产 | 钜芯与气派的披露 PDF 已导入，分别核对物理第 67、36 页，独立 Verifier 已核验两条草案，原件和短引文哈希已重验；已绑定 G0–G4 并在隔离库发布 `release:workspacereferencev04.r2`，重放仍返回原 receipt。真实 DSH Web 查到两条已发布主张并返回原件定位，复开 PDF 核对通过。 |
| 业务价值 | 持续生产运营知识资产与组织安排决策简报各自验收。正式试点覆盖为 partial（充分复用 0/2）；M3 已记录策略成本分项、补证重跑和耗时，货币成本暂无结果。已完成 [M0–M2 阶段复核](experiments/v0.4/stage-review.md) 与 [M3 三项真实连续任务](experiments/v0.4/m3/results.md)。已增量发布 r3、保留 r2，充分复用 0/5，插单及改排产审批仍安全保留缺口。实际同范围事实矛盾未观测，盈亏平衡条件尚无可估样本。M4 四组真实运行已完成，收到的一份盲评表含 32 个评阅单元并已解盲。C/D 留出题均分均为 4.81；D 简报 4.00、C 3.75，D 时间和 Token 更低，B 有一项严重迁移错误。C 相对 D 的咨询增益尚未得到本次对照支持。当前仍为内部工程验证，客户侧验证暂缓。[M4 实跑与盲评](experiments/v0.4/m4/blind-score-analysis.md) |

复现命令、运行版本、红绿记录及原始工件见 [V0.4 实施记录](experiments/v0.4/README.md)。

## 1. 阶段位置

| 阶段 | 状态 | 证据 / 说明 |
|---|---|---|
| P0.1 / P0.2 兼容性与 Runtime 探针 | 完成 | [compatibility.md](docs/architecture/compatibility.md) §12/§13 |
| P1.1 规格修订（Q1–Q12） | 完成 | [spec/v1/README.md](spec/v1/README.md)、[0009-approved-decisions-q1-q12.md](docs/adr/0009-approved-decisions-q1-q12.md) |
| P2a 确定性纵向切片 | 完成（135/135） | `spec/v1/tests/p2a-*.test.mjs` |
| P2a.1 定向审查与修复 | 完成（CC-01–C14 + CC-11e） | [poc-review-v0.3.md](docs/reviews/poc-review-v0.3.md)、[core-correctness-backlog.md](docs/planning/core-correctness-backlog.md) |
| Wave 0 审计补漏与工程整理 | 完成（54/54 P2a.1+Wave0） | `cc-15-wave0-audit.test.mjs`、`src/plugin/role-guard.mjs`、`package.json`、`verify-spec` v7 |
| **Wave 1 P3a 工程底座** | **工程实现+单测完成（6/6）；真实运行待外部凭证** | `src/providers/{parser,agent-executor,search,fetch,importer}.mjs`、`src/core/orchestrator.mjs` |
| **Wave 2 EXP2 知识链工具** | **工程实现+单测完成（1/1）；首个真实样本已验收；真实多企业采集待公网运行** | `src/core/{coverage-v3,knowledge-pack}.mjs`、[experiments/exp2/research-spec.json](experiments/exp2/research-spec.json)、[experiments/exp2/run-001/](experiments/exp2/run-001/README.md) |
| **Wave 3 EXP3 只读咨询与复用** | **工程实现+单测完成（3/3）；盲评待 EXP2 release 与专家** | `src/agents/consulting-agent.mjs`、`src/core/{reuse,eval-metrics}.mjs`、[experiments/exp3/task-rc1.json](experiments/exp3/task-rc1.json) |
| **Wave 4 EXP4 跨行业迁移引擎** | **工程实现+单测完成（1/1）；实景迁移待 EXP3 完成后** | `src/core/transfer.mjs`、[experiments/exp4/ems-negatives.json](experiments/exp4/ems-negatives.json) |
| EXP1 真实研究 | 完成 | [experiments/exp1/run-001/SUMMARY.md](experiments/exp1/run-001/SUMMARY.md) |

---

## 2. Wave 1–4 新增模块摘要

- **Wave 1（P3a 工程底座）**：
  - [parser.mjs](src/providers/parser.mjs)：基于本机 `pdftotext` 的 PDF 文本层/页码提取（空页/扫描件标记 `requiresVisualReview=true`）、静态 HTML 抽取（SPA 空壳拒为 `DYNAMIC_PAGE_UNSUPPORTED`）与 `verifyQuote` 原文核验；2026-12-01 真实公告样本暴露中文词内换行问题，已改为在 CJK 字符/标点之间折叠换行空白（拉丁词间空格保留）。
  - [agent-executor.mjs](src/providers/agent-executor.mjs)：强制 `provider='spawn'` 冷会话、结构化输出最多 1 次修复重试、abort/超时 `dispose()` 丢弃迟到结果、未知用量记 `counted_with_unknown_usage`（不按 0 计）。
  - [search.mjs](src/providers/search.mjs) / [fetch.mjs](src/providers/fetch.mjs) / [importer.mjs](src/providers/importer.mjs)：域名 allowlist、幂等去重、内容寻址快照、失败分类、`realpathSync` 防符号链接逃逸与 `rights.usage_scope` 必填校验。
  - [orchestrator.mjs](src/core/orchestrator.mjs)：`buildRunReport`（带诚实披露块）与 `rollbackPointer`（不删历史 release，单事务回退 `current_release`）。
- **Wave 2（EXP2 工具）**：
  - [coverage-v3.mjs](src/core/coverage-v3.mjs)：Evidence / Candidate / Verified / Published 四套独立覆盖率。
  - [knowledge-pack.mjs](src/core/knowledge-pack.mjs)：基于 `stateAt(releaseId)` 的确定性 Industry Knowledge Pack 导出器（byte-equal）。
  - 首个真实样本：[experiments/exp2/run-001/](experiments/exp2/run-001/README.md) 取深交所通富微电募集说明书 PDF 第 35 页（印刷页 1-1-34），登记文件 SHA-256、目标页文本哈希、5 条逐字证据与 6 条仅限通富微电的 candidate claim；审批权不入库，留给访谈问题 Q-EXP2-TF-01。
- **Wave 3（EXP3 咨询与复用）**：
  - [reuse.mjs](src/core/reuse.mjs)：升级为两段式判定（支持 `requiredEntities` 与只读 `semanticVerifier` 防 CJK 二元组词面误判）。
  - [consulting-agent.mjs](src/agents/consulting-agent.mjs)：5 个只读/草案工具（拒写/拒公网 `UNAUTHORIZED`）+ `validateConsultingOutput`（100% `[K]/[I]/[G]/[P]/[H]` 标签与 `[K]` 真实/未过期校验）。
  - [eval-metrics.mjs](src/core/eval-metrics.mjs)：`computeReuseMetrics`（未知成本与已知成本分离，提速降质判 `not_supported`）。
- **Wave 4（EXP4 迁移）**：
  - [transfer.mjs](src/core/transfer.mjs)：`evaluateTransfer`（blocking 差异强制 `reject`、无证据强制 `unknown`、adaptable 降级 `adapt`）与 `scoreTransferBatch`。

- **DSH 正式插件包（根目录可安装）**：
  - [package.json](package.json)（`exports` / `files` / `dsh.bundle.patch`）、[cordis.patch.yml](cordis.patch.yml)（`host` + `ik-consulting` / `ik-verifier` / `ik-compiler` / `ik-researcher` 4 个 preset）与 [src/plugin/index.mjs](src/plugin/index.mjs)（`host` 只读检索 + 角色 `restrict` + `role-guard` fail-closed + `consulting` 5 工具）。
  - 实测（2026-12-01 10:35 复验）：`dsh plugin --profile ik-poc add "$PWD"` 成功，`dsh --profile ik-poc --dump-config` exit 0，组合树含 `dsh-ik-host` + `ik-consulting`/`ik-verifier`/`ik-compiler`/`ik-researcher` 4 个 preset；ik-poc 依赖 `dsh-industry-knowledge: link:`。单测 [plugin-entry.test.mjs](spec/v1/tests/p3a/plugin-entry.test.mjs) 3/3 通过。
  - 修复（2026-12-01 11:15）：`agent-preset-registry-ik` 从 bundle patch 中**移除**，改由可选 overlay [cordis.registry.patch.yml](cordis.registry.patch.yml) 提供给没有 `agentPresets` 的 profile。此前的 `disabled: !!js ctx.get('agentPresets') != null` 被证明不可靠：web 重启后该 row 仍是 `fiberPhase: failed`（`service "agentPresets" has been registered`），GUI 因此提示移除；原因是 `disabled` 在挂载决策时求值，web-app 的注册表服务此时尚未 provide。4 个 `preset-ik-*` 不受影响，它们在 web 上均为 active（注册进 web-app 自带注册表）。
  - web 实装（2026-12-01 10:46，11:10 重启）：`dsh plugin --profile web add "$PWD"` 已写入 web 的 dependencies 与 `dsh.profile.bundles`；web 上 `dsh-ik-host` 与 4 个 preset 均 active。`dbPath` 未配（`knowledge_search` 报 `WORKSPACE_NOT_CONFIGURED`）。移除 registry row 的改动需**再重启一次** 3080 进程才生效。
  - 调试热重载（2026-12-01 11:52，web 进程 pid 4078010 未重启）：web profile 的 `cordis.patch.yml` 追加 `hmr` 的 `root: [".", "/home/lewis/coding/dsh-industry-knowledge/src"]`。`dsh-hmr` 默认 `root: []` 只 watch 配置层，加根后 `src/**` 保存即重导入 `dsh-ik-host`（与 preset 共用同一模块）。实测：临时把 `ik_iso_status` 返回的 `mode` 改成 `host#hmr-probe-1647`，保存后下一次工具调用即返回新值；还原文件后又变回 `host`，工作树 clean。补充两点更正：① profile patch 的改动会由 hmr 自身热应用，**不需要重启**；② 需要 recomposition 或重启的只是 bundle 自己的 `cordis.patch.yml`（不是模块，不在 watch 范围）。日志 `~/.dsh/remote-web-3080.log` 不打印 hmr 行，验证靠行为或 `/proc/<pid>/fdinfo` 的 inotify watch。

---

## 3. 可复现的验证

```bash
npm run check
# 等价于：
node tools/verify-spec.mjs                                                            # 18 passed, 0 failed (46 tables, v7)
node --test spec/v1/tests/*.test.mjs spec/v1/tests/p2a1/*.test.mjs spec/v1/tests/p3a/*.test.mjs  # 204 tests / 204 pass / 0 fail
node tools/p2a1-probes.mjs                                                            # 0/17 reproduced
node tools/p2a1-guard-probes.mjs                                                      # 0/5 reproduced
node tools/exp2-sample-check.mjs                                                      # EXP2 真实样本 110/110 checks
```

- `npm run check` 已把 EXP2 真实样本验收串在最后；该脚本离线运行，需要本机 `pdftotext`。
- 测试分布：135（P2a）+ 54（P2a.1 / Wave 0）+ 15（Wave 1–4 & DSH 插件 `spec/v1/tests/p3a/`，含真实 PDF 换行回归）= **204 项**。
- 红队证据：[experiments/p2a1-probe-report-2026-12-01.json](experiments/p2a1-probe-report-2026-12-01.json)。
- 迁移版本：`user_version=7`（001..007）；`PRAGMA foreign_key_check` 由 `openStore/migrate` 与 `verify-spec` 保证。

---

## 4. 外部实景前置条件（尚未实景运行，不得伪称已完成）

| 项 | 当前状态 | 所需外部条件 |
|---|---|---|
| CC-12–14 真实 `ik-headless` 复跑 | 仅假 ctx 负例 | 隔离 profile + 模型凭证实跑并落盘证据 |
| P3a 真实端到端采集与发布 | 工程底座已测；未连外部模型/公网 | 模型凭证 + 受控搜索源 + 3–5 份真实来源 |
| PR-02 真人审核通道 | 未验证（高风险 fail-closed） | 可信 principal + 1–2 位领域专家 |
| EXP2 / EXP3 / EXP4 真实运行产出 | EXP2 已有首个真实样本（通富微电 p35，6 条 candidate）；EXP3/EXP4 仍待真实 release | 多企业 OSAT 独立来源、真实 reference release、顾问盲评 |

---

## 5. 文件索引

| 主题 | 文件 |
|---|---|
| 产品与简报 | [pilot-product-spec.md](docs/product/pilot-product-spec.md)、[BUSINESS-BRIEF.md](docs/product/BUSINESS-BRIEF.md)、[scope-matrix.md](docs/product/scope-matrix.md) |
| 架构与集成 | [compatibility.md](docs/architecture/compatibility.md)、[p3a-integration-plan.md](docs/architecture/p3a-integration-plan.md)、[docs/adr/](docs/adr/0001-plugin-form-and-layering.md) |
| 规划与验收 | [plan.md](docs/planning/plan.md)、[core-correctness-backlog.md](docs/planning/core-correctness-backlog.md)、[acceptance-matrix.md](docs/planning/acceptance-matrix.md)、[acceptance-matrix-v0.3.md](docs/planning/acceptance-matrix-v0.3.md) |
| 审查记录 | [poc-review-v0.3.md](docs/reviews/poc-review-v0.3.md)、[design-review-p1.1.md](docs/reviews/design-review-p1.1.md)、[design-review.md](docs/reviews/design-review.md) |
| 实验规格 | [EXP1](experiments/exp1/README.md)、[EXP2](experiments/exp2/README.md)、[EXP3](experiments/exp3/evaluation-spec.md)、[EXP4](experiments/exp4/transfer-spec.md) |
| EXP2 真实样本 | [run-001](experiments/exp2/run-001/README.md)（通富微电 p35，`npm run exp2:sample`） |
| 红队探针 | [tools/p2a1-probes.mjs](tools/p2a1-probes.mjs)、[tools/p2a1-guard-probes.mjs](tools/p2a1-guard-probes.mjs)、[experiments/p2a1-probe-report-2026-12-01.json](experiments/p2a1-probe-report-2026-12-01.json) |
