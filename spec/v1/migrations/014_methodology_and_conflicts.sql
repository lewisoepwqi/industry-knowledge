-- 014_methodology_and_conflicts.sql
-- W9 研究方法论增强：边界/反误区知识卡（boundary_cards）与冲突台账（conflict_ledger）。
-- 禁止降级：user_version 13 -> 14。

PRAGMA foreign_keys = ON;

CREATE TABLE boundary_cards (
  card_id                 TEXT    PRIMARY KEY,
  workspace_id            TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  concept                 TEXT    NOT NULL,
  should_understand_as    TEXT    NOT NULL,
  must_not_understand_as  TEXT    NOT NULL,
  applicable_condition    TEXT,
  required_signoff_role   TEXT,
  linked_claim_ids_json   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(linked_claim_ids_json)),
  lifecycle_status        TEXT    NOT NULL DEFAULT 'pending_review'
                                  CHECK (lifecycle_status IN ('pending_review','published','rejected','deprecated')),
  release_id              TEXT,
  created_at              TEXT    NOT NULL,
  updated_at              TEXT    NOT NULL
) STRICT;

CREATE INDEX idx_boundary_cards_ws ON boundary_cards(workspace_id, lifecycle_status, updated_at);

CREATE TABLE conflict_ledger (
  conflict_id             TEXT    PRIMARY KEY,
  workspace_id            TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  topic                   TEXT    NOT NULL,
  entity_name             TEXT,
  dimension               TEXT,
  side_a_claim_id         TEXT,
  side_a_summary          TEXT    NOT NULL,
  side_b_claim_id         TEXT,
  side_b_summary          TEXT    NOT NULL,
  status                  TEXT    NOT NULL DEFAULT 'open'
                                  CHECK (status IN ('open','resolved','deferred')),
  required_artifacts_json TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(required_artifacts_json)),
  owner_role              TEXT,
  resolution_note         TEXT,
  created_at              TEXT    NOT NULL,
  updated_at              TEXT    NOT NULL
) STRICT;

CREATE INDEX idx_conflict_ledger_ws ON conflict_ledger(workspace_id, status, updated_at);

PRAGMA user_version = 14;
