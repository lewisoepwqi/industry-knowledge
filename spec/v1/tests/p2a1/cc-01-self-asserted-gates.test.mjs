// CC-01（F1）：发布事务不得采信调用方自述的门禁/审核/版本/闭包。
// 只允许调用方选择 op 子集与幂等键；其余事实一律从 DB 读取。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { setup, addScope, addClaim, addPatch, recordBoundGates, sha, T0, WS } from './fixture.mjs'

function ctx() {
  const { db, close } = setup()
  addScope(db)
  const c = addClaim(db, 'claim:c1')
  const p = addPatch(db, { patchId: 'patch:p1', ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') }] })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, c, p, gates, publisher }
}

test('CC-01a DB 无门禁时，仅凭 approvedOpIds 不得发布', () => {
  const { db, close, publisher } = ctx()
  assert.throws(
    () => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }),
    (e) => e.code === 'PUBLISHABLE_REQUIRED',
  )
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 1, '只允许 genesis')
  assert.equal(db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:c1'").get().lifecycle_status, 'verified')
  close()
})

test('CC-01b 调用方自述字段一律拒绝（不得静默忽略）', () => {
  const { close, publisher } = ctx()
  assert.throws(
    () => publisher.commit({
      patchId: 'patch:p1', approvedOpIds: ['op:1'],
      gateVerdicts: { 'op:1': { G0: 'pass', G1: 'pass', G2: 'pass', G3: 'pass', G4: 'pass' } },
    }),
    (e) => e.code === 'INVALID_ARGUMENT',
  )
  for (const field of ['decisionVerdict', 'effectiveReview', 'hasValidHumanReview', 'frozenPayloadHash', 'closure', 'reviewPatchHash']) {
    assert.throws(
      () => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'], [field]: {} }),
      (e) => e.code === 'INVALID_ARGUMENT',
      `${field} 必须被拒绝`,
    )
  }
  close()
})

test('CC-01c 只有 DB 绑定的门禁事实才能放行', () => {
  const { db, close, c, p, gates, publisher } = ctx()
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  const r = publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  assert.equal(r.replayed, false)
  assert.equal(db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:c1'").get().lifecycle_status, 'published')
  const members = db.prepare("SELECT member_kind, member_id FROM release_members WHERE release_id=? ORDER BY member_kind, member_id").all(r.releaseId)
  assert.deepEqual(members.map(m => `${m.member_kind}:${m.member_id}`), ['claim:claim:c1', 'scope:scope:s1'])
  close()
})
