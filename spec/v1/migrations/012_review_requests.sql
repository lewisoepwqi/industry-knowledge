-- 012_review_requests.sql
-- 页面人工审核：新增 web_ui 通道与请求幂等表。
-- 禁止降级：user_version 11 -> 12。

PRAGMA foreign_keys = ON;

DROP VIEW IF EXISTS v_publishable_reviews;

CREATE TABLE human_reviews_new (
  review_id              TEXT    PRIMARY KEY,
  workspace_id           TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  patch_id               TEXT    NOT NULL REFERENCES patches(patch_id) ON DELETE RESTRICT,
  patch_hash             TEXT    NOT NULL
                                   CHECK (patch_hash GLOB 'sha256:*' AND length(patch_hash) = 71),
  base_release_id        TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  decision               TEXT    NOT NULL
                                   CHECK (decision IN ('approve','approve_with_conditions','reject',
                                                       'request_revision')),
  conditions_json        TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(conditions_json)),
  reviewer_id            TEXT    NOT NULL,
  reviewer_role          TEXT    CHECK (reviewer_role IS NULL
                                          OR reviewer_role IN ('consultant','domain_expert','compliance','owner')),
  channel                TEXT    NOT NULL
                                   CHECK (channel IN ('host_approval','user_question','cli_command','local_file','web_ui')),
  auth_method            TEXT    CHECK (auth_method IS NULL
                                          OR auth_method IN ('session_principal','local_operator','signed_receipt')),
  identity_assurance     TEXT    NOT NULL DEFAULT 'unverified'
                                   CHECK (identity_assurance IN ('unverified','verified_human','agent_capable_channel')),
  policy_hash            TEXT,
  policy_version         TEXT    NOT NULL,
  dependency_hash        TEXT,
  approved_op_ids_json   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(approved_op_ids_json)),
  attached_evidence_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(attached_evidence_ids_json)),
  rationale              TEXT,
  reviewed_at            TEXT    NOT NULL,
  expires_at             TEXT
) STRICT;

INSERT INTO human_reviews_new (
  review_id, workspace_id, patch_id, patch_hash, base_release_id, decision,
  conditions_json, reviewer_id, reviewer_role, channel, auth_method, identity_assurance,
  policy_hash, policy_version, dependency_hash, approved_op_ids_json,
  attached_evidence_ids_json, rationale, reviewed_at, expires_at
)
SELECT
  review_id, workspace_id, patch_id, patch_hash, base_release_id, decision,
  conditions_json, reviewer_id, reviewer_role, channel, auth_method, identity_assurance,
  policy_hash, policy_version, dependency_hash, approved_op_ids_json,
  attached_evidence_ids_json, rationale, reviewed_at, expires_at
FROM human_reviews;

DROP TABLE human_reviews;
ALTER TABLE human_reviews_new RENAME TO human_reviews;
CREATE INDEX idx_human_reviews_patch ON human_reviews(patch_id, reviewed_at);

CREATE VIEW v_publishable_reviews AS
SELECT * FROM human_reviews
 WHERE identity_assurance = 'verified_human'
   AND decision IN ('approve','approve_with_conditions');

CREATE TABLE review_requests (
  workspace_id    TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  request_key     TEXT    NOT NULL,
  payload_digest  TEXT    NOT NULL CHECK (payload_digest GLOB 'sha256:*' AND length(payload_digest) = 71),
  status          TEXT    NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  claim_ids_json  TEXT    NOT NULL,
  decision        TEXT    NOT NULL CHECK (decision IN ('approve','reject')),
  result_json     TEXT,
  error_json      TEXT,
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  PRIMARY KEY (workspace_id, request_key)
) STRICT;

CREATE INDEX idx_review_requests_created ON review_requests(workspace_id, created_at);

PRAGMA user_version = 12;
