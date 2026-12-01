-- =============================================================================
-- 007_receipt_run_lifecycle.sql — 复用判定绑定 Run + release 生命周期变更（6 -> 7）
-- =============================================================================
--
-- 背景（P2a.1 / CC-08、CC-09）
--   1) receipts 无 run_id：outcomeForRun 只能取 workspace 内任意 no_change receipt，
--      会把别的 Run 的复用误算到当前 Run（P9-outcome-cross-run）。
--   2) releases 只记录 claim_revision_refs，不记录 claim 生命周期变更；
--      stateAt 无法按 release 折叠 published/superseded/deprecated（P7）。
--
-- 本迁移 additive：
--   * receipts 增加 run_id（可空；旧行不回填，fail-closed）；
--   * 新增 release_lifecycle_changes(release_id, claim_id, revision, lifecycle_status, changed_at)；
--   * 索引 + user_version 6 -> 7；禁止降级。
--
-- 需重跑：verify-spec#migration-exec、p2a-06、p2a-07、p2a-10。

ALTER TABLE receipts ADD COLUMN run_id TEXT;

CREATE INDEX IF NOT EXISTS idx_receipts_run_kind
  ON receipts(workspace_id, run_id, kind);

CREATE TABLE release_lifecycle_changes (
  release_id      TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  claim_id        TEXT    NOT NULL,
  revision        INTEGER NOT NULL CHECK (revision >= 1),
  lifecycle_status TEXT   NOT NULL
                          CHECK (lifecycle_status IN ('published','superseded','deprecated','conflicted')),
  changed_at      TEXT    NOT NULL,
  PRIMARY KEY (release_id, claim_id, revision),
  UNIQUE (release_id, claim_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_lifecycle_claim
  ON release_lifecycle_changes(claim_id, release_id);

PRAGMA user_version = 7;
