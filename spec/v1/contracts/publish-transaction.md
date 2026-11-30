# 发布事务契约（DR-B07 / DR-B03 / DR-M06 / DR-O05）

## 1. 连接与隔离

每个 workspace 一个 SQLite 文件：`<workspace>/library/knowledge.sqlite`。

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = FULL;
```

- 所有写事务使用 `BEGIN IMMEDIATE`（避免 deferred 事务的升级死锁）。
- `SQLITE_BUSY` → 错误码 `BUSY`（`retryable=true`，不消耗预算）。
- 单进程内仍必须走同一事务路径；**不得**用进程内互斥锁替代数据库事务（`05:43` 的「或」被本文件取消）。

## 2. 事务内顺序（G6）

```
BEGIN IMMEDIATE
 0. SELECT receipt FROM idempotency WHERE workspace_id = ? AND idempotency_key = ?
      - 命中 且 payload_digest 相同 → COMMIT（空事务）并返回原 receipt，replayed=true
        ★ 必须在任何 base 校验之前执行：已成功提交的请求，base 指针必然已前移，
          若先比 base 就会把合法重放误判为 STALE_BASE（P1.1 修正）
      - 命中 但 payload_digest 不同 → ROLLBACK，返回 IDEMPOTENCY_CONFLICT
      - 未命中 → 继续
 1. SELECT release_id FROM current_release WHERE workspace_id = ?        -- 读当前指针
 2. 校验 release_id == patch.base_release_id                            -- 不等 → STALE_BASE，ROLLBACK
 3. 校验每个 op 的 expected_revision 与库中一致                          -- 否则 CONFLICT
 4. 校验 approved_subset 的每个 op：contracts/gates.md 的 publishable(op) 全部成立
 5. 校验 closure（contracts/closure.md）在 base + 本 patch 上可闭合
 6. INSERT INTO idempotency(workspace_id, idempotency_key, payload_digest, receipt_id)
      -- UNIQUE 冲突（并发同键）→ ROLLBACK，读回已存在 receipt，replayed=true
 7. INSERT releases / release_members / release_counter_bindings /
    release_advisory_claims / claim_revisions / entity_revisions /
    scopes / evidence / evidence_bindings / inferences / human_reviews / patches(committed)
 8. UPDATE current_release SET release_id = :new, updated_at = :now
      WHERE workspace_id = :ws AND release_id = :expected
      -- changes() != 1 → ROLLBACK，返回 STALE_BASE
 9. UPDATE claims SET lifecycle_status = 'published' WHERE ...（仅本子集；advisory 走 release_advisory_claims，not published）
10. INSERT INTO events(...)  -- stage_completed, release_committed
COMMIT
```

- 任一步失败 → `ROLLBACK`，不得留下半成品 release（WF04/AT-20）。
- 步骤 0/6 的 `payload_digest = H("receipt", {patch_hash, approved_subset_hash})`；键命中但 digest 不同 → `IDEMPOTENCY_CONFLICT`（DR-O05）。
- 幂等键：`idempotency_key = workspace_id + ":" + patch_hash + ":" + approved_subset_hash`（三段均稳定，见 `hashes.md`）。
- **重放语义**：重放返回的是「当时已提交的那个 release 的 receipt」，与当前指针无关；不得因为 base 已前移而拒绝重放，也不得产生第二个 release。

## 3. 提交后

- 依赖失效扫描：对被替代/弃用的 claim，标记依赖它的衍生 claim 为 `conflicted` 并退出默认检索（IR09）。
- 指针推进是**唯一**的「当前版本」定义；旧 release 永远可查（WF13）。
- `provisional` 实体若在本 release 中未被任何已发布 claim 引用，保持 provisional，写入 `release.provisional_entity_ids`。

## 4. 崩溃恢复（DR-M18）

写入顺序必须是「内容寻址 blob → fsync → DB 事务」，因此：

| 崩溃点 | 判据 | 恢复动作 |
|---|---|---|
| blob 写完、事务未提交 | `artifact_blobs` 无对应行 | 启动扫描记为孤儿，可 GC（AT-21） |
| 事务执行中 | 无 `releases` 行 | SQLite 自动回滚；run 状态保持 `committing`，重启后按 `STALE_BASE`/重试规则处理 |
| 事务已提交 | `releases` 行存在 | 指针必已推进（同事务）；若不一致 → 数据损坏，`failed` + 告警 |
| 状态已写、事件未写 | 事件数 < 状态迁移数 | 不可能（同事务）；校验器报 `AUDIT_GAP` |

启动恢复扫描（`plan.md` P2-07）必须逐 run 对齐「状态 / 事件 / artifact / release 行」四者。

## 5. 多 workspace

- 所有唯一键以 `workspace_id` 为前缀。
- artifact 路径必须解析后仍位于 `<workspace>/` 内；拒绝 `..`、绝对路径、逃出 workspace 的符号链接（AT-24）。
- workspace_id 必须是 `[a-z0-9-]{1,64}`。

## 6. L0/L1 断言

| ID | 断言 |
|---|---|
| PT-01 | 两个连接同 base 并发提交 → 一个成功、另一个 `STALE_BASE`；release 行数 = 成功次数（AT-10） |
| PT-02 | 同 idempotency_key 二次提交 → 一次 release、receipt 相同、`replayed=true`（AT-11） |
| PT-03 | 注入步骤 7 中途失败 → 无 release 行、指针未变（WF04） |
| PT-04 | 幂等键相同但 payload 不同 → `IDEMPOTENCY_CONFLICT` |
| PT-05 | 事件表 UPDATE/DELETE 被触发器拒绝 |