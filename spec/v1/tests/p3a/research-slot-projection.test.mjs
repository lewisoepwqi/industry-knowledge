import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { executeInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import { decideHumanReview } from '../../../../src/core/human-review.mjs'
import { buildResearchGapView } from '../../../../src/core/research-slot-projection.mjs'
import { createKnowledgeApiHandler } from '../../../../src/plugin/http-api.mjs'
import { RUN, T0, TASK, WS } from '../p2a1/fixture.mjs'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'ik-slot-projection-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  const first = executeInteractiveResearch({
    db: store.db,
    workspaceId: WS,
    input: {
      mode: 'execute',
      question: '甲企业的组织架构',
      confirmed: true,
      findings: [
        { statement: '甲企业设生产部。', quote: '甲企业设生产部。', sourceUrl: 'https://example.com/a1', entityName: '甲企业' },
        { statement: '甲企业设质量部。', quote: '甲企业设质量部。', sourceUrl: 'https://example.com/a2', entityName: '甲企业', slotId: 'ir-gap-1' },
      ],
      gaps: [
        { question: '甲企业有哪些部门', domain: '组织' },
        { question: '需人工核对原文：甲企业年报', domain: 'evidence' },
      ],
    },
  })
  decideHumanReview({
    db: store.db,
    workspaceId: WS,
    claimIds: [first.claims[0].claimId],
    decision: 'approve',
    reviewer: 'local-operator',
    reviewerRole: 'owner',
    channel: 'cli_command',
    authMethod: 'local_operator',
    identityAssurance: 'verified_human',
  })
  const second = executeInteractiveResearch({
    db: store.db,
    workspaceId: WS,
    input: {
      mode: 'execute',
      question: '乙企业的组织架构',
      confirmed: true,
      findings: [
        { statement: '乙企业设财务部。', quote: '乙企业设财务部。', sourceUrl: 'https://example.com/b1', entityName: '乙企业' },
      ],
      gaps: [
        { question: '甲企业有哪些部门', domain: '组织' },
        { question: '乙企业有哪些部门', domain: '组织' },
      ],
    },
  })
  store.close()
  return { dir, dbPath, first, second }
}

test('projection deduplicates questions across runs and attributes explicit slot findings', () => {
  const { dir, dbPath } = setup()
  const store = openStore(dbPath)
  try {
    const all = buildResearchGapView({ db: store.db, workspaceId: WS, scope: 'all' })
    assert.equal(all.summary.total, 5)
    assert.equal(all.summary.gap, 2)
    assert.equal(all.summary.verify, 1)
    assert.equal(all.summary.research, 2)
    const shared = all.slots.find(row => row.question === '甲企业有哪些部门')
    assert.equal(shared.runCount, 2)
    assert.equal(shared.evidenceCount, 1)
    assert.equal(shared.claimCount, 1)
    assert.equal(all.coverages.evidenceCoverage.covered, 3)
    assert.equal(all.coverages.candidateCoverage.covered, 3)
    assert.equal(all.coverages.verifiedCoverage.covered, 1)
    assert.equal(all.coverages.publishedCoverage.covered, 1)

    const latest = buildResearchGapView({ db: store.db, workspaceId: WS, scope: 'latest' })
    assert.equal(latest.summary.total, 3)
    assert.equal(latest.summary.gap, 2)
    assert.equal(latest.summary.research, 1)
    assert.equal(latest.coverages.evidenceCoverage.covered, 1)
    assert.equal(latest.coverages.publishedCoverage.covered, 0)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('gaps API defaults to all runs and supports latest scope', async () => {
  const { dir, dbPath, second } = setup()
  const api = createKnowledgeApiHandler({ getDbPath: () => dbPath, getWorkspaceId: () => WS })
  const call = url => new Promise(resolve => {
    const res = { writeHead() {}, end(body) { resolve(JSON.parse(body)) } }
    api.handler({ method: 'GET', url }, res)
  })
  try {
    const all = await call('/api/ik/gaps')
    assert.equal(all.scope, 'all')
    assert.equal(all.summary.total, 5)
    assert.equal(all.coverages.publishedCoverage.covered, 1)
    const latest = await call('/api/ik/gaps?scope=latest')
    assert.equal(latest.scope, 'latest')
    assert.equal(latest.summary.total, 3)
    const run = await call(`/api/ik/gaps?scope=run&runId=${encodeURIComponent(second.runId)}`)
    assert.equal(run.scope, 'run')
    assert.equal(run.runId, second.runId)
    assert.equal(run.summary.total, 3)
    assert.equal(run.coverages.evidenceCoverage.covered, 1)
    assert.equal(run.coverages.publishedCoverage.covered, 0)
  } finally {
    api.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('optional questions stay visible but do not enter coverage denominators', () => {
  const { dir, dbPath } = setup()
  const store = openStore(dbPath)
  try {
    const row = store.db.prepare("SELECT artifact_id, artifact_json FROM stage_artifacts WHERE artifact_kind='factory_plan' LIMIT 1").get()
    const plan = JSON.parse(row.artifact_json)
    plan.slots.find(slot => slot.slotId === 'ir-gap-1').required = false
    store.db.prepare('UPDATE stage_artifacts SET artifact_json=? WHERE artifact_id=?').run(JSON.stringify(plan), row.artifact_id)
    const view = buildResearchGapView({ db: store.db, workspaceId: WS })
    assert.equal(view.summary.total, 5)
    assert.equal(view.coverages.evidenceCoverage.total, 4)
    assert.equal(view.slots.find(slot => slot.question === '甲企业有哪些部门').required, false)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('source checks and research questions with the same text remain separate', () => {
  const { dir, dbPath } = setup()
  const store = openStore(dbPath)
  try {
    const row = store.db.prepare("SELECT artifact_id, artifact_json FROM stage_artifacts WHERE artifact_kind='factory_plan' LIMIT 1").get()
    const plan = JSON.parse(row.artifact_json)
    plan.slots.find(slot => slot.question === '需人工核对原文：甲企业年报').question = '甲企业年报'
    store.db.prepare('UPDATE stage_artifacts SET artifact_json=? WHERE artifact_id=?').run(JSON.stringify(plan), row.artifact_id)
    executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: { mode: 'execute', question: '需人工核对原文：甲企业年报', confirmed: true, findings: [{ statement: '甲企业年报已发布。', quote: '甲企业年报已发布。', sourceUrl: 'https://example.com/a3' }], gaps: [] },
    })
    const view = buildResearchGapView({ db: store.db, workspaceId: WS })
    assert.equal(view.summary.verify, 1)
    assert.equal(view.summary.research, 2)
    assert.equal(view.summary.gap, 3)
    assert.equal(view.coverages.evidenceCoverage.total, 6)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an unreleased workspace reports zero published coverage instead of reading genesis', () => {
  const { dir, dbPath } = setup()
  const store = openStore(dbPath)
  try {
    store.db.prepare('DELETE FROM current_release WHERE workspace_id=?').run(WS)
    const view = buildResearchGapView({ db: store.db, workspaceId: WS })
    assert.equal(view.releaseId, null)
    assert.equal(view.publishedCount, 0)
    assert.equal(view.coverages.publishedCoverage.covered, 0)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('interactive research rejects unknown finding slot ids', () => {
  const { dir, dbPath } = setup()
  const store = openStore(dbPath)
  try {
    assert.throws(() => executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        question: '丙企业的组织架构',
        confirmed: true,
        findings: [{ statement: '丙企业设生产部。', quote: '丙企业设生产部。', sourceUrl: 'https://example.com/c1', slotId: 'ir-gap-99' }],
        gaps: [],
      },
    }), error => error.code === 'INVALID_ARGUMENT')
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
