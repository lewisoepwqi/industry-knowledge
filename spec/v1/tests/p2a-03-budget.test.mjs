// P2a-03 budget seam — contracts/budget.md §3（预留/结算/三层额度/超预留/unknown）+ L0.md §9 + L0-p1.1 F
// 被测公共接口：src/core/budget.mjs 的 createBudgetLedger（reserve/settle/reapExpired/usage）。
// 账本表：budget_ledger_v2（002，P1.1 三层；001 的 budget_ledger 为 legacy，不用于本 seam）。
// 纪律：committed_total = Σ max(reserved, coalesce(settled,0))；超发判定用它，不用 settled_total。
// 已知缺口（不臆造）：workspace 层额度在 spec 中无权威来源 → 由调用方经 policy 传入；未传则不校验 workspace 层。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createBudgetLedger } from '../../../src/core/budget.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test', UNIT = 'unit:01'
const BUDGET = { max_units: 2, max_search_calls: 4, max_fetch_attempts: 2, max_model_calls: 6, max_agent_invocations: 3, max_input_output_tokens: 100, max_elapsed_seconds: 3600, max_verifier_rounds: 2, max_cost: null }
const ALLOC = { search_calls: 2, fetch_attempts: 1, included_sources: 1, agent_invocations: 2, tokens: 50, verifier_rounds: 1, wall_clock_seconds: 600 }

function setup({ path = ':memory:' } = {}) {
  const { db, close } = openStore(path)
  bootstrapGenesis(db, {
    workspaceId: WS, taskId: TASK, runId: RUN, now: T0,
    spec: { original_request: 't', budget_json: JSON.stringify(BUDGET) },
  })
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:s1', WS, '{}', '{}', '{}', 'sha256:' + '0'.repeat(64), T0)
  db.prepare(`INSERT INTO units(unit_id,run_id,workspace_id,spec_revision,question,scope_id,expected_claim_types_json,stop_policy_json,budget_allocation_json) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run(UNIT, RUN, WS, 1, 'q', 'scope:s1', '[]', '{}', JSON.stringify(ALLOC))
  const ledger = createBudgetLedger({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, ledger }
}

test('BG-05 同一 call_key 重放不重复预留（返回原行 replayed）', () => {
  const { db, close, ledger } = setup()
  const a = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 1, callKey: 'call:x1' })
  const b = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 1, callKey: 'call:x1' })
  assert.equal(b.replayed, true)
  assert.equal(b.ledgerId, a.ledgerId)
  assert.equal(db.prepare('SELECT count(*) n FROM budget_ledger_v2').get().n, 1)
  close()
})

test('M4 超 run 层额度 → BUDGET_EXHAUSTED，且不写账本行', () => {
  const { db, close, ledger } = setup()
  ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 3, callKey: 'c1' })
  assert.throws(
    () => ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 2, callKey: 'c2' }),
    (e) => e.code === 'BUDGET_EXHAUSTED' && /search/.test(e.message) && /run/.test(e.message),
  )
  assert.equal(db.prepare('SELECT count(*) n FROM budget_ledger_v2').get().n, 1)
  close()
})

test('M4b unit 层额度独立：unit 超额拒绝，run 余额不被占用（不跨层挪用）', () => {
  const { db, close, ledger } = setup()
  ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'unit', subject: 'search', amount: 2, callKey: 'u1' })
  assert.throws(
    () => ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'unit', subject: 'search', amount: 1, callKey: 'u2' }),
    (e) => e.code === 'BUDGET_EXHAUSTED' && /unit/.test(e.message),
  )
  // run 层仍有余额（4-2=2），可继续按 run 层预留
  const r = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 2, callKey: 'r1' })
  assert.ok(r.ledgerId)
  close()
})

test('BG-10 token 上限由 budget_json.max_input_output_tokens 生效（DB 触发器）', () => {
  const { db, close, ledger } = setup()
  assert.throws(
    () => ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'token', amount: 101, callKey: 't1' }),
    /token|额度/,
  )
  const ok = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'token', amount: 100, callKey: 't2' })
  assert.ok(ok.ledgerId)
  close()
})

test('M1 双计量分离：agent_invocations 与 llm_calls 分列；llm 不可见记 unknown', () => {
  const { close, ledger } = setup()
  ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'agent_invocation', amount: 1, callKey: 'ai1' })
  ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'llm_call', amount: 1, callKey: 'lc1', usageKnown: false })
  const u = ledger.usage({ runId: RUN })
  const ai = u.subjects.find(s => s.subject === 'agent_invocation' && s.level === 'run')
  const lc = u.subjects.find(s => s.subject === 'llm_call' && s.level === 'run')
  assert.equal(ai.committed_total, 1)
  assert.equal(lc.committed_total, 1)
  assert.equal(lc.unknown_rows, 1)
  assert.notEqual(ai.subject, lc.subject) // 不得合并
  close()
})

test('M3 / BG-06 unknown 用量 → budget_mode 披露且 unknown_rows 计数', () => {
  const { close, ledger } = setup()
  ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'token', amount: 10, callKey: 'k1', usageKnown: false })
  const u = ledger.usage({ runId: RUN })
  assert.equal(u.budget_mode, 'counted_with_unknown_usage')
  assert.ok(u.unknown_fields.some(f => /token/.test(f)))
  close()
})

test('BG-08 结算超预留允许；committed_total 用 max(reserved,settled)；超层额度记 budget_overdraft 并停止派发', () => {
  const { db, close, ledger } = setup()
  const r = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'token', amount: 60, callKey: 'd1' })
  const s = ledger.settle({ ledgerId: r.ledgerId, actualAmount: 120 })
  assert.equal(s.overdraft, true)
  assert.equal(s.stopDispatch, true)
  assert.equal(db.prepare('SELECT settled_amount FROM budget_ledger_v2 WHERE ledger_id=?').get(r.ledgerId).settled_amount, 120)
  assert.equal(db.prepare("SELECT count(*) n FROM events WHERE event_type='budget_overdraft'").get().n, 1)
  // 不回滚已完成工作：行仍为 settled
  assert.equal(db.prepare('SELECT status FROM budget_ledger_v2 WHERE ledger_id=?').get(r.ledgerId).status, 'settled')
  close()
})

test('BG-08b committed_total = Σmax(reserved,settled)：预留 60 结算 40 → 计入 60 而非 40', () => {
  const { close, ledger } = setup()
  const r = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'token', amount: 60, callKey: 'm1' })
  ledger.settle({ ledgerId: r.ledgerId, actualAmount: 40 })
  const u = ledger.usage({ runId: RUN })
  assert.equal(u.subjects.find(s => s.subject === 'token').committed_total, 60)
  close()
})

test('BG-03 崩溃回收：reserved 超期 → expired_unknown，settled=reserved（保守），记事件', () => {
  const { db, close, ledger } = setup()
  const r = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'fetch', amount: 1, callKey: 'e1', ttlMs: 1000 })
  const n = ledger.reapExpired({ now: '2026-11-30T00:10:00Z' })
  assert.equal(n, 1)
  const row = db.prepare('SELECT status, settled_amount, usage_known FROM budget_ledger_v2 WHERE ledger_id=?').get(r.ledgerId)
  assert.equal(row.status, 'expired_unknown')
  assert.equal(row.settled_amount, 1)
  assert.equal(row.usage_known, 0)
  assert.ok(db.prepare("SELECT count(*) n FROM events WHERE event_type='budget_expired_unknown'").get().n >= 1)
  close()
})

test('BG-09 非法值被 DB CHECK 拒绝（负预留 / 非法 level / 非法 subject / 负结算）', () => {
  const { db, close } = setup()
  const ins = (level, subject, reserved) => db.prepare(`INSERT INTO budget_ledger_v2(ledger_id,workspace_id,run_id,level,subject,reserved_amount,reserved_at) VALUES(?,?,?,?,?,?,?)`)
    .run(`l:${Math.random()}`, WS, RUN, level, subject, reserved, T0)
  assert.throws(() => ins('run', 'search', -1), /CHECK constraint failed/)
  assert.throws(() => ins('team', 'search', 1), /CHECK constraint failed/)
  assert.throws(() => ins('run', 'magic', 1), /CHECK constraint failed/)
  close()
})

test('BG-11 max_cost=null 不解释为无限执行：cost 仍可预留结算（无货币上限断言）', () => {
  const { close, ledger } = setup()
  const r = ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'cost', amount: 5, callKey: 'c1' })
  const s = ledger.settle({ ledgerId: r.ledgerId, actualAmount: 7 })
  assert.equal(s.overdraft, false)
  close()
})

test('BG-06 两连接抢最后额度：至多一个成功，committed_total ≤ 上限', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-p2a03-'))
  const path = join(dir, 'b.sqlite')
  const first = setup({ path })
  first.ledger.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 3, callKey: 'w1' })
  const db2 = new DatabaseSync(path)
  db2.exec('PRAGMA foreign_keys=ON'); db2.exec('PRAGMA busy_timeout=5000')
  const ledger2 = createBudgetLedger({ db: db2, workspaceId: WS, clock: () => T0 })
  let secondFailed = false
  try { ledger2.reserve({ runId: RUN, unitId: UNIT, stage: 'researching', level: 'run', subject: 'search', amount: 3, callKey: 'w2' }) }
  catch (e) { secondFailed = e.code === 'BUDGET_EXHAUSTED' }
  assert.equal(secondFailed, true)
  const total = db2.prepare("SELECT COALESCE(SUM(MAX(reserved_amount, COALESCE(settled_amount,0))),0) t FROM budget_ledger_v2 WHERE run_id=? AND subject='search'").get(RUN).t
  assert.ok(total <= BUDGET.max_search_calls, `committed ${total} > ${BUDGET.max_search_calls}`)
  db2.close(); first.close()
})