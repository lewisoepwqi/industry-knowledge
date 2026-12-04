// CC-05（F1/F11/F15）：高风险必须人工审核；审核绑定 patch/policy/base/dependency/op；
// 在真人通道验证前默认不信任任何 channel（fail-closed）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import {
  setup, addScope, addClaim, addPatch, addReview, recordBoundGates, sha, T0, WS,
} from './fixture.mjs'

function ctx({ claimType = 'normative', lifecycle = 'pending_review' } = {}) {
  const { db, close } = setup()
  addScope(db)
  const c = addClaim(db, 'claim:c1', { claimType, lifecycle })
  const p = addPatch(db, {
    patchId: 'patch:p1', policyHash: sha('policy:review'),
    ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') }],
  })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  const publisher = (opts = {}) => createPublisher({ db, workspaceId: WS, clock: () => T0, ...opts })
  return { db, close, c, p, publisher }
}

test('CC-05a normative 无审核 → 拒绝，claim 保持 pending_review', () => {
  const { db, close, publisher } = ctx()
  assert.throws(() => publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'PUBLISHABLE_REQUIRED')
  assert.equal(db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:c1'").get().lifecycle_status, 'pending_review')
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 1)
  close()
})

test('CC-05b 审核存在但 channel 未受信 → 仍拒绝', () => {
  const { db, close, p, publisher } = ctx()
  addReview(db, { reviewId: 'review:1', patchId: 'patch:p1', patchHash: p.patchHash, opIds: ['op:1'], policyHash: p.policyHash, dependencyHash: sha('dep:claim:c1:1') })
  assert.throws(() => publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), (e) => e.code === 'PUBLISHABLE_REQUIRED')
  close()
})

test('CC-05c 受信 channel + 五元组绑定 → 发布并写入 review_refs', () => {
  const { db, close, p, publisher } = ctx()
  addReview(db, { reviewId: 'review:1', patchId: 'patch:p1', patchHash: p.patchHash, opIds: ['op:1'], policyHash: p.policyHash, dependencyHash: sha('dep:claim:c1:1') })
  const r = publisher({ trustedReviewChannels: ['cli_command'] }).commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const refs = JSON.parse(db.prepare('SELECT review_refs_json FROM releases WHERE release_id=?').get(r.releaseId).review_refs_json)
  assert.deepEqual(refs, ['review:1'])
  assert.equal(db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:c1'").get().lifecycle_status, 'published')
  close()
})

test('CC-05e verified_human 之外的审核 → 不生效', () => {
  const { db, close, p, publisher } = ctx()
  addReview(db, {
    reviewId: 'review:unverified', patchId: 'patch:p1', patchHash: p.patchHash, opIds: ['op:1'],
    policyHash: p.policyHash, dependencyHash: sha('dep:claim:c1:1'), identityAssurance: 'agent_capable_channel',
  })
  assert.throws(() => publisher({ trustedReviewChannels: ['cli_command'] }).commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }),
    (e) => e.code === 'PUBLISHABLE_REQUIRED')
  close()
})

test('CC-05f explicitly trusted agent-capable channel can publish', () => {
  const { db, close, p, publisher } = ctx()
  addReview(db, {
    reviewId: 'review:web', patchId: 'patch:p1', patchHash: p.patchHash, opIds: ['op:1'],
    policyHash: p.policyHash, dependencyHash: sha('dep:claim:c1:1'),
    channel: 'web_ui', identityAssurance: 'agent_capable_channel',
  })
  const result = publisher({
    trustedReviewChannels: ['web_ui'],
    acceptedIdentityAssurance: ['agent_capable_channel'],
  }).commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  assert.ok(result.releaseId)
  assert.equal(db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:c1'").get().lifecycle_status, 'published')
  close()
})

test('CC-05d 审核属于别的 patch / 已过期 → 不生效', () => {
  {
    const { db, close, p, publisher } = ctx()
    addPatch(db, { patchId: 'patch:other', ops: [{ opId: 'op:other', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('other') }] })
    addReview(db, { reviewId: 'review:other', patchId: 'patch:other', patchHash: sha('other'), opIds: ['op:1'], policyHash: p.policyHash })
    assert.throws(() => publisher({ trustedReviewChannels: ['cli_command'] }).commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }),
      (e) => e.code === 'PUBLISHABLE_REQUIRED')
    close()
  }
  {
    const { db, close, p, publisher } = ctx()
    addReview(db, { reviewId: 'review:expired', patchId: 'patch:p1', patchHash: p.patchHash, opIds: ['op:1'], policyHash: p.policyHash, dependencyHash: sha('dep:claim:c1:1'), expiresAt: '2020-01-01T00:00:00Z' })
    assert.throws(() => publisher({ trustedReviewChannels: ['cli_command'] }).commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }),
      (e) => e.code === 'PUBLISHABLE_REQUIRED')
    close()
  }
})
