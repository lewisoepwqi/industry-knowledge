-- =============================================================================
-- 005_gate_verdict.sql — 门禁级 gate_verdict 列（user_version 4 -> 5）
-- =============================================================================
--
-- 背景（III.3 / design-review-p1.1 §4 登记的延期项）
--   contracts/gates.md §3 把门禁结果拆成两套枚举：
--     gate_verdict（门禁级）    ∈ {pass, blocked, not_applicable}
--     verdict（决策级）         ∈ {pass, needs_evidence, needs_revision, reject, disputed, requires_human}
--   而 001 的 gate_results.verdict CHECK 只接受决策级枚举，门禁级值无处持久化，
--   导致 publishable(op) 的「最近一次 gate_verdict == 'pass'」无法机检，
--   not_applicable 也被迫伪造成决策级值。
--
-- 兼容性说明（spec/v1 README §6 要求）
--   * additive：新增可空列 gate_verdict + CHECK（取值 ⊆ 3 值）；既有列/约束/视图不变；
--     表数不变（45）。
--   * 既有行 gate_verdict 为 NULL：表示「未按门禁级口径记录」，不得视为 pass
--     （publishable 只认显式 'pass'，NULL 与 not_applicable 一律不放行）。
--   * user_version 4 -> 5；禁止降级。
--   * 需重跑：verify-spec#migration-exec / #enum-vs-db、MIG-02、p2a-04-gates.test.mjs。
--
-- 说明：这是 design-review-p1.1 §5 延期清单里「门禁级 verdict 列（P2a 收尾补迁移）」的落地；
--       本轮（P2a-04 门禁实现）需要它才能机检发布条件，故提前到此处，不夹带其他延期项。

ALTER TABLE gate_results ADD COLUMN gate_verdict TEXT
  CHECK (gate_verdict IS NULL OR gate_verdict IN ('pass','blocked','not_applicable'));

CREATE INDEX IF NOT EXISTS idx_gate_results_subject_gate
  ON gate_results(workspace_id, subject_kind, subject_id, gate_id, decided_at);

-- 版本推进
PRAGMA user_version = 5;