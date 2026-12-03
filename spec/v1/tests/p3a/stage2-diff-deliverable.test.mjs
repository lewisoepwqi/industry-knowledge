import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { openStore, bootstrapGenesis } from '../../../../src/core/store.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { computeReleaseDiff } from '../../../../src/core/release-diff.mjs'
import { buildDeliverableCard } from '../../../../src/core/deliverable-card.mjs'
import { executeInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import { createKnowledgeApiHandler } from '../../../../src/plugin/http-api.mjs'
import { addScope, addClaim, addEvidenceBundle, addBinding, addPatch, gateAll, recordBoundGates, T0, WS, TASK, RUN } from '../p2a1/fixture.mjs'

async function callApi(handler, path) {
  let statusCode = 0
  let rawBody = ''
  await handler.handler({ method: 'GET', url: path, headers: { host: '127.0.0.1' } }, {
    writeHead(code) { statusCode = code },
    end(body) { rawBody = body ? String(body) : '' },
  })
  return { statusCode, body: rawBody ? JSON.parse(rawBody) : null }
}

test('computeReleaseDiff and GET /api/ik/diff compute added, revised, retracted and 30s impactSummary', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-diff-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  const db = store.db
  try {
    bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })

    const c1 = addClaim(db, 'claim:c1', { scopeId: 'scope:s1', expression: { text: '气派科技计划部初版描述' } })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: ev1.evidenceId })

    const c2 = addClaim(db, 'claim:c2', { scopeId: 'scope:s1', expression: { text: '旧版待撤回结论' } })
    const ev2 = addEvidenceBundle(db, { suffix: '2' })
    addBinding(db, { bindingId: 'bind:2', claimId: 'claim:c2', evidenceId: ev2.evidenceId })

    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    const p1 = addPatch(db, {
      patchId: 'patch:1',
      ops: [
        { opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1 },
        { opId: 'op:2', targetId: 'claim:c2', expectedRevision: 1 },
      ],
    })
    gateAll(gates, p1, { 'claim:c1': c1, 'claim:c2': c2 })
    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    const r1 = pub.commit({ patchId: p1.patchId, approvedOpIds: ['op:1', 'op:2'] })

    // Release 2: revise claim:c1 (rev 2), deprecate claim:c2, add claim:c3
    db.exec('BEGIN IMMEDIATE')
    db.prepare('INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,?,?,?)').run(r1.releaseId, 'patch:rev', T0)
    db.prepare('UPDATE claims SET revision=2, lifecycle_status=? WHERE claim_id=?').run('verified', 'claim:c1')
    db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()
    db.exec('COMMIT')
    db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,causal_claim,derivation_json,lifecycle_json,normative_basis_json,content_hash,ontology_version,predicate_registry_version,dependency_hash,recorded_at)
      SELECT claim_id,2,workspace_id,claim_type,?,polarity,modality,scope_id,causal_claim,derivation_json,lifecycle_json,normative_basis_json,content_hash,ontology_version,predicate_registry_version,dependency_hash,recorded_at
      FROM claim_revisions WHERE claim_id='claim:c1' AND revision=1`).run(JSON.stringify({ text: '气派科技计划部直属总经理（修订版）' }))
    addBinding(db, { bindingId: 'bind:1v2', claimId: 'claim:c1', claimRevision: 2, evidenceId: ev1.evidenceId })

    const c3 = addClaim(db, 'claim:c3', { scopeId: 'scope:s1', expression: { text: '通富微电由生产管理部安排计划' } })
    const ev3 = addEvidenceBundle(db, { suffix: '3' })
    addBinding(db, { bindingId: 'bind:3', claimId: 'claim:c3', evidenceId: ev3.evidenceId })

    const p2 = addPatch(db, {
      patchId: 'patch:2',
      baseReleaseId: r1.releaseId,
      ops: [
        { opId: 'op:21', kind: 'propose_claim_revision', targetId: 'claim:c1', expectedRevision: 2 },
        { opId: 'op:22', kind: 'propose_deprecation', targetId: 'claim:c2', expectedRevision: 1 },
        { opId: 'op:23', kind: 'propose_claim_revision', targetId: 'claim:c3', expectedRevision: 1 },
      ],
    })
    recordBoundGates(gates, {
      claimId: 'claim:c1',
      revision: 2,
      payloadHash: p2.ops[0].payloadHash,
      dependencyHash: c1.dependencyHash,
      policyHash: p2.policyHash,
      baseReleaseId: r1.releaseId,
    })
    recordBoundGates(gates, {
      claimId: 'claim:c3',
      revision: 1,
      payloadHash: p2.ops[2].payloadHash,
      dependencyHash: c3.dependencyHash,
      policyHash: p2.policyHash,
      baseReleaseId: r1.releaseId,
    })
    const r2 = pub.commit({ patchId: p2.patchId, approvedOpIds: ['op:21', 'op:22', 'op:23'] })

    const diff = computeReleaseDiff({ db, workspaceId: WS, releaseId: r2.releaseId, compareReleaseId: r1.releaseId })
    assert.equal(diff.counts.retracted, 1)
    assert.equal(diff.counts.revised, 1)
    assert.equal(diff.counts.added, 1)
    assert.equal(diff.counts.total, 3)
    assert.equal(diff.changes[0].changeType, 'retracted')
    assert.equal(diff.groups.revised[0].previousStatement, '气派科技计划部初版描述')
    assert.equal(diff.groups.revised[0].currentStatement, '气派科技计划部直属总经理（修订版）')
    assert.match(diff.impactSummary, /共 3 项变化/)
    assert.ok(Array.isArray(diff.recentReleases) && diff.recentReleases.length >= 2)
    assert.equal(typeof diff.pendingClaimsCount, 'number')
    store.close()

    const handler = createKnowledgeApiHandler({ getDbPath: () => dbPath, getWorkspaceId: () => WS })
    try {
      const apiDiff = await callApi(handler, `/api/ik/diff?releaseId=${encodeURIComponent(r2.releaseId)}&compareReleaseId=${encodeURIComponent(r1.releaseId)}`)
      assert.equal(apiDiff.statusCode, 200)
      assert.equal(apiDiff.body.counts.total, 3)
    } finally {
      handler.dispose()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('buildDeliverableCard enforces [知识]/[推理]/[缺口] tags, flags pending_review, and exports Markdown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-deliv-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  try {
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
    const res = executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        question: '气派科技计划归属',
        confirmed: true,
        findings: [{
          statement: '气派科技设独立计划部，直属总经理。',
          quote: '公司组织结构中计划部由总经理直管。',
          sourceUrl: 'https://example.com/qipai.pdf',
        }],
      },
    })
    const pendingId = res.claims[0].claimId

    const card = buildDeliverableCard({
      db: store.db,
      workspaceId: WS,
      input: {
        title: 'XX 客户封测行业简报',
        clientContext: '用于下周客户高层访谈',
        items: [
          { tag: '[知识]', text: '气派科技设独立计划部，由总经理直管。', claimIds: [pendingId] },
          { tag: '[推理]', text: '中型封测代工厂常见独立计划部设置。', premiseClaimIds: [pendingId] },
          { tag: '[缺口]', text: '客户内部是否保留独立计划岗尚未确认。', interviewQuestion: '贵司当前排产与物料齐套由哪个部门统筹？' },
        ],
      },
    })
    assert.equal(card.counts.knowledge, 1)
    assert.equal(card.counts.inference, 1)
    assert.equal(card.counts.gap, 1)
    assert.equal(card.items[0].pendingReview, true)
    assert.match(card.markdown, /\*\*\[知识\]\*\*（待人工确认）/)
    assert.match(card.markdown, /\*\*\[推理\]\*\*/)
    assert.match(card.markdown, /建议访谈问题：贵司当前排产与物料齐套由哪个部门统筹？/)

    assert.throws(
      () => buildDeliverableCard({
        db: store.db,
        workspaceId: WS,
        input: { title: 't', items: [{ tag: '[知识]', text: '无引用知识', claimIds: [] }] },
      }),
      err => err.code === 'MISSING_EVIDENCE_FOR_STATUS',
    )

    assert.throws(
      () => buildDeliverableCard({
        db: store.db,
        workspaceId: WS,
        input: { title: 't', items: [{ tag: '[推理]', text: '无前提推理', premiseClaimIds: [] }] },
      }),
      err => err.code === 'MISSING_PREMISE_REFS',
    )

    assert.throws(
      () => buildDeliverableCard({
        db: store.db,
        workspaceId: WS,
        input: { title: 't', items: [{ tag: '[知识]', text: '假引用', claimIds: ['claim:fake'] }] },
      }),
      err => err.code === 'UNKNOWN_CLAIM_REF',
    )
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
