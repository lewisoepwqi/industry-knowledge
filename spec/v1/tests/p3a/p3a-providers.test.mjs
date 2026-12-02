import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { compileFactoryInputs } from '../../../../src/core/factory-compiler.mjs'
import { readFactoryImages, reopenFactoryVisualAnchor } from '../../../../src/core/factory-visual-evidence.mjs'
import { mkdtempSync, writeFileSync, symlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { setup, T0, WS, RUN, addScope, addClaim, addEvidenceBundle, addBinding, addPatch, gateAll } from '../p2a1/fixture.mjs'
import { createArtifactStore } from '../../../../src/core/artifact-store.mjs'
import { createBudgetLedger } from '../../../../src/core/budget.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createOrchestrator } from '../../../../src/core/orchestrator.mjs'
import { parsePdfBuffer, parseHtml, verifyQuote } from '../../../../src/providers/parser.mjs'
import { createAgentExecutor } from '../../../../src/providers/agent-executor.mjs'
import { createSearchProvider } from '../../../../src/providers/search.mjs'
import { createFetchProvider } from '../../../../src/providers/fetch.mjs'
import { createImporter } from '../../../../src/providers/importer.mjs'

function buildMinimalPdf(text = null, image = false) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const streamContent = (text ? `BT /F1 12 Tf 72 720 Td (${esc(text)}) Tj ET` : '') +
    (image ? ' q 240 0 0 160 72 400 cm /Plot Do Q' : '')
  const imageResource = image ? '/XObject << /Plot 6 0 R >>' : ''
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> ${imageResource} >> >> endobj\n`,
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'ascii')} >> stream\n${streamContent}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ]
  if (image) {
    const pixels = 'F'.repeat(2 * 240 * 160) + '>'
    objects.push('6 0 obj << /Type /XObject /Subtype /Image /Width 240 /Height 160 /ColorSpace /DeviceGray ' +
      '/BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ' + pixels.length + ' >> stream\n' + pixels + '\nendstream endobj\n')
  }
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'))
    pdf += obj
  }
  const xrefPos = Buffer.byteLength(pdf, 'ascii')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  return Buffer.from(pdf, 'ascii')
}

test('P3a-04: parsePdfBuffer 提取真实文本层与页码，空页标记 requiresVisualReview', () => {
  const withText = parsePdfBuffer(buildMinimalPdf('Semiconductor OSAT Production Planning Department'))
  assert.equal(withText.ok, true)
  assert.equal(withText.textAvailable, true)
  assert.equal(withText.requiresVisualReview, false)
  assert.equal(withText.pages.length, 1)
  assert.ok(withText.fullText.includes('Production Planning Department'))

  const q = verifyQuote(withText, { kind: 'pdf', page: 1 }, 'Production Planning Department')
  assert.equal(q.matched, true)

  const blankPdf = parsePdfBuffer(buildMinimalPdf(null))
  assert.equal(blankPdf.ok, true)
  assert.equal(blankPdf.textAvailable, false)
  assert.equal(blankPdf.requiresVisualReview, true)
})

test('P3a-04: verifyQuote 折叠 CJK 词内换行，但保留拉丁词间空格', () => {
  const parsed = {
    fullText: '',
    pages: [{ page: 1, text: '公司业务中心\n负责归集需求；生管中\n心控制生产周期；生产，\n保证交付；主要采用\n“以销定产”模式。' }],
  }
  const locator = { kind: 'pdf', page: 1 }
  assert.equal(verifyQuote(parsed, locator, '公司业务中心负责归集需求').matched, true)
  assert.equal(verifyQuote(parsed, locator, '生管中心控制生产周期').matched, true)
  assert.equal(verifyQuote(parsed, locator, '生产，保证交付').matched, true)
  assert.equal(verifyQuote(parsed, locator, '主要采用“以销定产”模式').matched, true)
  assert.equal(verifyQuote(parsed, locator, '公司业务 中心负责归集需求').matched, true)
  assert.equal(
    verifyQuote({ fullText: '', pages: [{ page: 1, text: 'ISO 9001 认证' }] }, locator, 'ISO9001 认证').matched,
    false,
  )
})

test('P3a-04: parseHtml 静态抽取与 SPA 动态空壳拒绝 + verifyQuote', () => {
  const html = '<html><head><title>年报</title></head><body><h1>组织架构</h1><p>公司设有独立的计划部，统筹生产排产与物料协调。</p></body></html>'
  const parsed = parseHtml(html)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.sections.length, 1)
  assert.deepEqual(parsed.sections[0].locator, { kind: 'html', section: '组织架构', paragraph_index: 0 })
  assert.equal(verifyQuote(parsed, parsed.sections[0].locator, '独立的计划部').matched, true)

  const spa = '<html><body><div id="root"></div><script>window.__NEXT_DATA__={}</script></body></html>'
  const spaRes = parseHtml(spa)
  assert.equal(spaRes.ok, false)
  assert.equal(spaRes.errorCode, 'DYNAMIC_PAGE_UNSUPPORTED')
  assert.equal(spaRes.requiresVisualReview, true)
})

test('P3a-05: importer 正常导入、幂等复用、缺失 rights 拒绝与路径/符号链接逃逸拒绝', () => {
  const { db, close } = setup()
  const wsDir = mkdtempSync(join(tmpdir(), 'ik-imp-'))
  const outsideFile = join(tmpdir(), `ik-out-${Date.now()}.txt`)
  try {
    writeFileSync(join(wsDir, 'policy.txt'), '计划部负责周计划排产与物料协同。', 'utf8')
    writeFileSync(outsideFile, 'secret', 'utf8')
    symlinkSync(outsideFile, join(wsDir, 'escape-link.txt'))

    const store = createArtifactStore({ db, workspaceDir: wsDir, workspaceId: WS, runId: RUN, clock: () => T0 })
    const importer = createImporter({ db, workspaceId: WS, workspaceDir: wsDir, runId: RUN, artifactStore: store, clock: () => T0 })

    const r1 = importer.importFile({
      relativePath: 'policy.txt',
      sourceId: 'src:internal1',
      sourceFamilyId: 'fam:internal',
      rights: { usage_scope: 'internal_analysis_only' },
    })
    assert.equal(r1.replayed, false)
    assert.equal(r1.textAvailable, true)

    const r2 = importer.importFile({
      relativePath: 'policy.txt',
      sourceId: 'src:internal1',
      sourceFamilyId: 'fam:internal',
      rights: { usage_scope: 'internal_analysis_only' },
    })
    assert.equal(r2.replayed, true)
    assert.equal(r2.snapshotId, r1.snapshotId)

    assert.throws(() => importer.importFile({
      relativePath: 'policy.txt', sourceId: 'src:x', sourceFamilyId: 'fam:x', rights: {},
    }), (e) => e.code === 'INVALID_ARGUMENT')

    assert.throws(() => importer.importFile({
      relativePath: '../escape.txt', sourceId: 'src:x', sourceFamilyId: 'fam:x', rights: { usage_scope: 'ok' },
    }), (e) => e.code === 'PATH_UNSAFE')

    assert.throws(() => importer.importFile({
      relativePath: 'escape-link.txt', sourceId: 'src:x', sourceFamilyId: 'fam:x', rights: { usage_scope: 'ok' },
    }), (e) => e.code === 'PATH_UNSAFE')

    writeFileSync(join(wsDir, 'notice.html'), '<p>Production planning</p>', 'utf8')
    const rights = { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' }
    const args = { relativePath: 'notice.html', sourceId: 'src:notice', sourceFamilyId: 'fam:notice', origin: 'public', rights }
    const notice1 = importer.importFile(args)
    writeFileSync(join(wsDir, 'notice.html'), '<p>Production planning</p><!-- new edition -->', 'utf8')
    const notice2 = importer.importFile(args)
    assert.equal(notice1.parsedHash, notice2.parsedHash)
    assert.notEqual(notice1.rawHash, notice2.rawHash)
    assert.notEqual(notice1.snapshotId, notice2.snapshotId)

    const secEvents = db.prepare("SELECT count(*) n FROM events WHERE event_type='security_path_rejected'").get().n
    assert.equal(secEvents, 2)
  } finally {
    close()
    rmSync(wsDir, { recursive: true, force: true })
    rmSync(outsideFile, { force: true })
  }
})

test('P3a-02 & P3a-03: search allowlist/幂等 + fetch 快照落库与失败分类', async () => {
  const { db, close } = setup()
  const wsDir = mkdtempSync(join(tmpdir(), 'ik-fetch-'))
  try {
    db.prepare(`UPDATE research_specs SET budget_json=? WHERE task_id='task:p2a1'`).run(JSON.stringify({
      max_search_calls: 5, max_fetch_attempts: 5, max_agent_invocations: 5, max_model_calls: 5,
    }))
    const budget = createBudgetLedger({ db, workspaceId: WS, clock: () => T0 })
    const store = createArtifactStore({ db, workspaceDir: wsDir, workspaceId: WS, runId: RUN, clock: () => T0 })

    let searchCalls = 0
    const searchProv = createSearchProvider({
      db, workspaceId: WS, runId: RUN, budget,
      allowlist: ['cninfo.com.cn'],
      transport: async () => {
        searchCalls++
        return [
          { url: 'https://www.cninfo.com.cn/doc/1.html', title: '公告' },
          { url: 'https://evil.example.com/2.html', title: '越界域' },
        ]
      },
      clock: () => T0,
    })

    await assert.rejects(
      () => searchProv.search({ query: '气派科技', filters: { domain: 'evil.com' } }),
      (e) => e.code === 'UNAUTHORIZED',
    )
    await assert.rejects(createSearchProvider({ db, workspaceId: WS, runId: RUN,
      transport: async () => { throw new Error('unexpected search request') },
    }).search({ query: '气派科技' }), { code: 'UNAUTHORIZED' })

    const s1 = await searchProv.search({ query: '气派科技 计划部' })
    assert.equal(s1.cached, false)
    assert.equal(s1.candidates.length, 1)
    assert.equal(s1.networkIsolated, false)

    const s2 = await searchProv.search({ query: '气派科技 计划部' })
    assert.equal(s2.cached, true)
    assert.equal(searchCalls, 1)

    const fetchProv = createFetchProvider({
      db, workspaceId: WS, runId: RUN, artifactStore: store, budget,
      allowlist: ['cninfo.com.cn'],
      transport: async (url) => {
        if (url.includes('403')) return { status: 403, body: '' }
        return { status: 200, mime: 'text/html', body: '<html><body><p>气派科技设有独立计划部负责生产排产。</p></body></html>' }
      },
      clock: () => T0,
    })

    await assert.rejects(
      () => fetchProv.fetch({ sourceId: 'src:bad', url: 'https://evil.com/a.html' }),
      (e) => e.code === 'UNAUTHORIZED',
    )
    await assert.rejects(
      () => fetchProv.fetch({ sourceId: 'src:403', url: 'https://www.cninfo.com.cn/403' }),
      (e) => e.code === 'UNAUTHORIZED',
    )

    const rightsSnapshot = { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' }
    const f1 = await fetchProv.fetch({
      rightsSnapshot,
      sourceId: 'src:qipai',
      url: 'https://www.cninfo.com.cn/qipai.html',
      sourceMeta: { sourceFamilyId: 'fam:qipai', publisher: '巨潮' },
    })
    assert.equal(f1.textAvailable, true)
    assert.ok(f1.contentHash.startsWith('sha256:'))
    const snapRow = db.prepare('SELECT content_hash, text_available FROM snapshots WHERE snapshot_id=?').get(f1.snapshotId)
    assert.equal(snapRow.content_hash, f1.contentHash)
    assert.equal(snapRow.text_available, 1)
  } finally {
    close()
    rmSync(wsDir, { recursive: true, force: true })
  }
})

test('P3a-01 & P3a-06: AgentExecutor spawn 冷会话、结构修复重试、abort 丢弃、未知用量不按 0 计', async () => {
  const { db, close } = setup()
  try {
    let calls = 0
    let disposed = 0
    const subagents = {
      async startActivation({ provider, signal }) {
        calls++
        if (provider !== 'spawn') throw new Error('must use spawn')
        return {
          dispose: async () => { disposed++ },
          result: new Promise((resolve) => {
            if (calls <= 2) {
              // 第 1 次返回非法结构，第 2 次修复成功（无 token usage）
              resolve({
                output: [{ type: 'text', text: '{}' }],
                structured: calls === 1 ? { bad: true } : { ok: true, claims: [] },
              })
            } else if (calls === 3 || calls === 4) {
              resolve({ output: [], structured: { bad: true } })
            } else {
              setTimeout(() => resolve({ output: [], structured: { late: true } }), 200)
            }
          }),
        }
      },
    }

    const exec = createAgentExecutor({ subagents, db, workspaceId: WS, runId: RUN, clock: () => T0 })
    const res = await exec.invoke({
      role: 'compiler',
      presetId: 'ik-compiler',
      prompt: 'compile',
      schemaValidate: (s) => (s?.ok === true ? { ok: true } : { ok: false, reason: 'missing ok' }),
    })
    assert.equal(res.attempts, 2)
    assert.equal(res.usage.known, false)
    assert.equal(res.usage.tokens, null)
    assert.equal(res.budgetMode, 'counted_with_unknown_usage')

    await assert.rejects(
      () => exec.invoke({
        role: 'compiler', presetId: 'ik-compiler', prompt: 'compile',
        schemaValidate: () => ({ ok: false, reason: 'always invalid' }),
      }),
      (e) => e.code === 'INVALID_SCHEMA',
    )

    const ac = new AbortController()
    setTimeout(() => ac.abort(), 10)
    await assert.rejects(
      () => exec.invoke({ role: 'researcher', presetId: 'ik-researcher', prompt: 'slow', signal: ac.signal }),
      (e) => e.code === 'ABORTED',
    )
    assert.ok(disposed >= 5)
  } finally { close() }
})

test('P3a-11 & P3a-12: Orchestrator 诚实披露报告与指针回滚（不删历史 release）', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const gates = createGateRunnerForTest(db)
    const c1 = addClaim(db, 'claim:c1', { scopeId: 'scope:s1', expression: { text: '计划科', slot_id: 'slot:1' } })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: ev1.evidenceId })
    const p1 = addPatch(db, { patchId: 'patch:1', ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1 }] })
    gateAll(gates, p1, { 'claim:c1': c1 })

    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    const r1 = pub.commit({ patchId: p1.patchId, approvedOpIds: ['op:1'] })

    const orch = createOrchestrator({ db, workspaceId: WS, clock: () => T0 })
    const rep = orch.buildRunReport({
      runId: RUN,
      releaseId: r1.releaseId,
      slots: [{ slotId: 'slot:1', required: true }],
    })
    assert.equal(rep.publishedClaimsCount, 1)
    assert.equal(rep.disclosures.network_isolated, false)
    assert.equal(rep.disclosures.human_review_channel, 'unverified_fail_closed')
    assert.equal(rep.disclosures.budget_mode, 'counted_with_unknown_usage')

    const rb = orch.rollbackPointer({ targetReleaseId: 'release:genesis', actor: 'human:admin', reason: 'test' })
    assert.equal(rb.toReleaseId, 'release:genesis')
    assert.equal(db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id, 'release:genesis')
    const c2 = addClaim(db, 'claim:c2', { scopeId: 'scope:s1', expression: { text: '计划部' } })
    const p2 = addPatch(db, { patchId: 'patch:2', ops: [{ opId: 'op:2', targetId: 'claim:c2', expectedRevision: 1 }] })
    gateAll(gates, p2, { 'claim:c2': c2 })
    const r2 = pub.commit({ patchId: p2.patchId, approvedOpIds: ['op:2'] })
    assert.equal(r2.seq, r1.seq + 1)
    assert.notEqual(r2.releaseId, r1.releaseId)
    // 历史 release 行依然不可变存在
    assert.ok(db.prepare('SELECT 1 FROM releases WHERE release_id=?').get(r1.releaseId))
  } finally { close() }
})

import { createRecovery } from '../../../../src/core/recovery.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
function createGateRunnerForTest(db) {
  return createGateRunner({ db, workspaceId: WS, clock: () => T0 })
}

test('M0 fetch denies an empty allowlist and private addresses before transport', async () => {
  const { db, close } = setup()
  try {
    let calls = 0
    const transport = async () => { calls++; return { status: 302 } }
    const options = { db, workspaceId: WS, runId: RUN, transport }
    await assert.rejects(createFetchProvider(options).fetch({
      sourceId: 'src:default', url: 'https://example.com/',
    }), { code: 'UNAUTHORIZED' })
    await assert.rejects(createFetchProvider({ ...options, allowlist: ['127.0.0.1'] }).fetch({
      sourceId: 'src:local', url: 'http://127.0.0.1/',
    }), { code: 'UNAUTHORIZED' })
    assert.equal(calls, 0)
  } finally { close() }
})

test('M0 fetch rejects redirects, oversized payloads and expired requests', async () => {
  const { db, close } = setup()
  try {
    const options = { db, workspaceId: WS, runId: RUN, allowlist: ['example.com'], maxBytes: 3, timeoutMs: 25 }
    for (const [transport, code] of [
      [async () => ({ status: 302 }), 'UNAUTHORIZED'],
      [async () => ({ status: 200, body: 'large' }), 'RESPONSE_TOO_LARGE'],
      [async () => new Promise(() => {}), 'DEADLINE_EXCEEDED'],
    ]) {
      await assert.rejects(createFetchProvider({ ...options, transport }).fetch({
        sourceId: 'src:limit', url: 'https://example.com/', sourceMeta: {},
        rightsSnapshot: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' },
      }), { code })
    }
  } finally { close() }
})

test('M0 an unacknowledged agent start blocks replay of the same operation', async () => {
  const { db, close } = setup()
  try {
    db.prepare("UPDATE research_specs SET budget_json=? WHERE task_id='task:p2a1'")
      .run(JSON.stringify({ max_agent_invocations: 3 }))
    let starts = 0
    let disposeCount = 0
    let resolveLate
    const exec = createAgentExecutor({
      db, workspaceId: WS, runId: RUN, budget: createBudgetLedger({ db, workspaceId: WS, clock: () => T0 }),
      subagents: { startActivation() { starts++; return new Promise(resolve => { resolveLate = resolve }) } },
    })
    const args = { role: 'researcher', presetId: 'ik-researcher', callKey: 'm0:stable', timeoutMs: 10 }
    await assert.rejects(exec.invoke(args), { code: 'DEADLINE_EXCEEDED' })
    await assert.rejects(exec.invoke(args), { code: 'AGENT_RECONCILIATION_REQUIRED' })
    const recovery = createRecovery({ db, workspaceId: WS }).scan()
    assert.deepEqual(recovery.agentDispatchesToReconcile.map(row => row.callKey), ['m0:stable#1'])
    resolveLate({ result: Promise.resolve({}), dispose() { disposeCount++ } })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(disposeCount, 1)
    assert.equal(starts, 1)
  } finally { close() }
})

test('M0 a terminal DSH provider failure is reported without a schema retry', async () => {
  let starts = 0
  const executor = createAgentExecutor({ subagents: {
    startActivation() {
      starts++
      return { result: Promise.resolve({ stopReason: 'error', diagnostic: 'No model configured', output: [] }) }
    },
  } })
  await assert.rejects(executor.invoke({
    role: 'researcher', presetId: 'ik-researcher', schemaValidate: () => false,
  }), { code: 'AGENT_PROVIDER_FAILED', message: 'No model configured' })
  assert.equal(starts, 1)
})

test('M0 failed outbound calls cannot dispatch twice against the same reserved budget key', async () => {
  const { db, close } = setup()
  try {
    db.prepare('UPDATE research_specs SET budget_json=? WHERE task_id=?')
      .run('{"max_fetch_attempts":1,"max_search_calls":1}', 'task:p2a1')
    const budget = createBudgetLedger({ db, workspaceId: WS })
    let dispatches = 0
    const options = { db, workspaceId: WS, runId: RUN, budget, allowlist: ['example.com'], transport: async () => {
      dispatches++
      throw Object.assign(new Error('response unknown'), { code: 'TRANSIENT_PROVIDER_ERROR' })
    } }
    const fetcher = createFetchProvider(options)
    const searcher = createSearchProvider(options)
    const source = { sourceId: 'src:outbound', url: 'https://example.com/', sourceMeta: {},
      rightsSnapshot: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' } }
    for (const call of [() => fetcher.fetch(source), () => searcher.search({ query: 'test' })]) {
      await assert.rejects(call, { code: 'TRANSIENT_PROVIDER_ERROR' })
      await assert.rejects(call, { code: 'PROVIDER_RECONCILIATION_REQUIRED' })
    }
    assert.equal(dispatches, 2)
    const recovery = createRecovery({ db, workspaceId: WS }).scan()
    assert.deepEqual(recovery.outboundDispatchesToReconcile.map(row => row.subject).sort(), ['fetch', 'search'])
  } finally { close() }
})

test('AgentExecutor 的结构修复保留图像附件引用', async () => {
  const sent = []
  const executor = createAgentExecutor({ subagents: { async startActivation(spec) {
    sent.push(spec.prompt)
    return { async dispose() {}, result: Promise.resolve({ structured: { valid: sent.length > 1 } }) }
  } } })
  const input = [{ type: 'text', text: '读取图表' }, { type: 'image', attachment: { attachmentId: 'attachment:test' } }]
  const result = await executor.invoke({ role: 'researcher', presetId: 'ik-researcher',
    prompt: input, schemaValidate: row => row.valid })
  assert.equal(result.attempts, 2)
  assert.deepEqual(sent[1].slice(0, 2), input)
  assert.match(sent[1][2].text, /STRUCTURE_REPAIR/)
})


test('图形核验与文本共用编译回执并拒绝不可复读的读数', async () => {
  const doc = buildMinimalPdf('Semiconductor assembly', true)
  const rawHash = 'sha256:' + createHash('sha256').update(doc).digest('hex')
  const locator = { kind: 'pdf', page: 1 }
  const evidence = [{ evidenceId: 'ev:sample', issuer: { name: 'Issuer' }, locator,
    quote: 'Semiconductor assembly', rawHash }]
  const base = { series: 'Assembly', subjectType: 'Industry', metric: 'Revenue', periodKind: 'historical',
    unit: 'USD', denominator: '', scope: 'Assembly', period: '2021', value: '501', box: [10, 10, 35, 25], readability: 'clear' }
  const calls = []
  const executor = { async invoke(call) {
    calls.push(call.role)
    let structured = { facts: [], statistics: [], gaps: [] }
    if (call.callKey.endsWith(':basis')) {
      structured = { decisions: [{ index: 0, confirmed: true }] }
    } else if (call.role === 'verifier') {
      assert.ok(!call.prompt.map(part => part.text ?? '').join(' ').includes('"value"'))
      structured = { readings: [
        { index: 0, status: 'clear', value: '501' },
        { index: 2, status: 'clipped', value: '' },
        { index: 4, status: 'clear', value: '91' },
      ] }
    } else if (call.callKey.includes(':image:')) {
      structured = { readings: [
        base, { ...base, period: '2022', readability: 'uncertain' },
        { ...base, period: '2023', box: [10, 10, 17, 18] },
        { ...base, period: '2024', box: [-1, 0, 50, 15] },
        { ...base, period: '2025', value: '911' },
      ] }
    }
    assert.ok(call.schemaValidate(structured))
    return { structured }
  } }
  const output = await compileFactoryInputs({ evidence, executor, callKey: 'sample' }, {
    documentFor: () => doc, saveImage: ({ name }) => ({ id: name }),
  })
  assert.equal(output.candidates.length, 1)
  assert.equal(output.candidates[0].requiredVisualReview, true)
  assert.equal(output.candidates[0].predicate, 'has_statistical_value')
  assert.equal(output.deferred.length, 4)
  assert.equal(output.visualDecisions.length, 1)
  assert.deepEqual(calls, ['compiler', 'verifier', 'verifier', 'compiler'])

  const [anchor] = output.candidates[0].anchors
  const [image] = readFactoryImages(doc, rawHash, 1).images
  assert.ok(reopenFactoryVisualAnchor(image, anchor))
  assert.equal(reopenFactoryVisualAnchor(image, { ...anchor, valueBox: [-1, 1, 10, 10] }), false)
  assert.equal(reopenFactoryVisualAnchor(image, { ...anchor, image: { ...anchor.image, objectId: 42 } }), false)
  assert.throws(() => readFactoryImages(doc, 'sha256:tampered', 1), /校验失败/)
})

test('PDF 文本块按原件、物理页及坐标复开，并拒绝改写或坐标替换', async () => {
  const { readFactoryTextBlocks, reopenFactoryTextBlock } = await import('../../../../src/core/factory-text-blocks.mjs')
  const quote = 'Example assembly workers inspect packaging equipment before starting each shift.'
  const raw = buildMinimalPdf(quote)
  const hash = 'sha256:' + createHash('sha256').update(raw).digest('hex')
  const [block] = readFactoryTextBlocks(raw, hash, 1)
  assert.ok(reopenFactoryTextBlock(raw, hash, { ...block, quote }))
  assert.equal(reopenFactoryTextBlock(raw, hash, { ...block, quote: 'workers inspect equipment' }), false)
  assert.equal(reopenFactoryTextBlock(raw, hash, { ...block, quote, boxCentipoints: [0, 0, 0, 0] }), false)
  assert.throws(() => readFactoryTextBlocks(raw, 'sha256:' + '0'.repeat(64), 1), /原件/)
})
