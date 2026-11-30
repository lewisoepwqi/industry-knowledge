// P2a-09 coverage seam — contracts/coverage.md（分母/slot 判定/N-A 授权）+ budget.md §7（确定性停止判据）
// 被测公共接口：src/core/coverage.mjs 的 H / slotStatus / denominatorHash / buildCoverageReport /
//                mayStop / progressed / stalled
// 纪律：分母不可被 Agent 改写；N/A 只能 Orchestrator 提议、人工/预授权规则批准；覆盖率适用 0 → undefined。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import {
  slotStatus, denominatorHash, buildCoverageReport, mayStop, progressed, stalled,
} from '../../../src/core/coverage.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const sha = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex')

function setup() {
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:s1', WS, '{}', '{}', '{}', sha('s'), T0)
  return { db, close }
}
const slot = (id, over = {}) => ({ slotId: id, required: true, allowedClaimTypes: ['descriptive'], acceptanceRuleId: 'accept:existence_named', counterevidenceRequired: false, ...over })
const claim = (over = {}) => ({ claimId: 'claim:x', claimType: 'descriptive', lifecycleStatus: 'published', scopeMatch: 'exact', hasAdmittedSupport: true, relationship: 'supports', ...over })

// ---------- slot 判定（coverage.md §2） ----------
test('slotStatus：covered（≥1 合格主张且满足验收规则）', () => {
  assert.equal(slotStatus({ slot: slot('s1'), claims: [claim()], acceptanceSatisfied: true, counterevidenceChecked: true }), 'covered')
})

test('slotStatus：partial（有合格主张但未满足验收规则）', () => {
  assert.equal(slotStatus({ slot: slot('s1'), claims: [claim()], acceptanceSatisfied: false }), 'partial')
})

test('RP03 slotStatus：scope_match=unknown 不计覆盖 → missing', () => {
  assert.equal(slotStatus({ slot: slot('s1'), claims: [claim({ scopeMatch: 'unknown' })], acceptanceSatisfied: true }), 'missing')
})

test('slotStatus：非 published / 无 admitted support 的 claim 不计', () => {
  assert.equal(slotStatus({ slot: slot('s1'), claims: [claim({ lifecycleStatus: 'verified' })], acceptanceSatisfied: true }), 'missing')
  assert.equal(slotStatus({ slot: slot('s1'), claims: [claim({ hasAdmittedSupport: false })], acceptanceSatisfied: true }), 'missing')
  assert.equal(slotStatus({ slot: slot('s1'), claims: [claim({ relationship: 'contradicts' })], acceptanceSatisfied: true }), 'missing')
})

test('slotStatus：counterevidence 必需但未做 → partial（covered 的前置）', () => {
  assert.equal(slotStatus({ slot: slot('s1', { counterevidenceRequired: true }), claims: [claim()], acceptanceSatisfied: true, counterevidenceChecked: false }), 'partial')
})

test('slotStatus：not_applicable 仅在有授权记录时成立', () => {
  assert.equal(slotStatus({ slot: slot('s1'), claims: [], notApplicableAuthorized: true }), 'not_applicable')
  assert.equal(slotStatus({ slot: slot('s1'), claims: [], notApplicableAuthorized: false }), 'missing')
})

// ---------- 分母与报告 ----------
test('denominatorHash：applicable_required 升序 + spec_revision，稳定可复算', () => {
  const a = denominatorHash({ applicableSlotIds: ['slot:2', 'slot:1'], specRevision: 1 })
  const b = denominatorHash({ applicableSlotIds: ['slot:1', 'slot:2'], specRevision: 1 })
  assert.equal(a, b, '顺序不得影响')
  assert.notEqual(a, denominatorHash({ applicableSlotIds: ['slot:1'], specRevision: 1 }))
  assert.match(a, /^sha256:[0-9a-f]{64}$/)
})

test('buildCoverageReport：三整数 + ratio；required=0 时 ratio 为 NULL（undefined ≠ 1.0）', () => {
  const { db, close } = setup()
  // 10 个 required：7 covered / 2 missing / 1 N/A（Q8 上限：≤10% 且 ≤1）
  const slots = []
  for (let i = 0; i < 7; i++) slots.push({ slotId: `slot:c${i}`, required: true, status: 'covered' })
  for (let i = 0; i < 2; i++) slots.push({ slotId: `slot:m${i}`, required: true, status: 'missing' })
  slots.push({ slotId: 'slot:n0', required: true, status: 'not_applicable', naReasonCode: 'out_of_scope_confirmed' })
  slots.push({ slotId: 'slot:opt', required: false, status: 'covered' })
  const r1 = buildCoverageReport(db, {
    workspaceId: WS, runId: RUN, specRevision: 1, basisReleaseId: 'release:genesis', now: T0,
    slots, stopReason: 'saturation', outcome: 'partial', metrics: { budget_mode: 'counted' }, naAuthorizedBy: 'human:reviewer',
  })
  assert.equal(r1.coveredRequired, 7)
  assert.equal(r1.applicableRequired, 9)
  assert.equal(r1.notApplicable, 1)
  assert.equal(r1.coverageRatio, 7 / 9)

  // 无 required slot → applicable=0 → ratio NULL
  const r2 = buildCoverageReport(db, {
    workspaceId: WS, runId: RUN, specRevision: 1, basisReleaseId: 'release:genesis', now: T0,
    slots: [{ slotId: 'slot:opt2', required: false, status: 'missing' }],
    stopReason: 'saturation', outcome: 'no_new_knowledge', metrics: { budget_mode: 'counted' },
  })
  assert.equal(r2.applicableRequired, 0)
  assert.equal(r2.coverageRatio, null, 'applicable=0 → undefined')
  assert.equal(db.prepare('SELECT count(*) n FROM coverage_reports').get().n, 2)
  close()
})

test('coverage_slots 记录分母包含标记；N/A 不计入分母', () => {
  const { db, close } = setup()
  const slots = []
  for (let i = 0; i < 9; i++) slots.push({ slotId: `slot:r${i}`, required: true, status: i === 0 ? 'covered' : 'missing' })
  slots.push({ slotId: 'slot:n', required: true, status: 'not_applicable', naReasonCode: 'out_of_scope_confirmed' })
  const r = buildCoverageReport(db, {
    workspaceId: WS, runId: RUN, specRevision: 1, basisReleaseId: 'release:genesis', now: T0,
    slots, stopReason: 'saturation', outcome: 'partial', metrics: { budget_mode: 'counted' }, naAuthorizedBy: 'human:reviewer',
  })
  const rows = db.prepare('SELECT slot_id, denominator_included FROM coverage_slots WHERE coverage_report_id=? ORDER BY slot_id').all(r.coverageReportId)
  const na = rows.find(x => x.slot_id === 'slot:n')
  assert.equal(na.denominator_included, 0)
  assert.ok(rows.filter(x => x.slot_id !== 'slot:n').every(x => x.denominator_included === 1))
  assert.equal(r.applicableRequired, 9)
  close()
})

// ---------- N/A 授权（Q8） ----------
test('N/A 授权：执行期 Agent 不得批准；只能 human 或预授权规则', () => {
  const { db, close } = setup()
  const ins = (id, proposedBy, status, approvedBy, kind, ruleId) => db.prepare(`INSERT INTO slot_adjustment_proposals(proposal_id,workspace_id,run_id,slot_id,proposed_by,reason_code,basis_json,status,approved_by,approval_kind,rule_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, RUN, 'slot:a', proposedBy, 'out_of_scope_confirmed', '{}', status, approvedBy, kind, ruleId, T0)
  ins('p:ok', 'orchestrator', 'approved', 'human:r1', 'human', null)
  // DB 层：执行期 Agent（researcher/compiler/verifier）不得出现在 proposed_by
  assert.throws(() => ins('p:bad', 'researcher', 'proposed', null, null, null), /CHECK constraint failed/, 'proposed_by 只允许 orchestrator/human')
  // 注：「approved_by 是 agent 还是 human」无法由字符串在 DB 层区分——该边界属授权层（authority.md / P3a 真人通道）；
  //     当前实现不让任何 Agent 拥有写库工具，故不在此伪造 DB 层断言。
  close()
})

// ---------- 停止判据（budget.md §7） ----------
test('mayStop：预算耗尽优先；随后覆盖率足够；无可访问证据', () => {
  assert.equal(mayStop({ budgetExhausted: true, coveredAllRequiredSlots: true }), 'budget_exhausted')
  assert.equal(mayStop({ coveredAllRequiredSlots: true }), 'coverage_sufficient')
  assert.equal(mayStop({ reuseSufficient: true }), 'reuse_sufficient')
  assert.equal(mayStop({ noSourceAccessible: true }), 'no_accessible_evidence')
  assert.equal(mayStop({ dependencyUnmet: true }), 'dependency_blocked')
  assert.equal(mayStop({}), null)
})

test('BG-04b contradicts 绑定算进展 → 不判 saturation', () => {
  const r1 = { slotStatuses: { a: 'missing' }, bindings: [], independenceGroups: 1 }
  const r2 = { slotStatuses: { a: 'missing' }, bindings: [], independenceGroups: 1 }
  const r3 = { slotStatuses: { a: 'missing' }, bindings: [{ relationship: 'contradicts', independenceGroup: 'g2' }], independenceGroups: 2 }
  assert.equal(progressed(r2, r3), true)
  assert.equal(stalled([r1, r2, r3], 2), false, '反证出现即进展，不得判 saturation')
})

test('BG-04c 同源转载（仅 contextualizes 且 independence 不变）→ 仍判 saturation', () => {
  const b = (rel) => ({ bindingId: 'binding:same', relationship: rel, independenceGroup: 'g1', directness: 'direct', scopeMatch: 'exact' })
  const r1 = { slotStatuses: { a: 'missing' }, bindings: [b('supports')], independenceGroups: 1 }
  const r2 = { slotStatuses: { a: 'missing' }, bindings: [b('supports')], independenceGroups: 1 }
  const r3 = { slotStatuses: { a: 'missing' }, bindings: [b('contextualizes')], independenceGroups: 1 }
  assert.equal(progressed(r2, r3), false)
  assert.equal(stalled([r1, r2, r3], 2), true)
})

test('Q7：证据质量改善（partial→exact）也算进展', () => {
  const prev = { slotStatuses: { a: 'missing' }, bindings: [{ relationship: 'supports', independenceGroup: 'g1', scopeMatch: 'partial' }], independenceGroups: 1 }
  const cur = { slotStatuses: { a: 'missing' }, bindings: [{ relationship: 'supports', independenceGroup: 'g1', scopeMatch: 'exact' }], independenceGroups: 1 }
  assert.equal(progressed(prev, cur), true)
})