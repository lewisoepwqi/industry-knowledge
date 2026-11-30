# migrations — 纪律与版本

- 当前版本：`user_version = 1`（`001_init.sql`）
- 目标运行时：Node 24 内建 `node:sqlite`（`DatabaseSync`），SQLite 3.x

## 规则

1. 文件名 `NNN_name.sql`，编号连续；`user_version` = 最大编号。
2. **执行前必须备份**：`VACUUM INTO <workspace>/backup/knowledge-<current_user_version>.sqlite`。
3. 每个迁移在**单事务**内执行；失败整体回滚，不得留下半迁移 schema。
4. 检测到 `user_version > 代码预期` → **fail-closed**，拒绝启动（禁止降级）。
5. 迁移期间获取 workspace 排他锁，禁止并发 run。
6. 迁移后自检：
   - `PRAGMA foreign_key_check` 无行
   - 关键表行数与预期一致
   - FTS 索引（若启用）可命中 1 条已知文本
7. 不可变表（`events`、`claim_revisions`、`releases`）的结构变化只能「新建表 + 搬运 + 保留旧表」，不得原地改列。
8. 迁移不改变业务语义；语义变更必须走 schema 版本（minor/major）与 ADR。

## 与 schema 的对应

| 表组 | 对应 schema |
|---|---|
| `claims` / `claim_revisions` | `schemas/claim.schema.json` |
| `scopes` | `schemas/scope.schema.json` |
| `sources` / `snapshots` / `evidence` / `evidence_bindings` | `schemas/evidence.schema.json` |
| `patches` / `patch_ops` / `conflicts` | `schemas/patch.schema.json` |
| `verifications` / `verification_decisions` / `human_reviews` / `releases` / `release_members` / `receipts` | `schemas/release.schema.json` |
| `research_specs` / `units` / `answer_slots` / `coverage_reports` / `coverage_slots` / `knowledge_gaps` | `schemas/research.schema.json` |
| `budget_ledger` / `events` / `staging_ops` / `gate_results` / `idempotency` / `current_release` | `contracts/budget.md`、`publish-transaction.md`、`gates.md` |

## 回滚

- 代码层：保留上一版 migration 与 schema 快照；回滚 = 还原备份 + 部署旧版本代码（不得用「反向 SQL」）。
- 数据层：备份文件是唯一回滚依据；`VACUUM INTO` 生成的是完整可用库，可直接替换。
