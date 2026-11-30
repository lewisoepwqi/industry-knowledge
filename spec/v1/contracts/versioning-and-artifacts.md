# 版本、artifact 与运行期生命周期契约（DR-M19 / DR-M20 / DR-M21 / DR-C17 / DR-B-N10）

## 1. 版本策略

| 对象 | 版本字段 | 兼容规则 |
|---|---|---|
| 对象 schema | `schema_version` (semver) | 只允许**加可选字段**（minor）；删除/改语义 → major；冻结后 `additionalProperties:false`；reader 支持当前与 N-1 两个 minor |
| 本体 | `ontology_version`（单调递增整数） | 谓词 deprecated 不删除；破坏性变更需 `migration_plan` |
| 谓词 registry | `predicate_registry_version` | 同本体 |
| 策略 | `policy_hash`（内容寻址）+ `policy_version`（可读标签） | 任一规则变化 → hash 必变 |
| prompt | `prompt_bundle_hash` + `prompt_version` | 进 artifact envelope 与 release manifest |
| 数据库 | `PRAGMA user_version`（整数） | 只前进，禁止降级 |

- 每个 `release` 固化它写入时的全部版本（`ontology_version`、`predicate_registry_version`、`taxonomy_versions`、`policy_version`、`schema_version`），保证 `rebuild_view` 可重现。
- 读取旧 release 时按该 release 记录的版本解释，不按当前版本解释。

## 2. Artifact envelope（补全 05 §3）

```json
{
  "artifact_id": "artifact:...",
  "artifact_type": "reportspec|gapreport|plan|source_bundle|evidence_bundle|candidate_bundle|patch|verification|coverage|research_summary",
  "schema_version": "1.0.0",
  "run_id": "run:...",
  "unit_id": null,
  "stage": "S01",
  "attempt": 1,
  "parent_artifact_ids": ["artifact:..."],
  "content_hash": "sha256:...",
  "content_hash_algorithm": "dsh-ik:v1:artifact/sha256",
  "payload_mime": "application/json",
  "size_bytes": 1234,
  "payload_ref": "blobs/ab/cd/abcd...",
  "producer": {
    "role": "researcher",
    "model_id": "deepseek-v4.1-flash-1017",
    "prompt_bundle_hash": "sha256:...",
    "policy_hash": "sha256:..."
  },
  "created_at": "2026-11-30T10:00:00Z"
}
```

约束：

- artifact 一经提交**不可变**；修订必须新 artifact + `attempt+1`。
- 本阶段消费的输入 artifact 必须 ⊆ `parent_artifact_ids`（G1 校验），父图必须无环。
- `payload_ref` 必须是 workspace 内相对路径，解析后仍在 `<workspace>/blobs/` 内；拒绝 `..`、绝对路径、越界符号链接。

## 3. Blob 存储与 GC（DR-M21）

```
blob_path = <workspace>/blobs/<hash[0:2]>/<hash[2:4]>/<hex>
```

- 写入顺序：临时文件 → `fsync` → 原子 `rename` → DB 事务插入 `artifact_blobs(hash, size, mime, created_at)`。
- 引用计数由 `stage_artifacts.payload_ref`、`snapshots.storage_ref`、`release_members` 共同决定（视图或定期重算）。
- GC 只回收 `refcount = 0` 且早于 `retention_grace`（默认 7 天）的 blob；**GC 必须先 dry-run 出报告**，再执行。
- `legal_hold=true` 或 `retention_class=evidence` 的 blob 不回收。
- 授权到期：source 转 `retention_restricted`，删除全文只留定位元数据与 hash；引用它的 claim 标记 `needs_evidence` 并退出默认检索。

## 4. Migration 规则（DR-M20）

1. 迁移文件 `migrations/NNN_name.sql`，编号连续，`user_version` 等于最大编号。
2. 执行前：`VACUUM INTO <workspace>/backup/knowledge-<user_version>.sqlite`。
3. 每个文件必须在**单事务**内执行；失败整体回滚。
4. 检测到 `user_version > 代码预期` → **fail-closed** 拒绝启动（禁止降级）。
5. 迁移后自检：行数、外键 `PRAGMA foreign_key_check`、FTS 命中（若启用）。
6. 迁移期间禁止并发 run（获取 workspace 排他锁）。
7. 迁移不改变业务语义；`claims`/`claim_revisions` 等不可变表的结构变化必须新增表并搬运。

## 5. 运行期目录

```
<workspace>/
  library/knowledge.sqlite
  blobs/<xx>/<yy>/<hex>
  runs/<run_id>/artifacts/<artifact_id>.json
  exports/<release_id>/{manifest.json, evidence-index.json, coverage.json, pack/*.md}
  backup/knowledge-<n>.sqlite
  snapshots/<snapshot_id>/<sha256>
```

- 所有路径以 `workspace_id` 为唯一键前缀；跨 workspace 访问一律 `UNAUTHORIZED`。
- 导出是**只读派生**：任何导入不得回写正式表（`05 §10`「JSONL/Markdown 仅导出」）。

## 6. 崩溃恢复扫描（DR-M18）

启动时对每个非终态 run 执行：

1. 读 `runs.state` 与最后一条事件；两者不一致 → `AUDIT_GAP` 告警。
2. 若 `state=committing`：以 `releases` 行存在性为唯一判据（存在→已完成，不存在→按 STALE_BASE/重试处理）。
3. 扫描 `budget_ledger.status=reserved` 且 attempt 已终止 → `expired_unknown`。
4. 扫描 `artifact_blobs` 中无 `stage_artifacts` 引用且超期的 → GC 候选（只报告，不自动删）。
5. 恢复后 run 回到 `resume_target_state`，不跳过门禁。

## 7. L0 断言

| ID | 断言 |
|---|---|
| VG-01 | 旧 release（schema 1.x）在当前 reader（2.0）下可重建或明确 fail-closed |
| VG-02 | `user_version` 高于代码 → 拒绝启动 |
| VG-03 | 迁移中途 kill → 重启后回落至迁移前状态 |
| VG-04 | blob 写入后未提交 → GC dry-run 报告含该 blob |
| VG-05 | 路径含 `../` → 拒绝并记安全事件 |
| VG-06 | 同一 artifact 两份副本 hash 相同（内容寻址去重） |
| VG-07 | release manifest 含 `prompt_bundle_hash` 与 `policy_hash`（DR-C17） |