// P2a-07 retrieval seam — contracts/scope-match.md（可见性/匹配）+ RP02（reuse_only / no_change receipt）
// 被测公共接口：src/core/retrieval.mjs 的 createRetrieval（search / noChangeReceipt）
//                + src/core/scope-match.mjs 的 matchScope
// 纪律：默认检索只返回 published；advisory / provisional / superseded / conflicted 一律不返回；
//       incompatible 不返回，unknown 返回但不计覆盖（RP03）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createPublisher } from '../../../src/core/publish.mjs'
import { createGateRunner } from '../../../src/core/gates.mjs'
import { createRetrieval } from '../../../src/core/retrieval.mjs'
import { matchScope } from '../../../src/core/scope-match.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const sha = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex')
const closure = (v) => ({ 'ind:child': ['ind:parent'], 'ind:parent': [], 'ind:other': [] }[v] ?? [])
const dim = (status, values = []) => ({ status, values })

// ---------- scope-match 纯函数（S1/S2/S3/S4/S5 简化集） ----------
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
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:cn_child', WS, JSON.stringify({ dimensions: { industry: dim('specified', ['ind:child']), jurisdiction: dim('specified', ['jur:CN']) } }), '{}', '{}', sha('s1'), T0)
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const retrieval = createRetrieval({ db, workspaceId: WS, closure })
  return { db, close, gates, publisher, retrieval }
}

function seedClaim(db, id, { lifecycle = 'candidate', scope = 'scope:cn_child', expression = '{}', claimType = 'descriptive' } = {}) {
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, claimType, 'positive', 'actual', scope, 'direct_extraction', T0, T0, lifecycle)
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, 1, WS, claimType, expression, 'positive', 'actual', scope, '{}', '{}', sha(id), '1.0.0', '1.2.0', T0)
}
function passGates(gates, claimId) {
  for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
    gates.evaluateGate({ runId: RUN, stage: 'S06', gateId: g, subjectKind: 'claim', subjectId: claimId, subjectRevision: 1, policyVersion: 'p1', checks: [{ check_id: 'ok', status: 'pass' }] })
  }
}
function publishClaims(ctx, ids, { advisory = [], provisional = [] } = {}) {
  const { db, gates, publisher } = ctx
  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run('patch:r', WS, RUN, 'release:genesis', '1.0.0', '1.2.0', 'p1', T0, sha('patch:r'), 'verified')
  for (const id of ids) passGates(gates, id)
  return publisher.commit({
    patchId: 'patch:r',
    approvedOps: ids.filter(id => !advisory.some(a => a.claimId === id)).map((id, i) => ({ opId: `op:${i}`, kind: 'propose_claim_revision', claimId: id, claimRevision: 1, expectedRevision: 1, payloadHash: sha('payload' + id), maturity: 'K2' })),
    closure: {
      members: [...ids.map(id => ({ kind: 'claim', id, revision: 1 })), { kind: 'scope', id: 'scope:cn_child', revision: 0 }],
      counterBindings: [], advisoryClaims: advisory, provisionalEntityIds: provisional,
    },
    policyVersion: 'p1', policyHash: sha('policy'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
  })
}

// ---------- 可见性 ----------
test('默认检索只返回 published：candidate / verified / needs_evidence / superseded 均不返回', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  seedClaim(db, 'claim:pub')
  seedClaim(db, 'claim:cand', { lifecycle: 'candidate' })
  seedClaim(db, 'claim:ver', { lifecycle: 'verified' })
  seedClaim(db, 'claim:ne', { lifecycle: 'needs_evidence' })
  seedClaim(db, 'claim:sup', { lifecycle: 'superseded' })
  publishClaims(ctx, ['claim:pub']) // 其余保持 candidate/verified/needs_evidence/superseded
  const r = retrieval.search({ query: 'x' })
  const ids = r.items.map(i => i.claimId)
  assert.deepEqual(ids, ['claim:pub'])
  ctx.close()
})

test('advisory claim 不出现在默认检索（Q3 / CLOS-C3）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  seedClaim(db, 'claim:ref')
  seedClaim(db, 'claim:adv')
  publishClaims(ctx, ['claim:ref', 'claim:adv'], { advisory: [{ claimId: 'claim:adv', revision: 1 }] })
  const ids = retrieval.search({ query: 'x' }).items.map(i => i.claimId)
  assert.deepEqual(ids, ['claim:ref'])
  ctx.close()
})

test('provisional 实体引用的 claim 不进默认检索（AT-13 / CL-05）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  db.prepare(`INSERT INTO entity_type_registry(type_id,registry_version,domain_group,label_zh,status,mvp_enabled,snapshot_at) VALUES(?,?,?,?,?,?,?)`)
    .run('Industry', '1.0.0', 'industry', '行业', 'active', 1, T0)
  db.prepare(`INSERT INTO entities(entity_id,workspace_id,entity_type,entity_type_registry_version,canonical_name,created_at,updated_at,status) VALUES(?,?,?,?,?,?,?,?)`)
    .run('ent:prov', WS, 'Industry', '1.0.0', 'prov', T0, T0, 'provisional')
  seedClaim(db, 'claim:prov', { expression: JSON.stringify({ triple: { subject: { entity_id: 'ent:prov' }, predicate: 'executes', object: { entity_id: 'ent:prov' } } }) })
  seedClaim(db, 'claim:plain')
  publishClaims(ctx, ['claim:prov', 'claim:plain'], { provisional: ['ent:prov'] })
  const ids = retrieval.search({ query: 'x' }).items.map(i => i.claimId)
  assert.deepEqual(ids, ['claim:plain'])
  ctx.close()
})

// ---------- scope 过滤 ----------
test('incompatible 不返回；unknown 返回但标 scope_match=unknown（RP03）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:other', WS, JSON.stringify({ dimensions: { industry: dim('specified', ['ind:other']), jurisdiction: dim('specified', ['jur:CN']) } }), '{}', '{}', sha('s2'), T0)
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:unk', WS, JSON.stringify({ dimensions: { industry: dim('unknown'), jurisdiction: dim('specified', ['jur:CN']) } }), '{}', '{}', sha('s3'), T0)
  seedClaim(db, 'claim:match')
  seedClaim(db, 'claim:other', { scope: 'scope:other' })
  seedClaim(db, 'claim:unk', { scope: 'scope:unk' })
  publishClaims(ctx, ['claim:match', 'claim:other', 'claim:unk'])
  const r = retrieval.search({ query: 'x', scope: { dimensions: { industry: dim('specified', ['ind:child']), jurisdiction: dim('specified', ['jur:CN']) } } })
  const byId = Object.fromEntries(r.items.map(i => [i.claimId, i]))
  assert.ok(byId['claim:match'], 'exact 应返回')
  assert.equal(byId['claim:match'].scopeMatch, 'exact')
  assert.ok(!byId['claim:other'], 'incompatible 不得返回')
  assert.ok(byId['claim:unk'], 'unknown 应返回')
  assert.equal(byId['claim:unk'].scopeMatch, 'unknown')
  assert.equal(byId['claim:unk'].countsForCoverage, false, 'unknown 不计覆盖')
  ctx.close()
})

test('release_selector：latest 用当前指针；exact 可查旧 release（WF13 旧版本仍可查）', () => {
  const ctx = setup()
  const { db, retrieval, publisher } = ctx
  seedClaim(db, 'claim:r2only')
  const r2 = publishClaims(ctx, ['claim:r2only'])
  // 旧 release（genesis）不含任何 claim 成员
  const latest = retrieval.search({ query: 'x' })
  assert.equal(latest.releaseId, r2.releaseId)
  assert.deepEqual(latest.items.map(i => i.claimId), ['claim:r2only'])
  const old = retrieval.search({ query: 'x', releaseSelector: { kind: 'exact', value: 'release:genesis' } })
  assert.equal(old.releaseId, 'release:genesis')
  assert.deepEqual(old.items, [])
  ctx.close()
})

// ---------- RP02：reuse_only 路径 ----------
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
  assert.equal(db.prepare('SELECT count(*) n FROM search_logs').get().n, 0, '复用路径不得产生搜索')
  assert.equal(retrieval.outcomeForRun(RUN), 'reuse_only')
  ctx.close()
})

test('RP02b 同 key 二次 no_change → 返回原 receipt（幂等）', () => {
  const ctx = setup()
  const { db, retrieval } = ctx
  const a = retrieval.noChangeReceipt({ runId: RUN, patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: 'k:dup', payloadDigest: sha('nc') })
  const b = retrieval.noChangeReceipt({ runId: RUN, patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: 'k:dup', payloadDigest: sha('nc') })
  assert.equal(b.receiptId, a.receiptId)
  assert.equal(b.replayed, true)
  assert.equal(db.prepare("SELECT count(*) n FROM receipts WHERE kind='no_change'").get().n, 1)
  ctx.close()
})