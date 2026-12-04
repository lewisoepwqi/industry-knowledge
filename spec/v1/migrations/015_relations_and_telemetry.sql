-- 015_relations_and_telemetry.sql
-- W10 轻量实体关系图谱（entity_relations）与研究效能/成本可观测字段（未知保持 NULL，不按 0 计）。
-- 禁止降级：user_version 14 -> 15。

PRAGMA foreign_keys = ON;

CREATE TABLE entity_relations (
  relation_id        TEXT    PRIMARY KEY,
  workspace_id       TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  subject_entity_id  TEXT    NOT NULL REFERENCES entities(entity_id) ON DELETE RESTRICT,
  predicate          TEXT    NOT NULL,
  object_entity_id   TEXT    NOT NULL REFERENCES entities(entity_id) ON DELETE RESTRICT,
  scope_id           TEXT    REFERENCES scopes(scope_id) ON DELETE RESTRICT,
  evidence_id        TEXT    REFERENCES evidence(evidence_id) ON DELETE RESTRICT,
  claim_id           TEXT    REFERENCES claims(claim_id) ON DELETE RESTRICT,
  lifecycle_status   TEXT    NOT NULL DEFAULT 'pending_review'
                             CHECK (lifecycle_status IN ('pending_review','published','rejected','deprecated')),
  release_id         TEXT,
  notes              TEXT,
  created_at         TEXT    NOT NULL,
  updated_at         TEXT    NOT NULL,
  CHECK (subject_entity_id <> object_entity_id)
) STRICT;

CREATE INDEX idx_entity_relations_sub ON entity_relations(workspace_id, subject_entity_id, predicate);
CREATE INDEX idx_entity_relations_obj ON entity_relations(workspace_id, object_entity_id, predicate);

ALTER TABLE research_requests ADD COLUMN provider TEXT;
ALTER TABLE research_requests ADD COLUMN model TEXT;
ALTER TABLE research_requests ADD COLUMN input_tokens INTEGER;
ALTER TABLE research_requests ADD COLUMN output_tokens INTEGER;
ALTER TABLE research_requests ADD COLUMN cache_read_tokens INTEGER;
ALTER TABLE research_requests ADD COLUMN search_calls INTEGER;
ALTER TABLE research_requests ADD COLUMN fetch_calls INTEGER;
ALTER TABLE research_requests ADD COLUMN critic_blocked_count INTEGER;
ALTER TABLE research_requests ADD COLUMN wall_clock_ms INTEGER;
ALTER TABLE research_requests ADD COLUMN human_review_seconds INTEGER;

PRAGMA user_version = 15;
