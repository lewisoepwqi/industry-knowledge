-- =============================================================================
-- 003_run_resume_target.sql — runs.resume_target_state（P2a-01，user_version 2 -> 3）
-- =============================================================================
--
-- 背景（spec-DDL 缺口，由 P2a-01 红测试 EX-R23 暴露）
--   state-machines.md §1.2 R23 的副作用要求「记录 resume_target_state」，
--   R24 的目标状态即该记录值；但 001/002 的 runs 表无此列，亦无 checkpoint 表。
--
-- 兼容性说明（spec/v1 README §6 要求）
--   * 追加可空列，不改既有列/约束/触发器/视图；表数不变（45）。
--   * 对已有 release 无影响（当前尚无实现与发布）；fixture 不涉及 runs。
--   * user_version 2 -> 3；禁止降级（migrations/README.md 规则 4）。
--   * 需重跑：MIG-01/02/10、verify-spec#migration-exec、verify-spec#enum-vs-db、
--     spec/v1/tests/p2a-01-store.test.mjs、p2a-01-state-machine.test.mjs（EX-R23）。
--   * 不夹带延期项：门禁级 gate_verdict 列仍按 design-review-p1.1 §5 延期处理。
--
-- 执行纪律：单事务（由迁移执行器包裹）；执行后 PRAGMA foreign_key_check 必须 0 行。

ALTER TABLE runs ADD COLUMN resume_target_state TEXT
  CHECK (resume_target_state IS NULL OR resume_target_state IN (
    'created','scoping','checking_existing','planning','researching','compiling',
    'verifying','awaiting_review','committing','assessing','completed','paused',
    'canceled','failed'));

-- 版本推进
PRAGMA user_version = 3;
