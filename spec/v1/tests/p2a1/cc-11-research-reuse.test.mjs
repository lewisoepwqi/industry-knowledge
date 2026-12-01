// CC-11（F10）：新 ResearchSpec 必须由核心判定复用，不得预写 claim 或直接调用 noChangeReceipt。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { createReuse } from '../../../../src/core/reuse.mjs'
import { createRunExecutor } from '../../../../src/core/state-machine.mjs'
import { setup, addScope, addClaim, addPatch, recordBoundGates, sha, T0, WS, RUN } from './fixture.mjs'

function ctx() {
  const { db, close } = setup()
  addScope(db)
  addClaim(db, 'claim:planning', { expression: { text: '计划职能放在生产部下设计划科，负责周计划与排产' } })
  addClaim(db, 'claim:quality', { expression: { text: '质量部门负责来料检验与出货放行' } })
  const ops = ['claim:planning', 'claim:quality'].map(id => ({ opId: `op:${id}`, targetId: id, expectedRevision: 1, payloadHash: sha(id) }))
  const p = addPatch(db, { patchId: 'patch:r1', ops })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  for (const op of ops) {
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(op.targetId)
    recordBoundGates(gates, { claimId: op.targetId, revision: 1, payloadHash: op.payloadHash, dependencyHash: row.dependency_hash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  }
  const r1 = createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({ patchId: 'patch:r1', approvedOpIds: ops.map(o => o.opId) })
  const retrieval = createRetrieval({ db, workspaceId: WS })
  return { db, close, r1, retrieval, reuse: createReuse({ retrieval }) }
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
