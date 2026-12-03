import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { publishFactoryCandidates } from '../../../../src/core/factory-publish.mjs'
import { createKnowledgeApiHandler } from '../../../../src/plugin/http-api.mjs'
import { apply as applyPlugin } from '../../../../src/plugin/index.mjs'
import { H } from '../../../../src/core/hashes.mjs'

function mockRes() {
  let statusCode = 200
  let headers = {}
  let chunks = []
  return {
    writeHead(code, hdrs = {}) {
      statusCode = code
      headers = hdrs
    },
    end(body) {
      if (body !== undefined) chunks.push(Buffer.isBuffer(body) ? body : Buffer.from(String(body)))
    },
    json() {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    },
    get status() {
      return statusCode
    },
    get headers() {
      return headers
    },
  }
}

test('createKnowledgeApiHandler 提供只读状态、版本对比、Run 漏斗、缺口与未配置处理', async t => {
  const apiEmpty = createKnowledgeApiHandler({
    getDbPath: () => null,
    getWorkspaceId: () => 'workspace:empty',
  })
  t.after(() => apiEmpty.dispose())
  const emptyRes = mockRes()
  await apiEmpty.handler({ method: 'GET', url: '/api/ik/status' }, emptyRes)
  assert.equal(emptyRes.status, 200)
  assert.equal(emptyRes.json().configured, false)
  assert.equal(emptyRes.json().autoSetup.status, 'idle')

  const dir = mkdtempSync(join(tmpdir(), 'ik-ui-api-'))
  const dbPath = join(dir, 'study.sqlite')
  const store = openStore(dbPath)
  t.after(() => { store.close(); rmSync(dir, { recursive: true }) })
  const { db } = store
  const workspaceId = 'workspace:ui'
  bootstrapGenesis(db, {
    workspaceId,
    taskId: 'task:ui',
    runId: 'run:ui.1',
    now: '2026-12-02T00:00:00Z',
    spec: { original_request: '半导体封装测试', budget_json: '{}' },
  })
  const text = 'Example OSAT operates wafer bumping in Suzhou.'
  const rights = JSON.stringify({ access_level: 'public', use_scope: 'local_copy', retention: 'full_text' })
  db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
    .run('src:ui1', workspaceId, 'fam:ui', 'public', 'primary', rights, '2026-12-02T00:00:00Z')
  db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,uri,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run('snap:ui1', workspaceId, 'src:ui1', 'https://example.org/osat.pdf', '2026-12-02T00:00:00Z', H('body', text), 'application/pdf', 'pdftotext', '24.0', 'snapshots/ui1', rights)
  db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,extraction_method,research_run_id,status,requires_visual_review,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('ev:ui1', workspaceId, 'snap:ui1', 'pdf', '{"kind":"pdf","page":5}', 'sha256:' + createHash('sha256').update(text).digest('hex'), text, 'manual', 'run:ui.1', 'candidate', 0, '2026-12-02T00:00:00Z')

  const ent = { entity_id: 'ent:factory.ui_osat', name: 'Example OSAT', entity_type: 'Enterprise' }
  const c1 = {
    id: 'claim:factory.ui.1',
    enterprise: ent,
    expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
    scope: { reportedTime: '2025', enterpriseId: ent.entity_id },
    claimType: 'descriptive',
    evidenceIds: ['ev:ui1'],
    statements: [text],
  }
  const r2 = publishFactoryCandidates({
    db,
    workspaceId,
    runId: 'run:ui.1',
    candidates: [c1],
    decisions: [{ id: c1.id, outcome: 'supported', scopeReviewRequired: false }],
    idempotencyKey: 'idem:ui-r2',
    clock: () => '2026-12-02T01:00:00Z',
  })

  const c2 = {
    id: 'claim:factory.ui.2',
    enterprise: ent,
    expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
    scope: { reportedTime: '2026', enterpriseId: ent.entity_id },
    claimType: 'descriptive',
    evidenceIds: ['ev:ui1'],
    statements: ['Example OSAT expanded bumping lines in 2026.'],
  }
  const r3 = publishFactoryCandidates({
    db,
    workspaceId,
    runId: 'run:ui.1',
    baseReleaseId: r2.releaseId,
    candidates: [c2],
    decisions: [{ id: c2.id, outcome: 'supported', scopeReviewRequired: false }],
    idempotencyKey: 'idem:ui-r3',
    clock: () => '2026-12-02T02:00:00Z',
  })

  const api = createKnowledgeApiHandler({
    getDbPath: () => dbPath,
    getWorkspaceId: () => workspaceId,
    getWorkspaceDir: () => dir,
  })
  t.after(() => api.dispose())

  const statusRes = mockRes()
  await api.handler({ method: 'GET', url: '/api/ik/status' }, statusRes)
  assert.equal(statusRes.status, 200)
  assert.equal(statusRes.json().claimsCount, 2)
  assert.equal(statusRes.json().entitiesCount, 1)
  assert.equal(statusRes.json().dbPath, '…/study.sqlite')
  assert.equal(statusRes.json().workspaceDir?.startsWith('…/'), true)
  assert.equal(statusRes.json().workspaceDir === dir, false)

  const relRes = mockRes()
  await api.handler({ method: 'GET', url: '/api/ik/releases' }, relRes)
  assert.equal(relRes.status, 200)
  assert.equal(relRes.json().releases.length, 3)

  const diffRes = mockRes()
  await api.handler({
    method: 'GET',
    url: `/api/ik/claims?releaseId=${encodeURIComponent(r3.releaseId)}&compareReleaseId=${encodeURIComponent(r2.releaseId)}`,
  }, diffRes)
  assert.equal(diffRes.status, 200)
  const diffBody = diffRes.json()
  assert.equal(diffBody.claims.length, 2)
  assert.equal(diffBody.claims.find(c => c.claimId === c1.id).diffStatus, 'unchanged')
  assert.equal(diffBody.claims.find(c => c.claimId === c2.id).diffStatus, 'added')

  const singleRes = mockRes()
  await api.handler({ method: 'GET', url: `/api/ik/claims?claimId=${encodeURIComponent(c1.id)}` }, singleRes)
  assert.equal(singleRes.status, 200)
  assert.equal(singleRes.json().claims.length, 1)
  assert.equal(singleRes.json().claims[0].claimId, c1.id)

  const runsRes = mockRes()
  await api.handler({ method: 'GET', url: '/api/ik/runs' }, runsRes)
  assert.equal(runsRes.status, 200)
  assert.equal(runsRes.json().runs.length, 1)

  const gapsRes = mockRes()
  await api.handler({ method: 'GET', url: '/api/ik/gaps' }, gapsRes)
  assert.equal(gapsRes.status, 200)
  assert.ok(gapsRes.json().coverages)

  const evRes = mockRes()
  await api.handler({ method: 'GET', url: '/api/ik/evidence/ev%3Aui1/page' }, evRes)
  assert.equal(evRes.status, 200)
  assert.equal(evRes.json().quote, text)
})

test('dsh-industry-knowledge 插件仅在 host 模式向 webServer 注册 /api/ik 路由并支持清理', () => {
  const registered = []
  const disposers = []
  const ctx = {
    tools: {
      register: () => () => {},
      guard: () => () => {},
      restrict: () => () => {},
      get: () => null,
    },
    inject(deps, cb) {
      if (deps.includes('webServer')) {
        cb({
          webServer: {
            register(route) {
              registered.push(route)
              return () => { route.disposed = true }
            },
          },
          on(ev, fn) {
            if (ev === 'dispose') disposers.push(fn)
          },
        })
      }
    },
    on(ev, fn) {
      if (ev === 'dispose') disposers.push(fn)
    },
  }

  applyPlugin(ctx, { mode: 'consulting', dbPath: '/tmp/none.sqlite' })
  assert.equal(registered.length, 0)

  applyPlugin(ctx, { mode: 'host', workspaceId: 'workspace:k01' })
  assert.equal(registered.length, 1)
  assert.deepEqual(registered.map(r => r.path), ['/api/ik'])
  assert.ok(!registered.some(r => r.path === '/ik'))
  assert.ok(!registered.some(r => String(r.path).startsWith('/ik/')))

  for (const fn of disposers) fn()
  assert.ok(registered.every(r => r.disposed))
})
