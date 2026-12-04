import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { executeInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import { decideHumanReview } from '../../../../src/core/human-review.mjs'
import { IkReviewService } from '../../../../src/plugin/review-service.mjs'
import { IK_REVIEW_REMOTE } from '../../../../src/shared/ik-review-remote.js'
import { RUN, T0, TASK, WS } from '../p2a1/fixture.mjs'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'ik-web-review-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  const result = executeInteractiveResearch({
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
  store.close()
  return { dir, dbPath, claimIds: result.claims.map(claim => claim.claimId) }
}

function serviceFor(dbPath, principal = 'owner') {
  const service = Object.create(IkReviewService.prototype)
  service.ctx = { invocation: { peer: { principal: { kind: principal } } } }
  service.hooks = { getDbPath: () => dbPath, getWorkspaceId: () => WS }
  return service
}

test('web review records session principal without claiming verified_human', () => {
  const { dir, dbPath, claimIds } = setup()
  const store = openStore(dbPath)
  try {
    const result = decideHumanReview({
      db: store.db,
      workspaceId: WS,
      claimIds: [claimIds[0]],
      decision: 'approve',
      reviewer: 'web-owner',
      reviewerRole: 'owner',
      channel: 'web_ui',
      authMethod: 'session_principal',
      identityAssurance: 'agent_capable_channel',
    })
    assert.equal(result.decision, 'approve')
    assert.ok(result.releaseId)
    const review = store.db.prepare('SELECT * FROM human_reviews WHERE workspace_id=?').get(WS)
    assert.equal(review.channel, 'web_ui')
    assert.equal(review.auth_method, 'session_principal')
    assert.equal(review.identity_assurance, 'agent_capable_channel')
    assert.equal(review.reviewer_id, 'web-owner')
    const checks = store.db.prepare("SELECT checks_json FROM gate_results WHERE workspace_id=? AND subject_id=?").all(WS, claimIds[0])
    assert.ok(checks.length > 0)
    assert.ok(checks.every(row => JSON.parse(row.checks_json).some(check => check.check_id === 'human_review_present')))
    assert.ok(checks.every(row => !JSON.parse(row.checks_json).some(check => check.check_id === 'human_review_verified')))
    const event = store.db.prepare("SELECT payload_json FROM events WHERE workspace_id=? AND event_type='human_review_approved'").get(WS)
    assert.equal(JSON.parse(event.payload_json).channel, 'web_ui')
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikReview Remote is owner-only and exposes decide', async () => {
  assert.deepEqual(IK_REVIEW_REMOTE.descriptors.map(row => row.method), ['decide'])
  const { dir, dbPath } = setup()
  try {
    await assert.rejects(
      serviceFor(dbPath, 'viewer').decide({ claimIds: ['claim:x'], decision: 'approve', requestKey: 'req' }),
      /Only the signed-in Host owner/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikReview Remote replays the same requestKey and rejects payload reuse', async () => {
  const { dir, dbPath, claimIds } = setup()
  try {
    const service = serviceFor(dbPath)
    const request = { claimIds: [claimIds[0]], decision: 'approve', note: '', requestKey: 'req-1' }
    const first = await service.decide(request)
    const second = await service.decide(request)
    assert.equal(first.replayed, false)
    assert.equal(second.replayed, true)
    assert.equal(second.releaseId, first.releaseId)
    const store = openStore(dbPath)
    try {
      const rows = store.db.prepare('SELECT * FROM review_requests WHERE workspace_id=?').all(WS)
      assert.equal(rows.length, 1)
      assert.equal(rows[0].status, 'completed')
      assert.equal(rows[0].decision, 'approve')
    } finally {
      store.close()
    }
    await assert.rejects(
      service.decide({ claimIds: [claimIds[1]], decision: 'approve', note: '', requestKey: 'req-1' }),
      error => error.code === 'ikReview/idempotency-conflict',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikReview Remote reject is idempotent and hides the claim', async () => {
  const { dir, dbPath, claimIds } = setup()
  try {
    const service = serviceFor(dbPath)
    const request = { claimIds: [claimIds[1]], decision: 'reject', note: '口径待澄清', requestKey: 'req-reject' }
    const first = await service.decide(request)
    const second = await service.decide(request)
    assert.equal(first.decision, 'reject')
    assert.equal(second.replayed, true)
    const store = openStore(dbPath)
    try {
      const claim = store.db.prepare('SELECT lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?').get(WS, claimIds[1])
      assert.equal(claim.lifecycle_status, 'rejected')
      const row = store.db.prepare('SELECT status, result_json FROM review_requests WHERE workspace_id=? AND request_key=?').get(WS, 'req-reject')
      assert.equal(row.status, 'completed')
      assert.equal(JSON.parse(row.result_json).decision, 'reject')
    } finally {
      store.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
