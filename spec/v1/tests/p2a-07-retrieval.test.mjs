// P2a-07 retrieval seam — contracts/scope-match.md + RP02（reuse_only / no_change receipt）
// P2a.1 后：发布走 DB 绑定门禁；检索可见性语义保持不变（published / advisory / provisional）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createPublisher } from '../../../src/core/publish.mjs'
import { createGateRunner } from '../../../src/core/gates.mjs'
import { createRetrieval } from '../../../src/core/retrieval.mjs'
import { auditReplay, captureReplayState } from '../../../experiments/v0.5/k03/audit-replay.mjs'
import { matchScope } from '../../../src/core/scope-match.mjs'
import { T0, WS, RUN, sha, addScope, addClaim, addPatch, recordBoundGates } from './p2a1/fixture.mjs'

const TASK = 'task:test'
const closure = (v) => ({ 'ind:child': ['ind:parent'], 'ind:parent': [], 'ind:other': [] }[v] ?? [])
const dim = (status, values = []) => ({ status, values })

test('scope-match：exact / compatible / partial / unknown / incompatible 五态', () => {
  const scopeOf = (ind) => ({ dimensions: { industry: ind, jurisdiction: dim('specified', ['jur:CN']) } })
  assert.equal(matchScope(scopeOf(dim('specified', ['ind:child'])), scopeOf(dim('specified', ['ind:child'])), closure), 'exact')
  assert.equal(matchScope(scopeOf(dim('specified', ['ind:parent'])), scopeOf(dim('specified', ['ind:child'])), closure), 'compatible')
  assert.equal(matchScope(scopeOf(dim('specified', ['ind:child'])), scopeOf(dim('specified', ['ind:parent'])), closure), 'partial')
  assert.equal(matchScope(scopeOf(dim('unknown')), scopeOf(dim('specified', ['ind:child'])), closure), 'unknown')
  assert.equal(matchScope(scopeOf(dim('specified', ['ind:other'])), scopeOf(dim('specified', ['ind:child'])), closure), 'incompatible')
  assert.equal(matchScope(scopeOf(dim('any')), scopeOf(dim('specified', ['ind:child'])), closure), 'compatible')
})

function setup() {
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  addScope(db, 'scope:s1')
  addScope(db, 'scope:cn_child', { industry: dim('specified', ['ind:child']), jurisdiction: dim('specified', ['jur:CN']) })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const retrieval = createRetrieval({ db, workspaceId: WS, closure })
  return { db, close, gates, publisher, retrieval, base: 'release:genesis', seq: 0 }
}

function publishClaims(ctx, ids, { scope = 'scope:cn_child' } = {}) {
  const { db, gates, publisher } = ctx
  ctx.seq += 1
  const patchId = `patch:r${ctx.seq}`
  const ops = ids.map(id => ({ opId: `op:${id}`, targetId: id, expectedRevision: 1, payloadHash: sha(`payload:${id}`) }))
  const p = addPatch(db, { patchId, baseReleaseId: ctx.base, ops })
  for (const op of p.ops) {
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(op.targetId)
    recordBoundGates(gates, {
      claimId: op.targetId, revision: 1, payloadHash: op.payloadHash,
      dependencyHash: row.dependency_hash, policyHash: p.policyHash, baseReleaseId: ctx.base,
    })
  }
  const r = publisher.commit({ patchId, approvedOpIds: ops.map(o => o.opId) })
  ctx.base = r.releaseId
  return r
}

test('默认检索只返回 published：candidate / verified / needs_evidence / superseded 均不返回', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  addClaim(db, 'claim:pub')
  addClaim(db, 'claim:cand', { lifecycle: 'candidate' })
  addClaim(db, 'claim:ver', { lifecycle: 'verified' })
  addClaim(db, 'claim:ne', { lifecycle: 'needs_evidence' })
  addClaim(db, 'claim:sup', { lifecycle: 'superseded' })
  publishClaims(ctx, ['claim:pub'])
  const ids = retrieval.search({ query: '生产计划' }).items.map(i => i.claimId)
  assert.deepEqual(ids, ['claim:pub'])
  ctx.close()
})

test('advisory claim 不出现在默认检索（Q3 / CLOS-C3）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  addClaim(db, 'claim:ref')
  addClaim(db, 'claim:adv', { lifecycle: 'published', publishedInReleaseId: 'release:genesis' })
  const r = publishClaims(ctx, ['claim:ref'])
  // 模拟 advisory 通道：成员行 + advisory 行同时存在（P1.1 不启用发布，只验证检索）
  db.prepare(`INSERT INTO release_members(release_id,member_kind,member_id,member_revision,workspace_id,member_state,added_at) VALUES(?,?,?,?,?,?,?)`)
    .run(r.releaseId, 'claim', 'claim:adv', 1, WS, 'published', T0)
  db.prepare(`INSERT INTO release_advisory_claims(release_id,claim_id,revision,workspace_id,added_at) VALUES(?,?,?,?,?)`)
    .run(r.releaseId, 'claim:adv', 1, WS, T0)
  const ids = retrieval.search({ query: '生产计划' }).items.map(i => i.claimId)
  assert.deepEqual(ids, ['claim:ref'])
  ctx.close()
})

test('provisional 实体引用的 claim 不进默认检索（AT-13 / CL-05）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  db.prepare(`INSERT INTO entity_type_registry(type_id,registry_version,domain_group,label_zh,status,mvp_enabled,snapshot_at) VALUES(?,?,?,?,?,?,?)`)
    .run('Industry', '1.0.0', 'industry', '行业', 'active', 1, T0)
  db.prepare(`INSERT INTO entities(entity_id,workspace_id,entity_type,entity_type_registry_version,canonical_name,created_at,updated_at,status,current_revision) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('ent:prov', WS, 'Industry', '1.0.0', 'prov', T0, T0, 'provisional', 1)
  addClaim(db, 'claim:prov', {
    lifecycle: 'published', publishedInReleaseId: 'release:genesis',
    expression: { triple: { subject: { entity_id: 'ent:prov' }, predicate: 'executes', object: { entity_id: 'ent:prov' } } },
  })
  addClaim(db, 'claim:plain')
  const r = publishClaims(ctx, ['claim:plain'])
  db.prepare(`INSERT INTO release_members(release_id,member_kind,member_id,member_revision,workspace_id,member_state,added_at) VALUES(?,?,?,?,?,?,?)`)
    .run(r.releaseId, 'claim', 'claim:prov', 1, WS, 'published', T0)
  const ids = retrieval.search({ query: '生产计划' }).items.map(i => i.claimId)
  assert.deepEqual(ids, ['claim:plain'])
  ctx.close()
})

test('incompatible 不返回；unknown 返回但标 scope_match=unknown（RP03）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  addScope(db, 'scope:other', { industry: dim('specified', ['ind:other']), jurisdiction: dim('specified', ['jur:CN']) })
  addScope(db, 'scope:unk', { industry: dim('unknown'), jurisdiction: dim('specified', ['jur:CN']) })
  addClaim(db, 'claim:match', { scopeId: 'scope:cn_child' })
  addClaim(db, 'claim:other', { scopeId: 'scope:other' })
  addClaim(db, 'claim:unk', { scopeId: 'scope:unk' })
  publishClaims(ctx, ['claim:match', 'claim:other', 'claim:unk'])
  const r = retrieval.search({
    query: '生产计划',
    scope: { dimensions: { industry: dim('specified', ['ind:child']), jurisdiction: dim('specified', ['jur:CN']) } },
  })
  const byId = Object.fromEntries(r.items.map(i => [i.claimId, i]))
  assert.ok(byId['claim:match'])
  assert.equal(byId['claim:match'].scopeMatch, 'exact')
  assert.ok(!byId['claim:other'])
  assert.ok(byId['claim:unk'])
  assert.equal(byId['claim:unk'].scopeMatch, 'unknown')
  assert.equal(byId['claim:unk'].countsForCoverage, false)
  ctx.close()
})

test('release_selector：latest 用当前指针；exact 可查旧 release（WF13）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  addClaim(db, 'claim:r2only')
  const r2 = publishClaims(ctx, ['claim:r2only'])
  const latest = retrieval.search({ query: '生产计划' })
  assert.equal(latest.releaseId, r2.releaseId)
  assert.deepEqual(latest.items.map(i => i.claimId), ['claim:r2only'])
  const old = retrieval.search({ query: '生产计划', releaseSelector: { kind: 'exact', value: 'release:genesis' } })
  assert.equal(old.releaseId, 'release:genesis')
  assert.deepEqual(old.items, [])
  ctx.close()
})

test('RP02 复用足够：no_change receipt 且不产生搜索（search_logs=0、outcome=reuse_only）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  const receipt = retrieval.noChangeReceipt({
    runId: RUN, patchId: 'patch:genesis', basisReleaseId: 'release:genesis',
    idempotencyKey: 'k:nochange', payloadDigest: sha('nc'), reusedClaimRefs: [{ claimId: 'claim:x', revision: 1 }],
  })
  assert.equal(receipt.kind, 'no_change')
  const row = db.prepare('SELECT kind, produced_release_id, basis_release_id FROM receipts WHERE receipt_id=?').get(receipt.receiptId)
  assert.equal(row.kind, 'no_change')
  assert.equal(row.produced_release_id, null)
  assert.equal(row.basis_release_id, 'release:genesis')
  assert.equal(db.prepare('SELECT count(*) n FROM search_logs').get().n, 0)
  assert.equal(retrieval.outcomeForRun(RUN), 'reuse_only')
  ctx.close()
})

test('RP02b 同 key 二次 no_change → 返回原 receipt（幂等）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  const a = retrieval.noChangeReceipt({ runId: RUN, patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: 'k:dup', payloadDigest: sha('nc') })
  const capture = () => captureReplayState({ db, workspaceId: WS, idempotencyKey: 'k:dup' })
  const before = capture()
  const b = retrieval.noChangeReceipt({ runId: RUN, patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: 'k:dup', payloadDigest: sha('nc') })
  assert.equal(b.receiptId, a.receiptId)
  assert.equal(b.replayed, true)
  const after = capture()
  assert.ok(auditReplay({ before, after }).zeroDuplicateWrites)
  assert.equal(after.receipt.kind, 'no_change')
  const altered = structuredClone(after)
  altered.assets.evidence.rows++
  assert.deepEqual(auditReplay({ before, after: altered }).changedAssets, ['evidence'])
  assert.equal(db.prepare("SELECT count(*) n FROM receipts WHERE kind='no_change'").get().n, 1)
  ctx.close()
})

test('K03 复用计分绑定问题、冻结基线和主张修订，区分错配与新增', async () => {
  const { auditK03ClaimReuse } = await import('../../../experiments/v0.5/k03/audit-reuse.mjs')
  const { buildCoverageReport } = await import('../../../src/core/coverage.mjs')
  const ctx = setup()
  try {
    const { db } = ctx
    for (const id of ['claim:right', 'claim:wrong', 'claim:missed']) addClaim(db, id)
    const prior = publishClaims(ctx, ['claim:right', 'claim:wrong', 'claim:missed'])
    // The new experimental run is measured from the exact published baseline.
    db.prepare("UPDATE runs SET base_release_id=?,produced_release_id=NULL,state='completed' WHERE run_id=?").run(prior.releaseId, RUN)
    const ref = (slotId, claimId) => ({ slotId, claimId, revision: 1 })
    const annotation = { runId: RUN, basisReleaseId: prior.releaseId,
      expectedReuse: [ref('slot:a', 'claim:right'), ref('slot:b', 'claim:missed')] }
    const audit = data => auditK03ClaimReuse({ db, workspaceId: WS, annotation: data })
    assert.equal(audit(annotation).measured, false)
    buildCoverageReport(db, { workspaceId: WS, runId: RUN, specRevision: 1, basisReleaseId: prior.releaseId, now: T0,
      stopReason: 'no_accessible_evidence', outcome: 'partial', slots: [
        { slotId: 'slot:a', required: true, status: 'covered', claimRefs: [
          ref('slot:a', 'claim:right'), ref('slot:a', 'claim:wrong'), ref('slot:a', 'claim:not-in-base'),
        ] },
        { slotId: 'slot:b', required: true, status: 'missing' },
      ] })
    const result = audit(annotation)
    assert.deepEqual(result.correctReuse, { correct: 1, total: 2 })
    assert.deepEqual(result.falseReuse, { incorrect: 1, total: 2 })
    assert.deepEqual(result.missed, [ref('slot:b', 'claim:missed')])
    assert.deepEqual(result.nonBaselineReferences, [ref('slot:a', 'claim:not-in-base')])
    assert.throws(() => audit({ ...annotation, basisReleaseId: 'release:genesis' }), /冻结基线/)
  } finally {
    ctx.close()
  }
})
