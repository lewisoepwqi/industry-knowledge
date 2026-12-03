-- 008_research_requests.sql
-- 交互研究的服务端幂等：请求键、稳定 runId、租约与回执。
-- 语义：
--   * 主键 (workspace_id, session_id, request_key) 标识一次请求；
--   * attempt 是所有权代号，接管时递增；
--   * 业务数据与 completed 回执在同一事务提交；
--   * lease_expires_at 到期只表示允许他人接管，不自动剥夺所有权。
-- 禁止降级：user_version 7 -> 8。

PRAGMA foreign_keys = ON;

CREATE TABLE research_requests (
  workspace_id      TEXT    NOT NULL,
  session_id        TEXT    NOT NULL,
  request_key       TEXT    NOT NULL,
  content_hash      TEXT    NOT NULL,
  run_id            TEXT    NOT NULL,
  base_release_id   TEXT    NOT NULL,
  status            TEXT    NOT NULL CHECK (status IN ('running','completed','failed')),
  stage             TEXT    NOT NULL DEFAULT 'planning',
  attempt           INTEGER NOT NULL DEFAULT 1,
  lease_expires_at  TEXT    NOT NULL,
  receipt_json      TEXT,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL,
  PRIMARY KEY (workspace_id, session_id, request_key)
);

CREATE INDEX idx_research_requests_run ON research_requests(workspace_id, run_id);
CREATE INDEX idx_research_requests_status ON research_requests(status, lease_expires_at);

PRAGMA user_version = 8;
