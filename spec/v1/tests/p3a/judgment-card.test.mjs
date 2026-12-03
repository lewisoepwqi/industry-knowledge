import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { openStore, bootstrapGenesis } from '../../../../src/core/store.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { buildJudgmentCard } from '../../../../src/core/judgment-card.mjs'
import { createKnowledgeApiHandler } from '../../../../src/plugin/http-api.mjs'
import { addScope, addClaim, addEvidenceBundle, addBinding, addPatch, gateAll, T0, WS, TASK, RUN } from '../p2a1/fixture.mjs'

function setupFixtureDb() {
  const dir = mkdtempSync(join(tmpdir(), 'ik-jcard-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  const db = store.db
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })

  // 1. Published claim with K2 maturity and admitted evidence
  const c1 = addClaim(db, 'claim:pub1', {
    scopeId: 'scope:s1',
    expression: { text: '气派科技资材部下设生产计划科', slot_id: 'S-01' },
    maturity: 'K2',
  })
  const ev1 = addEvidenceBundle(db, { suffix: 'pub1' })
  addBinding(db, { bindingId: 'bind:pub1', claimId: 'claim:pub1', evidenceId: ev1.evidenceId })

  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const p1 = addPatch(db, {
    patchId: 'patch:1',
    ops: [{ opId: 'op:1', targetId: 'claim:pub1', expectedRevision: 1 }],
  })
  gateAll(gates, p1, { 'claim:pub1': c1 })
  createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({
    patchId: p1.patchId,
    approvedOpIds: ['op:1'],
  })

  // 2. Pending-review claim with admitted evidence (not published in any release)
  addClaim(db, 'claim:pend1', {
    scopeId: 'scope:s1',
    expression: { text: '气派科技计划科向制造总监汇报（待人工确认）', slot_id: 'S-02' },
    lifecycle: 'pending_review',
    maturity: 'K1',
  })
  const ev2 = addEvidenceBundle(db, { suffix: 'pend1' })
  addBinding(db, { bindingId: 'bind:pend1', claimId: 'claim:pend1', evidenceId: ev2.evidenceId })

  return { dir, dbPath, store, db }
}

async function callApi(handler, path) {
  let statusCode = 0
  let rawBody = ''
  const req = { method: 'GET', url: path, headers: { host: '127.0.0.1' } }
  const res = {
    writeHead(code) { statusCode = code },
    end(body) { rawBody = body ? String(body) : '' },
  }
  await handler.handler(req, res)
  return { statusCode, body: rawBody ? JSON.parse(rawBody) : null }
}

test('retrieval.search excludes pending_review by default and includes when includePending=true', () => {
  const { dir, store, db } = setupFixtureDb()
  try {
    const retrieval = createRetrieval({ db, workspaceId: WS })
    const def = retrieval.search({ query: '气派科技' })
    assert.deepEqual(def.items.map(i => i.claimId), ['claim:pub1'])
    assert.equal(def.items[0].statement, '气派科技资材部下设生产计划科')

    const withPending = retrieval.search({ query: '气派科技', includePending: true })
    assert.deepEqual(withPending.items.map(i => i.claimId).sort(), ['claim:pend1', 'claim:pub1'])
    const pend = withPending.items.find(i => i.claimId === 'claim:pend1')
    assert.equal(pend.lifecycleStatus, 'pending_review')
    assert.equal(pend.statement, '气派科技计划科向制造总监汇报（待人工确认）')
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('buildJudgmentCard supports verified, pending_review downgrade, inference_only, gap, and guards', () => {
  const { dir, store, db } = setupFixtureDb()
  try {
    const verified = buildJudgmentCard({
      db,
      workspaceId: WS,
      input: {
        question: '气派科技计划归谁管？',
        conclusion: '气派科技资材部下设生产计划科。',
        status: 'verified',
        scope: { summary: '气派科技 · 2024 年报' },
        supportingClaims: [{ claimId: 'claim:pub1', role: 'primary' }],
      },
    })
    assert.equal(verified.status, 'verified')
    assert.equal(verified.statusDowngradedFrom, null)
    assert.equal(verified.evidenceSummary.totalBindings, 1)
    assert.equal(verified.claims[0].statement, '气派科技资材部下设生产计划科')

    // Anti-upgrade guard: citing pending_review while requesting verified -> downgrades to pending_review
    const downgraded = buildJudgmentCard({
      db,
      workspaceId: WS,
      input: {
        question: '计划科向谁汇报？',
        conclusion: '向制造总监汇报。',
        status: 'verified',
        scope: { summary: '气派科技 · 研究草稿' },
        supportingClaims: [{ claimId: 'claim:pend1', role: 'primary' }],
      },
    })
    assert.equal(downgraded.status, 'pending_review')
    assert.equal(downgraded.statusDowngradedFrom, 'verified')

    // Inference-only synthesis
    const inferred = buildJudgmentCard({
      db,
      workspaceId: WS,
      input: {
        question: '同行是否类似？',
        conclusion: '据此推断同类厂多设独立计划科。',
        status: 'inference_only',
        scope: { summary: '跨企业推理 · 样本=1', sampleSize: 1 },
        inferencePremises: ['claim:pub1'],
      },
    })
    assert.equal(inferred.status, 'inference_only')
    assert.equal(inferred.claims.length, 1)

    // Honest gap
    const gap = buildJudgmentCard({
      db,
      workspaceId: WS,
      input: {
        question: 'MES 供应商是谁？',
        conclusion: '目前缺少 MES 供应商披露证据。',
        status: 'gap',
        scope: { summary: '范围未覆盖' },
        gaps: [{ description: '缺少 MES 供应商信息', suggestedPrompt: '请研究气派科技 MES 供应商' }],
      },
    })
    assert.equal(gap.status, 'gap')
    assert.equal(gap.nextAction, 'fill_gap')

    // Guard: unknown claimId
    assert.throws(
      () => buildJudgmentCard({
        db,
        workspaceId: WS,
        input: {
          question: 'q',
          conclusion: 'c',
          status: 'verified',
          scope: { summary: 's' },
          supportingClaims: [{ claimId: 'claim:missing' }],
        },
      }),
      err => err.code === 'UNKNOWN_CLAIM_REF',
    )

    // Guard: missing evidence for non-gap status
    assert.throws(
      () => buildJudgmentCard({
        db,
        workspaceId: WS,
        input: {
          question: 'q',
          conclusion: 'c',
          status: 'verified',
          scope: { summary: 's' },
        },
      }),
      err => err.code === 'MISSING_EVIDENCE_FOR_STATUS',
    )
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('/api/ik/claims supports includePending=true and direct pending claim lookup', async () => {
  const { dir, dbPath, store } = setupFixtureDb()
  store.close()
  const handler = createKnowledgeApiHandler({
    getDbPath: () => dbPath,
    getWorkspaceId: () => WS,
  })
  try {
    const pubOnly = await callApi(handler, '/api/ik/claims')
    assert.equal(pubOnly.statusCode, 200)
    assert.deepEqual(pubOnly.body.claims.map(c => c.claimId), ['claim:pub1'])

    const withPending = await callApi(handler, '/api/ik/claims?includePending=true')
    assert.equal(withPending.statusCode, 200)
    assert.deepEqual(withPending.body.claims.map(c => c.claimId).sort(), ['claim:pend1', 'claim:pub1'])

    const singlePending = await callApi(handler, '/api/ik/claims?claimId=claim%3Apend1')
    assert.equal(singlePending.statusCode, 200)
    assert.equal(singlePending.body.claims.length, 1)
    assert.equal(singlePending.body.claims[0].lifecycleStatus, 'pending_review')
  } finally {
    handler.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
