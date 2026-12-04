// src/core/store.mjs — P2a-01  repository 基础层（seam：openStore / migrate / appendEvent）
//
// 规格依据：
//   spec/v1/migrations/README.md（单事务、foreign_key_check、禁止降级、user_version=最大编号）
//   spec/v1/tests/L0.md §6/§7/§8（MIG/EV/PT 断言对象为持久化 DB 状态）
//   contracts/publish-transaction.md §1（WAL / busy_timeout=5000 / synchronous=FULL / foreign_keys=ON）
//
// 纪律：无网络、无模型、无第三方依赖（node:sqlite / node:fs / node:crypto）。
// 本模块不做任何业务判断；状态迁移见 state-machine.mjs，发布事务见 P2a-06。

import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const MIG_DIR = join(ROOT, 'spec/v1/migrations')

// 迁移清单：user_version = 最大编号（migrations/README.md 规则 1）
const MIGRATIONS = [
  { version: 1, file: '001_init.sql' },
  { version: 2, file: '002_p1_1_revisions.sql' },
  { version: 3, file: '003_run_resume_target.sql' },
  { version: 4, file: '004_budget_ledger_v2_gates.sql' },
  { version: 5, file: '005_gate_verdict.sql' },
  { version: 6, file: '006_gate_bindings.sql' },
  { version: 7, file: '007_receipt_run_lifecycle.sql' },
  { version: 8, file: '008_research_requests.sql' },
  { version: 9, file: '009_research_request_quota.sql' },
  { version: 10, file: '010_research_request_reservation.sql' },
  { version: 11, file: '011_deliverables.sql' },
  { version: 12, file: '012_review_requests.sql' },
  { version: 13, file: '013_evidence_discipline.sql' },
  { version: 14, file: '014_methodology_and_conflicts.sql' },
  { version: 15, file: '015_relations_and_telemetry.sql' },
]
export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

const pragmaVersion = (db) => db.prepare('PRAGMA user_version').get().user_version

/**
 * 把 db 迁移到 targetVersion（默认最新）。
 * - 每个迁移单事务执行；失败整体回滚（不留半迁移 schema）。
 * - 已应用的版本跳过（幂等）；current > target 或 current > 已知最大 → fail-closed（禁止降级）。
 * - 每个迁移后 PRAGMA foreign_key_check 必须 0 行，user_version 必须等于该迁移编号。
 * 注意：生产执行前必须先 VACUUM INTO 备份（README 规则 2）；:memory: 与测试库无需备份。
 */
function pendingMigrations(cur, targetVersion) {
  if (cur > LATEST_VERSION) {
    throw Object.assign(new Error(`user_version ${cur} > 代码预期 ${LATEST_VERSION}：禁止降级（fail-closed）`), { code: 'MIGRATION_DOWNGRADE_BLOCKED' })
  }
  if (cur > targetVersion) {
    throw Object.assign(new Error(`user_version ${cur} > 目标 ${targetVersion}：禁止降级`), { code: 'MIGRATION_DOWNGRADE_BLOCKED' })
  }
  return MIGRATIONS.filter(m => m.version > cur && m.version <= targetVersion)
}

function migrationParts(m) {
  const raw = readFileSync(join(MIG_DIR, m.file), 'utf8')
  // 连接级 PRAGMA（journal_mode/foreign_keys/busy_timeout/synchronous）不能在事务内执行
  // （SQLite: "Safety level may not be changed inside a transaction"）——事务前执行；
  // 其余 DDL 与 PRAGMA user_version（可事务化）保持在事务内（README 规则 3）。
  const connLines = []
  const txLines = []
  for (const line of raw.split('\n')) {
    if (/^\s*PRAGMA\s+(journal_mode|foreign_keys|busy_timeout|synchronous)\b/i.test(line)) connLines.push(line)
    else txLines.push(line)
  }
  return { connLines, sql: txLines.join('\n') }
}

function assertForeignKeys(db, label) {
  const fk = db.prepare('PRAGMA foreign_key_check').all()
  if (fk.length > 0) throw new Error(`${label} 后 foreign_key_check 非空：${JSON.stringify(fk)}`)
}

export function migrate(db, targetVersion = LATEST_VERSION) {
  const cur = pragmaVersion(db)
  for (const m of pendingMigrations(cur, targetVersion)) {
    const { connLines, sql } = migrationParts(m)
    for (const l of connLines) db.exec(l)
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(sql)
      assertForeignKeys(db, `迁移 ${m.file}`)
      db.exec('COMMIT')
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
    const v = pragmaVersion(db)
    if (v !== m.version) throw new Error(`迁移 ${m.file} 后 user_version=${v}，预期 ${m.version}`)
  }
}

/**
 * 升级多个版本时使用：全部待执行迁移共用一个排他事务，避免升级中途出现
 * 半套 schema 或第二个写者在版本间写入。调用方负责在此之前完成备份。
 */
export function applyMigrationsInTransaction(db, targetVersion = LATEST_VERSION) {
  const cur = pragmaVersion(db)
  const pending = pendingMigrations(cur, targetVersion)
  for (const m of pending) {
    const { sql } = migrationParts(m)
    db.exec(sql)
    assertForeignKeys(db, `迁移 ${m.file}`)
  }
  const v = pragmaVersion(db)
  const expected = pending.length ? pending[pending.length - 1].version : cur
  if (v !== expected) throw new Error(`迁移后 user_version=${v}，预期 ${expected}`)
  return { fromVersion: cur, toVersion: v, applied: pending.map(m => m.file) }
}

export function migrateExclusive(db, targetVersion = LATEST_VERSION) {
  const cur = pragmaVersion(db)
  const pending = pendingMigrations(cur, targetVersion)
  if (pending.length === 0) return { fromVersion: cur, toVersion: cur, applied: [] }
  for (const m of pending) {
    const { connLines } = migrationParts(m)
    for (const l of connLines) db.exec(l)
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = applyMigrationsInTransaction(db, targetVersion)
    db.exec('COMMIT')
    return result
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
    throw e
  }
}

/** 连接级 PRAGMA：升级前由维护连接执行。 */
export function prepareConnection(db) {
  db.exec('PRAGMA foreign_keys=ON')
  db.exec('PRAGMA busy_timeout=5000')
  db.exec('PRAGMA synchronous=FULL')
  db.exec('PRAGMA journal_mode=WAL')
}

/**
 * 业务写入口使用：只接受版本已匹配的库，绝不自动迁移。
 * 取得连接后调用方仍应在写事务内复核版本与工作区。
 */
export function openReadyStore(path) {
  if (!path || path === ':memory:') throw Object.assign(new Error('业务写连接必须指向文件型知识库'), { code: 'SCHEMA_NOT_READY' })
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA foreign_keys=ON')
    db.exec('PRAGMA busy_timeout=5000')
    db.exec('PRAGMA synchronous=FULL')
    db.exec('PRAGMA journal_mode=WAL')
    const version = pragmaVersion(db)
    if (version !== LATEST_VERSION) {
      throw Object.assign(new Error(`库版本 ${version}，需要 ${LATEST_VERSION}；请完成升级后再写入`), { code: 'SCHEMA_NOT_READY', version, expected: LATEST_VERSION })
    }
    return { db, close: () => db.close() }
  } catch (cause) {
    try { db.close() } catch { /* ignore */ }
    throw cause
  }
}

/**
 * 打开（或创建）一个符合发布事务前提的库。
 * 文件型库：WAL；内存库：保持 memory journal。
 * 返回 {db, close}。调用方负责 close。
 */
export function openStore(path = ':memory:') {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys=ON')
  db.exec('PRAGMA busy_timeout=5000')
  db.exec('PRAGMA synchronous=FULL')
  if (path !== ':memory:') db.exec('PRAGMA journal_mode=WAL')
  migrate(db, LATEST_VERSION)
  return { db, close: () => db.close() }
}

/** Open an already initialized store without granting filesystem writes or running migrations. */
export function openQueryStore(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  const version = pragmaVersion(db)
  if (version !== LATEST_VERSION) {
    db.close()
    throw Object.assign(new Error(`查询库版本 ${version}，需要 ${LATEST_VERSION}`), { code: 'QUERY_SCHEMA_UNSUPPORTED' })
  }
  db.exec('PRAGMA busy_timeout=5000')
  return { db, close: () => db.close() }
}

const HASH0 = 'sha256:' + '0'.repeat(64)

/**
 * 引导（genesis）建库：首条 release/patch/run/task/spec 互为引用环（001_init.sql 注释 6）。
 * 必须在同一事务内 PRAGMA defer_foreign_keys=ON 插入，COMMIT 时一次性校验全部外键。
 * 物化 genesis release（release:genesis，seq=1，空清单）+ genesis patch + current_release 指针。
 * 此后 research_specs/runs.base_release_id 指向 release:genesis 才有合法外键目标。
 * 只在 workspace 初始化时执行一次；重复调用会因主键冲突失败（不静默覆盖）。
 */
export function bootstrapGenesis(db, opts) {
  const {
    workspaceId, taskId, runId, specRevision = 1, now,
    spec = {}, workspaceName = 'workspace', modelConfig = {},
    ontologyVersion = '1.0.0', predicateRegistryVersion = '1.3.0', policyVersion = 'policy:default',
  } = opts
  if (!workspaceId || !taskId || !runId || !now) throw new Error('bootstrapGenesis: workspaceId/taskId/runId/now 必填')
  const GR = 'release:genesis', GP = 'patch:genesis'
  db.exec('BEGIN IMMEDIATE')
  db.exec('PRAGMA defer_foreign_keys=ON')
  try {
    db.prepare(`INSERT INTO workspaces(workspace_id,name,ontology_version,predicate_registry_version,policy_version,created_at) VALUES(?,?,?,?,?,?)`)
      .run(workspaceId, workspaceName, ontologyVersion, predicateRegistryVersion, policyVersion, now)
    db.prepare(`INSERT INTO tasks(task_id,workspace_id,original_request,decision_context_json,trigger_type,base_release_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)`)
      .run(taskId, workspaceId, spec.original_request ?? 'genesis', spec.decision_context_json ?? '{}', spec.trigger_type ?? 'demand', GR, now, now)
    db.prepare(`INSERT INTO research_specs(task_id,spec_revision,workspace_id,trigger_type,original_request,decision_context_json,target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,output_requirements_json,base_release_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(taskId, specRevision, workspaceId, spec.trigger_type ?? 'demand', spec.original_request ?? 'genesis', spec.decision_context_json ?? '{}', spec.target_scope_json ?? '{}', spec.knowledge_domains_json ?? '[]', spec.questions_json ?? '[]', spec.eligibility_json ?? '{}', spec.source_policy_id ?? 'policy:default', spec.budget_json ?? '{}', spec.review_policy_id ?? 'policy:default', spec.output_requirements_json ?? '[]', GR, now)
    db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,model_config_json,started_at) VALUES(?,?,?,?,?,?,?)`)
      .run(runId, workspaceId, taskId, specRevision, GR, JSON.stringify(modelConfig), now)
    db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash) VALUES(?,?,?,?,?,?,?,?,?)`)
      .run(GP, workspaceId, runId, GR, ontologyVersion, predicateRegistryVersion, policyVersion, now, HASH0)
    db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(GR, workspaceId, 1, now, GP, '[]', '{}', ontologyVersion, predicateRegistryVersion, policyVersion, HASH0, now)
    db.prepare(`INSERT INTO current_release(workspace_id,release_id,seq,updated_at) VALUES(?,?,?,?)`)
      .run(workspaceId, GR, 1, now)
    db.exec('COMMIT')
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
    throw e
  }
  return { genesisReleaseId: GR, genesisPatchId: GP }
}

/**
 * 追加一条 append-only 事件（EV-01..04）。
 * seq 按 workspace 严格递增（MAX+1）；并发冲突由 UNIQUE(workspace_id,seq) 拦截（EV-03）。
 * 在发布事务/状态迁移中应在 BEGIN IMMEDIATE 内调用以保证 MAX+1 原子性。
 * event_hash/prev_event_hash 链属 P2a-08 崩溃恢复，本阶段留空（不伪造）。
 */
export function appendEvent(db, opts) {
  const {
    workspaceId, eventType, actor, actorType = 'system',
    payload = {}, causationId = null, runId = null, unitId = null,
  } = opts
  if (!workspaceId || !eventType || !actor) throw new Error('appendEvent: workspaceId/eventType/actor 必填')
  const seq = db.prepare('SELECT COALESCE(MAX(seq),0)+1 AS s FROM events WHERE workspace_id=?').get(workspaceId).s
  const wsPart = workspaceId.includes(':') ? workspaceId.slice(workspaceId.indexOf(':') + 1) : workspaceId
  const eventId = `event:${wsPart}.${seq}`
  const recordedAt = opts.now ?? new Date().toISOString()
  db.prepare(
    `INSERT INTO events(event_id,workspace_id,seq,run_id,unit_id,event_type,actor,actor_type,causation_id,payload_json,recorded_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(eventId, workspaceId, seq, runId, unitId, eventType, actor, actorType, causationId, JSON.stringify(payload), recordedAt)
  return { eventId, seq }
}
