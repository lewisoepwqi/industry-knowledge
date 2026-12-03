import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { executeInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import {
  acquireResearchRequest,
  completeResearchRequest,
  getResearchRequest,
  renewResearchLease,
  researchContentHash,
} from '../../../../src/core/research-requests.mjs'
import { createConsultingAgent } from '../../../../src/agents/consulting-agent.mjs'
import { createKnowledgeApiHandler } from '../../../../src/plugin/http-api.mjs'
import { decideHumanReview } from '../../../../src/core/human-review.mjs'
import { createReleaseView } from '../../../../src/core/release-view.mjs'

const WS = 'workspace:test'
const T0 = '2026-12-03T00:00:00.000Z'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'ik-idem-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: 'task:test', runId: 'run:test', now: T0, spec: { budget_json: '{}' } })
  return { dir, dbPath, store }
}

function requestFor(sessionId, key, content) {
  return {
    workspaceId: WS,
    sessionId,
    requestKey: key,
    contentHash: researchContentHash(content),
    baseReleaseId: 'release:genesis',
    now: T0,
  }
}

test('请求领取、进行中复用、完成回执与冲突', () => {
  const { dir, store } = fixture()
  try {
    const content = { question: 'q1' }
    const first = acquireResearchRequest(store.db, requestFor('s1', 'req:a', content))
    assert.equal(first.acquired, true)
    const again = acquireResearchRequest(store.db, requestFor('s1', 'req:a', content))
    assert.equal(again.inProgress, true)
    assert.equal(again.runId, first.runId)
    assert.throws(
      () => acquireResearchRequest(store.db, requestFor('s1', 'req:a', { question: 'different' })),
      err => err.code === 'IDEMPOTENCY_CONFLICT',
    )
    assert.equal(completeResearchRequest(store.db, {
      workspaceId: WS, sessionId: 's1', requestKey: 'req:a', attempt: first.attempt, receipt: { ok: true }, now: T0,
    }), true)
    const replay = acquireResearchRequest(store.db, requestFor('s1', 'req:a', content))
    assert.equal(replay.completed, true)
    assert.deepEqual(replay.receipt, { ok: true })
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('并发额度占位：两个请求不能同时超过阈值', () => {
  const { dir, store } = fixture()
  try {
    const first = acquireResearchRequest(store.db, {
      ...requestFor('s-quota', 'req:q1', { question: 'q1' }),
      reservation: 11, quotaLimit: 20,
    })
    assert.equal(first.acquired, true)
    const second = acquireResearchRequest(store.db, {
      ...requestFor('s-quota', 'req:q2', { question: 'q2' }),
      reservation: 11, quotaLimit: 20,
    })
    assert.equal(second.quotaExceeded, true)
    assert.equal(second.recent, 11)
    const confirmed = acquireResearchRequest(store.db, {
      ...requestFor('s-quota', 'req:q2', { question: 'q2' }),
      reservation: 11, quotaLimit: 20, quotaConfirmed: true,
    })
    assert.equal(confirmed.acquired, true)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('租约到期可接管；旧 attempt 不能再续租或完成', () => {
  const { dir, store } = fixture()
  try {
    const content = { question: 'takeover' }
    const first = acquireResearchRequest(store.db, requestFor('s1', 'req:b', content))
    store.db.prepare("UPDATE research_requests SET lease_expires_at='2000-01-01T00:00:00.000Z' WHERE request_key='req:b'").run()
    const second = acquireResearchRequest(store.db, requestFor('s1', 'req:b', content))
    assert.equal(second.acquired, true)
    assert.equal(second.takenOver, true)
    assert.equal(second.attempt, first.attempt + 1)
    assert.equal(renewResearchLease(store.db, {
      workspaceId: WS, sessionId: 's1', requestKey: 'req:b', attempt: first.attempt, now: T0,
    }), false)
    assert.equal(completeResearchRequest(store.db, {
      workspaceId: WS, sessionId: 's1', requestKey: 'req:b', attempt: first.attempt, receipt: {}, now: T0,
    }), false)
    assert.equal(renewResearchLease(store.db, {
      workspaceId: WS, sessionId: 's1', requestKey: 'req:b', attempt: second.attempt, now: T0,
    }), true)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('执行研究时业务数据与回执同事务提交，重放不重复写入', () => {
  const { dir, store } = fixture()
  try {
    const acquired = acquireResearchRequest(store.db, requestFor('s1', 'req:c', { question: '通富微电计划科归属' }))
    const input = {
      mode: 'execute',
      confirmed: true,
      question: '通富微电计划科归属',
      findings: [{
        statement: '通富微电计划科由运营管理部负责。',
        quote: '计划科由运营管理部负责。',
        sourceUrl: 'https://example.com/a',
        entityName: '通富微电',
      }],
    }
    const result = executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input,
      request: { sessionId: 's1', requestKey: 'req:c', attempt: acquired.attempt, runId: acquired.runId, baseReleaseId: acquired.baseReleaseId },
    })
    assert.equal(result.persistedCount, 1)
    assert.equal(store.db.prepare("SELECT count(*) AS n FROM claims WHERE lifecycle_status='pending_review'").get().n, 1)
    const row = getResearchRequest(store.db, { workspaceId: WS, sessionId: 's1', requestKey: 'req:c' })
    assert.equal(row.status, 'completed')
    assert.equal(JSON.parse(row.receipt_json).persistedCount, 1)
    const replay = acquireResearchRequest(store.db, requestFor('s1', 'req:c', { question: '通富微电计划科归属' }))
    assert.equal(replay.completed, true)
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM claims').get().n, 1)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('交互研究创建实体，人工批准时随主张一起发布', () => {
  const { dir, store } = fixture()
  try {
    const acquired = acquireResearchRequest(store.db, requestFor('s1', 'req:entity', { question: '松鹤实体归一' }))
    const result = executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        confirmed: true,
        question: '松鹤实体归一',
        findings: [{
          statement: '松鹤免疫生物医疗（深圳）有限公司为港澳台法人独资企业。',
          quote: '有限责任公司（港澳台法人独资）',
          sourceUrl: 'https://example.com/songhe',
          entityName: '松鹤免疫生物医疗（深圳）有限公司',
          claimType: 'prescriptive',
        }],
      },
      request: { sessionId: 's1', requestKey: 'req:entity', attempt: acquired.attempt, runId: acquired.runId, baseReleaseId: acquired.baseReleaseId },
    })
    const claimId = result.claims[0].claimId
    const entity = store.db.prepare('SELECT entity_id, status, canonical_name FROM entities').get()
    assert.equal(entity.canonical_name, '松鹤免疫生物医疗（深圳）有限公司')
    assert.equal(entity.status, 'provisional')
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM entity_revisions').get().n, 1)
    const scope = store.db.prepare('SELECT dimensions_json FROM scopes').get()
    assert.match(scope.dimensions_json, /ent:ir\./)

    assert.throws(
      () => decideHumanReview({ db: store.db, workspaceId: WS, claimIds: [claimId], decision: 'approve', reviewer: 'test' }),
      err => ['PUBLISHABLE_REQUIRED', 'HUMAN_REVIEW_REQUIRED'].includes(err.code),
    )
    assert.throws(
      () => decideHumanReview({
        db: store.db, workspaceId: WS, claimIds: [claimId], decision: 'approve', reviewer: 'test',
        channel: 'host_approval', authMethod: 'session_principal', identityAssurance: 'verified_human',
      }),
      err => err.code === 'HUMAN_CHANNEL_REQUIRED',
    )
    const approved = decideHumanReview({
      db: store.db, workspaceId: WS, claimIds: [claimId], decision: 'approve', reviewer: 'test',
      channel: 'cli_command', authMethod: 'local_operator', identityAssurance: 'verified_human',
    })
    assert.ok(approved.releaseId)
    assert.equal(store.db.prepare('SELECT status FROM entities WHERE entity_id=?').get(entity.entity_id).status, 'published')
    const view = createReleaseView({ db: store.db, workspaceId: WS }).stateAt(approved.releaseId)
    assert.ok(view.entities.some(row => row.id === entity.entity_id && row.state === 'published'))
    assert.ok(view.claims[claimId])
    const review = store.db.prepare('SELECT identity_assurance, auth_method, channel FROM human_reviews ORDER BY rowid DESC LIMIT 1').get()
    assert.equal(review.identity_assurance, 'verified_human')
    assert.equal(review.auth_method, 'local_operator')
    assert.equal(review.channel, 'cli_command')
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('交互研究支持 Metric/Process 等已激活实体类型', () => {
  const { dir, store } = fixture()
  try {
    const acquired = acquireResearchRequest(store.db, requestFor('s1', 'req:metric', { question: '指标实体' }))
    executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        confirmed: true,
        question: '指标实体',
        findings: [{
          statement: '松鹤免疫 2024 年员工数为 32 人。',
          quote: '参保人数 32人',
          sourceUrl: 'https://example.com/metric',
          entityName: '员工数',
          entityType: 'Metric',
          entityAttributes: { definition: '员工总数', unit: '人', period: '2024', scope: '松鹤免疫', source: 'https://example.com/metric' },
          subject: '员工数',
          predicate: '数值',
          value: 32,
          unit: '人',
          period: '2024',
        }],
      },
      request: { sessionId: 's1', requestKey: 'req:metric', attempt: acquired.attempt, runId: acquired.runId, baseReleaseId: acquired.baseReleaseId },
    })
    const entity = store.db.prepare("SELECT entity_id, entity_type, canonical_name FROM entities WHERE canonical_name='员工数'").get()
    assert.equal(entity.entity_type, 'Metric')
    assert.ok(store.db.prepare("SELECT 1 FROM entity_type_registry WHERE type_id='Metric' AND status='active' AND mvp_enabled=1").get())
    const expr = JSON.parse(store.db.prepare("SELECT expression_json FROM claim_revisions WHERE claim_id LIKE 'claim:ir.%'").get().expression_json)
    assert.equal(expr.slots.issuer_type, 'Metric')
    const attrs = JSON.parse(store.db.prepare("SELECT attributes_json FROM entity_revisions WHERE entity_id=?").get(entity.entity_id).attributes_json)
    assert.equal(attrs.definition, '员工总数')
    assert.throws(() => executeInteractiveResearch({
      db: store.db, workspaceId: WS,
      input: { mode: 'execute', confirmed: true, question: '缺口径', findings: [{
        statement: '缺口径指标', quote: 'q', sourceUrl: 'https://example.com/missing',
        entityName: '缺口径指标', entityType: 'Metric', subject: '缺口径指标',
      }] },
    }), err => err.code === 'INVALID_ARGUMENT')
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('锁定历史 release 时 search/get 排除待审项；latest 可包含', () => {
  const { dir, store } = fixture()
  try {
    const acquired = acquireResearchRequest(store.db, requestFor('s1', 'req:d', { question: '供应链风险' }))
    executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        confirmed: true,
        question: '供应链风险',
        findings: [{ statement: '供应链风险集中在单一供应商。', quote: '供应链风险集中在单一供应商。', sourceUrl: 'https://example.com/risk' }],
      },
      request: { sessionId: 's1', requestKey: 'req:d', attempt: acquired.attempt, runId: acquired.runId, baseReleaseId: acquired.baseReleaseId },
    })
    const claimId = store.db.prepare('SELECT claim_id FROM claims LIMIT 1').get().claim_id
    const withPending = createConsultingAgent({ db: store.db, workspaceId: WS, releaseId: 'release:genesis', allowPending: true })
    assert.equal(withPending.knowledge_search({ query: '供应链', includePending: true }).items.length, 1)
    const fixed = createConsultingAgent({ db: store.db, workspaceId: WS, releaseId: 'release:genesis', allowPending: false })
    assert.equal(fixed.knowledge_search({ query: '供应链', includePending: true }).items.length, 0)
    assert.throws(() => fixed.knowledge_get({ claimId, includePending: true }), err => err.code === 'NOT_FOUND')
    const pending = withPending.knowledge_get({ claimId, includePending: true })
    assert.equal(pending.releaseId, null)
    assert.equal(pending.lifecycleStatus, 'pending_review')
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('进度接口按 requestKey 查询，并拒绝跨会话歧义', async () => {
  const { dir, dbPath, store } = fixture()
  try {
    const acquired = acquireResearchRequest(store.db, requestFor('s1', 'req:e', { question: 'progress' }))
    const api = createKnowledgeApiHandler({
      getDbPath: () => dbPath,
      getWorkspaceId: () => WS,
      getAutoSetupState: () => ({ status: 'ready', code: null, message: null }),
    })
    const call = async path => {
      let body = ''
      let status = 0
      await api.handler({ method: 'GET', url: path }, { writeHead(code) { status = code }, end(raw) { body = raw ? String(raw) : '' } })
      return { status, body: body ? JSON.parse(body) : null }
    }
    const one = await call(`/api/ik/runs/active?requestKey=${encodeURIComponent('req:e')}&sessionId=s1`)
    assert.equal(one.status, 200)
    assert.equal(one.body.runId, acquired.runId)
    assert.equal(one.body.status, 'running')
    store.db.prepare(`INSERT INTO research_requests(workspace_id,session_id,request_key,content_hash,run_id,base_release_id,status,stage,attempt,lease_expires_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(WS, 's2', 'req:e', 'sha256:x', 'run:other', 'release:genesis', 'running', 'planning', 1, T0, T0, T0)
    const ambiguous = await call(`/api/ik/runs/active?requestKey=${encodeURIComponent('req:e')}`)
    assert.equal(ambiguous.status, 409)
    const scoped = await call(`/api/ik/runs/active?requestKey=${encodeURIComponent('req:e')}&sessionId=s1`)
    assert.equal(scoped.body.runId, acquired.runId)
    api.dispose()
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
