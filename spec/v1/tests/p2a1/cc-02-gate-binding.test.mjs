// CC-02（F2/F14）：门禁必须绑定 claim revision、payload_hash、dependency_hash、policy_hash、base_release_id。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { setup, addScope, addClaim, addPatch, recordBoundGates, sha, T0, WS } from './fixture.mjs'

function ctx({ revision = 2 } = {}) {
  const { db, close } = setup()
  addScope(db)
  const c = addClaim(db, 'claim:c1', { revision, lifecycle: 'verified' })
  const p = addPatch(db, {
    patchId: 'patch:p1', policyHash: sha('policy:new'),
    ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: revision, payloadHash: sha('pay:new') }],
  })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, c, p, gates, publisher }
}

test('CC-02a 旧 revision 的门禁不得用于新 revision', () => {
  const { close, p, gates, publisher } = ctx({ revision: 2 })
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: sha('pay:old'),
    dependencyHash: sha('dep:old'), policyHash: sha('policy:old'), baseReleaseId: 'release:genesis',
  })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'PUBLISHABLE_REQUIRED')
  close()
})

test('CC-02b 旧 policy hash 不得复用', () => {
  const { close, c, p, gates, publisher } = ctx()
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 2, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: sha('policy:old'), baseReleaseId: 'release:genesis',
  })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'PUBLISHABLE_REQUIRED')
  close()
})

test('CC-02c payload_hash / dependency_hash / base 任一不符都不得放行', () => {
  for (const mismatch of ['payload', 'dependency', 'base']) {
    const { close, c, p, gates, publisher } = ctx()
    recordBoundGates(gates, {
      claimId: 'claim:c1', revision: 2,
      payloadHash: mismatch === 'payload' ? sha('other') : p.ops[0].payloadHash,
      dependencyHash: mismatch === 'dependency' ? sha('other') : c.dependencyHash,
      policyHash: p.policyHash,
      baseReleaseId: mismatch === 'base' ? 'release:other' : 'release:genesis',
    })
    assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }),
      (e) => e.code === 'PUBLISHABLE_REQUIRED', mismatch)
    close()
  }
})

test('CC-02d 完整绑定时放行，且门禁行记录绑定字段', () => {
  const { db, close, c, p, gates, publisher } = ctx()
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 2, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const row = db.prepare("SELECT subject_revision, payload_hash, dependency_hash, policy_hash, base_release_id FROM gate_results WHERE gate_id='G0'").get()
  assert.equal(row.subject_revision, 2)
  assert.equal(row.payload_hash, p.ops[0].payloadHash)
  assert.equal(row.dependency_hash, c.dependencyHash)
  assert.equal(row.policy_hash, p.policyHash)
  assert.equal(row.base_release_id, 'release:genesis')
  close()
})
