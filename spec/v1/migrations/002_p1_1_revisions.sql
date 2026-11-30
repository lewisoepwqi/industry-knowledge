-- =============================================================================
-- 002_p1_1_revisions.sql — P1.1 定向修订
-- 依据：用户对 Q1–Q12 的裁决与定向审查意见（III.1–III.10）
-- 兼容：在 001_init.sql 之后执行；仅新增（不删列、不改语义），user_version: 1 -> 2
-- 执行约定：与 001 相同（WAL / foreign_keys=ON / busy_timeout / 单事务）
-- =============================================================================

-- (1) Q3：advisory 通道与正式知识分离
--     release_kind='advisory' 的 claim 只能进入 advisory 通道，不得 published。
ALTER TABLE claims ADD COLUMN release_kind TEXT NOT NULL DEFAULT 'reference'
  CHECK (release_kind IN ('reference','advisory'));

-- advisory 发布通道（P1.1 不启用发布，只登记草稿；因此该表初始为空）
CREATE TABLE IF NOT EXISTS release_advisory_claims (
  release_id   TEXT NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  claim_id     TEXT NOT NULL,
  revision     INTEGER NOT NULL CHECK (revision >= 1),
  workspace_id TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  added_at     TEXT NOT NULL,
  PRIMARY KEY (release_id, claim_id, revision)
) STRICT;
CREATE INDEX IF NOT EXISTS idx_release_advisory_claim ON release_advisory_claims(claim_id);

-- (2) P1.1 / closure.md §1.1：反证不参与门禁，但必须留在发布历史中
CREATE TABLE IF NOT EXISTS release_counter_bindings (
  release_id    TEXT NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  binding_id    TEXT NOT NULL,
  binding_revision INTEGER NOT NULL DEFAULT 1 CHECK (binding_revision >= 1),
  claim_id      TEXT NOT NULL,
  evidence_id   TEXT NOT NULL,
  relationship  TEXT NOT NULL CHECK (relationship IN ('contradicts')),
  snapshot_id   TEXT,
  workspace_id  TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  added_at      TEXT NOT NULL,
  PRIMARY KEY (release_id, binding_id, binding_revision)
) STRICT;
CREATE INDEX IF NOT EXISTS idx_release_counter_claim ON release_counter_bindings(claim_id);

-- (3) Q10：来源独立性状态（默认 unknown，不得当作 independent 计数）
ALTER TABLE sources ADD COLUMN independence_status TEXT NOT NULL DEFAULT 'unknown'
  CHECK (independence_status IN ('independent','same_group','unknown'));
ALTER TABLE sources ADD COLUMN independence_basis TEXT;
-- 注：001 已含 evidence_bindings.independent_support（默认 1）；P1.1 把默认语义收紧为
-- 「只有已确证独立才计独立支持」，该收紧由应用层与视图负责，不在此改列（避免重建表）。

-- (4) Q6：委派次数与真实模型调用次数分开记账；账本增加层级
ALTER TABLE budget_ledger ADD COLUMN level TEXT NOT NULL DEFAULT 'run'
  CHECK (level IN ('workspace','run','unit'));
-- subject 新增 agent_invocation（委派）与 llm_call（真实模型调用，可 unknown）：
--   001 的 subject CHECK 若已收紧，需在此表重建；SQLite 不支持修改 CHECK，
--   因此用一张并列表承载新科目，避免重建大表（只增不改）。
CREATE TABLE IF NOT EXISTS budget_ledger_v2 (
  ledger_id       TEXT PRIMARY KEY,
  workspace_id    TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id          TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id         TEXT,
  stage           TEXT,
  attempt         INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  level           TEXT NOT NULL DEFAULT 'run' CHECK (level IN ('workspace','run','unit')),
  subject         TEXT NOT NULL
                  CHECK (subject IN ('search','fetch','agent_invocation','llm_call','token',
                                     'verifier_round','cost')),
  reserved_amount INTEGER NOT NULL DEFAULT 0 CHECK (reserved_amount >= 0),
  settled_amount  INTEGER,
  usage_known     INTEGER NOT NULL DEFAULT 1 CHECK (usage_known IN (0,1)),
  status          TEXT NOT NULL DEFAULT 'reserved'
                  CHECK (status IN ('reserved','settled','expired_unknown')),
  reserved_at     TEXT NOT NULL,
  expires_at      TEXT,
  settled_at      TEXT,
  -- 结算超预留允许，但必须可识别（超发检测用 max(reserved, settled)）
  CHECK (settled_amount IS NULL OR settled_amount >= 0)
) STRICT;
CREATE INDEX IF NOT EXISTS idx_ledger_v2_run ON budget_ledger_v2(run_id, subject, status);
CREATE INDEX IF NOT EXISTS idx_ledger_v2_level ON budget_ledger_v2(workspace_id, level, subject);

CREATE VIEW IF NOT EXISTS v_budget_usage_v2 AS
SELECT run_id, subject, level,
       SUM(reserved_amount)                                          AS granted_total,
       SUM(MAX(reserved_amount, COALESCE(settled_amount,0)))         AS committed_total,
       SUM(CASE WHEN status='reserved' THEN reserved_amount ELSE 0 END) AS outstanding,
       SUM(CASE WHEN status='settled' THEN settled_amount ELSE 0 END)   AS settled_total,
       SUM(CASE WHEN usage_known=0 THEN 1 ELSE 0 END)                AS unknown_usage_rows,
       COUNT(*)                                                      AS ledger_rows
FROM budget_ledger_v2
GROUP BY run_id, subject, level;

-- (5) 覆盖度：denominator_hash 已存在；补 coverage_ratio 的 undefined 约束说明列
--     （已在 001 的 coverage_reports 中存在，这里只补 N/A 授权审计表）
CREATE TABLE IF NOT EXISTS slot_adjustment_proposals (
  proposal_id    TEXT PRIMARY KEY,
  workspace_id   TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id         TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id        TEXT,
  slot_id        TEXT NOT NULL,
  proposed_by    TEXT NOT NULL CHECK (proposed_by IN ('orchestrator','human')),
  reason_code    TEXT NOT NULL
                 CHECK (reason_code IN ('out_of_scope_confirmed','archetype_not_applicable',
                                        'jurisdiction_not_applicable','entity_not_applicable')),
  basis_json     TEXT NOT NULL CHECK (json_valid(basis_json)),
  status         TEXT NOT NULL DEFAULT 'proposed'
                 CHECK (status IN ('proposed','approved','rejected')),
  approved_by    TEXT,
  approval_kind  TEXT CHECK (approval_kind IS NULL OR approval_kind IN ('human','pre_authorized_rule')),
  rule_id        TEXT,
  created_at     TEXT NOT NULL,
  decided_at     TEXT,
  -- Q8：执行期 Agent 只能 propose；批准必须是 human 或登记过的规则
  CHECK (status <> 'approved'
         OR (approved_by IS NOT NULL
             AND (approval_kind = 'human' OR (approval_kind = 'pre_authorized_rule' AND rule_id IS NOT NULL))))
) STRICT;
CREATE INDEX IF NOT EXISTS idx_slot_adj_run ON slot_adjustment_proposals(run_id, status);

-- (6) P1.1：审核记录必须能表达「人类通道已核验」
ALTER TABLE human_reviews ADD COLUMN identity_assurance TEXT NOT NULL DEFAULT 'unverified'
  CHECK (identity_assurance IN ('unverified','verified_human','agent_capable_channel'));
-- Q11：identity_assurance='agent_capable_channel' 的记录不得用于 high-risk 发布
CREATE VIEW IF NOT EXISTS v_publishable_reviews AS
SELECT * FROM human_reviews
 WHERE identity_assurance = 'verified_human'
   AND decision IN ('approve','approve_with_conditions');

-- (7) 版本推进
PRAGMA user_version = 2;
