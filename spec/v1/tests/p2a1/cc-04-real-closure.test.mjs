// CC-04（F4/F11/F17）：发布必须使用真实有效性闭包（binding→evidence→snapshot），
// contradicts 只进发布历史，provisonal 实体不得随 published claim 发布。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import {
  setup, addScope, addClaim, addPatch, addEntity, addEvidenceBundle, addBinding,
  recordBoundGates, sha, T0, WS,
} from './fixture.mjs'

function ctx({ expression = {}, entityStatus = null } = {}) {
  const { db, close } = setup()
  addScope(db)
  if (entityStatus) addEntity(db, 'ent:prov', { status: entityStatus })
  const c = addClaim(db, 'claim:c1', { expression })
  const p = addPatch(db, { patchId: 'patch:p1', ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') }] })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  return { db, close, c, p, publisher }
}

test('CC-04a 闭包必须包含 supports 的 binding/evidence/snapshot', () => {
  const { db, close, publisher } = ctx()
  const e1 = addEvidenceBundle(db, { suffix: '1' })
  addBinding(db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: e1.evidenceId, relationship: 'supports' })
  const r = publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const kinds = db.prepare('SELECT member_kind, member_id FROM release_members WHERE release_id=? ORDER BY member_kind, member_id').all(r.releaseId)
    .map(m => `${m.member_kind}:${m.member_id}`)
  for (const expected of ['claim:claim:c1', 'scope:scope:s1', 'binding:bind:1', `evidence:${e1.evidenceId}`, `snapshot:${e1.snapshotId}`]) {
    assert.ok(kinds.includes(expected), `缺少闭包成员 ${expected}：${kinds.join(',')}`)
  }
  close()
})

test('CC-04b contradicts 进 release_counter_bindings，不进有效性闭包', () => {
  const { db, close, publisher } = ctx()
  const e1 = addEvidenceBundle(db, { suffix: '1' })
  const e2 = addEvidenceBundle(db, { suffix: '2' })
  addBinding(db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: e1.evidenceId, relationship: 'supports' })
  addBinding(db, { bindingId: 'bind:2', claimId: 'claim:c1', evidenceId: e2.evidenceId, relationship: 'contradicts' })
  const r = publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const memberIds = db.prepare("SELECT member_id FROM release_members WHERE release_id=? AND member_kind='binding'").all(r.releaseId).map(x => x.member_id)
  assert.ok(memberIds.includes('bind:1'))
  assert.ok(!memberIds.includes('bind:2'), 'contradicts 不得进入有效性闭包')
  const counters = db.prepare('SELECT binding_id, relationship FROM release_counter_bindings WHERE release_id=?').all(r.releaseId)
  assert.deepEqual(counters.map(c => c.binding_id), ['bind:2'])
  assert.equal(counters[0].relationship, 'contradicts')
  close()
})

test('CC-04c published claim 引用 provisional 实体 → 拒绝', () => {
  const { db, close, publisher } = ctx({
    entityStatus: 'provisional',
    expression: { triple: { subject: { entity_id: 'ent:prov' }, predicate: 'executes' } },
  })
  assert.throws(() => publisher.commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }),
    (e) => e.code === 'PROVISIONAL_ENTITY_IN_PUBLISHED_CLAIM' || e.code === 'CLOSURE_SEED_UNAVAILABLE')
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 1)
  close()
})
