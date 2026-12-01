// CC-11（F10）：新 ResearchSpec 必须由核心判定复用，不得预写 claim 或直接调用 noChangeReceipt。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { createReuse } from '../../../../src/core/reuse.mjs'
import { createRunExecutor } from '../../../../src/core/state-machine.mjs'
import { setup, addScope, addClaim, addEvidenceBundle, addBinding, addPatch, recordBoundGates, sha, T0, WS, RUN } from './fixture.mjs'

function ctx() {
  const { db, close } = setup()
  addScope(db)
  addClaim(db, 'claim:planning', { expression: { text: '计划职能放在生产部下设计划科，负责周计划与排产' } })
  addClaim(db, 'claim:quality', { expression: { text: '质量部门负责来料检验与出货放行' } })
  const { evidenceId } = addEvidenceBundle(db)
  addBinding(db, { bindingId: 'bind:planning', claimId: 'claim:planning', evidenceId })
  const ops = ['claim:planning', 'claim:quality'].map(id => ({ opId: `op:${id}`, targetId: id, expectedRevision: 1, payloadHash: sha(id) }))
  const p = addPatch(db, { patchId: 'patch:r1', ops })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  for (const op of ops) {
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(op.targetId)
    recordBoundGates(gates, { claimId: op.targetId, revision: 1, payloadHash: op.payloadHash, dependencyHash: row.dependency_hash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  }
  const r1 = createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({ patchId: 'patch:r1', approvedOpIds: ops.map(o => o.opId) })
  const retrieval = createRetrieval({ db, workspaceId: WS })
  return { db, close, r1, retrieval, reuse: createReuse({ retrieval, semanticVerifier: () => ({ covered: true }) }) }
}

test('CC-11a 覆盖足够的新 ResearchSpec → reuse_only，refs 由 gap report 派生', () => {
  const { close, r1, retrieval, reuse } = ctx()
  const spec = { questions: ['计划职能放在哪个部门'], target_scope: { dimensions: {} } }
  const d = reuse.decideReuse({ spec, basisReleaseId: r1.releaseId, runId: RUN })
  assert.equal(d.outcome, 'reuse_only')
  assert.deepEqual(d.gapReport.reusedClaimRefs, [{ claimId: 'claim:planning', revision: 1 }])
  assert.equal(retrieval.outcomeForRun(RUN), 'reuse_only')
  close()
})

test('CC-11b 有未覆盖问题 → research，不产生 no_change receipt', () => {
  const { db, close, r1, reuse } = ctx()
  const spec = { questions: ['量子计算的供应链策略'], target_scope: { dimensions: {} } }
  const d = reuse.decideReuse({ spec, basisReleaseId: r1.releaseId, runId: RUN })
  assert.equal(d.outcome, 'research')
  assert.equal(d.gapReport.slots[0].status, 'missing')
  assert.equal(db.prepare("SELECT count(*) n FROM receipts WHERE kind='no_change'").get().n, 0)
  close()
})

test('CC-11c 只读 published：candidate 主张不能支撑复用', () => {
  const { db, close, r1, reuse } = ctx()
  addClaim(db, 'claim:candidate', { lifecycle: 'candidate', expression: { text: '计划职能放在哪个部门：候选答案' } })
  const d = reuse.decideReuse({ spec: { questions: ['计划职能放在哪个部门'], target_scope: { dimensions: {} } }, basisReleaseId: r1.releaseId, runId: RUN })
  assert.equal(d.outcome, 'reuse_only')
  assert.ok(!d.gapReport.reusedClaimRefs.some(r => r.claimId === 'claim:candidate'))
  close()
})
test('CC-11d 复用 receipt 可作为 R04 的 noChangeReceiptId，驱动 checking_existing → assessing', () => {
  const { db, close, r1, reuse } = ctx()
  db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at,state) VALUES(?,?,?,?,?,?,?)`)
    .run('run:r2', WS, 'task:p2a1', 1, r1.releaseId, T0, 'checking_existing')
  const d = reuse.decideReuse({ spec: { questions: ['计划职能放在哪个部门'], target_scope: { dimensions: {} } }, basisReleaseId: r1.releaseId, runId: 'run:r2' })
  assert.equal(d.outcome, 'reuse_only')
  const exec = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })
  const res = exec.apply('run:r2', 'R04', { allRequiredCovered: true, noChangeReceiptId: d.receiptId })
  assert.equal(res.state, 'assessing')
  close()
})

test('CC-11e E2E 全链：R1 状态机研究→发布→R2 复用完成 / R3 缺口进入规划', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:e2e', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const exec = createRunExecutor(db, { workspaceId: WS, clock: () => T0 })

    // R1: created -> scoping -> checking_existing -> planning -> researching -> compiling -> verifying -> committing -> assessing -> completed
    exec.apply(RUN, 'R01', { requestAccepted: true, specDraftConstructible: true })
    exec.apply(RUN, 'R02', { specFrozen: true, g0Pass: true })
    exec.apply(RUN, 'R03', { gapReportProduced: true, hasOpenSlots: true })
    exec.apply(RUN, 'R05', { dagAcyclic: true, unitsHaveSlots: true, budgetWithinGlobal: true, g1Pass: true })

    addClaim(db, 'claim:e2e1', {
      scopeId: 'scope:e2e',
      expression: { text: '半导体封装测试企业的计划科负责周排产与物料协调' },
    })
    const { evidenceId } = addEvidenceBundle(db)
    addBinding(db, { bindingId: 'bind:e2e1', claimId: 'claim:e2e1', evidenceId })
    const p1 = addPatch(db, {
      patchId: 'patch:e2e1',
      ops: [{ opId: 'op:e2e1', targetId: 'claim:e2e1', expectedRevision: 1, payloadHash: sha('e2e1') }],
    })
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get('claim:e2e1')
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    recordBoundGates(gates, {
      claimId: 'claim:e2e1', revision: 1, payloadHash: sha('e2e1'),
      dependencyHash: row.dependency_hash, policyHash: p1.policyHash, baseReleaseId: 'release:genesis',
    })

    exec.apply(RUN, 'R06', { allUnitsTerminated: true, hasCandidateBundle: true })
    exec.apply(RUN, 'R07', { patchFrozen: true, g1Pass: true, g3PrecheckPass: true })
    exec.apply(RUN, 'R11', { noHumanReviewNeeded: true, hasPublishableSubset: true })

    const r1 = createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({ patchId: 'patch:e2e1', approvedOpIds: ['op:e2e1'] })
    exec.apply(RUN, 'R19', { publishTransactionCommitted: true })
    exec.apply(RUN, 'R22', { coverageAndSummaryWritten: true, outcomeDecided: true })
    assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get(RUN).state, 'completed')

    const retrieval = createRetrieval({ db, workspaceId: WS })
    const reuse = createReuse({ retrieval, semanticVerifier: () => ({ covered: true }) })

    // R2: 新 ResearchSpec 命中 R1 已发布知识 -> reuse_only -> R04 -> assessing
    db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,?,?,?)`)
      .run('run:e2e2', WS, 'task:p2a1', 1, r1.releaseId, T0)
    exec.apply('run:e2e2', 'R01', { requestAccepted: true, specDraftConstructible: true })
    exec.apply('run:e2e2', 'R02', { specFrozen: true, g0Pass: true })
    const d2 = reuse.decideReuse({
      spec: { questions: ['计划科负责什么排产'], target_scope: { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] } } } },
      basisReleaseId: r1.releaseId, runId: 'run:e2e2',
    })
    assert.equal(d2.outcome, 'reuse_only')
    exec.apply('run:e2e2', 'R04', { allRequiredCovered: true, noChangeReceiptId: d2.receiptId })
    assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get('run:e2e2').state, 'assessing')
    assert.equal(retrieval.outcomeForRun('run:e2e2'), 'reuse_only')

    // R3: 未覆盖问题 -> research -> R03 -> planning，不产生 receipt
    db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,?,?,?)`)
      .run('run:e2e3', WS, 'task:p2a1', 1, r1.releaseId, T0)
    exec.apply('run:e2e3', 'R01', { requestAccepted: true, specDraftConstructible: true })
    exec.apply('run:e2e3', 'R02', { specFrozen: true, g0Pass: true })
    const d3 = reuse.decideReuse({
      spec: { questions: ['汽车电子召回监管体系'], target_scope: { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] } } } },
      basisReleaseId: r1.releaseId, runId: 'run:e2e3',
    })
    assert.equal(d3.outcome, 'research')
    exec.apply('run:e2e3', 'R03', { gapReportProduced: true, hasOpenSlots: true })
    assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get('run:e2e3').state, 'planning')
    assert.equal(retrieval.outcomeForRun('run:e2e3'), null)
  } finally { close() }
})

test('M0 lexical relevance alone leaves an answer slot open', () => {
  const { close, r1, retrieval } = ctx()
  try {
    const decision = createReuse({ retrieval }).decideReuse({
      spec: { questions: ['计划职能放在哪个部门'], target_scope: { dimensions: {} } },
      basisReleaseId: r1.releaseId, runId: RUN,
    })
    assert.equal(decision.outcome, 'research')
    assert.equal(decision.gapReport.slots[0].relevant, true)
    assert.equal(decision.gapReport.slots[0].sufficient, false)
    assert.equal(retrieval.outcomeForRun(RUN), null)
  } finally { close() }
})
