// CC-03（F3/F16）：claim op 必须显式 expected_revision；发布 refs 必须等于实际 revision。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { setup, addScope, addClaim, addPatch, recordBoundGates, sha, T0, WS } from './fixture.mjs'

function ctx({ claimRevision = 2, expectedRevision = 2 } = {}) {
  const { db, close } = setup()
  addScope(db)
  const c = addClaim(db, 'claim:c1', { revision: claimRevision })
  const p = addPatch(db, { patchId: 'patch:p1', ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision, payloadHash: sha('op1') }] })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, c, p, gates, publisher }
}

test('CC-03a op 缺 expected_revision → INVALID_ARGUMENT（不得退化为 0）', () => {
  const { db, close, c, p, gates, publisher } = ctx({ claimRevision: 1, expectedRevision: null })
  // 绑定的 subject_revision 仍按 claim 当前 revision 记录
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: c.revision, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'INVALID_ARGUMENT')
  close()
})

test('CC-03b expected_revision 与库中 revision 不符 → CONFLICT', () => {
  const { close, c, p, gates, publisher } = ctx({ claimRevision: 2, expectedRevision: 1 })
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: c.revision, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'CONFLICT')
  close()
})

test('CC-03c release.claim_revision_refs 等于实际被发布的 revision', () => {
  const { db, close, c, p, gates, publisher } = ctx()
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: c.revision, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  const r = publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const refs = JSON.parse(db.prepare('SELECT claim_revision_refs_json FROM releases WHERE release_id=?').get(r.releaseId).claim_revision_refs_json)
  assert.deepEqual(refs, [{ claim_id: 'claim:c1', revision: 2 }])
  close()
})
