// P2a-01 state-machine seam — L0#state-enum / L0#unit-fsm + 执行器行为
// 规格来源：spec/v1/state-machines.md（唯一权威）、spec/v1/tests/L0.md §12。
// 被测公共接口（seam）：src/core/state-machine.mjs 的迁移表 + createRunExecutor/createUnitExecutor。
// 单一来源校验：迁移表必须与 state-machines.md 的表格一致（ST-01）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { migrate } from '../../../src/core/store.mjs'
import {
  RUN_TRANSITIONS, UNIT_TRANSITIONS, CLAIM_TRANSITIONS, ENTITY_TRANSITIONS,
  createRunExecutor, createUnitExecutor,
} from '../../../src/core/state-machine.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const common = JSON.parse(readFileSync(join(ROOT, 'spec/v1/schemas/common.schema.json'), 'utf8'))
const RUN_STATES = common.$defs.run_state.enum
const UNIT_STATES = common.$defs.unit_state.enum
const CLAIM_STATES = common.$defs.claim_status.enum
const md = readFileSync(join(ROOT, 'spec/v1/state-machines.md'), 'utf8')

function seedRun(db, state = 'created') {
  db.prepare(`INSERT INTO workspaces(workspace_id,name,ontology_version,predicate_registry_version,policy_version,created_at) VALUES(?,?,?,?,?,?)`).run(WS, 'test', '1.0.0', '1.2.0', 'policy:test', T0)
  db.prepare(`INSERT INTO tasks(task_id,workspace_id,original_request,decision_context_json,trigger_type,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`).run(TASK, WS, 'r', '{}', 'demand', T0, T0)
  db.prepare(`INSERT INTO research_specs(task_id,spec_revision,workspace_id,trigger_type,original_request,decision_context_json,target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,output_requirements_json,base_release_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(TASK, 1, WS, 'demand', 'r', '{}', '{}', '[]', '[]', '{}', 'p', '{}', 'p', '[]', 'release:empty', T0)
  db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at,state) VALUES(?,?,?,?,?,?,?)`).run(RUN, WS, TASK, 1, 'release:empty', T0, state)
}
function seedUnit(db, status = 'pending') {
  db.prepare(`INSERT INTO units(unit_id,run_id,workspace_id,spec_revision,question,scope_id,expected_claim_types_json,stop_policy_json,status) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('unit:test', RUN, WS, 1, 'q', 'scope:test', '[]', '{}', status)
}
const fresh = () => { const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON'); migrate(db, 2); return db }
const byId = (table, id) => table.find(t => t.id === id)
const strip = (s) => s.replace(/`/g, '').trim()

// ---------- ST-01：Run 迁移表与 state-machines.md 一致 ----------
test('ST-01 RUN_TRANSITIONS 覆盖 R01–R28，具体 from/to 与 md 表格一致且在枚举内', () => {
  const rows = [...md.matchAll(/^\|\s*(R\d\d)\s*\|([^|]*)\|([^|]*)\|/gm)].map(m => ({ id: m[1], from: strip(m[2]), to: strip(m[3]) }))
  assert.equal(rows.length, 28)
  assert.deepEqual(RUN_TRANSITIONS.map(t => t.id).sort(), rows.map(r => r.id).sort())
  for (const r of rows) {
    const impl = byId(RUN_TRANSITIONS, r.id)
    assert.ok(impl, `缺 ${r.id}`)
    if (/^[a-z_]+$/.test(r.from) && /^[a-z_]+$/.test(r.to)) {
      assert.equal(impl.from, r.from, `${r.id} from`)
      assert.equal(impl.to, r.to, `${r.id} to`)
      assert.ok(RUN_STATES.includes(r.from), `${r.from} 不在枚举`)
      assert.ok(RUN_STATES.includes(r.to), `${r.to} 不在枚举`)
    }
  }
})

test('ST-02 终态 completed/canceled/failed 无出边；R26/R28 为显式禁止', () => {
  for (const s of ['completed', 'canceled', 'failed']) {
    assert.ok(!RUN_TRANSITIONS.some(t => t.from === s && !t.forbidden), `${s} 不应有出边`)
  }
  assert.equal(byId(RUN_TRANSITIONS, 'R26').forbidden, true)
  assert.equal(byId(RUN_TRANSITIONS, 'R28').forbidden, true)
})

test('ST-03 CLAIM_TRANSITIONS C01–C17；published 只由 C07/C08 进入', () => {
  assert.deepEqual(CLAIM_TRANSITIONS.map(t => t.id).sort(), Array.from({ length: 17 }, (_, i) => 'C' + String(i + 1).padStart(2, '0')).sort())
  const toPublished = CLAIM_TRANSITIONS.filter(t => t.to === 'published' && !t.forbidden).map(t => t.id).sort()
  assert.deepEqual(toPublished, ['C07', 'C08'])
  assert.equal(byId(CLAIM_TRANSITIONS, 'C17').forbidden, true)
  for (const t of CLAIM_TRANSITIONS) {
    if (typeof t.from === 'string' && t.from !== '*') assert.ok(CLAIM_STATES.includes(t.from), t.from)
    if (typeof t.to === 'string' && t.to !== '*') assert.ok(CLAIM_STATES.includes(t.to), t.to)
  }
})

test('ST-04 ENTITY_TRANSITIONS：provisional→published→deprecated + provisional→discarded', () => {
  const pairs = ENTITY_TRANSITIONS.filter(t => !t.forbidden).map(t => `${t.from}->${t.to}`)
  for (const p of ['provisional->published', 'published->deprecated', 'provisional->discarded']) assert.ok(pairs.includes(p), p)
})

// ---------- UF-01/02：Unit 迁移表 ----------
test('UF-01 UNIT_TRANSITIONS U01–U10 合法；U11 禁止；from/to 在枚举内', () => {
  assert.deepEqual(UNIT_TRANSITIONS.map(t => t.id).sort(), Array.from({ length: 11 }, (_, i) => 'U' + String(i + 1).padStart(2, '0')).sort())
  assert.equal(byId(UNIT_TRANSITIONS, 'U11').forbidden, true)
  for (const t of UNIT_TRANSITIONS) {
    if (typeof t.from === 'string' && t.from !== '*') assert.ok(UNIT_STATES.includes(t.from), t.from)
    if (typeof t.to === 'string' && t.to !== '*') assert.ok(UNIT_STATES.includes(t.to), t.to)
  }
})

test('UF-02 blocked 有解锁路径 U03/U04', () => {
  const out = UNIT_TRANSITIONS.filter(t => t.from === 'blocked' && !t.forbidden).map(t => t.id).sort()
  assert.deepEqual(out, ['U03', 'U04'])
})

// ---------- 执行器行为（Run） ----------
test('EX-R01 created→scoping 成功：状态 CAS + 事件 run_started 单事务', () => {
  const db = fresh(); seedRun(db)
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  const r = ex.apply(RUN, 'R01', { requestAccepted: true, specDraftConstructible: true })
  assert.equal(r.state, 'scoping')
  assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get(RUN).state, 'scoping')
  const ev = db.prepare('SELECT event_type, seq FROM events ORDER BY seq').all()
  assert.equal(ev.length, 1); assert.equal(ev[0].event_type, 'run_started'); assert.equal(ev[0].seq, 1)
  db.close()
})

test('EX-ILLEGAL 非法迁移（created 直接 R05）被拒；状态不变、无事件', () => {
  const db = fresh(); seedRun(db)
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R05', {}), (e) => e.code === 'INVALID_TRANSITION')
  assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get(RUN).state, 'created')
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n, 0)
  db.close()
})

test('EX-GUARD 守卫事实缺失 → fail-closed（GUARD_FAILED），状态不变', () => {
  const db = fresh(); seedRun(db)
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R01', {}), (e) => e.code === 'GUARD_FAILED')
  assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get(RUN).state, 'created')
  db.close()
})

test('EX-R26 committing→canceled 禁止（FORBIDDEN_TRANSITION）', () => {
  const db = fresh(); seedRun(db, 'committing')
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R26', {}), (e) => e.code === 'FORBIDDEN_TRANSITION')
  assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get(RUN).state, 'committing')
  db.close()
})

test('EX-R28 paused→paused 禁止', () => {
  const db = fresh(); seedRun(db, 'paused')
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R28', {}), (e) => e.code === 'FORBIDDEN_TRANSITION')
  db.close()
})

test('EX-TERMINAL 终态 completed 无出边', () => {
  const db = fresh(); seedRun(db, 'completed')
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R01', { requestAccepted: true, specDraftConstructible: true }), (e) => e.code === 'INVALID_TRANSITION')
  db.close()
})

test('EX-CAS 状态已前移时重放 R01 → STALE_STATE，无重复事件', () => {
  const db = fresh(); seedRun(db, 'scoping')
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R01', { requestAccepted: true, specDraftConstructible: true }), (e) => e.code === 'STALE_STATE' || e.code === 'INVALID_TRANSITION')
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n, 0)
  db.close()
})

test('EX-R23 pause 需安全检查点；记录 resume_target_state', () => {
  const db = fresh(); seedRun(db, 'scoping')
  const ex = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  assert.throws(() => ex.apply(RUN, 'R23', {}), (e) => e.code === 'GUARD_FAILED')
  const r = ex.apply(RUN, 'R23', { atCheckpoint: true, budgetSettled: true, noPendingArtifact: true, notCommitting: true })
  assert.equal(r.state, 'paused')
  assert.equal(db.prepare('SELECT resume_target_state FROM runs WHERE run_id=?').get(RUN).resume_target_state, 'scoping')
  db.close()
})

// ---------- 执行器行为（Unit） ----------
test('EX-U01 pending→ready 需依赖满足；EX-U11 终态出边禁止', () => {
  const db = fresh(); seedRun(db); seedUnit(db)
  const ex = createUnitExecutor(db, { clock: () => T0 })
  assert.throws(() => ex.apply('unit:test', 'U01', {}), (e) => e.code === 'GUARD_FAILED')
  const r = ex.apply('unit:test', 'U01', { dependenciesSatisfied: true })
  assert.equal(r.state, 'ready')
  db.prepare('UPDATE units SET status=? WHERE unit_id=?').run('completed', 'unit:test')
  assert.throws(() => ex.apply('unit:test', 'U01', { dependenciesSatisfied: true }), (e) => e.code === 'FORBIDDEN_TRANSITION' || e.code === 'INVALID_TRANSITION')
  db.close()
})

// UF-03（answer_state 由 slot 聚合、独立于 run 状态）属 P2a-09 coverage，见 p2a-09。
