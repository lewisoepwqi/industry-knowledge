-- =============================================================================
-- 006_gate_bindings.sql — 门禁结果与发布事实的完整绑定（user_version 5 -> 6）
-- =============================================================================
--
-- 背景（P2a.1 / CC-02、CC-06）
--   publish.mjs 的 latestGate 只按 (subject_kind, subject_id, gate_id) 取最新一行，
--   不绑定 subject_revision / payload_hash / dependency_hash / policy_hash / base_release_id。
--   结果是：先审后改、旧 policy、旧 base 的门禁都能被复用（负例见
--   tools/p2a1-probes.mjs 的 P2-gate-not-bound）。
--
-- 本迁移只做 additive：
--   * gate_results 增加 payload_hash / dependency_hash / base_release_id（可空；
--     NULL 表示「未按绑定口径记录」，发布事务一律不放行）；
--   * patches 增加 policy_hash（可空；新 patch 必须写入；NULL 不放行）；
--   * 增加绑定查询索引；
--   * user_version 5 -> 6；禁止降级。
--
-- 兼容性：既有行新列为 NULL；发布事务按 fail-closed 拒绝，不伪造回填值。
-- 需重跑：verify-spec#migration-exec / #enum-vs-db、MIG-02、p2a-04、p2a-06。

ALTER TABLE gate_results ADD COLUMN payload_hash TEXT
  CHECK (payload_hash IS NULL OR (payload_hash GLOB 'sha256:*' AND length(payload_hash) = 71));

ALTER TABLE gate_results ADD COLUMN dependency_hash TEXT
  CHECK (dependency_hash IS NULL OR (dependency_hash GLOB 'sha256:*' AND length(dependency_hash) = 71));

ALTER TABLE gate_results ADD COLUMN base_release_id TEXT;

ALTER TABLE patches ADD COLUMN policy_hash TEXT
  CHECK (policy_hash IS NULL OR (policy_hash GLOB 'sha256:*' AND length(policy_hash) = 71));

CREATE INDEX IF NOT EXISTS idx_gate_results_binding
  ON gate_results(workspace_id, subject_kind, subject_id, gate_id, subject_revision, policy_hash, base_release_id);

PRAGMA user_version = 6;
