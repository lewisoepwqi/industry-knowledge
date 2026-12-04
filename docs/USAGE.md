# 真实使用指南（2026-12-03 起）

## 环境

- DSH profile：`web`
- 地址：`http://127.0.0.1:3080/`（token 在 `/tmp/opencode/dsh-web-3080.log` 的 `dsh web:` 行）
- 正式库：`~/.dsh/data/industry-knowledge/web/knowledge.sqlite`
- 研究会话工作目录：`~/.dsh/data/industry-knowledge/web/workspace`（已从插件仓库切换）
- 插件仓库只用于开发和排障，不再作为业务研究会话目录。

## 主面板怎么用

- **概览**：先看已发布结论、待确认、研究记录和交付物状态，再进入对应页签。
- **待确认**：逐条或分组签字发布、退回；按钮直接提交，不需要在终端执行审核命令。
- **知识库**：只浏览已发布结论；检索、版本、主体和状态筛选在高级筛选里。
- **缺口**：默认汇总全部批次，相同问题去重；可切换「最近一批」。知识缺口、待核对原件、研究问题分开显示。
- **更多 → 研究记录**：选择研究批次，查看漏斗、取证、核验和该批的四套覆盖率。覆盖率只统计本批必答问题，已入库覆盖按当前版本成员计算。
- **更多 → 交付物**：查看已登记的报告；点击标题或「预览文件」打开该版本正文，可返回列表。预览读取登记时保存的快照，不依赖原始文件仍存在。

研究输入可给每条 finding 传 `slotId`，明确它回答本轮计划中的哪个问题；省略时归入本轮主问题。跨批次复用问题时，应重新指定当前批次的槽位编号。

## 一轮真实研究的固定流程

1. **先检索**
   在 DSH 对话里问业务问题，要求 Agent 先调用 `knowledge_search`；命中已发布主张时直接引用，不要重复研究。

2. **再研究**
   没有命中时，让 Agent 调用 `knowledge_research(mode="execute")`，提交 3–6 条高价值 findings；每条必须有可访问的 `sourceUrl` 和逐字 `quote`。默认自动存为 `pending_review`。
   搜索源可在「设置 → 行业知识 → 高级部署配置 → 搜索引擎」里启用秘塔 / Tavily；交互路径要让宿主用上多引擎，还需在 DSH Web 搜索设置里选择 `ik-multi`。详见 `docs/design/search-engines.md`。

3. **遇到冲突**
   如果工具返回 `needs_confirmation`，先看它列出的矛盾或额度，再决定是否带 `confirmConflicts=true` 重试。不要无条件确认。

4. **人工审核**
   在主面板「待确认」或右栏审核台点击「签字发布」或「退回」。页面签字绑定当前登录用户，不要求额外验证。
   需要 `verified_human` 记录时，使用本地终端命令：
   ```bash
   node tools/ik-review.mjs --db ~/.dsh/data/industry-knowledge/web/knowledge.sqlite \
     --workspace workspace:default --list
   ```
   页面签字写 `web_ui` / `session_principal` / `agent_capable_channel`，不冒充 `verified_human`。

5. **交付物登记**
   让 Agent 产出 Markdown 后：
   ```bash
   node tools/ik-deliverable.mjs --db ~/.dsh/data/industry-knowledge/web/knowledge.sqlite \
     --workspace workspace:default --title "标题" --file <markdown> \
     --claims claim:id1,claim:id2 --release <release:id>
   ```
   同一 `--deliverable` 再登记会生成新版本。

6. **记录指标**
   每次任务在 `docs/metrics/` 追加：问题、研究请求、token、耗时、人工审核分钟数、引用主张数、客户是否采纳。没有这些数据就只能衡量产出，不能衡量价值。

## 第一周建议

- 选 3–5 个真实业务问题，不要用演示库或测试问题。
- 至少完成 1 份交付物，并回链到已发布主张。
- 至少制造 1 次驳回或补证，验证审核通道。
- 每天结束看一眼 `STATUS.md` 的当前版本与待审数。

## 两周验收

| 项 | 目标 |
|---|---|
| 真实问题 | 3–5 个 |
| 已发布主张 | 新增 ≥10 |
| 交付物 | ≥1 份，引用可追溯 |
| 人工审核 | 至少 1 次驳回/补证 |
| 严重错误 | 0 起对外引用未审内容 |
| 体验问题 | 记录到 backlog，不在使用中随手改代码 |

## 问题记录模板

```text
日期：
会话/问题：
期望：
实际：
工具调用（knowledge_* / 抓取 / 审核）：
是否阻塞：
临时绕过：
建议修复：
```

## 不要做的事

- 不要在插件仓库目录启动业务研究会话。
- 不要直接打开 SQLite 或把 `spec/`、`experiments/` 当知识源。
- 不要跳过人工审核直接引用 `pending_review`。
- 不要在真实使用过程中顺手改插件代码；先记录，再集中修。
