-- 013_evidence_discipline.sql
-- W8 证据纪律（三层分类/阅读深度/法规时效/同源标记）与交付物对外放行预检。
-- 禁止降级：user_version 12 -> 13。

PRAGMA foreign_keys = ON;

ALTER TABLE sources ADD COLUMN evidence_tier TEXT NOT NULL DEFAULT 'public_disclosure'
  CHECK (evidence_tier IN ('client_fact','official_rule','method_benchmark','public_disclosure'));
ALTER TABLE sources ADD COLUMN effective_status TEXT NOT NULL DEFAULT 'unknown'
  CHECK (effective_status IN ('in_force','superseded','draft','unknown'));
ALTER TABLE sources ADD COLUMN effective_date TEXT;
ALTER TABLE sources ADD COLUMN superseded_by_source_id TEXT;
ALTER TABLE sources ADD COLUMN source_lineage_id TEXT;

ALTER TABLE evidence ADD COLUMN reading_depth TEXT NOT NULL DEFAULT 'excerpt'
  CHECK (reading_depth IN ('full_text','notice_only','excerpt','index_only'));

ALTER TABLE deliverable_versions ADD COLUMN audience TEXT NOT NULL DEFAULT 'internal_draft'
  CHECK (audience IN ('internal_draft','client_ready'));
ALTER TABLE deliverable_versions ADD COLUMN preflight_report_json TEXT;

CREATE INDEX idx_sources_lineage ON sources(workspace_id, source_lineage_id);

PRAGMA user_version = 13;
