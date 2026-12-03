import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

import { openStore, bootstrapGenesis } from '../../../../src/core/store.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { createConsultingAgent } from '../../../../src/agents/consulting-agent.mjs'
import { buildComparisonMatrix } from '../../../../src/core/comparison-matrix.mjs'
import { decideHumanReview } from '../../../../src/core/human-review.mjs'
import { executeInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import { createKnowledgeApiHandler } from '../../../../src/plugin/http-api.mjs'
import { T0, WS, TASK, RUN } from '../p2a1/fixture.mjs'

async function callApi(handler, method, path, body = null) {
  let statusCode = 0
  let rawBody = ''
  const req = body == null
    ? { method, url: path, headers: { host: '127.0.0.1' }, async *[Symbol.asyncIterator]() {} }
    : Object.assign(Readable.from([JSON.stringify(body)]), { method, url: path, headers: { host: '127.0.0.1' } })
  const res = {
    writeHead(code) { statusCode = code },
    end(text) { rawBody = text ? String(text) : '' },
  }
  await handler.handler(req, res)
  return { statusCode, body: rawBody ? JSON.parse(rawBody) : null }
}

function setupDbWithTwoPendingClaims() {
  const dir = mkdtempSync(join(tmpdir(), 'ik-stage2-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  const res = executeInteractiveResearch({
    db: store.db,
    workspaceId: WS,
    input: {
      mode: 'execute',
      question: '封测厂生产计划部门对比',
      confirmed: true,
      findings: [
        {
          statement: '气派科技设独立计划部，由总经理直管。',
          quote: '气派科技组织结构中计划部直属总经理管理。',
          sourceUrl: 'https://example.com/qipai.pdf',
          entityName: '气派科技',
          reportedTime: '2024-03-01',
        },
        {
          statement: '通富微电由生产管理部统筹生产计划。',
          quote: '通富微电生产管理部负责生产计划与交期控制。',
          sourceUrl: 'https://example.com/tongfu.pdf',
          entityName: '通富微电',
          reportedTime: '2024-04-01',
        },
      ],
    },
  })
  return { dir, dbPath, store, claimIds: res.claims.map(c => c.claimId) }
}

test('buildComparisonMatrix validates claims, downgrades pending cells, and generates Markdown', () => {
  const { dir, store, claimIds } = setupDbWithTwoPendingClaims()
  try {
    const matrix = buildComparisonMatrix({
      db: store.db,
      workspaceId: WS,
      input: {
        title: '封测厂计划职能对比',
        summary: '样本覆盖 2 家封测厂，均为研究待审草稿。',
        dimensions: ['计划部门', '汇报线'],
        rows: [
          {
            entity: '气派科技',
            cells: [
              { dimension: '计划部门', value: '独立计划部', status: 'verified', claimIds: [claimIds[0]] },
              { dimension: '汇报线', value: '总经理直管', status: 'pending_review', claimIds: [claimIds[0]] },
            ],
          },
          {
            entity: '通富微电',
            cells: [
              { dimension: '计划部门', value: '生产管理部', status: 'verified', claimIds: [claimIds[1]] },
              { dimension: '汇报线', value: '暂无披露', status: 'gap', claimIds: [] },
            ],
          },
        ],
      },
    })
    assert.equal(matrix.matrixVersion, '1.0')
    assert.equal(matrix.rows[0].cells[0].status, 'pending_review')
    assert.equal(matrix.rows[0].cells[0].downgraded, true)
    assert.equal(matrix.rows[1].cells[1].status, 'gap')
    assert.match(matrix.markdown, /\| 气派科技 \| \[待审\] 独立计划部 \| \[待审\] 总经理直管 \|/)

    assert.throws(
      () => buildComparisonMatrix({
        db: store.db,
        workspaceId: WS,
        input: {
          title: 'bad',
          dimensions: ['d1'],
          rows: [{ entity: 'e1', cells: [{ dimension: 'd1', value: 'v', status: 'verified', claimIds: ['claim:nonexistent'] }] }],
        },
      }),
      err => err.code === 'UNKNOWN_CLAIM_REF',
    )

    assert.throws(
      () => buildComparisonMatrix({
        db: store.db,
        workspaceId: WS,
        input: {
          title: 'bad2',
          dimensions: ['d1'],
          rows: [{ entity: 'e1', cells: [{ dimension: 'd1', value: 'v', status: 'verified', claimIds: [] }] }],
        },
      }),
      err => err.code === 'MISSING_EVIDENCE_FOR_STATUS',
    )
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('decideHumanReview approve promotes pending_review -> published release and reject hides rejected claim', async () => {
  const { dir, dbPath, store, claimIds } = setupDbWithTwoPendingClaims()
  store.close()
  const handler = createKnowledgeApiHandler({
    getDbPath: () => dbPath,
    getWorkspaceId: () => WS,
  })
  try {
    // 1. HTTP review writes are disabled: they cannot prove a human decision.
    const httpRes = await callApi(handler, 'POST', '/api/ik/reviews/decide', {
      claimIds: [claimIds[0]],
      decision: 'approve',
      reviewer: 'consultant-1',
      note: '原文核对无误',
    })
    assert.equal(httpRes.statusCode, 403)
    assert.equal(httpRes.body.error, 'HUMAN_CHANNEL_REQUIRED')

    // 1b. Approve through the trusted local operator core path.
    const wStore = openStore(dbPath)
    let approveRes
    try {
      approveRes = decideHumanReview({
        db: wStore.db,
        workspaceId: WS,
        claimIds: [claimIds[0]],
        decision: 'approve',
        reviewer: 'local-operator',
        reviewerRole: 'owner',
        channel: 'cli_command',
        authMethod: 'local_operator',
        identityAssurance: 'verified_human',
        note: '原文核对无误',
      })
    } finally {
      wStore.close()
    }
    assert.equal(approveRes.decision, 'approve')
    assert.ok(approveRes.releaseId)
    assert.deepEqual(approveRes.publishedClaimIds, [claimIds[0]])

    // Regression: single claimId lookup with stale older releaseId still resolves the newly published claim
    const staleLookup = await callApi(handler, 'GET', `/api/ik/claims?releaseId=release%3Agenesis&claimId=${encodeURIComponent(claimIds[0])}`)
    assert.equal(staleLookup.statusCode, 200)
    assert.equal(staleLookup.body.claims.length, 1)
    assert.equal(staleLookup.body.claims[0].lifecycleStatus, 'published')

    // Regression: knowledge_get with includePending=true resolves pending_review claim while default throws NOT_FOUND
    const rStore = openStore(dbPath)
    try {
      const agent = createConsultingAgent({ db: rStore.db, workspaceId: WS, releaseId: 'release:genesis' })
      assert.throws(() => agent.knowledge_get({ claimId: claimIds[1] }), err => err.code === 'NOT_FOUND')
      const traced = agent.knowledge_get({ claimId: claimIds[1], includePending: true })
      assert.equal(traced.claimId, claimIds[1])
      assert.equal(traced.lifecycleStatus, 'pending_review')
      assert.equal(traced.evidence.length, 1)
    } finally {
      rStore.close()
    }

    // 2. Reject second claim via core helper
    const wStore2 = openStore(dbPath)
    try {
      const rejRes = decideHumanReview({
        db: wStore2.db,
        workspaceId: WS,
        claimIds: [claimIds[1]],
        decision: 'reject',
        reviewer: 'consultant-1',
        note: '口径待澄清',
      })
      assert.equal(rejRes.decision, 'reject')

      // 3. Verify strict retrieval (includePending: false) now returns the published claim,
      //    and includePending: true does NOT return the rejected claim
      const retrieval = createRetrieval({ db: wStore2.db, workspaceId: WS })
      const strict = retrieval.search({ query: '气派科技 计划部' })
      assert.deepEqual(strict.items.map(i => i.claimId), [claimIds[0]])
      assert.equal(strict.items[0].lifecycleStatus, 'published')
      assert.equal(strict.items[0].maturity, 'K3')

      const allVisible = retrieval.search({ query: '通富微电 生产管理部', includePending: true })
      assert.equal(allVisible.items.some(i => i.claimId === claimIds[1]), false)
    } finally {
      wStore2.close()
    }
  } finally {
    handler.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
