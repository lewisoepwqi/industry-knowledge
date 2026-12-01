// CC-06：只有冻结/已验证 patch 可提交；patch_hash 必须复算一致；op 必须属于该 patch。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { setup, addScope, addClaim, addPatch, recordBoundGates, sha, T0, WS } from './fixture.mjs'

function ctx({ status = 'verified', contentHash = null, policyHash = sha('policy') } = {}) {
  const { db, close } = setup()
  addScope(db)
  const c = addClaim(db, 'claim:c1')
  const p = addPatch(db, {
    patchId: 'patch:p1', status, contentHash, policyHash,
    ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') }],
  })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: policyHash ?? sha('policy'), baseReleaseId: 'release:genesis',
  })
  return { db, close, c, p, gates, publisher }
}

test('CC-06a draft patch → PATCH_NOT_FROZEN', () => {
  const { close, publisher } = ctx({ status: 'draft' })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'PATCH_NOT_FROZEN')
  close()
})

test('CC-06b content_hash 与 patch_ops 复算不一致 → PATCH_HASH_MISMATCH', () => {
  const { close, publisher } = ctx({ contentHash: sha('tampered') })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'PATCH_HASH_MISMATCH')
  close()
})

test('CC-06c op 不属于该 patch → INVALID_ARGUMENT', () => {
  const { close, publisher } = ctx()
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:ghost'] }), (e) => e.code === 'INVALID_ARGUMENT')
  close()
})

test('CC-06d patch 缺 policy_hash → POLICY_HASH_MISSING', () => {
  const { close, publisher } = ctx({ policyHash: null })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'POLICY_HASH_MISSING')
  close()
})
