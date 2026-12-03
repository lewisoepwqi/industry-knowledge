# migrations — 纪律与版本

- 当前版本：`user_version = 11`（`001_init.sql` → ... → `010_research_request_reservation.sql` → `011_deliverables.sql`）
- 目标运行时：Node 24 内建 `node:sqlite`（`DatabaseSync`），SQLite 3.x

## 版本历史

| 版本 | 文件 | 内容 | 兼容性 |
|---|---|---|---|
| 1 | `001_init.sql` | 初始 schema（41 表 / 23 触发器 / 3 视图 / 103 索引） | 空库执行 |
| 2 | `002_p1_1_revisions.sql` | P1.1 增量（release_kind、反证表、三层账本、N/A 提案、审核身份；+4 表 +2 视图） | 追加，不改既有语义 |
| 3 | `003_run_resume_target.sql` | `runs.resume_target_state` 可空列（state-machines.md R23/R24 要求；P2a-01 红测试 EX-R23 暴露的 spec-DDL 缺口） | 追加可空列 + CHECK（取值 ⊆ run_state 枚举）；表数不变（45）；对已有 release 无影响；**不夹带**延期的 gate_verdict 列。需重跑：MIG-01/02/10、verify-spec#migration-exec/#enum-vs-db、p2a-01 两套测试 |
| 4 | `004_budget_ledger_v2_gates.sql` | `budget_ledger_v2` 契约补齐：`call_key` + 部分唯一索引（BG-05 去重）、run 层 5 科目 + unit 层 5 科目超发触发器（committed_total 口径） | 追加可空列 + 索引 + 10 触发器；不改既有列/视图；表数不变（45）；workspace 层额度在 spec 中无权威来源，**不臆造触发器**，由应用层以 policy 传入校验（已登记缺口）。需重跑：verify-spec#migration-exec/#enum-vs-db、MIG-02、p2a-03-budget |
| 5 | `005_gate_verdict.sql` | `gate_results.gate_verdict` 可空列（门禁级枚举 pass/blocked/not_applicable）+ 索引 | additive；既有行 NULL 表示「未按门禁级口径记录」，publishable 只认显式 pass；表数不变（45）；关闭 design-review-p1.1 §5 的「门禁级 verdict 列」延期项。需重跑：verify-spec#migration-exec/#enum-vs-db、MIG-02、p2a-04-gates |
| 6 | `006_gate_bindings.sql` | 门禁绑定的增量表/列 | additive |
| 7 | `007_receipt_run_lifecycle.sql` | `receipts.run_id` 与 run 生命周期回执 | additive |
| 8 | `008_research_requests.sql` | 交互研究请求键、租约、attempt 与回执（+1 表 +2 索引） | additive；服务端幂等；旧库 v7 → v8 |
| 9 | `009_research_request_quota.sql` | `research_requests.persisted_count` | additive；按会话统计沉淀额度；旧库 v8 → v9 |
| 10 | `010_research_request_reservation.sql` | `research_requests.reserved_count` | additive；并发额度占位；旧库 v9 → v10 |
| 11 | `011_deliverables.sql` | 交付物、版本、引用主张三表 | additive；正文入库；旧库 v10 → v11 |

## 规则

1. 文件名 `NNN_name.sql`，编号连续；`user_version` = 最大编号。
2. **执行前必须备份**：维护连接持有写事务后，用独立只读连接执行 `VACUUM INTO <db>/backups/<db>.v<current_user_version>.<UTC>.sqlite`，并验证备份可读、版本与发布指针一致。
3. 一次升级的全部待执行迁移共用一个排他事务；失败整体回滚，不得留下半迁移 schema。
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
