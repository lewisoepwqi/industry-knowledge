-- 011_deliverables.sql
-- 交付物资产化：正文、版本、引用主张与核验状态入库，避免只留在本地文件。
-- 禁止降级：user_version 10 -> 11。

PRAGMA foreign_keys = ON;

CREATE TABLE deliverables (
  deliverable_id   TEXT    NOT NULL,
  workspace_id     TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  title            TEXT    NOT NULL,
  current_version  INTEGER NOT NULL DEFAULT 0 CHECK (current_version >= 0),
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  PRIMARY KEY (workspace_id, deliverable_id)
);

CREATE TABLE deliverable_versions (
  workspace_id     TEXT    NOT NULL,
  deliverable_id   TEXT    NOT NULL,
  version          INTEGER NOT NULL CHECK (version >= 1),
  body_markdown    TEXT    NOT NULL,
  content_hash     TEXT    NOT NULL,
  status           TEXT    NOT NULL DEFAULT 'final' CHECK (status IN ('draft','final','superseded')),
  release_id       TEXT,
  source_path      TEXT,
  created_by       TEXT,
  created_at       TEXT    NOT NULL,
  PRIMARY KEY (workspace_id, deliverable_id, version),
  FOREIGN KEY (workspace_id, deliverable_id)
    REFERENCES deliverables(workspace_id, deliverable_id) ON DELETE RESTRICT
);

CREATE TABLE deliverable_claim_refs (
  workspace_id     TEXT    NOT NULL,
  deliverable_id   TEXT    NOT NULL,
  version          INTEGER NOT NULL,
  claim_id         TEXT    NOT NULL,
  claim_revision   INTEGER NOT NULL,
  release_id       TEXT,
  verification_status TEXT,
  PRIMARY KEY (workspace_id, deliverable_id, version, claim_id),
  FOREIGN KEY (workspace_id, deliverable_id, version)
    REFERENCES deliverable_versions(workspace_id, deliverable_id, version) ON DELETE RESTRICT
);

CREATE INDEX idx_deliverable_versions_hash ON deliverable_versions(workspace_id, deliverable_id, content_hash);

PRAGMA user_version = 11;
