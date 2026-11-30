# ADR-0004：业务事实源为插件自持 SQLite（`node:sqlite`），不用 `ctx.storageDomain`

- 状态：accepted（ED05 的实现路径细化，不改变「SQLite 单一事实源」目标）
- 相关：`compatibility.md` C7/B2；DR-B07

## 背景
ED05 要求 SQLite 作为唯一正式事实源，05 §6 要求发布「读→比→写」的原子事务与唯一约束。P0 核实：`ctx.storageDomain` 是 KV 域（`loadAll/putRecord/deleteRecords/setGlobal`），本 profile 后端为 `json`，`storage-sqlite` 未安装；KV 契约明确「一个 unit 不序列化并发写、批量可能部分应用」。Node 24 内置 `node:sqlite` 可用且宿主自身即用它实现 `session-query-sqlite`。

## 决定
1. 业务库为 `<workspace>/library/knowledge.sqlite`，由插件通过 `node:sqlite` 直接管理（WAL、外键、`BEGIN IMMEDIATE`、`user_version` 迁移）。
2. `ctx.storageDomain` 只用于非权威缓存（如导出索引），不得存储任何正式知识或发布指针。
3. artifact 用内容寻址文件 + DB 引用（`versioning-and-artifacts.md`）。

## 备选与否决
- 增加 `dsh-storage-sqlite` 后端并走 KV：仍无跨表事务与 SQL 查询，否决。
- 用 JSON 文件：无事务，否决。

## 后果
- 迁移、备份、GC、恢复扫描均需自建（已在 `contracts/versioning-and-artifacts.md` 与 `migrations/README.md` 规定）。
- 与宿主升级解耦：SQLite 是 Node API，不依赖 DSH 版本。
