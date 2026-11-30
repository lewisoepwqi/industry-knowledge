// P2a 退出证据：FakeAgent 端到端纵向切片（无模型、无网络、固定时钟）
// 链路：ResearchSpec → FakeResearcher（snapshot/evidence）→ FakeCompiler（候选主张）
//       → FakeVerifier（判定）→ G0–G4 → 发布事务 → Release → 检索 → 第二次研究复用
// 断言对象：DB 持久化状态 + fixture expected.json 的裁决/可发布集合（L0.md §0.2 断言纪律）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createGateRunner } from '../../../src/core/gates.mjs'
import { createPublisher } from '../../../src/core/publish.mjs'
import { createRetrieval } from '../../../src/core/retrieval.mjs'
import { buildCoverageReport, slotStatus } from '../../../src/core/coverage.mjs'
import { loadFixture, fakeResearcher, fakeCompiler, fakeVerifier } from '../../../src/agents/fake-agent.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const FIX = join(ROOT, 'spec/v1/fixtures/synthetic-manufacturing')
const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:e2e', TASK = 'task:e2e', RUN = 'run:e2e'
const sha = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex')

const ANCESTORS = {
  'industry:synthetic_discrete_manufacturing': [],
  'industry:synthetic_other': [],
}
const closure = (v) => ANCESTORS[v] ?? []
const fixture = loadFixture(FIX)

function seed(db) {
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })

  // entity_type_registry：fixture 用到的类型
  const types = new Set()
  for (const e of fixture.claims.claims) {
    const expr = e.claim.expression
    for (const t of [expr?.subject, expr?.object]) if (t?.entity_type) types.add(t.entity_type)
  }
  for (const t of types) {
    db.prepare(`INSERT INTO entity_type_registry(type_id,registry_version,domain_group,label_zh,status,mvp_enabled,snapshot_at) VALUES(?,?,?,?,?,?,?)`)
      .run(t, '1.0.0', 'industry', t, 'active', 1, T0)
  }

  // scopes
  for (const s of fixture.scopes.scopes) {
    db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
      .run(s.scope_id, WS, JSON.stringify({ dimensions: s.dimensions }), '{}', JSON.stringify(s.valid_time ?? {}), sha(s.scope_id), T0)
  }

  // sources / snapshots / evidence
  for (const s of fixture.sources.sources) {
    db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
      .run(s.source_id, WS, s.source_family_id, s.origin, s.role, JSON.stringify(s.rights), T0)
    db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref) VALUES(?,?,?,?,?,?,?,?,?)`)
      .run(s.snapshot.snapshot_id, WS, s.source_id, T0, s.snapshot.content_hash, 'text/plain', 'fixture', '1.0.0', `snapshots/${s.snapshot.snapshot_id}`)
  }
  for (const e of fixture.sources.evidence) {
    db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,extraction_method,research_run_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run(e.evidence_id, WS, e.snapshot_id, e.locator?.kind ?? 'text', JSON.stringify(e.locator), e.quote_hash, e.original_text, e.extraction?.method ?? 'manual', RUN, e.status ?? 'admitted', T0)
  }

  // claims / claim_revisions / bindings
  for (const entry of fixture.claims.claims) {
    const c = entry.claim
    db.prepare(`INSERT INTO claims(claim_id,workspace_id,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity,causal_claim) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(c.claim_id, WS, c.claim_type, c.polarity, c.modality, c.scope_id, c.derivation?.method ?? 'direct_extraction', T0, T0, 'candidate', 'K0', c.causal_claim === true ? 1 : 0)
    db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(c.claim_id, c.revision ?? 1, WS, c.claim_type, JSON.stringify(c.expression ?? {}), c.polarity, c.modality, c.scope_id, JSON.stringify(c.derivation ?? {}), JSON.stringify(c.lifecycle ?? {}), sha(c.claim_id), '1.0.0', '1.2.0', T0)
    for (const b of entry.evidence_bindings ?? []) {
      db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,recorded_at,independent_support) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(b.binding_id, b.revision ?? 1, WS, c.claim_id, b.claim_revision ?? 1, b.evidence_id, b.relationship, b.directness, b.scope_match, T0, T0, b.independent_support ? 1 : 0)
    }
  }
}

test('E2E：FakeAgent 全链产出 expected.json 的裁决与可发布集合（outcome=partial）', () => {
  const { db, close } = openStore(':memory:')
  seed(db)
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const retrieval = createRetrieval({ db, workspaceId: WS, closure })

  // 1) Researcher：snapshot 与 fixture 声明 hash 一致
  const research = fakeResearcher(fixture)
  assert.equal(research.snapshots.length, 3)
  for (const s of research.snapshots) {
    const row = db.prepare('SELECT content_hash FROM snapshots WHERE snapshot_id=?').get(s.snapshotId)
    assert.equal(row.content_hash, s.contentHash)
  }

  // 2) Compiler：候选主张
  const candidates = fakeCompiler(fixture)
  assert.equal(candidates.length, 10)

  // 3) Verifier：独立判定（不读 expected）
  const decisions = fakeVerifier(fixture, candidates, { closure })
  const counts = decisions.reduce((a, d) => { a[d.verdict] = (a[d.verdict] || 0) + 1; return a }, {})
  // 期望计数来自 fixture 自身声明（claims.json coverage_assertions），不是被测代码推导
  const expectedCounts = fixture.claims.coverage_assertions.expected_verdict_counts
  assert.equal(counts.pass, expectedCounts.pass, `pass=${counts.pass}`)
  assert.equal(counts.needs_evidence ?? 0, expectedCounts.needs_evidence, `needs_evidence=${counts.needs_evidence}`)
  assert.equal(counts.reject ?? 0, 0)
  assert.equal(counts.needs_revision ?? 0, 0)

  // 裁决与 fixture 逐条一致
  for (const d of decisions) {
    const exp = fixture.claims.claims.find(x => x.claim.claim_id === d.claimId).expected_verdict
    assert.equal(d.verdict, exp, `${d.claimId} verdict`)
  }

  // 4) G0–G4：可见记录（每次求值落 gate_results）
  for (const d of decisions) {
    for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
      const v = d.gates[g] ?? 'pass'
      gates.evaluateGate({
        runId: RUN, stage: 'S06', gateId: g, subjectKind: 'claim', subjectId: d.claimId, subjectRevision: 1,
        policyVersion: 'p1', policyHash: sha('policy'),
        applicable: v !== 'not_applicable',
        checks: [{ check_id: 'verify', status: v === 'pass' ? 'pass' : 'fail' }],
        primaryReasonCode: v === 'pass' ? null : (d.reasonCodes[0] ?? 'unsupported_claim'),
      })
    }
  }
  assert.ok(db.prepare('SELECT count(*) n FROM gate_results').get().n >= 50)

  // 5) 发布可发布子集（7 条）
  const publishableIds = decisions.filter(d => d.verdict === 'pass').map(d => d.claimId)
  assert.deepEqual([...publishableIds].sort(), [...fixture.expected.publishable_claim_ids].sort())

  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run('patch:e2e', WS, RUN, 'release:genesis', '1.0.0', '1.2.0', 'p1', T0, sha('patch:e2e'), 'verified')

  const release = publisher.commit({
    patchId: 'patch:e2e',
    approvedOps: publishableIds.map((id, i) => ({ opId: `op:${i}`, kind: 'propose_claim_revision', claimId: id, claimRevision: 1, expectedRevision: 1, payloadHash: sha('payload' + id), maturity: 'K2' })),
    closure: {
      members: [
        ...publishableIds.map(id => ({ kind: 'claim', id, revision: 1 })),
        ...[...new Set(publishableIds.map(id => fixture.claims.claims.find(x => x.claim.claim_id === id).claim.scope_id))].map(sid => ({ kind: 'scope', id: sid, revision: 0 })),
      ],
      counterBindings: [], advisoryClaims: [], provisionalEntityIds: [],
    },
    policyVersion: 'p1', policyHash: sha('policy'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
  })
  assert.equal(db.prepare("SELECT count(*) n FROM claims WHERE lifecycle_status='published'").get().n, 7)
  assert.equal(db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id, release.releaseId)

  // 6) 检索：默认只返回 7 条已发布
  const search = retrieval.search({ query: '生产计划' })
  assert.equal(search.items.length, 7)

  // 7) 覆盖度：10 required → covered 7 / missing 3 / ratio 0.7（分母机制）
  const slots = fixture.claims.claims.map(x => {
    const c = x.claim
    const d = decisions.find(dd => dd.claimId === c.claim_id)
    const status = slotStatus({
      slot: { slotId: `slot:${c.claim_id}`, allowedClaimTypes: [c.claim_type] },
      // 只把已发布主张纳入 slot 评估；C06/C07 为 synthesis，其支持由前提传递（verdict=pass 即已证支持）
      claims: [{ claimId: c.claim_id, claimType: c.claim_type, lifecycleStatus: d.verdict === 'pass' ? 'published' : 'candidate', scopeMatch: 'exact', hasAdmittedSupport: d.verdict === 'pass', relationship: 'supports' }],
      acceptanceSatisfied: d.verdict === 'pass',
    })
    return { slotId: `slot:${c.claim_id}`, required: true, status }
  })
  const coverage = buildCoverageReport(db, {
    workspaceId: WS, runId: RUN, specRevision: 1, basisReleaseId: 'release:genesis', producedReleaseId: release.releaseId, now: T0,
    slots, stopReason: 'coverage_sufficient', outcome: fixture.expected.run_outcome, metrics: { budget_mode: 'counted' },
  })
  assert.equal(coverage.coveredRequired, 7)
  assert.equal(coverage.applicableRequired, 10)
  assert.equal(coverage.notApplicable, 0)
  assert.equal(coverage.coverageRatio, 0.7)
  assert.equal(coverage.denominatorHash, 'sha256:' + createHash('sha256').update(Buffer.from(`dsh-ik:v1:subset\0${JSON.stringify({ applicable_required: slots.map(s => s.slotId).sort(), spec_revision: 1 })}`, 'utf8')).digest('hex'))

  // 8) 第二次研究复用：no_change receipt、0 搜索、outcome=reuse_only
  const reuse = retrieval.noChangeReceipt({
    runId: RUN, patchId: 'patch:genesis', basisReleaseId: release.releaseId,
    idempotencyKey: 'e2e:reuse', payloadDigest: sha('reuse'), reusedClaimRefs: publishableIds.map(id => ({ claimId: id, revision: 1 })),
  })
  assert.equal(reuse.kind, 'no_change')
  assert.equal(db.prepare('SELECT count(*) n FROM search_logs').get().n, 0)
  assert.equal(retrieval.outcomeForRun(RUN), 'reuse_only')

  close()
})