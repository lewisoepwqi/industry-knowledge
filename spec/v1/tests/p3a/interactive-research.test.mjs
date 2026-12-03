import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import * as plugin from '../../../../src/plugin/index.mjs'
import { openStore, bootstrapGenesis } from '../../../../src/core/store.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { buildJudgmentCard } from '../../../../src/core/judgment-card.mjs'
import { executeInteractiveResearch, fetchAndVerifyFindings, previewInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import { T0, WS, TASK, RUN } from '../p2a1/fixture.mjs'

function makeHostCtx() {
  const defs = new Map()
  let webHandler = null
  const disposeHandlers = []
  const ctx = {
    tools: {
      register(def) { defs.set(def.name, def); return () => defs.delete(def.name) },
      get(name) { return defs.has(name) ? { name } : undefined },
      schemas() { return [...defs.keys()] },
    },
    on(ev, fn) { if (ev === 'dispose') disposeHandlers.push(fn) },
    inject(names, cb) {
      if (Array.isArray(names) && names.includes('webServer')) {
        cb({
          webServer: {
            register({ path, handler }) {
              if (path === '/api/ik') webHandler = handler
              return () => {}
            },
          },
          on() {},
        })
      }
      return () => {}
    },
  }
  return {
    ctx,
    defs,
    getWebHandler: () => webHandler,
    dispose: () => disposeHandlers.forEach(fn => fn()),
  }
}

async function callApi(handler, path) {
  let statusCode = 0
  let rawBody = ''
  await handler({ method: 'GET', url: path, headers: { host: '127.0.0.1' } }, {
    writeHead(code) { statusCode = code },
    end(body) { rawBody = body ? String(body) : '' },
  })
  return { statusCode, body: rawBody ? JSON.parse(rawBody) : null }
}

test('interactive research preview is read-only and execute requires confirmation + grounded findings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-ir-guard-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  try {
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
    const preview = previewInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: { mode: 'preview', question: '通富微电计划科归属', scopeHint: '通富微电 2024' },
    })
    assert.equal(preview.mode, 'preview')
    assert.equal(preview.willAutoPublish, false)
    assert.equal(preview.existingHitsCount, 0)
    assert.ok(preview.steps.length >= 2)

    assert.throws(
      () => executeInteractiveResearch({
        db: store.db,
        workspaceId: WS,
        input: { mode: 'execute', question: 'q', confirmed: false, findings: [{ statement: 's', quote: 'q', sourceUrl: 'https://example.com' }] },
      }),
      err => err.code === 'CONFIRMATION_REQUIRED',
    )

    assert.throws(
      () => executeInteractiveResearch({
        db: store.db,
        workspaceId: WS,
        input: { mode: 'execute', question: 'q', confirmed: true, findings: [{ statement: 's', quote: '', sourceUrl: 'https://example.com' }] },
      }),
      err => err.code === 'UNGROUNDED_FINDING',
    )
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('PoC closed loop: dialogue research -> pending_review persistence -> reuse -> Judgment Card -> API', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-ir-e2e-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  store.close()

  const { ctx, defs, getWebHandler, dispose } = makeHostCtx()
  plugin.apply(ctx, { mode: 'host', dbPath, workspaceId: WS })
  try {
    const researchTool = defs.get('knowledge_research')
    assert.ok(researchTool, 'knowledge_research must be registered in host mode')

    // 1. Preview
    const preview = await researchTool.execute({
      mode: 'preview',
      question: '通富微电生产计划归谁管？',
      scopeHint: '通富微电 · 2024',
    }, {})
    assert.equal(preview.mode, 'preview')
    assert.equal(preview.willAutoPublish, false)

    // 2. Execute (from any host session, no pilot sessionId lock)
    const execRes = await researchTool.execute({
      mode: 'execute',
      question: '通富微电生产计划归谁管？',
      scopeHint: '通富微电 · 2024',
      confirmed: true,
      findings: [
        {
          statement: '通富微电由生管中心根据交货期要求对生产周期进行管理控制。',
          quote: '生管中心根据交货期要求对生产周期进行管理控制；制造部负责按生产计划进行生产。',
          sourceUrl: 'https://example.com/tongfu-2024.pdf',
          sourceTitle: '通富微电 2024 年报',
          entityName: '通富微电',
          reportedTime: '2024-04-01',
        },
      ],
    }, { agent: { id: 'session:test' } })
    assert.equal(execRes.mode, 'execute')
    assert.equal(execRes.status, 'awaiting_review')
    assert.equal(execRes.willAutoPublish, false)
    assert.equal(execRes.persistedCount, 1)
    const newClaimId = execRes.claims[0].claimId

    // 3. Subsequent retrieval in host mode finds it by default (without needing includePending),
    //    and explicit includePending=false excludes pending_review claims
    const searchDefault = await defs.get('knowledge_search').execute({
      query: '通富微电 生管中心',
    }, {})
    assert.equal(searchDefault.items.length, 1)
    assert.equal(searchDefault.items[0].claimId, newClaimId)
    assert.equal(searchDefault.items[0].lifecycleStatus, 'pending_review')

    const searchPublishedOnly = await defs.get('knowledge_search').execute({
      query: '通富微电 生管中心',
      includePending: false,
    }, {})
    assert.equal(searchPublishedOnly.items.length, 0)

    // 4. Judgment Card enforces pending_review even if caller tries verified
    const card = await defs.get('render_judgment_card').execute({
      question: '通富微电生产计划归谁管？',
      conclusion: '通富微电由生管中心管理生产周期。',
      status: 'verified',
      scope: { summary: '通富微电 · 2024' },
      supportingClaims: [{ claimId: newClaimId, role: 'primary' }],
    }, {})
    assert.equal(card.status, 'pending_review')
    assert.equal(card.statusDowngradedFrom, 'verified')
    assert.equal(card.evidenceSummary.totalBindings, 1)

    // 5. HTTP API exposes active run status & pending_review claims
    const handler = getWebHandler()
    const activeRun = await callApi(handler, '/api/ik/runs/active')
    assert.equal(activeRun.statusCode, 200)
    assert.equal(activeRun.body.stage, 'completed')
    assert.equal(activeRun.body.active, false)

    const apiClaims = await callApi(handler, '/api/ik/claims?includePending=true')
    assert.equal(apiClaims.statusCode, 200)
    assert.equal(apiClaims.body.claims.length, 1)
    assert.equal(apiClaims.body.claims[0].claimId, newClaimId)
    assert.equal(apiClaims.body.claims[0].lifecycleStatus, 'pending_review')
  } finally {
    dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('fetchAndVerifyFindings 将 403/404 归类为可读的结构化缺口', async () => {
  const findings = [
    { statement: '禁止访问', quote: 'q', sourceUrl: 'https://forbidden.example/a' },
    { statement: '页面不存在', quote: 'q', sourceUrl: 'https://missing.example/b' },
  ]
  const snapshots = await fetchAndVerifyFindings({
    findings,
    transport: async url => ({ status: url.includes('forbidden') ? 403 : 404 }),
  })
  assert.equal(snapshots[0].fetchStatus, 'forbidden')
  assert.match(snapshots[0].suggestedAction, /人工打开/)
  assert.equal(snapshots[1].fetchStatus, 'not_found')
  assert.match(snapshots[1].suggestedAction, /失效/)
})

test('fetchAndVerifyFindings verifies HTML quotes, handles unreachable URLs, and wires Pipeline/Gaps/Evidence APIs', async () => {
  const htmlBody = Buffer.from('<html><head><title>中大咨询官网</title></head><body><p>坚持总部直营，所有项目组均由总部直接管理，确保实效和质量。</p></body></html>', 'utf8')
  const findings = [
    {
      statement: '中大咨询坚持总部直营管理。',
      quote: '坚持总部直营，所有项目组均由总部直接管理，确保实效和质量。',
      sourceUrl: 'https://www.mpgroup.cn/about.html',
      sourceTitle: '关于中大咨询',
      entityName: '中大咨询',
    },
    {
      statement: '某不匹配引文测试。',
      quote: '这段话不在网页原文里',
      sourceUrl: 'https://www.mpgroup.cn/about.html',
      sourceTitle: '关于中大咨询',
    },
    {
      statement: '不可达网页测试。',
      quote: '任意摘录',
      sourceUrl: 'https://unreachable.example.invalid/page',
    },
  ]
  const verifiedSnapshots = await fetchAndVerifyFindings({
    findings,
    transport: async (url) => {
      if (url.includes('mpgroup.cn')) return { status: 200, mime: 'text/html; charset=utf-8', body: htmlBody }
      throw new Error('ENOTFOUND')
    },
  })
  assert.equal(verifiedSnapshots.length, 3)
  assert.equal(verifiedSnapshots[0].verified, true)
  assert.equal(verifiedSnapshots[0].fetchStatus, 'fetched')
  assert.ok(verifiedSnapshots[0].pageText.includes('坚持总部直营'))
  assert.equal(verifiedSnapshots[1].verified, false)
  assert.equal(verifiedSnapshots[1].fetchStatus, 'fetched')
  assert.equal(verifiedSnapshots[2].verified, false)
  assert.equal(verifiedSnapshots[2].fetchStatus, 'unreachable')

  const dir = mkdtempSync(join(tmpdir(), 'ik-ir-pipe-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })

  const res = executeInteractiveResearch({
    db: store.db,
    workspaceId: WS,
    verifiedSnapshots,
    input: {
      mode: 'execute',
      question: '中大咨询组织模式是什么？',
      scopeHint: '中大咨询 · 2025',
      confirmed: true,
      findings,
      gaps: [{ question: '中大咨询 2024 年实际净利率是多少？', domain: '财务表现' }],
    },
  })
  assert.equal(res.persistedCount, 3)
  assert.equal(res.gapsCount, 1)
  assert.equal(res.claims[0].quoteVerified, true)
  assert.equal(res.claims[1].quoteVerified, false)
  store.close()

  const { ctx, getWebHandler, dispose } = makeHostCtx()
  plugin.apply(ctx, { mode: 'host', dbPath, workspaceId: WS })
  try {
    const handler = getWebHandler()

    const runsRes = await callApi(handler, '/api/ik/runs')
    assert.equal(runsRes.statusCode, 200)
    const irRun = runsRes.body.runs.find(r => r.runId === res.runId)
    assert.ok(irRun, 'interactive research run must appear in /api/ik/runs')
    assert.equal(irRun.discoveryRounds.length, 3)
    assert.equal(irRun.compileSummary.candidatesCount, 3)
    assert.equal(irRun.verifySummary.supported, 1)
    assert.equal(irRun.verifySummary.insufficient, 2)

    const gapsRes = await callApi(handler, '/api/ik/gaps')
    assert.equal(gapsRes.statusCode, 200)
    assert.equal(gapsRes.body.slots.length, 2)
    assert.equal(gapsRes.body.slots[1].question, '中大咨询 2024 年实际净利率是多少？')

    const evPage = await callApi(handler, `/api/ik/evidence/${encodeURIComponent(res.claims[0].evidenceId)}/page`)
    assert.equal(evPage.statusCode, 200)
    assert.equal(evPage.body.verified, true)
    assert.equal(evPage.body.sourceTitle, '关于中大咨询')
    assert.ok(evPage.body.pageText.includes('坚持总部直营'))

    // Legacy fallback: clear stage_artifacts and confirm /api/ik/runs & /api/ik/gaps still populate from ir tables
    const wStore = openStore(dbPath)
    wStore.db.prepare('DELETE FROM stage_artifacts WHERE workspace_id=?').run(WS)
    wStore.close()

    const legacyRuns = await callApi(handler, '/api/ik/runs')
    const legacyIr = legacyRuns.body.runs.find(r => r.runId === res.runId)
    assert.equal(legacyIr.discoveryRounds.length, 3)
    assert.equal(legacyIr.compileSummary.candidatesCount, 3)

    const legacyGaps = await callApi(handler, '/api/ik/gaps')
    assert.ok(legacyGaps.body.slots.length >= 2)
  } finally {
    dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
