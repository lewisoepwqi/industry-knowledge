# ADR-0012：研究路由护栏采用提示词层，运行时强制延后

- 状态：accepted（2026-12-03，W4 首版）
- 关联：ADR-0001 插件分层、ADR-0011 宿主内界面

## 背景

真实会话中，Host 主对话在知识库查不到时会读取插件仓库的 `spec/`、`experiments/`，甚至直接打开 SQLite。原因是研究会话的工作目录就是插件开发仓库，而 Host 仍拥有通用 `read`/`bash` 工具。

## 决定

1. 本阶段采用**提示词与工具描述护栏**：
   - Host 的 `knowledge_*` 工具描述明确“业务问题只使用知识工具与外部网页，不读仓库、不直接开库”；
   - consulting preset 增加展示策略：正文不出现 releaseId/workspaceId/dbPath/pending_review/claimId；
   - 文档建议研究会话使用独立工作目录，不要用插件仓库。
2. **不在本阶段做运行时强制禁止**：Host 同时承担开发任务，插件无法区分“开发”与“业务研究”；在宿主执行层增加按会话的工作目录/工具隔离需要单独立项。
3. 验收改为固定样本检查：工具描述与 preset 包含护栏措辞；研究样本不出现内部字段；UI 默认不展示 release/workspace 原始 ID。

## 后果

- 护栏是“引导”而非“强制”，不能保证所有 Agent 都不读仓库；需要在真实使用中继续观察。
- 研究会话建议使用 `$DSH_HOME/data/industry-knowledge/<profile>/workspace` 或任意空目录；插件安装目录只用于开发和排障。
