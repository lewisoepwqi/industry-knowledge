// CC-08（F6/F7）：release 视图必须跨增量 release 折叠，且不被当前 claims 状态污染。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { setup, addScope, addClaim, addPatch, recordBoundGates, sha, T0, WS } from './fixture.mjs'

function publish(publisher, gates, db, { patchId, base, claimIds }) {
  const ops = claimIds.map(id => ({ opId: `op:${patchId}:${id}`, targetId: id, expectedRevision: 1, payloadHash: sha(`p:${patchId}:${id}`) }))
  const p = addPatch(db, { patchId, baseReleaseId: base, ops })
  for (const op of ops) {
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(op.targetId)
    recordBoundGates(gates, {
      claimId: op.targetId, revision: 1, payloadHash: op.payloadHash,
      dependencyHash: row.dependency_hash, policyHash: p.policyHash, baseReleaseId: base,
    })
  }
  return publisher.commit({ patchId, approvedOpIds: ops.map(o => o.opId) })
}

function ctx() {
  const { db, close } = setup()
  addScope(db)
  addClaim(db, 'claim:c1')
  addClaim(db, 'claim:c2')
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const retrieval = createRetrieval({ db, workspaceId: WS })
  return { db, close, publisher, gates, retrieval }
}

test('CC-08a stateAt(R2) 同时包含 R1/R2 的增量', () => {
  const { db, close, publisher, gates } = ctx()
  const r1 = publish(publisher, gates, db, { patchId: 'patch:r1', base: 'release:genesis', claimIds: ['claim:c1'] })
  const r2 = publish(publisher, gates, db, { patchId: 'patch:r2', base: r1.releaseId, claimIds: ['claim:c2'] })
  const s2 = publisher.stateAt(r2.releaseId)
  assert.deepEqual(Object.keys(s2.claims).sort(), ['claim:c1', 'claim:c2'])
  assert.equal(s2.claims['claim:c1'].revision, 1)
  close()
})

test('CC-08b 旧 release 返回当时的 revision，不被当前 claims 状态污染', () => {
  const { db, close, publisher, gates, retrieval } = ctx()
  const r1 = publish(publisher, gates, db, { patchId: 'patch:r1', base: 'release:genesis', claimIds: ['claim:c1'] })
  // R1 之后 c1 升到 revision 2（candidate），R1 视图应仍是 revision 1
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,dependency_hash,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('claim:c1', 2, WS, 'descriptive', JSON.stringify({ text: '生产计划 revision 2' }), 'positive', 'actual', 'scope:s1', '{}', '{}', sha('c1:2'), '1.0.0', '1.2.0', sha('dep:c1:2'), T0)
  db.prepare('UPDATE claims SET revision=2 WHERE claim_id=?').run('claim:c1')
  assert.equal(publisher.stateAt(r1.releaseId).claims['claim:c1'].revision, 1)
  const item = retrieval.search({ query: '生产计划', releaseSelector: { kind: 'exact', value: r1.releaseId } }).items.find(i => i.claimId === 'claim:c1')
  assert.equal(item.revision, 1)
  close()
})

test('CC-08c 生命周期按 release 折叠：R3 supersede 不影响 R2', () => {
  const { db, close, publisher, gates, retrieval } = ctx()
  const r1 = publish(publisher, gates, db, { patchId: 'patch:r1', base: 'release:genesis', claimIds: ['claim:c1'] })
  const r2 = publish(publisher, gates, db, { patchId: 'patch:r2', base: r1.releaseId, claimIds: ['claim:c2'] })
  db.prepare(`INSERT INTO releases(release_id,workspace_id,parent_release_id,seq,published_at,patch_id,committed_operation_ids_json,claim_revision_refs_json,closure_refs_json,review_refs_json,ontology_version,predicate_registry_version,taxonomy_versions_json,policy_version,schema_version,manifest_hash,provisional_entity_ids_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('release:r3', WS, r2.releaseId, 4, T0, 'patch:r2', '[]', '[]', '{}', '[]', '1.0.0', '1.2.0', '[]', 'p1', '1.0.0', sha('r3-manifest'), '[]', T0)
  db.prepare(`INSERT INTO release_lifecycle_changes(release_id,claim_id,revision,lifecycle_status,changed_at) VALUES(?,?,?,?,?)`)
    .run('release:r3', 'claim:c1', 1, 'superseded', T0)
  db.prepare('UPDATE current_release SET release_id=?, seq=? WHERE workspace_id=?').run('release:r3', 4, WS)
  assert.equal(publisher.stateAt(r2.releaseId).claims['claim:c1'].lifecycle_status, 'published')
  assert.equal(publisher.stateAt('release:r3').claims['claim:c1'].lifecycle_status, 'superseded')
  const latest = retrieval.search({ query: '生产计划' }).items.map(i => i.claimId)
  assert.ok(!latest.includes('claim:c1'))
  close()
})

test('CC-08d advisory claim 不出现在 stateAt；两次调用 byte-equal', () => {
  const { db, close, publisher, gates } = ctx()
  const r1 = publish(publisher, gates, db, { patchId: 'patch:r1', base: 'release:genesis', claimIds: ['claim:c1'] })
  addClaim(db, 'claim:adv', { lifecycle: 'published', publishedInReleaseId: 'release:genesis' })
  db.prepare(`INSERT INTO release_members(release_id,member_kind,member_id,member_revision,workspace_id,member_state,added_at) VALUES(?,?,?,?,?,?,?)`)
    .run(r1.releaseId, 'claim', 'claim:adv', 1, WS, 'published', T0)
  db.prepare(`INSERT INTO release_advisory_claims(release_id,claim_id,revision,workspace_id,added_at) VALUES(?,?,?,?,?)`)
    .run(r1.releaseId, 'claim:adv', 1, WS, T0)
  const a = publisher.stateAt(r1.releaseId)
  assert.ok(!('claim:adv' in a.claims))
  assert.deepEqual(publisher.stateAt(r1.releaseId), a)
  close()
})

test('CC-08e 链断裂 → CHAIN_BROKEN', () => {
  const { db, close, publisher } = ctx()
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('release:orphan', WS, 9, T0, 'patch:genesis', '[]', '{}', '1.0.0', '1.2.0', 'p1', sha('orphan'), T0)
  assert.throws(() => publisher.stateAt('release:orphan'), (e) => e.code === 'CHAIN_BROKEN')
  close()
})
