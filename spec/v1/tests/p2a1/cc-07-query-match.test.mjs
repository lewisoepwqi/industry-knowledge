// CC-07（F5）：knowledge_search 的 query 必须真正参与匹配，且结果稳定可解释。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { tokenize, scoreText } from '../../../../src/core/search-match.mjs'
import { setup, addScope, addClaim, addEntity, addPatch, recordBoundGates, sha, T0, WS } from './fixture.mjs'

function ctx() {
  const { db, close } = setup()
  addScope(db)
  addEntity(db, 'ent:planning', { canonicalName: '生产计划科' })
  addClaim(db, 'claim:a', { expression: { text: '生产计划以周为单位滚动排产' } })
  addClaim(db, 'claim:b', { expression: { text: '晶圆按批次投产，交付周期较长' } })
  addClaim(db, 'claim:c', { expression: { triple: { subject: { entity_id: 'ent:planning' }, predicate: 'executes', object: { entity_id: 'ent:planning' } } } })
  const ops = ['claim:a', 'claim:b', 'claim:c'].map(id => ({ opId: `op:${id}`, targetId: id, expectedRevision: 1, payloadHash: sha(`p:${id}`) }))
  const p = addPatch(db, { patchId: 'patch:q', ops })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  for (const op of ops) {
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(op.targetId)
    recordBoundGates(gates, {
      claimId: op.targetId, revision: 1, payloadHash: op.payloadHash,
      dependencyHash: row.dependency_hash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
    })
  }
  createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({ patchId: 'patch:q', approvedOpIds: ops.map(o => o.opId) })
  return { db, close, retrieval: createRetrieval({ db, workspaceId: WS }) }
}

test('CC-07a 中文 query 只返回相关主张', () => {
  const { close, retrieval } = ctx()
  assert.deepEqual(retrieval.search({ query: '生产计划' }).items.map(i => i.claimId), ['claim:a', 'claim:c'])
  assert.deepEqual(retrieval.search({ query: '晶圆' }).items.map(i => i.claimId), ['claim:b'])
  assert.deepEqual(retrieval.search({ query: '量子计算' }).items, [])
  close()
})

test('CC-07b 实体 canonical_name 可被检索命中', () => {
  const { close, retrieval } = ctx()
  const items = retrieval.search({ query: '生产计划科' }).items
  assert.ok(items.some(i => i.claimId === 'claim:c'), JSON.stringify(items))
  close()
})

test('CC-07c 结果稳定且带 match_reasons', () => {
  const { close, retrieval } = ctx()
  const a = retrieval.search({ query: '生产计划' })
  const b = retrieval.search({ query: '生产计划' })
  assert.deepEqual(a, b)
  for (const i of a.items) assert.ok(i.matchReasons.length > 0)
  close()
})

test('CC-07d 分词与打分是纯函数', () => {
  const t = tokenize('生产计划')
  assert.ok(t.includes('计划') && t.includes('生产'))
  assert.ok(scoreText(t, '生产计划以周为单位').score > 0)
  assert.equal(scoreText(t, '晶圆投产').score, 0)
})
