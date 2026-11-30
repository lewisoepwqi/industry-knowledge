-- =============================================================================
-- 001_init.sql — DSH 行业知识引擎 v1 初始数据库 schema（P1「规格冻结」交付物）
-- =============================================================================
--
-- 用途
--   P2 核心闭环（Mock Agent + SQLite + artifact store）所需的全部持久化结构：
--   运行侧（task/spec/run/unit/slot/artifact/event/budget/检索/筛选/门禁）、
--   知识侧（entity/scope/claim/evidence/snapshot/binding/inference/conflict）、
--   发布侧（patch/verification/human_review/release/receipt/idempotency/pointer/staging）、
--   覆盖侧（CQ registry / coverage report / coverage slot / knowledge gap）。
--   本文件是「可执行测试规格」的一部分：L0 测试（spec/v1/tests/L0.md）直接对
--   这些表、字段、约束、触发器与视图断言，不依赖模型与网络。
--
-- 适用版本
--   PRAGMA user_version = 1（文件末尾设置）。
--   目标运行时：Node 24 内建 node:sqlite（DatabaseSync），标准 SQLite3 语法。
--   已验证：Node v24.19.0 / SQLite 3.53.3（STRICT 表、生成列、json_valid、
--   部分索引、deferrable 外键、RAISE 触发器均可用）。
--   最小 SQLite 版本要求：3.37（STRICT 表）。低于该版本会在第一条 CREATE TABLE 失败。
--
-- 执行约定（必须由迁移执行器遵守，见 L0-MIG-*）
--   1) 连接建立后、进入任何显式事务之前执行：
--        PRAGMA journal_mode = WAL;      -- 跨连接/跨进程并发读 + 单写（DR-B07）
--        PRAGMA foreign_keys = ON;       -- 外键默认关闭，必须每连接开启
--        PRAGMA busy_timeout = 5000;     -- 写锁竞争时最多等待 5s，超时映射 SQLITE_BUSY
--      下面三条 PRAGMA 语句内联在本文件顶部，重复执行是幂等的（journal_mode 在内存库
--      上返回 "memory" 而非报错）；但 journal_mode 不能在显式事务内生效，因此执行器
--      必须「先 PRAGMA，后 BEGIN」。
--   1b) 与 spec/v1/migrations/README.md 的纪律对齐：执行前 VACUUM INTO 备份；
--      user_version > 代码预期 → fail-closed 拒绝启动；迁移后自检 PRAGMA foreign_key_check
--      必须 0 行；迁移期间对 workspace 加排他锁。
--   2) 本文件不是幂等迁移：表已存在时重复执行会以
--        "table xxx already exists"
--      明确失败（有意为之，避免静默跳过 DDL 造成版本漂移）。执行器必须先读
--      PRAGMA user_version：0 → 执行本文件；1 → 跳过；>1 → 拒绝运行。
--   3) 建议执行器用 BEGIN IMMEDIATE ... COMMIT 包裹全部 DDL；SQLite DDL 是事务性的。
--   4) 本文件只建结构，不插入任何业务数据，也不插入 ontology 快照：
--      entity_types / predicates / cq_registry 的种子由加载器从
--      spec/v1/ontology/*.json 导入（见 §1 entity_type_registry 注释），
--      以保证唯一事实源仍是 JSON（DR-A30 本体治理）。
--   5) 业务写入必须走「显式事务 + BEGIN IMMEDIATE」：发布事务尤其如此（DR-B07）。
--   6) 引导（genesis）例外：第一条 release / patch / run / task / spec 互为引用环
--      （release 需要 patch_id；patch 需要 base_release_id 与 run_id；
--        run 需要 base_release_id 且外键指向 research_specs；
--        research_specs 需要 base_release_id；task 可选 base_release_id），
--      因此首次建库必须在**同一个事务**里插入，并用
--      PRAGMA defer_foreign_keys = ON 把外键检查推迟到 COMMIT：
--
--        BEGIN IMMEDIATE;
--        PRAGMA defer_foreign_keys = ON;   -- 仅对当前事务生效，不改变 schema
--        INSERT INTO workspaces ...;
--        INSERT INTO tasks ...;            -- base_release_id 指向待插入的 genesis release
--        INSERT INTO research_specs ...;   -- 同上；budget_json 决定 Task 级额度
--        INSERT INTO runs ...;             -- base_release_id 同上
--        INSERT INTO patches ...;          -- base_release_id + run_id
--        INSERT INTO releases ...;          -- release:genesis，patch_id 指向上面的 patch
--        INSERT INTO current_release ...;   -- 指针指向 release:genesis
--        COMMIT;                            -- 此刻一次性校验全部外键
--
--      验证：L0-MIG-03（见 spec/v1/tests/L0.md）。此流程只在初始化时执行一次。
--
-- 全局约定
--   * 所有 ID 列使用 TEXT，取值遵守 common.schema.json#/$defs/id
--     （^[a-z][a-z0-9_]*:[A-Za-z0-9][A-Za-z0-9._-]{0,63}$）。
--   * 所有时间列使用 TEXT，ISO-8601 带时区（…Z），对应 common.schema.json#/$defs/timestamp。
--   * 所有枚举列都加 CHECK，取值复制自 common.schema.json#/$defs/* 的 enum 或对应
--     schema 的内联 enum；**枚举唯一权威仍是 JSON schema**，此处只是 DB 侧冗余闸门
--     （L0-ENUM-* 断言两侧集合相等）。
--   * 大对象（结构化子对象）一律以 JSON TEXT 存放在 *_json 列，并在列注释里标明
--     对应的 schema 路径；所有 *_json 列都有 CHECK(json_valid(...))。
--   * 布尔用 INTEGER 0/1 + CHECK (x IN (0,1))。
--   * 表一律 STRICT：禁止把数字写进 TEXT 列或反之（防止 JS 侧类型漂移）。
--   * 版本化对象（claim / entity / evidence_binding）禁止原地覆盖历史 revision：
--     历史行只允许追加新行，低 revision 行的 UPDATE 由触发器拒绝（DR-A24 / DR-B03）。
--   * 「已发布」语义只由 releases / release_members / current_release 表达；
--     claims.lifecycle_status / entities.status 只是**指针列**，只能由发布事务
--     （publish_guard 打开期间）或复核扫描写入，见 §11 触发器。
--
-- 核心不变量（审查发现的机器化落实）
--   DR-A03/A04/A32  claim 类型专属必填（statistical_basis / normative_basis）与
--                    expression oneOf（triple | template）的落库位；
--   DR-A05/A09      claim 生命周期与 maturity 分列，published 需 maturity>=K1；
--   DR-A10/A24      evidence_binding 有 binding_id+revision 复合唯一，可被依赖引用；
--   DR-A22          scope_kind 若给出必须指向 specified 维度（检查由 G1 做，列已就位）；
--   DR-A23          generalization_warrant 落 claim_revisions.derivation_json，
--                   C08 式扩张缺 warrant → gate_results(scope_expansion)；
--   DR-A27/A28/A29  fixture C01–C10 的机器化映射见 fixtures/ 与 expected.json；
--   DR-B04          release_members 逐成员（kind,id,revision）承载依赖闭包；
--   DR-B06          entities.status = provisional|published|deprecated；
--   DR-B07          发布走 BEGIN IMMEDIATE + current_release CAS + idempotency UNIQUE；
--   DR-B08          coverage/report 记录 budget_mode（counted / delegated_estimate）；
--   DR-B03/O05      idempotency.payload_digest 做内容比对，而非只比 key；
--   DR-C01          units.budget_allocation 求和 ≤ research_specs.budget（触发器）；
--   DR-C03          coverage_slots 的 N/A 必须带 reason_code + 授权人，且分母可复算；
--   DR-C08          screening_decisions 五阶段 + primary/secondary reason + 双人裁定列；
--   DR-M11          预算账本 reserved / settled / expired_unknown + expires_at 回收；
--   DR-N09          补齐 receipts / conflict / staging_ops / gate_results 等缺表；
--   RP07/DR-C07     sources.source_family_id + snapshots.derived_from_snapshot_id 折叠谱系；
--   WF03/DR-B07     events append-only（UPDATE/DELETE 被触发器拒绝）。
-- =============================================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = FULL;   -- contracts/publish-transaction.md §1

-- =============================================================================
-- §0. 工作区
-- =============================================================================

-- 工作区是全部数据的一级隔离边界（DR-N10：目录/文件也应按 workspace 划分）。
-- 版本三元组（ontology / predicate_registry / policy）在 workspace 上给默认值，
-- 每个 patch / release 再各自冻结快照（DR-B04 闭包要求可重现）。
CREATE TABLE workspaces (
  workspace_id               TEXT    PRIMARY KEY,
  name                       TEXT    NOT NULL,
  schema_version             TEXT    NOT NULL DEFAULT '1.0.0',
  ontology_version           TEXT    NOT NULL,
  predicate_registry_version TEXT    NOT NULL,
  policy_version             TEXT    NOT NULL,
  default_source_policy_id   TEXT,
  default_review_policy_id   TEXT,
  settings_json              TEXT    NOT NULL DEFAULT '{}'
                                     CHECK (json_valid(settings_json)),
  created_at                 TEXT    NOT NULL,
  archived_at                TEXT
) STRICT;

-- =============================================================================
-- §1. 注册表快照（本体 / CQ）
-- =============================================================================

-- entity_type_registry：只存 type_id + registry_version 快照（本表不复制 ontology 定义，
-- 仅登记「某版本下某类型是否允许实体操作」）。
-- 唯一事实源：spec/v1/ontology/entity-types.json；由加载器导入，不由本迁移插入。
-- 约束 mvp_enabled=1 ⇒ status='active'：P01 要求类型必须 active 且 mvp_enabled 才允许
-- 实体操作（entity-types.json description 原文）。
-- entities(entity_type, entity_type_registry_version) 复合外键指向本表 ⇒
-- 「未注册类型被拒」由数据库强制（L0-PRED-05）。
CREATE TABLE entity_type_registry (
  type_id          TEXT    NOT NULL,
  registry_version TEXT    NOT NULL,
  domain_group     TEXT    NOT NULL
                           CHECK (domain_group IN ('industry','value_chain','process','organization',
                                                   'workforce','performance','risk','practice')),
  label_zh         TEXT,
  status           TEXT    NOT NULL CHECK (status IN ('active','proposed','deferred')),
  mvp_enabled      INTEGER NOT NULL CHECK (mvp_enabled IN (0,1)),
  identity_key     TEXT,
  notes            TEXT,
  snapshot_at      TEXT    NOT NULL,
  PRIMARY KEY (type_id, registry_version),
  CHECK (mvp_enabled = 0 OR status = 'active')
) STRICT;

-- cq_registry：CQ01–CQ20 的登记表。research_unit.cq_id 外键指向此处，
-- 未登记的问题号无法建 unit（DR-A34：CQ 无验收映射的问题在此收敛）。
CREATE TABLE cq_registry (
  cq_id            TEXT    PRIMARY KEY CHECK (cq_id GLOB 'CQ[0-9][0-9]'),
  label_zh         TEXT    NOT NULL,
  question         TEXT    NOT NULL,
  domain_group     TEXT    NOT NULL
                           CHECK (domain_group IN ('industry','value_chain','process','organization',
                                                   'workforce','performance','risk','practice')),
  required         INTEGER NOT NULL CHECK (required IN (0,1)),
  registry_version TEXT    NOT NULL,
  status           TEXT    NOT NULL CHECK (status IN ('active','proposed','deprecated'))
) STRICT;

-- =============================================================================
-- §2. 内容寻址存储（DB 只存 hash + 引用；字节在 artifact store）
-- =============================================================================

-- blob_id = content_hash（内容寻址）。DB 不存正文，只存引用（D05 / 05 §10）。
-- text_available=0 表示只有元数据/摘要，不得当作全文核验（RP06）。
CREATE TABLE artifact_blobs (
  blob_id        TEXT    PRIMARY KEY,
  content_hash   TEXT    NOT NULL UNIQUE
                         CHECK (content_hash GLOB 'sha256:*' AND length(content_hash) = 71),
  media_type     TEXT    NOT NULL,
  byte_size      INTEGER NOT NULL CHECK (byte_size >= 0),
  storage_ref    TEXT    NOT NULL UNIQUE,
  compression    TEXT,
  text_available INTEGER NOT NULL DEFAULT 1 CHECK (text_available IN (0,1)),
  created_at     TEXT    NOT NULL,
  verified_at    TEXT
) STRICT;

-- =============================================================================
-- §3. Scope（D03，scope.schema.json）
-- =============================================================================

-- Scope 是一等对象；整行不可变（改范围 = 新 scope_id，保证闭包引用不漂移）。
-- dimensions_json    -> scope.schema.json#/$defs/dimensions
-- conditions_json    -> scope.schema.json#/$defs/conditions
-- valid_time_json    -> scope.schema.json#/$defs/time_window
-- 空数组 ≠ any；unknown 不得在匹配时被当作通用适用（D03 / DR-A02），
-- 这条语义无法在 SQL 里完全表达，由 scope-match 函数（L0-SCOPE-*）承担；
-- 这里只保证 status 与 values 的一致性，以及 scope_kind 非空时它不是凭空维度
-- （DR-A22 的 DB 侧最小闸门）。
CREATE TABLE scopes (
  scope_id        TEXT    PRIMARY KEY,
  workspace_id    TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  schema_version  TEXT    NOT NULL DEFAULT '1.0.0',
  scope_kind      TEXT,
  dimensions_json TEXT    NOT NULL CHECK (json_valid(dimensions_json)),
  conditions_json TEXT    NOT NULL CHECK (json_valid(conditions_json)),
  valid_time_json TEXT    NOT NULL CHECK (json_valid(valid_time_json)),
  assumptions_json TEXT   NOT NULL DEFAULT '[]' CHECK (json_valid(assumptions_json)),
  exclusions_json TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(exclusions_json)),
  scope_hash      TEXT    NOT NULL CHECK (scope_hash GLOB 'sha256:*' AND length(scope_hash) = 71),
  recorded_at     TEXT    NOT NULL,
  recorded_by_run_id TEXT,
  UNIQUE (workspace_id, scope_id),
  -- DR-A22：scope_kind 若给出，必须是 dimensions 中 status=specified 的维度。
  CHECK (scope_kind IS NULL
         OR (json_type(dimensions_json, '$.' || scope_kind) IS NOT NULL
             AND json_extract(dimensions_json, '$.' || scope_kind || '.status') = 'specified'))
) STRICT;

-- =============================================================================
-- §4. 来源 / 快照 / 证据（D04、D05；evidence.schema.json#/$defs/*）
-- =============================================================================

-- sources -> evidence.schema.json#/$defs/source
-- source_family_id 是独立性判定的唯一依据：转载/派生共享 family，
-- 不计为独立证据（RP07 / DR-C07）。
CREATE TABLE sources (
  source_id         TEXT    PRIMARY KEY,
  workspace_id      TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  source_family_id  TEXT    NOT NULL,
  publisher         TEXT,
  origin            TEXT    NOT NULL CHECK (origin IN ('public','project_internal','licensed')),
  role              TEXT    NOT NULL CHECK (role IN ('primary','secondary','unknown')),
  canonical_uri     TEXT,
  rights_json       TEXT    NOT NULL CHECK (json_valid(rights_json)),
  independence_note TEXT,
  created_at        TEXT    NOT NULL,
  UNIQUE (workspace_id, source_id)
) STRICT;

-- snapshots -> evidence.schema.json#/$defs/snapshot
-- 唯一事实源是内容字节：content_hash 必须是正文 UTF-8 字节的 sha256。
-- derived_from_snapshot_id 指向被转载/派生的快照（RP07 沿链折叠独立性）。
-- 快照不可变（同 source 的新抓取 = 新 snapshot_id）。
CREATE TABLE snapshots (
  snapshot_id              TEXT    PRIMARY KEY,
  workspace_id             TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  source_id                TEXT    NOT NULL REFERENCES sources(source_id) ON DELETE RESTRICT,
  uri                      TEXT,
  published_at             TEXT,
  retrieved_at             TEXT    NOT NULL,
  content_hash             TEXT    NOT NULL CHECK (content_hash GLOB 'sha256:*' AND length(content_hash) = 71),
  mime                     TEXT    NOT NULL,
  parser_name              TEXT    NOT NULL,
  parser_version           TEXT    NOT NULL,
  storage_ref              TEXT    NOT NULL,
  blob_id                  TEXT    REFERENCES artifact_blobs(blob_id) ON DELETE RESTRICT,
  rights_snapshot_json     TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(rights_snapshot_json)),
  derived_from_snapshot_id TEXT    REFERENCES snapshots(snapshot_id) ON DELETE RESTRICT,
  text_available           INTEGER NOT NULL DEFAULT 1 CHECK (text_available IN (0,1)),
  UNIQUE (workspace_id, snapshot_id),
  CHECK (derived_from_snapshot_id IS NULL OR derived_from_snapshot_id <> snapshot_id)
) STRICT;

-- evidence -> evidence.schema.json#/$defs/evidence
-- locator_json  -> common.schema.json#/$defs/locator（oneOf 四种 kind）
-- admitted 必须有原文或释义（同 schema allOf）；quote_hash 是原文片段的 sha256。
CREATE TABLE evidence (
  evidence_id            TEXT    PRIMARY KEY,
  workspace_id           TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  snapshot_id            TEXT    NOT NULL REFERENCES snapshots(snapshot_id) ON DELETE RESTRICT,
  locator_kind           TEXT    NOT NULL CHECK (locator_kind IN ('pdf','html','text','table')),
  locator_json           TEXT    NOT NULL CHECK (json_valid(locator_json)),
  quote_hash             TEXT    CHECK (quote_hash IS NULL
                                        OR (quote_hash GLOB 'sha256:*' AND length(quote_hash) = 71)),
  original_text          TEXT,
  normalized_text        TEXT,
  extraction_method      TEXT    NOT NULL
                                 CHECK (extraction_method IN ('manual','text_extraction','table_extraction',
                                                              'visual_reading','ocr')),
  research_run_id        TEXT    NOT NULL,
  extractor_model        TEXT,
  requires_visual_review INTEGER NOT NULL DEFAULT 0 CHECK (requires_visual_review IN (0,1)),
  status                 TEXT    NOT NULL CHECK (status IN ('candidate','admitted','rejected')),
  admitted_at            TEXT,
  created_at             TEXT    NOT NULL,
  UNIQUE (workspace_id, evidence_id),
  CHECK (status <> 'admitted'
         OR (length(COALESCE(original_text, '')) > 0 OR length(COALESCE(normalized_text, '')) > 0))
) STRICT;

-- =============================================================================
-- §5. 实体（DR-B06：provisional 实体必须可存在但默认不投影）
-- =============================================================================

-- entities -> 实体身份（不含事实）。事实一律通过 claim 发布（D01）。
-- status:
--   provisional = 已过 G0–G2 但因只被候选/被拒主张引用而保留，默认检索不投影；
--   published   = 已进入某个 release 的闭包；
--   deprecated  = 被合并/淘汰，检索仍可按历史 release 复现。
-- status 的 published/deprecated 转换只能由发布事务写入（见 §11 触发器）。
CREATE TABLE entities (
  entity_id                  TEXT    PRIMARY KEY,
  workspace_id               TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  entity_type                TEXT    NOT NULL,
  entity_type_registry_version TEXT  NOT NULL,
  canonical_name             TEXT    NOT NULL,
  identity_key               TEXT,
  status                     TEXT    NOT NULL DEFAULT 'provisional'
                                     CHECK (status IN ('provisional','published','deprecated','discarded')),
  current_revision           INTEGER NOT NULL DEFAULT 0 CHECK (current_revision >= 0),
  published_in_release_id    TEXT    REFERENCES releases(release_id) ON DELETE RESTRICT,
  provisional_reason         TEXT,
  merged_into_entity_id      TEXT    REFERENCES entities(entity_id) ON DELETE RESTRICT,
  created_at                 TEXT    NOT NULL,
  updated_at                 TEXT    NOT NULL,
  UNIQUE (workspace_id, entity_id),
  FOREIGN KEY (entity_type, entity_type_registry_version)
    REFERENCES entity_type_registry(type_id, registry_version) ON DELETE RESTRICT,
  CHECK (status <> 'published' OR published_in_release_id IS NOT NULL)
) STRICT;

-- entity_revisions -> 版本化实体属性；低 revision 行不可原地覆盖（DR-A24）。
CREATE TABLE entity_revisions (
  entity_id            TEXT    NOT NULL,
  revision             INTEGER NOT NULL CHECK (revision >= 1),
  workspace_id         TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  entity_type          TEXT    NOT NULL,
  canonical_name       TEXT    NOT NULL,
  attributes_json      TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(attributes_json)),
  aliases_json         TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(aliases_json)),
  valid_from           TEXT,
  valid_to             TEXT,
  content_hash         TEXT,
  ontology_version     TEXT    NOT NULL,
  recorded_at          TEXT    NOT NULL,
  created_by_run_id    TEXT,
  PRIMARY KEY (entity_id, revision),
  FOREIGN KEY (workspace_id, entity_id) REFERENCES entities(workspace_id, entity_id) ON DELETE RESTRICT
) STRICT;

-- =============================================================================
-- §6. 主张 / 证据绑定 / 推理 / 冲突（D01、D03、D06；claim.schema.json）
-- =============================================================================

-- claims = 主张的「当前指针 + 当前生命周期」。业务内容在 claim_revisions。
-- 为什么分成两张表：revision 行必须不可变（DR-A24 依赖 hash 要能重算），
-- 而 lifecycle_status 会随复核/发布变化，二者生命周期不同。
--
-- claims.revision 由触发器从 claim_revisions 的 MAX(revision) 维护（§11），
-- 因此 (claim_id, revision) 与 claim_revisions(claim_id, revision) 恒等且复合唯一。
--
-- lifecycle_status 是**指针列**：只允许发布事务（publish_guard 打开时）或复核扫描写；
-- 普通写入被 §11 的 trg_claims_lifecycle_release_only 拒绝。
-- 对外「已发布」判定一律查 releases / release_members，不看本列（D02 / WF13）。
CREATE TABLE claims (
  claim_id                 TEXT    PRIMARY KEY,
  workspace_id             TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  revision                 INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  claim_type               TEXT    NOT NULL
                                   CHECK (claim_type IN ('definition','descriptive','statistical',
                                                         'normative','explanatory','prescriptive')),
  polarity                 TEXT    NOT NULL CHECK (polarity IN ('positive','negative')),
  modality                 TEXT    NOT NULL CHECK (modality IN ('actual','possible','required',
                                                               'permitted','recommended')),
  scope_id                 TEXT    NOT NULL REFERENCES scopes(scope_id) ON DELETE RESTRICT,
  scope_hash               TEXT,
  causal_claim             INTEGER NOT NULL DEFAULT 0 CHECK (causal_claim IN (0,1)),
  derivation_method        TEXT    NOT NULL
                                   CHECK (derivation_method IN ('direct_extraction','synthesis',
                                                                'expert_judgment','inference')),
  lifecycle_status         TEXT    NOT NULL DEFAULT 'candidate'
                                   CHECK (lifecycle_status IN ('candidate','verifying','verified',
                                                              'needs_evidence','rejected','disputed',
                                                              'conflicted','pending_review','published',
                                                              'superseded','deprecated')),
  maturity                 TEXT    NOT NULL DEFAULT 'K0' CHECK (maturity IN ('K0','K1','K2','K3','K4')),
  published_in_release_id  TEXT    REFERENCES releases(release_id) ON DELETE RESTRICT,
  latest_dependency_hash   TEXT,
  created_at               TEXT    NOT NULL,
  updated_at               TEXT    NOT NULL,
  UNIQUE (workspace_id, claim_id),
  -- DR-A09：published 必须有成熟度 K1+ 且指向 release。
  CHECK (lifecycle_status <> 'published'
         OR (maturity IN ('K1','K2','K3','K4') AND published_in_release_id IS NOT NULL))
) STRICT;

-- claim_revisions -> claim.schema.json 完整对象快照（按 revision 冻结）
--   expression_json          -> claim.schema.json#/$defs/expression（oneOf triple|template，DR-A32）
--   statistical_basis_json   -> claim.schema.json#/$defs/statistical_basis（DR-A03，仅 statistical）
--   normative_basis_json     -> claim.schema.json#/$defs/normative_basis（DR-A03，仅 normative）
--   derivation_json          -> claim.schema.json#/$defs/derivation（含 generalization_warrant，DR-A23）
--   lifecycle_json           -> claim.schema.json#/$defs/lifecycle（该 revision 记录时的生命周期快照）
-- DR-A03/A04 的类型专属必填在这里由 CHECK 强制，缺字段的 claim 进不了库。
CREATE TABLE claim_revisions (
  claim_id                     TEXT    NOT NULL,
  revision                     INTEGER NOT NULL CHECK (revision >= 1),
  workspace_id                 TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  schema_version               TEXT    NOT NULL DEFAULT '1.0.0',
  claim_type                   TEXT    NOT NULL
                                       CHECK (claim_type IN ('definition','descriptive','statistical',
                                                             'normative','explanatory','prescriptive')),
  expression_json              TEXT    NOT NULL CHECK (json_valid(expression_json)),
  polarity                     TEXT    NOT NULL CHECK (polarity IN ('positive','negative')),
  modality                     TEXT    NOT NULL CHECK (modality IN ('actual','possible','required',
                                                                   'permitted','recommended')),
  scope_id                     TEXT    NOT NULL REFERENCES scopes(scope_id) ON DELETE RESTRICT,
  scope_hash                   TEXT,
  causal_claim                 INTEGER NOT NULL DEFAULT 0 CHECK (causal_claim IN (0,1)),
  statistical_basis_json       TEXT    CHECK (statistical_basis_json IS NULL
                                              OR json_valid(statistical_basis_json)),
  normative_basis_json         TEXT    CHECK (normative_basis_json IS NULL
                                              OR json_valid(normative_basis_json)),
  derivation_json              TEXT    NOT NULL CHECK (json_valid(derivation_json)),
  lifecycle_json               TEXT    NOT NULL CHECK (json_valid(lifecycle_json)),
  notes                        TEXT,
  content_hash                 TEXT    NOT NULL
                                       CHECK (content_hash GLOB 'sha256:*' AND length(content_hash) = 71),
  dependency_hash              TEXT    CHECK (dependency_hash IS NULL
                                              OR (dependency_hash GLOB 'sha256:*'
                                                  AND length(dependency_hash) = 71)),
  ontology_version             TEXT    NOT NULL,
  predicate_registry_version   TEXT    NOT NULL,
  recorded_at                  TEXT    NOT NULL,
  created_by_run_id            TEXT,
  PRIMARY KEY (claim_id, revision),
  FOREIGN KEY (workspace_id, claim_id) REFERENCES claims(workspace_id, claim_id) ON DELETE RESTRICT,
  -- DR-A03：statistical / normative 的类型专属必填；非 statistical 不得带统计口径。
  CHECK (claim_type <> 'statistical' OR statistical_basis_json IS NOT NULL),
  CHECK (claim_type <> 'normative'   OR normative_basis_json IS NOT NULL),
  CHECK (claim_type =  'statistical' OR statistical_basis_json IS NULL),
  -- DR-A07：derivation.method=inference 必须绑定 inference_id。
  CHECK (json_extract(derivation_json, '$.method') <> 'inference'
         OR length(COALESCE(json_extract(derivation_json, '$.inference_id'), '')) > 0),
  -- DR-A07 反向：非 inference 不得带 inference_id。
  CHECK (json_extract(derivation_json, '$.method') = 'inference'
         OR json_extract(derivation_json, '$.inference_id') IS NULL)
) STRICT;

-- evidence_bindings -> evidence.schema.json#/$defs/evidence_binding
-- (binding_id, revision) 复合唯一；低 revision 不可原地覆盖（DR-A10 / DR-A24）。
-- relationship 已收敛为四值，irrelevant 改为筛选结论（DR-A10）。
CREATE TABLE evidence_bindings (
  binding_id                 TEXT    NOT NULL,
  revision                   INTEGER NOT NULL CHECK (revision >= 1),
  workspace_id               TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  claim_id                   TEXT    NOT NULL,
  claim_revision             INTEGER NOT NULL CHECK (claim_revision >= 1),
  evidence_id                TEXT    NOT NULL REFERENCES evidence(evidence_id) ON DELETE RESTRICT,
  relationship               TEXT    NOT NULL
                                     CHECK (relationship IN ('supports','contradicts','qualifies','contextualizes')),
  directness                 TEXT    NOT NULL CHECK (directness IN ('direct','indirect')),
  scope_match                TEXT    NOT NULL
                                     CHECK (scope_match IN ('exact','compatible','partial','unknown','incompatible')),
  scope_match_basis          TEXT,
  assessed_at                TEXT    NOT NULL,
  assessed_by_run_id         TEXT,
  verification_decision_id   TEXT,
  independent_support        INTEGER NOT NULL DEFAULT 1 CHECK (independent_support IN (0,1)),
  content_hash               TEXT,
  recorded_at                TEXT    NOT NULL,
  -- DR-A10 / DR-A24：(binding_id, revision) 复合唯一，一个绑定的每次重评都是新 revision 行。
  PRIMARY KEY (binding_id, revision),
  FOREIGN KEY (claim_id, claim_revision)
    REFERENCES claim_revisions(claim_id, revision) ON DELETE RESTRICT,
  -- RP07 / DR-C07：同一 source_family 的第二条证据必须标独立支持=false。
  -- （family 级判定需要 join，这里只约束语义上不可能的组合：identical 需 application 侧校验）
  CHECK (scope_match <> 'incompatible' OR relationship IS NOT NULL)
) STRICT;

-- inferences -> 推理对象（DR-A07：inference 必须有独立对象，不能只写在 claim 里）
-- warrant_status=unsupported 是 C09 式效果主张的预期落点（invalid_inference）。
CREATE TABLE inferences (
  inference_id         TEXT    PRIMARY KEY,
  workspace_id         TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id               TEXT    REFERENCES runs(run_id) ON DELETE RESTRICT,
  scope_id             TEXT    REFERENCES scopes(scope_id) ON DELETE RESTRICT,
  method               TEXT    NOT NULL CHECK (method IN ('deductive','inductive','abductive','analogical','causal')),
  premises_json        TEXT    NOT NULL CHECK (json_valid(premises_json)),
  conclusion_claim_id  TEXT,
  conclusion_revision  INTEGER,
  warrant              TEXT,
  warrant_status       TEXT    NOT NULL CHECK (warrant_status IN ('supported','unsupported','unverified')),
  causal               INTEGER NOT NULL DEFAULT 0 CHECK (causal IN (0,1)),
  invalid_reason_code  TEXT    CHECK (invalid_reason_code IS NULL
                                      OR invalid_reason_code IN ('invalid_inference','scope_expansion',
                                                                 'unsupported_claim','needs_human_review')),
  created_at           TEXT    NOT NULL,
  FOREIGN KEY (conclusion_claim_id, conclusion_revision)
    REFERENCES claim_revisions(claim_id, revision) ON DELETE RESTRICT
) STRICT;

-- conflicts -> patch.schema.json#/$defs/conflict_report 的 conflicts[]
-- 单独成表而非 JSON，因为 CQ14 与 WF09 需要按 subject 查询（DR-A36）。
CREATE TABLE conflicts (
  conflict_id          TEXT    PRIMARY KEY,
  workspace_id         TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  patch_id             TEXT REFERENCES patches(patch_id) ON DELETE RESTRICT,
  subject_a_claim_id   TEXT    NOT NULL,
  subject_a_revision   INTEGER NOT NULL CHECK (subject_a_revision >= 1),
  subject_b_claim_id   TEXT    NOT NULL,
  subject_b_revision   INTEGER NOT NULL CHECK (subject_b_revision >= 1),
  dimension            TEXT    NOT NULL
                               CHECK (dimension IN ('subject','predicate','scope','time','modality',
                                                    'terminology','standard_version','inference_premise')),
  kind                 TEXT    NOT NULL CHECK (kind IN ('contradiction','difference','supersession')),
  status               TEXT    NOT NULL CHECK (status IN ('open','resolved','accepted_divergence')),
  suggested_resolution TEXT    NOT NULL
                               CHECK (suggested_resolution IN ('coexist','narrow_scope','reverify',
                                                               'supersede','terminology_normalize','human_decide')),
  rationale            TEXT,
  created_at           TEXT    NOT NULL,
  resolved_at          TEXT,
  FOREIGN KEY (subject_a_claim_id, subject_a_revision)
    REFERENCES claim_revisions(claim_id, revision) ON DELETE RESTRICT,
  FOREIGN KEY (subject_b_claim_id, subject_b_revision)
    REFERENCES claim_revisions(claim_id, revision) ON DELETE RESTRICT,
  CHECK (subject_a_claim_id <> subject_b_claim_id OR subject_a_revision <> subject_b_revision)
) STRICT;

-- =============================================================================
-- §7. 运行侧（task / spec / run / unit / slot / artifact / event / budget / 检索 / 筛选 / 门禁）
-- =============================================================================

-- tasks -> 06/05 的 demand 入口；research_specs 挂在 task 上。
CREATE TABLE tasks (
  task_id            TEXT    PRIMARY KEY,
  workspace_id       TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  title              TEXT,
  original_request   TEXT    NOT NULL,
  decision_context_json TEXT NOT NULL CHECK (json_valid(decision_context_json)),
  trigger_type       TEXT    NOT NULL CHECK (trigger_type IN ('demand','gap','practice')),
  trigger_ref        TEXT,
  base_release_id    TEXT    REFERENCES releases(release_id) ON DELETE RESTRICT,
  status             TEXT    NOT NULL DEFAULT 'created'
                             CHECK (status IN ('created','active','completed','canceled','failed')),
  created_at         TEXT    NOT NULL,
  updated_at         TEXT    NOT NULL,
  UNIQUE (workspace_id, task_id)
) STRICT;

-- research_specs -> research.schema.json#/$defs/research_spec
-- 主键 (task_id, spec_revision)：spec 按 revision 冻结，分母不可悄悄改（DR-C03）。
-- budget_json -> common.schema.json#/$defs/budget_limits
-- 生成列把 budget 的关键计数抽出来，供 DR-C01 的 Σ单位分配 ≤ 全局 约束使用。
-- 注意：max_cost / tokens 不在这里限制（cost 政策未决，DR-C06/DR-C15）。
CREATE TABLE research_specs (
  task_id                 TEXT    NOT NULL,
  spec_revision           INTEGER NOT NULL CHECK (spec_revision >= 1),
  workspace_id            TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  schema_version          TEXT    NOT NULL DEFAULT '1.0.0',
  trigger_type            TEXT    NOT NULL CHECK (trigger_type IN ('demand','gap','practice')),
  trigger_ref             TEXT,
  original_request        TEXT    NOT NULL,
  decision_context_json   TEXT    NOT NULL CHECK (json_valid(decision_context_json)),
  target_scope_json       TEXT    NOT NULL CHECK (json_valid(target_scope_json)),
  knowledge_domains_json  TEXT    NOT NULL CHECK (json_valid(knowledge_domains_json)),
  questions_json          TEXT    NOT NULL CHECK (json_valid(questions_json)),
  eligibility_json        TEXT    NOT NULL CHECK (json_valid(eligibility_json)),
  source_policy_id        TEXT    NOT NULL,
  budget_json             TEXT    NOT NULL CHECK (json_valid(budget_json)),
  review_policy_id        TEXT    NOT NULL,
  output_requirements_json TEXT   NOT NULL CHECK (json_valid(output_requirements_json)),
  base_release_id         TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  created_at              TEXT    NOT NULL,
  supersedes_spec_revision INTEGER,
  frozen_at               TEXT,
  spec_hash               TEXT    CHECK (spec_hash IS NULL
                                         OR (spec_hash GLOB 'sha256:*' AND length(spec_hash) = 71)),
  -- 预算计数的生成列（DR-C01：Σ units.budget_allocation ≤ 本表全局额度）
  max_units            INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_json,'$.max_units') AS INTEGER)) VIRTUAL,
  max_search_calls     INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_json,'$.max_search_calls') AS INTEGER)) VIRTUAL,
  max_fetch_attempts   INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_json,'$.max_fetch_attempts') AS INTEGER)) VIRTUAL,
  max_model_calls      INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_json,'$.max_model_calls') AS INTEGER)) VIRTUAL,
  max_verifier_rounds  INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_json,'$.max_verifier_rounds') AS INTEGER)) VIRTUAL,
  max_elapsed_seconds  INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_json,'$.max_elapsed_seconds') AS INTEGER)) VIRTUAL,
  PRIMARY KEY (task_id, spec_revision),
  UNIQUE (workspace_id, task_id, spec_revision),
  FOREIGN KEY (workspace_id, task_id) REFERENCES tasks(workspace_id, task_id) ON DELETE RESTRICT
) STRICT;

-- runs -> 05 §2 的 Run 状态机（common.schema.json#/$defs/run_state）
-- base_release_id / produced_release_id 分离：读取基线 ≠ 本次产出（DR-M03）。
CREATE TABLE runs (
  run_id                 TEXT    PRIMARY KEY,
  workspace_id           TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  task_id                TEXT    NOT NULL,
  spec_revision          INTEGER NOT NULL CHECK (spec_revision >= 1),
  state                  TEXT    NOT NULL DEFAULT 'created'
                                 CHECK (state IN ('created','scoping','checking_existing','planning',
                                                  'researching','compiling','verifying','awaiting_review',
                                                  'committing','assessing','completed','paused',
                                                  'canceled','failed')),
  base_release_id        TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  produced_release_id    TEXT    REFERENCES releases(release_id) ON DELETE RESTRICT,
  stop_reason            TEXT    CHECK (stop_reason IS NULL
                                        OR stop_reason IN ('reuse_sufficient','coverage_sufficient','saturation',
                                                           'budget_exhausted','no_accessible_evidence',
                                                           'dependency_blocked','manual_cancel',
                                                           'technical_failure')),
  outcome                TEXT    CHECK (outcome IS NULL
                                        OR outcome IN ('full','partial','no_new_knowledge','reuse_only')),
  driver                 TEXT    NOT NULL DEFAULT 'agent' CHECK (driver IN ('agent','fixture','cli')),
  attempt                INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  parent_run_id          TEXT    REFERENCES runs(run_id) ON DELETE RESTRICT,
  model_config_json      TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(model_config_json)),
  budget_mode            TEXT    NOT NULL DEFAULT 'counted'
                                 CHECK (budget_mode IN ('counted','counted_with_unknown_usage',
                                                        'delegated_estimate')),
  started_at             TEXT    NOT NULL,
  ended_at               TEXT,
  heartbeat_at           TEXT,
  cancel_reason          TEXT,
  UNIQUE (workspace_id, run_id),
  FOREIGN KEY (task_id, spec_revision) REFERENCES research_specs(task_id, spec_revision) ON DELETE RESTRICT,
  -- WF13 / DR-M03：produced 与 base 不能是同一个 release（reuse_only 时 produced 为 NULL）。
  CHECK (produced_release_id IS NULL OR produced_release_id <> base_release_id)
) STRICT;

-- units -> research.schema.json#/$defs/research_unit
-- required_answer_slots 不在此表：slot 一律落 answer_slots（可查询、可做分母）。
-- budget_allocation_json -> research_unit.budget_allocation
CREATE TABLE units (
  unit_id                TEXT    PRIMARY KEY,
  run_id                 TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  workspace_id           TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  spec_revision          INTEGER NOT NULL CHECK (spec_revision >= 1),
  question               TEXT    NOT NULL,
  cq_id                  TEXT    REFERENCES cq_registry(cq_id) ON DELETE RESTRICT,
  scope_id               TEXT    NOT NULL REFERENCES scopes(scope_id) ON DELETE RESTRICT,
  expected_claim_types_json TEXT NOT NULL CHECK (json_valid(expected_claim_types_json)),
  evidence_requirements_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(evidence_requirements_json)),
  dependency_ids_json    TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(dependency_ids_json)),
  priority               INTEGER NOT NULL DEFAULT 0 CHECK (priority >= 0),
  budget_allocation_json TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(budget_allocation_json)),
  stop_policy_json       TEXT    NOT NULL CHECK (json_valid(stop_policy_json)),
  status                 TEXT    NOT NULL DEFAULT 'pending'
                                 CHECK (status IN ('pending','ready','running','blocked','completed',
                                                   'failed','canceled')),
  answer_state           TEXT    CHECK (answer_state IS NULL
                                        OR answer_state IN ('answered','partial','unanswered','disputed',
                                                            'not_applicable')),
  blocked_reason         TEXT,
  started_at             TEXT,
  ended_at               TEXT,
  max_rounds           INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_allocation_json,'$.max_rounds') AS INTEGER)) VIRTUAL,
  max_search_calls     INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_allocation_json,'$.max_search_calls') AS INTEGER)) VIRTUAL,
  max_fetch_attempts   INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_allocation_json,'$.max_fetch_attempts') AS INTEGER)) VIRTUAL,
  max_included_sources INTEGER GENERATED ALWAYS AS (CAST(json_extract(budget_allocation_json,'$.max_included_sources') AS INTEGER)) VIRTUAL,
  UNIQUE (run_id, unit_id)
) STRICT;

-- answer_slots -> research.schema.json#/$defs/answer_slot
-- DR-C03：required slot 标 N/A 必须同时有 reason_code 与授权人，且计入「N/A 单列」，
-- 不得静默缩小分母。N/A 比例上限属未决决策 G3，此处不硬编码阈值。
CREATE TABLE answer_slots (
  unit_id                 TEXT    NOT NULL REFERENCES units(unit_id) ON DELETE CASCADE,
  slot_id                 TEXT    NOT NULL,
  workspace_id            TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  description             TEXT    NOT NULL,
  required                INTEGER NOT NULL CHECK (required IN (0,1)),
  acceptance_rule_id      TEXT    NOT NULL,
  allowed_claim_types_json TEXT   NOT NULL CHECK (json_valid(allowed_claim_types_json)),
  scope_requirement       TEXT    NOT NULL
                                  CHECK (scope_requirement IN ('same_as_unit','compatible_with_unit',
                                                               'any_inside_unit')),
  counterevidence_strategy TEXT   NOT NULL DEFAULT 'required'
                                  CHECK (counterevidence_strategy IN ('required','exempt_simple_fact')),
  -- contracts/coverage.md §3：N/A 授权只允许这 4 个 reason_code，且必须带授权人与时间。
  na_reason_code          TEXT    CHECK (na_reason_code IS NULL
                                         OR na_reason_code IN ('out_of_scope_confirmed',
                                                               'archetype_not_applicable',
                                                               'jurisdiction_not_applicable',
                                                               'entity_not_applicable')),
  na_authorized_by        TEXT,
  na_recorded_at          TEXT,
  na_counted              INTEGER NOT NULL DEFAULT 1 CHECK (na_counted IN (0,1)),
  PRIMARY KEY (unit_id, slot_id),
  CHECK (na_reason_code IS NULL
         OR (na_authorized_by IS NOT NULL AND na_recorded_at IS NOT NULL))
) STRICT;

-- stage_artifacts -> 05 §3 各阶段的结构化产物（WF01/WF03 的检查点）。
-- artifact_json 必须满足 schema_name 指向的 schema；校验由应用层做，
-- 这里只保证 JSON 合法 + schema 名可追溯。
CREATE TABLE stage_artifacts (
  artifact_id         TEXT    PRIMARY KEY,
  workspace_id        TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id              TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id             TEXT    REFERENCES units(unit_id) ON DELETE RESTRICT,
  stage               TEXT    NOT NULL
                              CHECK (stage IN ('scoping','checking_existing','planning','researching',
                                               'compiling','verifying','awaiting_review','committing',
                                               'assessing')),
  attempt             INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  artifact_kind       TEXT    NOT NULL,
  schema_name         TEXT    NOT NULL,
  schema_version      TEXT    NOT NULL DEFAULT '1.0.0',
  artifact_json       TEXT    NOT NULL CHECK (json_valid(artifact_json)),
  content_hash        TEXT    NOT NULL
                              CHECK (content_hash GLOB 'sha256:*' AND length(content_hash) = 71),
  blob_id             TEXT    REFERENCES artifact_blobs(blob_id) ON DELETE RESTRICT,
  parent_artifact_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(parent_artifact_ids_json)),
  json_repair_attempts INTEGER NOT NULL DEFAULT 0 CHECK (json_repair_attempts BETWEEN 0 AND 2),
  created_at          TEXT    NOT NULL,
  validated_at        TEXT
) STRICT;

-- events -> 05 §9 事件流（append-only）。UPDATE/DELETE 由 §11 触发器拒绝。
-- seq 在 workspace 内严格递增且唯一（UNIQUE(workspace_id, seq)），用于回放与对账；
-- causation_id 指向上一个事件/调用，形成因果链（WF03 崩溃恢复与重复外部调用对账）。
CREATE TABLE events (
  event_id       TEXT    PRIMARY KEY,
  workspace_id   TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  seq            INTEGER NOT NULL CHECK (seq >= 1),
  run_id         TEXT    REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id        TEXT,
  event_type     TEXT    NOT NULL,
  actor          TEXT    NOT NULL,
  actor_type     TEXT    NOT NULL CHECK (actor_type IN ('agent','human','system','plugin')),
  causation_id   TEXT,
  correlation_id TEXT,
  payload_json   TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(payload_json)),
  recorded_at    TEXT    NOT NULL,
  prev_event_hash TEXT,
  event_hash     TEXT,
  UNIQUE (workspace_id, seq)
) STRICT;

-- budget_ledger -> contracts/budget.md §3（DR-M11 的账本行字段契约）
-- 行字段与 subject 取值严格取自 contracts/budget.md §3：
--   subject ∈ {search, fetch, model, token, verifier_round} + 扩展 {cost}
--   （max_cost 在 POC 为 null，但 cost 科目仍需预留/结算，见 DR-C06）
-- 与 spec/v1/schemas/research.schema.json#/$defs/budget_limits 的映射：
--   search → max_search_calls；fetch → max_fetch_attempts；model → max_model_calls；
--   token → max_input_output_tokens；verifier_round → max_verifier_rounds；cost → max_cost
-- 状态机：reserved --settle--> settled；reserved --reaper--> expired_unknown（按 reserved 值保守计入）。
-- 「不超发」由 §11 的 trg_budget_ledger_no_overspend_* 在 INSERT 时保证；
-- 「不重复预留」由 UNIQUE(workspace_id, call_key) 保证（崩溃恢复后重放同一 key 会失败）。
-- 结算可为「实际值」，允许 settled_amount > reserved_amount（预算契约 §3：预留是估计，
--   settled 记实际用量）；超发检测按 MAYBE_MAX 口径，见 v_budget_usage.committed_total。
CREATE TABLE budget_ledger (
  ledger_id       TEXT    PRIMARY KEY,
  workspace_id    TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id          TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id         TEXT    REFERENCES units(unit_id) ON DELETE RESTRICT,
  stage           TEXT    NOT NULL,
  attempt         INTEGER NOT NULL CHECK (attempt >= 1),
  subject         TEXT    NOT NULL
                          CHECK (subject IN ('search','fetch','model','token','verifier_round','cost')),
  call_key        TEXT    NOT NULL,
  reserved_amount INTEGER NOT NULL CHECK (reserved_amount >= 0),
  settled_amount  INTEGER CHECK (settled_amount IS NULL OR settled_amount >= 0),
  settled_mode    TEXT    CHECK (settled_mode IS NULL OR settled_mode IN ('actual','conservative')),
  status          TEXT    NOT NULL CHECK (status IN ('reserved','settled','expired_unknown')),
  expires_at      TEXT    NOT NULL,
  reserved_at     TEXT    NOT NULL,
  settled_at      TEXT,
  note            TEXT,
  UNIQUE (workspace_id, call_key),
  -- DR-M11：状态与结算字段必须自洽（reserved 不得带结算字段；已结算必须有金额与时间）。
  CHECK ((status = 'reserved'
          AND settled_amount IS NULL AND settled_mode IS NULL AND settled_at IS NULL)
      OR (status = 'settled'
          AND settled_amount IS NOT NULL AND settled_mode = 'actual' AND settled_at IS NOT NULL)
      OR (status = 'expired_unknown'
          AND settled_amount IS NOT NULL AND settled_mode = 'conservative' AND settled_at IS NOT NULL))
) STRICT;

-- search_logs -> 04 §"检索日志"（DR-C08：PRISMA identified 阶段的原始计数）
CREATE TABLE search_logs (
  search_id      TEXT    PRIMARY KEY,
  workspace_id   TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id         TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id        TEXT    REFERENCES units(unit_id) ON DELETE RESTRICT,
  round          INTEGER NOT NULL CHECK (round >= 1),
  provider       TEXT    NOT NULL,
  channel        TEXT,
  query          TEXT    NOT NULL,
  filters_json   TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(filters_json)),
  retrieved_at   TEXT    NOT NULL,
  result_count   INTEGER NOT NULL DEFAULT 0 CHECK (result_count >= 0),
  result_ids_json TEXT   NOT NULL DEFAULT '[]' CHECK (json_valid(result_ids_json)),
  status         TEXT    NOT NULL CHECK (status IN ('ok','partial','failed','blocked_by_rights')),
  usage_json     TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(usage_json)),
  error_code     TEXT
) STRICT;

-- screening_decisions -> 04 §"筛选决定"（DR-C08 逐项落实）
-- stage 五值对应 PRISMA 四阶段 + included；reason 分 primary/secondary；
-- include 决策必须绑 snapshot_id；高风险子集双人筛选并报 κ（agreement 列）。
CREATE TABLE screening_decisions (
  screening_id          TEXT    PRIMARY KEY,
  workspace_id          TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id                TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id               TEXT    REFERENCES units(unit_id) ON DELETE RESTRICT,
  search_id             TEXT    REFERENCES search_logs(search_id) ON DELETE RESTRICT,
  result_id             TEXT    NOT NULL,
  snapshot_id           TEXT    REFERENCES snapshots(snapshot_id) ON DELETE RESTRICT,
  stage                 TEXT    NOT NULL
                                CHECK (stage IN ('identified','screened','title_abstract','full_text','included')),
  decision              TEXT    NOT NULL
                                CHECK (decision IN ('include','exclude','defer','duplicate')),
  primary_reason_code   TEXT    NOT NULL,
  secondary_reason_codes_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(secondary_reason_codes_json)),
  reason_text           TEXT,
  duplicate_of_snapshot_id TEXT REFERENCES snapshots(snapshot_id) ON DELETE RESTRICT,
  language              TEXT,
  date_policy           TEXT,
  screener_id           TEXT    NOT NULL,
  second_screener_id    TEXT,
  agreement             TEXT    CHECK (agreement IS NULL
                                       OR agreement IN ('agree','disagree','adjudicated')),
  adjudicated_by        TEXT,
  decided_at            TEXT    NOT NULL,
  -- DR-C08：include 必须有快照；duplicate 必须给出 duplicate_of。
  CHECK (decision <> 'include'   OR snapshot_id IS NOT NULL),
  CHECK (decision <> 'duplicate' OR duplicate_of_snapshot_id IS NOT NULL)
) STRICT;

-- gate_results -> contracts/gates.md §3（DR-O03 的可审计产物）+ 05 §6 的 G0–G6 / P01
-- 字段名严格取自 contracts/gates.md §3：
--   gate_result_id, run_id, stage, gate_id, subject_kind, subject_id, verdict,
--   failed_check_ids(JSON), policy_hash, decided_at（本表另有 policy_version 等扩展列）
-- 发布事务（G6）必须校验：approved_subset 中每个 op 都有 gate_results，
-- 且 G0–G5 最近一次 verdict 非 fail（contracts/publish-transaction.md §2 步骤 4）。
CREATE TABLE gate_results (
  gate_result_id      TEXT    PRIMARY KEY,
  workspace_id        TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id              TEXT    REFERENCES runs(run_id) ON DELETE RESTRICT,
  unit_id             TEXT    REFERENCES units(unit_id) ON DELETE RESTRICT,
  stage               TEXT    NOT NULL
                              CHECK (stage IN ('S01','S02','S03','S04','S05','S06','S07','S08')),
  gate_id             TEXT    NOT NULL
                              CHECK (gate_id IN ('G0','G1','G2','G3','G4','G5','G6','P01')),
  subject_kind        TEXT    NOT NULL
                              CHECK (subject_kind IN ('claim','entity','scope','evidence','binding',
                                                      'inference','patch','release','run','unit')),
  subject_id          TEXT    NOT NULL,
  subject_revision    INTEGER CHECK (subject_revision IS NULL OR subject_revision >= 1),
  verdict             TEXT    NOT NULL
                              CHECK (verdict IN ('pass','needs_evidence','needs_revision','reject',
                                                 'disputed','requires_human')),
  failed_check_ids_json TEXT  NOT NULL DEFAULT '[]' CHECK (json_valid(failed_check_ids_json)),
  checks_json         TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(checks_json)),
  issues_json         TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(issues_json)),
  reason_codes_json   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(reason_codes_json)),
  primary_reason_code TEXT    CHECK (primary_reason_code IS NULL
                                     OR primary_reason_code IN ('source_missing','locator_mismatch',
                                                                'quote_mismatch','unsupported_claim',
                                                                'scope_expansion','source_dependency',
                                                                'stale_normative',
                                                                'statistical_denominator_missing',
                                                                'normative_basis_missing',
                                                                'invalid_inference','unresolved_conflict',
                                                                'sensitive_source','needs_human_review',
                                                                'unregistered_predicate',
                                                                'domain_range_violation')),
  policy_version      TEXT    NOT NULL,
  policy_hash         TEXT,
  evaluator_run_id    TEXT,
  decided_at          TEXT    NOT NULL
) STRICT;

-- =============================================================================
-- §8. 发布侧（patch / verification / review / release / receipt / idempotency / pointer / staging）
-- =============================================================================

-- patches -> patch.schema.json
-- status 是「流程位置」，不是知识状态；approved_subset_hash 记录部分发布子集（DR-B03）。
-- 注意：patches.base_release_id 与 releases.patch_id 形成引用环，SQLite 允许
-- 前向引用；写入顺序由发布事务保证（先 patch(含 base) 后 release）。
CREATE TABLE patches (
  patch_id                   TEXT    PRIMARY KEY,
  workspace_id               TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  parent_patch_id            TEXT    REFERENCES patches(patch_id) ON DELETE RESTRICT,
  run_id                     TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  base_release_id            TEXT    NOT NULL,
  schema_version             TEXT    NOT NULL DEFAULT '1.0.0',
  ontology_version           TEXT    NOT NULL,
  predicate_registry_version TEXT    NOT NULL,
  taxonomy_versions_json     TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(taxonomy_versions_json)),
  policy_version             TEXT    NOT NULL,
  status                     TEXT    NOT NULL DEFAULT 'draft'
                                     CHECK (status IN ('draft','frozen','verified','approved',
                                                       'committed','abandoned')),
  frozen_at                  TEXT,
  created_at                 TEXT    NOT NULL,
  content_hash               TEXT    NOT NULL
                                     CHECK (content_hash GLOB 'sha256:*' AND length(content_hash) = 71),
  approved_subset_hash       TEXT,
  approved_op_ids_json       TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(approved_op_ids_json)),
  conflict_report_id         TEXT,
  UNIQUE (workspace_id, patch_id),
  -- patches.base_release_id 与 releases.patch_id 互为引用（先有 release 才有 patch 的 base，
  -- 先有 patch 才有 release）→ 必须 DEFERRABLE，否则首次引导（genesis）无法插入。
  FOREIGN KEY (workspace_id, base_release_id)
    REFERENCES releases(workspace_id, release_id) DEFERRABLE INITIALLY DEFERRED
) STRICT;

-- patch_ops -> patch.schema.json#/$defs/operation（op 级审核与部分发布的载体，DR-M07）
CREATE TABLE patch_ops (
  op_id                TEXT    PRIMARY KEY,
  patch_id             TEXT    NOT NULL REFERENCES patches(patch_id) ON DELETE CASCADE,
  op_index             INTEGER NOT NULL CHECK (op_index >= 0),
  workspace_id         TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  kind                 TEXT    NOT NULL
                               CHECK (kind IN ('add_entity','propose_claim_revision','add_scope',
                                               'attach_evidence_binding','add_inference','flag_conflict',
                                               'propose_deprecation','propose_taxonomy_mapping')),
  target_id            TEXT    NOT NULL,
  expected_revision    INTEGER CHECK (expected_revision IS NULL OR expected_revision >= 1),
  payload_json         TEXT    NOT NULL CHECK (json_valid(payload_json)),
  payload_hash         TEXT    NOT NULL
                               CHECK (payload_hash GLOB 'sha256:*' AND length(payload_hash) = 71),
  depends_on_op_ids_json TEXT  NOT NULL DEFAULT '[]' CHECK (json_valid(depends_on_op_ids_json)),
  risk_class           TEXT    NOT NULL DEFAULT 'elevated'
                               CHECK (risk_class IN ('low','elevated','high')),
  approved             INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0,1)),
  applied_at           TEXT,
  UNIQUE (patch_id, op_index)
) STRICT;

-- verifications -> release.schema.json#/$defs/verification_report
CREATE TABLE verifications (
  report_id         TEXT    PRIMARY KEY,
  workspace_id      TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  patch_id          TEXT    NOT NULL REFERENCES patches(patch_id) ON DELETE RESTRICT,
  patch_hash        TEXT    NOT NULL
                            CHECK (patch_hash GLOB 'sha256:*' AND length(patch_hash) = 71),
  base_release_id   TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  policy_version    TEXT    NOT NULL,
  policy_hash       TEXT,
  verifier_run_id   TEXT    NOT NULL,
  model_id          TEXT    NOT NULL,
  checked_at        TEXT    NOT NULL,
  report_json       TEXT    NOT NULL CHECK (json_valid(report_json)),
  source_checks_json TEXT   NOT NULL DEFAULT '[]' CHECK (json_valid(source_checks_json)),
  unresolved_issues_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(unresolved_issues_json))
) STRICT;

-- verification_decisions -> release.schema.json#/$defs/decision
-- DR-M07：决策粒度必须落到 op_id；DR-A08：dependency_hash 逐决策记录。
CREATE TABLE verification_decisions (
  decision_id           TEXT    PRIMARY KEY,
  report_id             TEXT    NOT NULL REFERENCES verifications(report_id) ON DELETE CASCADE,
  op_id                 TEXT    NOT NULL REFERENCES patch_ops(op_id) ON DELETE RESTRICT,
  target_id             TEXT    NOT NULL,
  claim_id              TEXT,
  revision              INTEGER CHECK (revision IS NULL OR revision >= 1),
  verdict               TEXT    NOT NULL
                                CHECK (verdict IN ('pass','needs_evidence','needs_revision','reject',
                                                   'disputed','requires_human')),
  checks_json           TEXT    NOT NULL CHECK (json_valid(checks_json)),
  rationale             TEXT,
  evidence_binding_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(evidence_binding_ids_json)),
  issue_ids_json        TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(issue_ids_json)),
  dependency_hash       TEXT    NOT NULL
                                CHECK (dependency_hash GLOB 'sha256:*' AND length(dependency_hash) = 71),
  human_review_required INTEGER NOT NULL DEFAULT 0 CHECK (human_review_required IN (0,1)),
  UNIQUE (report_id, op_id)
) STRICT;

-- human_reviews -> release.schema.json#/$defs/human_review
-- DR-M08：按 op 授权；channel 只能是人工通道（模型生成值非法，DR-M15）。
CREATE TABLE human_reviews (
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
                                 CHECK (channel IN ('host_approval','user_question','cli_command','local_file')),
  auth_method            TEXT    CHECK (auth_method IS NULL
                                        OR auth_method IN ('session_principal','local_operator','signed_receipt')),
  policy_hash            TEXT,
  policy_version         TEXT    NOT NULL,
  dependency_hash        TEXT,
  approved_op_ids_json   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(approved_op_ids_json)),
  attached_evidence_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(attached_evidence_ids_json)),
  rationale              TEXT,
  reviewed_at            TEXT    NOT NULL,
  expires_at             TEXT
) STRICT;

-- releases -> release.schema.json#/$defs/knowledge_release
-- parent_release_id 自引用（同一 workspace 内），形成不可变的发布链（WF13/AT-04）。
-- 表本身不可变：任何 UPDATE 被 §11 触发器拒绝；「当前版本」由 current_release 指针表达。
CREATE TABLE releases (
  release_id                 TEXT    PRIMARY KEY,
  workspace_id               TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  parent_release_id          TEXT,
  seq                        INTEGER NOT NULL CHECK (seq >= 1),
  published_at               TEXT    NOT NULL,
  patch_id                   TEXT    NOT NULL,
  committed_operation_ids_json TEXT  NOT NULL CHECK (json_valid(committed_operation_ids_json)),
  claim_revision_refs_json   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(claim_revision_refs_json)),
  closure_refs_json          TEXT    NOT NULL CHECK (json_valid(closure_refs_json)),
  review_refs_json           TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(review_refs_json)),
  ontology_version           TEXT    NOT NULL,
  predicate_registry_version TEXT    NOT NULL,
  taxonomy_versions_json     TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(taxonomy_versions_json)),
  policy_version             TEXT    NOT NULL,
  schema_version             TEXT    NOT NULL DEFAULT '1.0.0',
  manifest_hash              TEXT    NOT NULL
                                     CHECK (manifest_hash GLOB 'sha256:*' AND length(manifest_hash) = 71),
  provisional_entity_ids_json TEXT   NOT NULL DEFAULT '[]' CHECK (json_valid(provisional_entity_ids_json)),
  idempotency_key            TEXT,
  created_at                 TEXT    NOT NULL,
  UNIQUE (workspace_id, release_id),
  UNIQUE (workspace_id, seq),
  UNIQUE (workspace_id, manifest_hash),
  -- 自引用父 release：任何 release 只能挂在同 workspace 的父 release 上（DR-B04 闭包链）。
  FOREIGN KEY (workspace_id, parent_release_id)
    REFERENCES releases(workspace_id, release_id) DEFERRABLE INITIALLY DEFERRED,
  -- 与 patches.base_release_id 互为引用，必须 DEFERRABLE（genesis 引导）。
  FOREIGN KEY (patch_id) REFERENCES patches(patch_id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (parent_release_id IS NULL OR parent_release_id <> release_id)
) STRICT;

-- release_members -> DR-B04 依赖闭包成员（release 视图重建的最小集）
-- member_kind 决定 member_id 指向哪张表；member_revision=0 表示该对象无独立修订号
-- （scope / evidence / snapshot / inference / predicate / taxonomy）。
-- 「依赖闭包」= 本表中该 release 的全体行；重建视图即按其 (kind,id,revision) 取对象。
CREATE TABLE release_members (
  release_id     TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  member_kind    TEXT    NOT NULL
                         CHECK (member_kind IN ('claim','entity','scope','evidence','binding',
                                                'snapshot','inference','predicate','taxonomy_concept')),
  member_id      TEXT    NOT NULL,
  member_revision INTEGER NOT NULL DEFAULT 0 CHECK (member_revision >= 0),
  workspace_id   TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  content_hash   TEXT,
  member_state   TEXT    NOT NULL DEFAULT 'published'
                         CHECK (member_state IN ('published','provisional')),
  added_at       TEXT    NOT NULL,
  PRIMARY KEY (release_id, member_kind, member_id, member_revision)
) STRICT;

-- receipts -> release.schema.json#/$defs/no_change_receipt（DR-M03 / DR-M09）
-- kind='no_change' 表示 reuse_only 路径；'release' / 'rejected' 供幂等回复使用。
CREATE TABLE receipts (
  receipt_id          TEXT    PRIMARY KEY,
  workspace_id        TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  kind                TEXT    NOT NULL CHECK (kind IN ('no_change','release','rejected')),
  idempotency_key     TEXT    NOT NULL,
  basis_release_id    TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  produced_release_id TEXT    REFERENCES releases(release_id) ON DELETE RESTRICT,
  reused_claim_refs_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(reused_claim_refs_json)),
  payload_digest      TEXT    NOT NULL CHECK (payload_digest GLOB 'sha256:*' AND length(payload_digest) = 71),
  created_at          TEXT    NOT NULL
) STRICT;

-- idempotency -> DR-B07（UNIQUE(workspace_id, idempotency_key)）+ DR-O05（payload_digest）
-- 命中 key 但 digest 不符 → 返回 IDEMPOTENCY_CONFLICT，不得静默复用旧 receipt。
CREATE TABLE idempotency (
  idempotency_id  TEXT    PRIMARY KEY,
  workspace_id    TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  idempotency_key TEXT    NOT NULL,
  payload_digest  TEXT    NOT NULL CHECK (payload_digest GLOB 'sha256:*' AND length(payload_digest) = 71),
  receipt_id      TEXT    NOT NULL REFERENCES receipts(receipt_id) ON DELETE RESTRICT,
  created_at      TEXT    NOT NULL,
  UNIQUE (workspace_id, idempotency_key)
) STRICT;

-- current_release -> 每 workspace 单行指针（DR-B07 的 CAS 目标）
-- CAS 更新语句（应用层执行，changes() 必须等于 1，否则回滚重编译）：
--   UPDATE current_release
--      SET release_id = :new_release, previous_release_id = release_id,
--          updated_at = :now, seq = :new_seq
--    WHERE workspace_id = :ws AND release_id = :expected_base;
-- 复合外键 (workspace_id, release_id) 防止把指针指到别的 workspace 的 release。
-- 单行性：(workspace_id) 是主键，天然一行；INSERT 冲突即表示并发创建。
CREATE TABLE current_release (
  workspace_id        TEXT    PRIMARY KEY REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  release_id          TEXT    NOT NULL,
  previous_release_id TEXT,
  seq                 INTEGER NOT NULL CHECK (seq >= 1),
  updated_at          TEXT    NOT NULL,
  FOREIGN KEY (workspace_id, release_id)
    REFERENCES releases(workspace_id, release_id) DEFERRABLE INITIALLY DEFERRED
) STRICT;

-- staging_ops -> 隔离区暂存操作（DR-M10 / DR-N09）
CREATE TABLE staging_ops (
  staging_id       TEXT    PRIMARY KEY,
  workspace_id     TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id           TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  patch_id         TEXT    REFERENCES patches(patch_id) ON DELETE RESTRICT,
  op_id            TEXT,
  op_kind          TEXT    NOT NULL,
  payload_json     TEXT    NOT NULL CHECK (json_valid(payload_json)),
  status           TEXT    NOT NULL DEFAULT 'staged'
                           CHECK (status IN ('staged','applied','abandoned','failed')),
  applied_in_release_id TEXT REFERENCES releases(release_id) ON DELETE RESTRICT,
  error_code       TEXT,
  staged_at        TEXT    NOT NULL,
  resolved_at      TEXT,
  UNIQUE (run_id, op_id)
) STRICT;

-- publish_guard -> 发布事务的「护栏令牌」。
-- 发布事务（必须 BEGIN IMMEDIATE）第一步 INSERT p，最后一步 DELETE；
-- §11 的 claims/entities 触发器检查本表是否有行，从而保证
-- 「已发布语义只能由发布事务写入」这条硬性约束（DR-B04/DR-B07/WF09）。
CREATE TABLE publish_guard (
  guard_id    INTEGER PRIMARY KEY CHECK (guard_id = 1),
  release_id  TEXT    NOT NULL,
  patch_id    TEXT    NOT NULL,
  opened_at   TEXT    NOT NULL
) STRICT;

-- =============================================================================
-- §9. 覆盖侧（coverage / gap；research.schema.json#/$defs/coverage_report|gap_report）
-- =============================================================================

-- coverage_reports -> research.schema.json#/$defs/coverage_report
-- DR-M03：basis_release_id（读的基线）与 produced_release_id（本次产出）分离。
-- DR-C03 / contracts/coverage.md §1：denominator = 冻结 spec revision 的 applicable_required slot 集合，
-- denominator_hash = H("subset", sorted(applicable_required.slot_id) + spec_revision)；
-- coverage_ratio 在 applicable_required=0 时必须为 NULL（undefined，而不是 1.0）。
-- 注意：contracts/hashes.md §4 写的是 sorted(required_slot_ids)（未排除 N/A），
--       与 coverage.md §1 略有出入 → 已作为跨文档不一致登记，本列语义以 coverage.md 为准。
-- 注意：research.schema.json 的 coverage_report 目前**没有** denominator_hash /
--       coverage_ratio 字段 → 本表多出两列，属已登记的 schema 缺口（见返回报告 §schema 缺口）。
-- metrics_json -> research.schema.json#/$defs/metrics（含 budget_mode，DR-B08）
CREATE TABLE coverage_reports (
  coverage_report_id  TEXT    PRIMARY KEY,
  workspace_id        TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id              TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  spec_revision       INTEGER NOT NULL CHECK (spec_revision >= 1),
  basis_release_id    TEXT    NOT NULL REFERENCES releases(release_id) ON DELETE RESTRICT,
  produced_release_id TEXT    REFERENCES releases(release_id) ON DELETE RESTRICT,
  slots_json          TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(slots_json)),
  covered_required    INTEGER NOT NULL DEFAULT 0 CHECK (covered_required >= 0),
  applicable_required INTEGER NOT NULL DEFAULT 0 CHECK (applicable_required >= 0),
  not_applicable      INTEGER NOT NULL DEFAULT 0 CHECK (not_applicable >= 0),
  coverage_ratio      REAL    CHECK (coverage_ratio IS NULL OR (coverage_ratio >= 0 AND coverage_ratio <= 1)),
  denominator_hash    TEXT,
  stop_reason         TEXT    NOT NULL
                              CHECK (stop_reason IN ('reuse_sufficient','coverage_sufficient','saturation',
                                                     'budget_exhausted','no_accessible_evidence',
                                                     'dependency_blocked','manual_cancel','technical_failure')),
  outcome             TEXT    CHECK (outcome IS NULL
                                     OR outcome IN ('full','partial','no_new_knowledge','reuse_only')),
  unresolved_questions_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(unresolved_questions_json)),
  reuse_evidence_json TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(reuse_evidence_json)),
  metrics_json        TEXT    NOT NULL CHECK (json_valid(metrics_json)),
  produced_at         TEXT    NOT NULL,
  -- DR-C03：分母为 0 时覆盖率 undefined；covered ≤ applicable；N/A 单列不混入分母。
  CHECK (coverage_ratio IS NULL OR applicable_required > 0),
  CHECK (covered_required <= applicable_required)
) STRICT;

-- coverage_slots -> 分母明细（每个必答 slot 一行，可复算覆盖率）
-- DR-C03：denominator_included=0 表示该 required slot 被授权标 N/A，单列不缩分母。
CREATE TABLE coverage_slots (
  coverage_report_id      TEXT    NOT NULL
                                  REFERENCES coverage_reports(coverage_report_id) ON DELETE CASCADE,
  slot_id                 TEXT    NOT NULL,
  unit_id                 TEXT,
  required                INTEGER NOT NULL CHECK (required IN (0,1)),
  status                  TEXT    NOT NULL
                                  CHECK (status IN ('covered','partial','missing','stale','disputed',
                                                    'not_applicable')),
  claim_refs_json         TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(claim_refs_json)),
  reason                  TEXT,
  na_reason_code          TEXT    CHECK (na_reason_code IS NULL
                                         OR na_reason_code IN ('out_of_scope_confirmed',
                                                               'archetype_not_applicable',
                                                               'jurisdiction_not_applicable',
                                                               'entity_not_applicable')),
  na_authorized_by        TEXT,
  denominator_included    INTEGER NOT NULL DEFAULT 1 CHECK (denominator_included IN (0,1)),
  PRIMARY KEY (coverage_report_id, slot_id),
  CHECK (status <> 'not_applicable'
         OR (na_reason_code IS NOT NULL AND na_authorized_by IS NOT NULL
             AND denominator_included = 0))
) STRICT;

-- knowledge_gaps -> research.schema.json#/$defs/gap_report（slot_results 的缺口视图，DR-A37）
CREATE TABLE knowledge_gaps (
  gap_id               TEXT    PRIMARY KEY,
  gap_report_id        TEXT,
  workspace_id         TEXT    NOT NULL REFERENCES workspaces(workspace_id) ON DELETE RESTRICT,
  run_id               TEXT    NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
  spec_revision        INTEGER NOT NULL CHECK (spec_revision >= 1),
  unit_id              TEXT,
  slot_id              TEXT,
  reason_code          TEXT    NOT NULL,
  description          TEXT    NOT NULL,
  severity             TEXT    NOT NULL DEFAULT 'major'
                               CHECK (severity IN ('blocker','major','minor')),
  route                TEXT    NOT NULL CHECK (route IN ('research','compile','human','none')),
  created_at           TEXT    NOT NULL,
  resolved_by_release_id TEXT  REFERENCES releases(release_id) ON DELETE RESTRICT
) STRICT;

-- =============================================================================
-- §10. 视图（供 L0 断言与运维复算；不是事实源）
-- =============================================================================

-- 每个 run 的 Task 级预算额度（来自冻结的 spec revision）。
CREATE VIEW v_run_budget_limits AS
SELECT
  r.run_id                AS run_id,
  r.workspace_id          AS workspace_id,
  r.task_id               AS task_id,
  r.spec_revision         AS spec_revision,
  rs.max_units            AS max_units,
  rs.max_search_calls     AS max_search_calls,
  rs.max_fetch_attempts   AS max_fetch_attempts,
  rs.max_model_calls      AS max_model_calls,
  rs.max_verifier_rounds  AS max_verifier_rounds,
  rs.max_elapsed_seconds  AS max_elapsed_seconds
FROM runs r
JOIN research_specs rs
  ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision;

-- 每个 run × 科目的账本汇总（L0-BUD-* 的断言对象）。
-- granted_total = 已授权（含 reserved/settled/expired_unknown 的 reserved_amount 之和）
-- outstanding   = 尚未结算的预留（崩溃回收扫描的对象）
CREATE VIEW v_budget_usage AS
SELECT
  run_id                                                                   AS run_id,
  subject                                                                  AS subject,
  SUM(reserved_amount)                                                     AS granted_total,
  -- committed_total：已消耗的保守口径 = Σ max(reserved, coalesce(settled,0))
  -- （结算实际值可能高于预留，超发检测必须用这个口径，不能用 settled_total）
  SUM(MAX(reserved_amount, COALESCE(settled_amount, 0)))                   AS committed_total,
  SUM(CASE WHEN status = 'reserved' THEN reserved_amount ELSE 0 END)       AS outstanding,
  SUM(CASE WHEN status = 'settled' THEN settled_amount ELSE 0 END)         AS settled_total,
  SUM(CASE WHEN status = 'expired_unknown' THEN settled_amount ELSE 0 END) AS expired_unknown_total,
  COUNT(*)                                                                 AS ledger_rows
FROM budget_ledger
GROUP BY run_id, subject;

-- 覆盖率复算视图（DR-C03：分母 = required 且 denominator_included=1 的 slot 数）。
CREATE VIEW v_coverage_recomputed AS
SELECT
  cs.coverage_report_id                                                  AS coverage_report_id,
  SUM(CASE WHEN cs.required = 1 AND cs.denominator_included = 1 THEN 1 ELSE 0 END) AS applicable_required,
  SUM(CASE WHEN cs.required = 1 AND cs.denominator_included = 1
            AND cs.status = 'covered' THEN 1 ELSE 0 END)                 AS covered_required,
  SUM(CASE WHEN cs.status = 'not_applicable' THEN 1 ELSE 0 END)          AS not_applicable
FROM coverage_slots cs
GROUP BY cs.coverage_report_id;

-- =============================================================================
-- §11. 触发器：append-only / 不可原地覆盖 / 发布护栏 / 不变量
-- =============================================================================

-- (1) events append-only（WF03 / 05 §9）。UPDATE 与 DELETE 都必须被拒绝。
CREATE TRIGGER trg_events_append_only_update
BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'events 是 append-only：禁止 UPDATE（migration 001 / WF03）');
END;

CREATE TRIGGER trg_events_append_only_delete
BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'events 是 append-only：禁止 DELETE（migration 001 / WF03）');
END;

-- (2) 版本化对象禁止原地覆盖历史 revision（DR-A24 / DR-B03）。
--     规则：只有「当前最大 revision」行允许被更新（例如补 lifecycle 快照），
--     任何低 revision 行的 UPDATE 一律 ABORT。
CREATE TRIGGER trg_claim_revisions_no_inplace_low_update
BEFORE UPDATE ON claim_revisions
WHEN OLD.revision < (SELECT MAX(revision) FROM claim_revisions WHERE claim_id = OLD.claim_id)
BEGIN
  SELECT RAISE(ABORT, 'claim_revisions 低 revision 行不可原地覆盖：必须追加新 revision（DR-A24）');
END;

CREATE TRIGGER trg_entity_revisions_no_inplace_low_update
BEFORE UPDATE ON entity_revisions
WHEN OLD.revision < (SELECT MAX(revision) FROM entity_revisions WHERE entity_id = OLD.entity_id)
BEGIN
  SELECT RAISE(ABORT, 'entity_revisions 低 revision 行不可原地覆盖：必须追加新 revision（DR-A24）');
END;

CREATE TRIGGER trg_evidence_bindings_no_inplace_low_update
BEFORE UPDATE ON evidence_bindings
WHEN OLD.revision < (SELECT MAX(revision) FROM evidence_bindings WHERE binding_id = OLD.binding_id)
BEGIN
  SELECT RAISE(ABORT, 'evidence_bindings 低 revision 行不可原地覆盖：必须追加新 revision（DR-A24）');
END;

-- (3) claims.revision 由 revision 行维护（保证 claims.revision = MAX(claim_revisions.revision)）。
CREATE TRIGGER trg_claim_revisions_bump_current_revision
AFTER INSERT ON claim_revisions
BEGIN
  UPDATE claims
     SET revision = NEW.revision,
         updated_at = NEW.recorded_at
   WHERE claim_id = NEW.claim_id
     AND NEW.revision > revision;
END;

CREATE TRIGGER trg_claim_revisions_block_delete
BEFORE DELETE ON claim_revisions
BEGIN
  SELECT RAISE(ABORT, 'claim_revisions 不可删除：历史 revision 是依赖 hash 的依据（DR-A24）');
END;

CREATE TRIGGER trg_entity_revisions_bump_current_revision
AFTER INSERT ON entity_revisions
BEGIN
  UPDATE entities
     SET current_revision = NEW.revision,
         updated_at = NEW.recorded_at
   WHERE entity_id = NEW.entity_id
     AND NEW.revision > current_revision;
END;

-- (4) 「已发布」语义只能由发布事务写入（DR-B04 / DR-B07 / WF09）。
--     发布事务打开 publish_guard 后，这些 UPDATE 才被允许。
CREATE TRIGGER trg_claims_lifecycle_release_only
BEFORE UPDATE OF lifecycle_status, maturity, published_in_release_id ON claims
WHEN NOT EXISTS (SELECT 1 FROM publish_guard WHERE guard_id = 1)
 AND (OLD.lifecycle_status        IS NOT NEW.lifecycle_status
   OR OLD.maturity                IS NOT NEW.maturity
   OR OLD.published_in_release_id IS NOT NEW.published_in_release_id)
BEGIN
  SELECT RAISE(ABORT,
    'claims 的 lifecycle_status/maturity/published_in_release_id 只能由发布事务写入：'
    || '必须在同一事务内先 INSERT publish_guard（DR-B04/DR-B07）');
END;

CREATE TRIGGER trg_entities_status_release_only
BEFORE UPDATE OF status, published_in_release_id ON entities
WHEN NOT EXISTS (SELECT 1 FROM publish_guard WHERE guard_id = 1)
 AND (OLD.status                  IS NOT NEW.status
   OR OLD.published_in_release_id IS NOT NEW.published_in_release_id)
BEGIN
  SELECT RAISE(ABORT,
    'entities.status/published_in_release_id 只能由发布事务写入（DR-B06/DR-B07）：'
    || 'provisional -> published 需 publish_guard');
END;

-- (5) 不可变表（DR-B07 / WF13 / RP05）。
CREATE TRIGGER trg_releases_immutable_update
BEFORE UPDATE ON releases
BEGIN
  SELECT RAISE(ABORT, 'releases 不可变：只能追加新 release 并 CAS 更新 current_release（DR-B07/WF13）');
END;

CREATE TRIGGER trg_releases_immutable_delete
BEFORE DELETE ON releases
BEGIN
  SELECT RAISE(ABORT, 'releases 不可删除：历史视图必须可复现（WF12/WF13）');
END;

CREATE TRIGGER trg_scopes_immutable_update
BEFORE UPDATE ON scopes
BEGIN
  SELECT RAISE(ABORT, 'scopes 不可原地修改：改范围必须产生新 scope_id（DR-A24 闭包引用）');
END;

CREATE TRIGGER trg_snapshots_immutable_update
BEFORE UPDATE OF content_hash, storage_ref, derived_from_snapshot_id ON snapshots
BEGIN
  SELECT RAISE(ABORT, 'snapshots 内容不可变：重新抓取必须产生新 snapshot_id（D05/RP07）');
END;

-- (6) 预算不超发（DR-C01 / WF02）：
--     任一计数的「已授权总额 + 本次预留」不得超过冻结 spec 的全局额度。
CREATE TRIGGER trg_budget_ledger_no_overspend_search
BEFORE INSERT ON budget_ledger
WHEN NEW.subject = 'search'
 AND COALESCE((SELECT granted_total FROM v_budget_usage
                WHERE run_id = NEW.run_id AND subject = NEW.subject), 0) + NEW.reserved_amount
   > COALESCE((SELECT l.max_search_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger: subject=search 超过 Task 级 max_search_calls（DR-C01/WF02）');
END;

CREATE TRIGGER trg_budget_ledger_no_overspend_fetch
BEFORE INSERT ON budget_ledger
WHEN NEW.subject = 'fetch'
 AND COALESCE((SELECT granted_total FROM v_budget_usage
                WHERE run_id = NEW.run_id AND subject = NEW.subject), 0) + NEW.reserved_amount
   > COALESCE((SELECT l.max_fetch_attempts FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger: subject=fetch 超过 Task 级 max_fetch_attempts（DR-C01/WF02）');
END;

CREATE TRIGGER trg_budget_ledger_no_overspend_model
BEFORE INSERT ON budget_ledger
WHEN NEW.subject = 'model'
 AND COALESCE((SELECT granted_total FROM v_budget_usage
                WHERE run_id = NEW.run_id AND subject = NEW.subject), 0) + NEW.reserved_amount
   > COALESCE((SELECT l.max_model_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger: subject=model 超过 Task 级 max_model_calls（DR-C01/WF02）');
END;

CREATE TRIGGER trg_budget_ledger_no_overspend_verifier
BEFORE INSERT ON budget_ledger
WHEN NEW.subject = 'verifier_round'
 AND COALESCE((SELECT granted_total FROM v_budget_usage
                WHERE run_id = NEW.run_id AND subject = NEW.subject), 0) + NEW.reserved_amount
   > COALESCE((SELECT l.max_verifier_rounds FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger: subject=verifier_round 超过 Task 级 max_verifier_rounds（DR-C01/DR-C03）');
END;

-- token 科目：budget_limits 里是 max_input_output_tokens，需从 budget_json 直接取。
CREATE TRIGGER trg_budget_ledger_no_overspend_token
BEFORE INSERT ON budget_ledger
WHEN NEW.subject = 'token'
 AND COALESCE((SELECT granted_total FROM v_budget_usage
                WHERE run_id = NEW.run_id AND subject = NEW.subject), 0) + NEW.reserved_amount
   > COALESCE((SELECT CAST(json_extract(rs.budget_json, '$.max_input_output_tokens') AS INTEGER)
                 FROM runs r JOIN research_specs rs
                   ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision
                WHERE r.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger: subject=token 超过 Task 级 max_input_output_tokens（DR-C01/DR-C06）');
END;

-- (7) Unit 分配求和 ≤ Task 全局额度（DR-C01：「每 Unit × 每计数项的整数向量」）。
CREATE TRIGGER trg_units_allocation_search_within_global
BEFORE INSERT ON units
WHEN COALESCE((SELECT SUM(CAST(json_extract(budget_allocation_json,'$.max_search_calls') AS INTEGER))
                 FROM units WHERE run_id = NEW.run_id), 0)
   + COALESCE(CAST(json_extract(NEW.budget_allocation_json,'$.max_search_calls') AS INTEGER), 0)
   > COALESCE((SELECT l.max_search_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'units: Σ max_search_calls 超过 Task 级 max_search_calls（DR-C01）');
END;

CREATE TRIGGER trg_units_allocation_fetch_within_global
BEFORE INSERT ON units
WHEN COALESCE((SELECT SUM(CAST(json_extract(budget_allocation_json,'$.max_fetch_attempts') AS INTEGER))
                 FROM units WHERE run_id = NEW.run_id), 0)
   + COALESCE(CAST(json_extract(NEW.budget_allocation_json,'$.max_fetch_attempts') AS INTEGER), 0)
   > COALESCE((SELECT l.max_fetch_attempts FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'units: Σ max_fetch_attempts 超过 Task 级 max_fetch_attempts（DR-C01）');
END;

-- (8) 计数字段非负（防负预留绕过上限）。
CREATE TRIGGER trg_budget_ledger_no_negative_settlement
BEFORE UPDATE OF settled_amount ON budget_ledger
WHEN NEW.settled_amount IS NOT NULL AND NEW.settled_amount < 0
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger.settled_amount 不得为负（DR-M11）');
END;

-- (9) 幂等键不可复用为不同 receipt（DR-O05）：
--     同一 (workspace_id, idempotency_key) 的 payload_digest 不可被改写。
CREATE TRIGGER trg_idempotency_immutable
BEFORE UPDATE ON idempotency
BEGIN
  SELECT RAISE(ABORT, 'idempotency 行不可改写：键命中但 digest 不符必须返回 IDEMPOTENCY_CONFLICT（DR-O05）');
END;

-- =============================================================================
-- §12. 索引
-- =============================================================================

CREATE INDEX idx_scopes_workspace            ON scopes(workspace_id);
CREATE INDEX idx_sources_family              ON sources(workspace_id, source_family_id);
CREATE INDEX idx_snapshots_source            ON snapshots(source_id, retrieved_at);
CREATE INDEX idx_snapshots_derived_from      ON snapshots(derived_from_snapshot_id);
CREATE INDEX idx_evidence_snapshot           ON evidence(snapshot_id);
CREATE INDEX idx_evidence_status             ON evidence(workspace_id, status);

CREATE INDEX idx_entities_type_status        ON entities(workspace_id, entity_type, status);
CREATE INDEX idx_claim_revisions_claim       ON claim_revisions(claim_id, revision);
CREATE INDEX idx_claims_status               ON claims(workspace_id, lifecycle_status);
CREATE INDEX idx_claims_scope                ON claims(scope_id);
CREATE INDEX idx_bindings_claim              ON evidence_bindings(claim_id, claim_revision);
CREATE INDEX idx_bindings_evidence           ON evidence_bindings(evidence_id);
CREATE INDEX idx_inferences_conclusion       ON inferences(conclusion_claim_id, conclusion_revision);
CREATE INDEX idx_conflicts_subject_a         ON conflicts(subject_a_claim_id);

CREATE INDEX idx_tasks_workspace             ON tasks(workspace_id, status);
CREATE INDEX idx_runs_task                   ON runs(task_id, spec_revision);
CREATE INDEX idx_runs_state                  ON runs(workspace_id, state);
CREATE INDEX idx_units_run                   ON units(run_id, status);
CREATE INDEX idx_answer_slots_unit           ON answer_slots(unit_id);
CREATE INDEX idx_artifacts_run               ON stage_artifacts(run_id, stage, attempt);
CREATE INDEX idx_events_run_seq              ON events(run_id, seq);
CREATE INDEX idx_events_type                 ON events(workspace_id, event_type, recorded_at);
CREATE INDEX idx_ledger_run_subject          ON budget_ledger(run_id, subject, status);
CREATE INDEX idx_ledger_reaper               ON budget_ledger(status, expires_at)
  WHERE status = 'reserved';
CREATE INDEX idx_search_logs_run             ON search_logs(run_id, unit_id, round);
CREATE INDEX idx_screening_run_stage         ON screening_decisions(run_id, stage, decision);
CREATE INDEX idx_screening_snapshot          ON screening_decisions(snapshot_id);
CREATE INDEX idx_gate_results_subject        ON gate_results(subject_kind, subject_id, subject_revision);
CREATE INDEX idx_gate_results_run            ON gate_results(run_id, gate_id);

CREATE INDEX idx_patches_base_release        ON patches(workspace_id, base_release_id);
CREATE INDEX idx_patch_ops_patch             ON patch_ops(patch_id, op_index);
CREATE INDEX idx_verifications_patch         ON verifications(patch_id);
CREATE INDEX idx_verif_decisions_report      ON verification_decisions(report_id);
CREATE INDEX idx_human_reviews_patch         ON human_reviews(patch_id, reviewed_at);
CREATE INDEX idx_releases_parent             ON releases(parent_release_id);
CREATE INDEX idx_release_members_member      ON release_members(member_kind, member_id, member_revision);
CREATE INDEX idx_receipts_key                ON receipts(workspace_id, idempotency_key);
CREATE INDEX idx_staging_run                 ON staging_ops(run_id, status);

CREATE INDEX idx_coverage_reports_run        ON coverage_reports(run_id, spec_revision);
CREATE INDEX idx_coverage_slots_report       ON coverage_slots(coverage_report_id, status);
CREATE INDEX idx_knowledge_gaps_run          ON knowledge_gaps(run_id, spec_revision, route);

-- =============================================================================
-- §13. 版本标记
-- =============================================================================

PRAGMA user_version = 1;

-- =============================================================================
-- §14. 表 → schema 映射表
-- =============================================================================
--
-- [运行侧]
--   workspaces         —（无对应 schema；workspace 是 v1 新增的隔离边界，DR-N10）
--   tasks              — research.schema.json#/$defs/research_spec.task_id（宿主对象）
--                        + trigger{type,ref} / original_request / decision_context
--   research_specs     — research.schema.json#/$defs/research_spec（整对象；
--                        budget_json → common.schema.json#/$defs/budget_limits）
--   runs               — common.schema.json#/$defs/run_state / stop_reason / outcome
--                        + DR-M03 的 base/produced release 分离
--   units              — research.schema.json#/$defs/research_unit
--                        （required_answer_slots 外移到 answer_slots 以支持分母复算）
--   answer_slots       — research.schema.json#/$defs/answer_slot（+ DR-C03 的 N/A 授权列）
--   stage_artifacts    —（无对应 schema；05 §3 的 artifact envelope，DR-M04）
--   artifact_blobs     — evidence.schema.json#/$defs/snapshot.storage_ref / content_hash
--   events             —（无对应 schema；05 §9 事件流，append-only）
--   budget_ledger      — common.schema.json#/$defs/budget_limits（执行侧账本，DR-M11）
--   search_logs        —（04 §检索日志；DR-C08 PRISMA identified 计数）
--   screening_decisions—（04 §筛选决定；DR-C08 五阶段 + 双人裁定）
--   gate_results       — common.schema.json#/$defs/verdict / issue_reason_code
--                        + release.schema.json#/$defs/issue（G0–G6 审计产物，DR-O03）
--
-- [知识侧]
--   entities           —（实体身份；DR-B06 的 provisional/published/deprecated）
--   entity_revisions   —（实体属性版本；DR-A24 版本化引用）
--   entity_type_registry — ontology/entity-types.json 的 (type_id, registry_version) 快照
--   scopes             — scope.schema.json（整对象：dimensions/conditions/valid_time）
--   claims             — claim.schema.json 的 claim_id/revision/claim_type/polarity/
--                        modality/scope_id/causal_claim/lifecycle（指针与当前态）
--   claim_revisions    — claim.schema.json 整对象（expression → #/$defs/expression；
--                        statistical_basis → #/$defs/statistical_basis；
--                        normative_basis → #/$defs/normative_basis；
--                        derivation → #/$defs/derivation（含 generalization_warrant）；
--                        lifecycle → #/$defs/lifecycle）
--   sources            — evidence.schema.json#/$defs/source
--   snapshots          — evidence.schema.json#/$defs/snapshot
--   evidence           — evidence.schema.json#/$defs/evidence
--   evidence_bindings  — evidence.schema.json#/$defs/evidence_binding（binding_id+revision）
--   inferences         — claim.schema.json#/$defs/derivation（method=inference 的独立对象）
--   conflicts          — patch.schema.json#/$defs/conflict_report.conflicts[]
--
-- [发布侧]
--   patches            — patch.schema.json（整对象；operations 外移到 patch_ops）
--   patch_ops          — patch.schema.json#/$defs/operation
--   verifications      — release.schema.json#/$defs/verification_report
--   verification_decisions — release.schema.json#/$defs/decision
--   human_reviews      — release.schema.json#/$defs/human_review
--   releases           — release.schema.json#/$defs/knowledge_release
--                        （closure_refs → #/$defs/closure_refs；同时展开到 release_members）
--   release_members    — release.schema.json#/$defs/closure_refs 的行式表达（DR-B04）
--   staging_ops        —（无对应 schema；DR-M10 隔离区）
--   receipts           — release.schema.json#/$defs/no_change_receipt（DR-M03/M09）
--   idempotency        —（无对应 schema；DR-B07 UNIQUE + DR-O05 payload_digest）
--   current_release    —（无对应 schema；DR-B07 CAS 指针，(workspace_id) 主键单行）
--   publish_guard      —（无对应 schema；发布事务护栏令牌，见 §11(4)）
--
-- [覆盖侧]
--   cq_registry        — ontology/CQ 清单（CQ01–CQ20；DR-A34/A15）
--   coverage_reports   — research.schema.json#/$defs/coverage_report
--                        （+ denominator_hash / coverage_ratio 两列为 DR-C03 补列）
--   coverage_slots     — research.schema.json#/$defs/coverage_report.slots[]
--   knowledge_gaps     — research.schema.json#/$defs/gap_report.slot_results[]（DR-A37）
--
-- [视图]
--   v_run_budget_limits — research.schema.json#/$defs/budget_limits（按 run 展开）
--   v_budget_usage      — budget_ledger 的科目汇总（L0-BUD-* 断言对象）
--   v_coverage_recomputed — research.schema.json#/$defs/coverage_report.coverage（复算）
--
-- =============================================================================
-- §15. 已知 schema 缺口（不在本迁移内「修复」，仅在 DB 侧补列并登记）
-- =============================================================================
--   (a) research.schema.json#/$defs/coverage_report 缺 denominator_hash / coverage_ratio
--       → 本迁移 coverage_reports 多出两列（DR-C03 要求可复算分母）。
--   (b) 无 contracts/canonical-json.md：dependency_hash / content_hash / manifest_hash /
--       payload_digest 的规范化算法尚未冻结，DB 只校验 `sha256:` + 64 位十六进制长度。
--   (c) 无 template registry（claim.schema.json#/$defs/expression 的 template 分支
--       引用了未注册的 template_id）→ P01 对 template 表达式的校验目前无权威清单。
--   (d) claim.derivation.method 枚举无 induction/analogy（DR-A27 要求 C08 = induction）
--       → fixture 只能建模为 synthesis，见 fixtures/synthetic-manufacturing/claims.json。
--   (e) common.schema.json#/$defs/claim_status 中 disputed / conflicted 双态已采用
--       （DR-A05 建议方案），但状态迁移表（03 状态机附录）尚未落地到 spec/v1。
-- =============================================================================