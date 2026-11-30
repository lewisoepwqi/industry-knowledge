// P2a-01 store seam — L0#migration / L0#events / PT-07/08
// 规格来源：spec/v1/tests/L0.md §6/§7/§8；断言对象为持久化 DB 状态（L0.md §0.2）。
// 被测公共接口（seam）：src/core/store.mjs 的 openStore / migrate / appendEvent。
// 纪律：固定时钟、无网络、无模型；负例必须断言失败原因片段。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, migrate, appendEvent } from '../../../src/core/store.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const MIG = join(ROOT, 'spec/v1/migrations')
const T0 = '2026-11-30T00:00:00Z'
const HASH0 = 'sha256:' + '0'.repeat(64)
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const common = JSON.parse(readFileSync(join(ROOT, 'spec/v1/schemas/common.schema.json'), 'utf8'))
const ORIGIN = common.$defs.source_origin.enum[0]
const ROLE = common.$defs.source_role.enum[0]

const sql001 = readFileSync(join(MIG, '001_init.sql'), 'utf8')
const sql002 = readFileSync(join(MIG, '002_p1_1_revisions.sql'), 'utf8')
const count = (db, t) => db.prepare('SELECT count(*) n FROM sqlite_master WHERE type=?').get(t).n

function seedBase(db) {
  db.prepare(`INSERT INTO workspaces(workspace_id,name,ontology_version,predicate_registry_version,policy_version,created_at) VALUES(?,?,?,?,?,?)`)
    .run(WS, 'test', '1.0.0', '1.2.0', 'policy:test', T0)
  db.prepare(`INSERT INTO tasks(task_id,workspace_id,original_request,decision_context_json,trigger_type,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`)
    .run(TASK, WS, 'test request', '{}', 'demand', T0, T0)
  db.prepare(`INSERT INTO research_specs(task_id,spec_revision,workspace_id,trigger_type,original_request,decision_context_json,target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,output_requirements_json,base_release_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(TASK, 1, WS, 'demand', 'test request', '{}', '{}', '[]', '[]', '{}', 'policy:test', '{}', 'policy:test', '[]', 'release:empty', T0)
  db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,?,?,?)`)
    .run(RUN, WS, TASK, 1, 'release:empty', T0)
}
function seedScope(db, id = 'scope:test') {
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run(id, WS, '{}', '{}', '{}', HASH0, T0)
}
function seedClaim(db, id = 'claim:test') {
  seedScope(db)
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, 'descriptive', 'positive', 'actual', 'scope:test', 'direct_extraction', T0, T0)
}
function seedSourceSnapshot(db) {
  db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
    .run('source:test', WS, 'family:test', ORIGIN, ROLE, '{}', T0)
  db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('snapshot:test', WS, 'source:test', T0, HASH0, 'text/plain', 'test', '1.0.0', 'blob:test')
}
function seedPatch(db, id = 'patch:test') {
  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, RUN, 'release:empty', '1.0.0', '1.2.0', 'policy:test', T0, HASH0)
}
function seedRelease(db, id = 'release:test', patchId = 'patch:test') {
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, 1, T0, patchId, '[]', '{}', '1.0.0', '1.2.0', 'policy:test', HASH0, T0)
}
const fresh = () => { const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON'); return db }

// ---------- L0#migration ----------
test('MIG-01 001 空库执行：41 表 / 23 触发器 / 3 视图 / 103 索引 / user_version=1', () => {
  const db = fresh(); migrate(db, 1)
  assert.equal(count(db, 'table'), 41)
  assert.equal(count(db, 'trigger'), 23)
  assert.equal(count(db, 'view'), 3)
  assert.equal(count(db, 'index'), 103)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1)
  db.close()
})

test('MIG-02 文件型库 PRAGMA：v2 / foreign_keys=1 / busy_timeout=5000 / wal / synchronous=FULL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-p2a01-'))
  const store = openStore(join(dir, 'test.sqlite'))
  const g = (p) => store.db.prepare(`PRAGMA ${p}`).get()
  assert.equal(g('user_version').user_version, 2)
  assert.equal(g('foreign_keys').foreign_keys, 1)
  assert.equal(g('busy_timeout').busy_timeout, 5000)
  assert.equal(g('journal_mode').journal_mode, 'wal')
  assert.equal(g('synchronous').synchronous, 2)
  store.close()
})

test('MIG-03 defer_foreign_keys 单事务插入链可提交；current_release 恰一行', () => {
  const db = fresh(); migrate(db, 2)
  db.exec('PRAGMA defer_foreign_keys=ON')
  db.exec('BEGIN')
  seedBase(db); seedPatch(db); seedRelease(db)
  db.prepare(`INSERT INTO current_release(workspace_id,release_id,seq,updated_at) VALUES(?,?,?,?)`).run(WS, 'release:test', 1, T0)
  db.exec('COMMIT')
  assert.equal(db.prepare('SELECT count(*) n FROM current_release').get().n, 1)
  db.close()
})

test('MIG-04 已迁移库再执行同一 SQL 明确失败；user_version 不变', () => {
  const db = fresh(); migrate(db, 2)
  assert.throws(() => db.exec(sql001), /already exists/)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
  db.close()
})

test('MIG-05 release 引用不存在 patch_id → FOREIGN KEY constraint failed', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  assert.throws(() => seedRelease(db, 'release:ghost', 'patch:ghost'), /FOREIGN KEY constraint failed/)
  db.close()
})

test('MIG-06 claim_revisions rev1/2 → claims.revision=2；DELETE revision 被拒', () => {
  const db = fresh(); migrate(db, 2); seedBase(db); seedClaim(db)
  const ins = db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  ins.run('claim:test', 1, WS, 'descriptive', '{}', 'positive', 'actual', 'scope:test', '{}', '{}', HASH0, '1.0.0', '1.2.0', T0)
  ins.run('claim:test', 2, WS, 'descriptive', '{}', 'positive', 'actual', 'scope:test', '{}', '{}', HASH0, '1.0.0', '1.2.0', T0)
  assert.equal(db.prepare('SELECT revision FROM claims WHERE claim_id=?').get('claim:test').revision, 2)
  assert.throws(() => db.prepare('DELETE FROM claim_revisions WHERE claim_id=? AND revision=1').run('claim:test'), /不可删除/)
  db.close()
})

test('MIG-07 低 revision 行 UPDATE 被拒；最大 revision 行 UPDATE 允许', () => {
  const db = fresh(); migrate(db, 2); seedBase(db); seedClaim(db)
  const ins = db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  ins.run('claim:test', 1, WS, 'descriptive', '{}', 'positive', 'actual', 'scope:test', '{}', '{}', HASH0, '1.0.0', '1.2.0', T0)
  ins.run('claim:test', 2, WS, 'descriptive', '{}', 'positive', 'actual', 'scope:test', '{}', '{}', HASH0, '1.0.0', '1.2.0', T0)
  assert.throws(() => db.prepare('UPDATE claim_revisions SET expression_json=? WHERE claim_id=? AND revision=1').run('{"x":1}', 'claim:test'), /低 revision/)
  db.prepare('UPDATE claim_revisions SET expression_json=? WHERE claim_id=? AND revision=2').run('{"x":1}', 'claim:test')
  db.close()
})

test('MIG-08 releases/scopes/snapshots 不可变（UPDATE 被拒）', () => {
  const db = fresh(); migrate(db, 2); seedBase(db); seedPatch(db); seedRelease(db); seedScope(db, 'scope:imm'); seedSourceSnapshot(db)
  for (const trg of ['trg_releases_immutable_update', 'trg_scopes_immutable_update', 'trg_snapshots_immutable_update']) {
    assert.equal(db.prepare('SELECT count(*) n FROM sqlite_master WHERE type=? AND name=?').get('trigger', trg).n, 1, trg)
  }
  assert.throws(() => db.prepare('UPDATE releases SET seq=9 WHERE release_id=?').run('release:test'), /immutable|不可变|禁止/)
  assert.throws(() => db.prepare('UPDATE scopes SET dimensions_json=? WHERE scope_id=?').run('{}', 'scope:imm'), /immutable|不可变|禁止/)
  assert.throws(() => db.prepare('UPDATE snapshots SET content_hash=? WHERE snapshot_id=?').run(HASH0, 'snapshot:test'), /immutable|不可变|禁止/)
  db.close()
})

test('MIG-09 entity_type_registry 为空时插 entities → 外键拒绝', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  assert.throws(() => db.prepare(`INSERT INTO entities(entity_id,workspace_id,entity_type,entity_type_registry_version,canonical_name,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`)
    .run('ent:test', WS, 'Industry', '1.0.0', '测试', T0, T0), /FOREIGN KEY constraint failed/)
  db.close()
})

test('MIG-10 迁移后 foreign_key_check 0 行', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  db.close()
})

// ---------- L0#events ----------
test('EV-01 events UPDATE 被拒（append-only），原行不变', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  appendEvent(db, { workspaceId: WS, eventType: 'run_started', actor: 'system', actorType: 'system' })
  assert.throws(() => db.prepare('UPDATE events SET actor=? WHERE seq=1').run('tamper'), /append-only/)
  assert.equal(db.prepare('SELECT actor FROM events WHERE seq=1').get().actor, 'system')
  db.close()
})

test('EV-02 events DELETE 被拒，行仍在', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  appendEvent(db, { workspaceId: WS, eventType: 'run_started', actor: 'system', actorType: 'system' })
  assert.throws(() => db.prepare('DELETE FROM events WHERE seq=1').run(), /append-only/)
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n, 1)
  db.close()
})

test('EV-03 重复 seq 被拒（UNIQUE workspace_id,seq）', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  appendEvent(db, { workspaceId: WS, eventType: 'run_started', actor: 'system', actorType: 'system' })
  assert.throws(() => db.prepare(`INSERT INTO events(event_id,workspace_id,seq,event_type,actor,actor_type,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('event:dup', WS, 1, 'run_started', 'system', 'system', T0), /UNIQUE constraint failed/)
  db.close()
})

test('EV-04 appendEvent 序列严格递增；causation_id 指向已存在事件', () => {
  const db = fresh(); migrate(db, 2); seedBase(db)
  const e1 = appendEvent(db, { workspaceId: WS, eventType: 'run_started', actor: 'system', actorType: 'system' })
  const e2 = appendEvent(db, { workspaceId: WS, eventType: 'stage_completed', actor: 'system', actorType: 'system', causationId: e1.eventId })
  assert.equal(e1.seq, 1); assert.equal(e2.seq, 2)
  const rows = db.prepare('SELECT seq, causation_id FROM events ORDER BY seq').all()
  assert.deepEqual(rows.map(r => r.seq), [1, 2])
  assert.equal(rows[1].causation_id, e1.eventId)
  db.close()
})

// EV-05（视图重建只读 releases/release_members，事件流不参与事实推导）属 P2a-06 rebuild_view，见 p2a-06。

// ---------- PT-07 / PT-08（发布护栏） ----------
test('PT-07 未打开 publish_guard 直接写 claims.lifecycle_status → 触发器拒绝', () => {
  const db = fresh(); migrate(db, 2); seedBase(db); seedClaim(db)
  assert.throws(() => db.prepare('UPDATE claims SET lifecycle_status=? WHERE claim_id=?').run('published', 'claim:test'), /只能由发布事务写入/)
  db.close()
})

test('PT-08 打开 publish_guard 但 maturity=K0 写 published → CHECK 拒绝', () => {
  const db = fresh(); migrate(db, 2); seedBase(db); seedClaim(db); seedPatch(db); seedRelease(db)
  db.prepare(`INSERT INTO publish_guard(release_id,patch_id,opened_at) VALUES(?,?,?)`).run('release:test', 'patch:test', T0)
  assert.throws(() => db.prepare('UPDATE claims SET lifecycle_status=?, maturity=? WHERE claim_id=?').run('published', 'K0', 'claim:test'), /CHECK constraint failed/)
  db.close()
})
