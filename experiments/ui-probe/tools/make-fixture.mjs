#!/usr/bin/env node
// 生成 P1 界面验证用的只读 demo 库（SQLite 已被 .gitignore 忽略，不入库）。
// 用法：node experiments/ui-probe/tools/make-fixture.mjs
import { mkdirSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bootstrapGenesis, openStore } from '../../../src/core/store.mjs'
import { publishFactoryCandidates } from '../../../src/core/factory-publish.mjs'
import { H } from '../../../src/core/hashes.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixtures = join(here, '..', 'fixtures')
mkdirSync(fixtures, { recursive: true })
const dbPath = join(fixtures, 'ik-ui-demo.sqlite')
rmSync(dbPath, { force: true })

const store = openStore(dbPath)
const { db } = store
const workspaceId = 'workspace:ui-demo'
const now = '2026-12-02T00:00:00Z'

bootstrapGenesis(db, {
  workspaceId,
  taskId: 'task:ui-demo',
  runId: 'run:ui-demo.1',
  now,
  spec: { original_request: '半导体封测行业知识浏览验证', knowledge_domains_json: '["封测","设备"]' },
})

const text = 'Example OSAT operates wafer bumping in Suzhou and plans capacity expansion.'
const text2 = 'Example OSAT reported 2026 capacity expansion for advanced packaging.'
const rights = JSON.stringify({ access_level: 'public', use_scope: 'local_copy', retention: 'full_text' })

db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
  .run('src:ui-demo', workspaceId, 'fam:ui-demo', 'public', 'primary', rights, now)
db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,uri,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
  .run('snap:ui-demo', workspaceId, 'src:ui-demo', 'https://example.org/osat-annual-report.pdf', now, H('body', text), 'application/pdf', 'pdftotext', '24.0', 'snapshots/ui-demo', rights)

for (const [id, quote, page] of [['ev:ui-demo:1', text, 5], ['ev:ui-demo:2', text2, 12]]) {
  db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,extraction_method,research_run_id,status,requires_visual_review,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, workspaceId, 'snap:ui-demo', 'pdf', JSON.stringify({ kind: 'pdf', page }), 'sha256:' + createHash('sha256').update(quote).digest('hex'), quote, 'manual', 'run:ui-demo.1', 'candidate', 0, now)
}

const osat = { entity_id: 'ent:factory.ui_osat', name: 'Example OSAT', entity_type: 'Enterprise' }
const second = { entity_id: 'ent:factory.ui_second', name: 'Second OSAT', entity_type: 'Enterprise' }

const candidates = [
  {
    id: 'claim:factory.ui.1',
    enterprise: osat,
    expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
    scope: { reportedTime: '2025', enterpriseId: osat.entity_id },
    claimType: 'descriptive',
    evidenceIds: ['ev:ui-demo:1'],
    statements: [text],
  },
  {
    id: 'claim:factory.ui.2',
    enterprise: second,
    expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
    scope: { reportedTime: '2025', enterpriseId: second.entity_id },
    claimType: 'descriptive',
    evidenceIds: ['ev:ui-demo:2'],
    statements: ['Second OSAT runs a test floor in Penang for automotive customers.'],
  },
]

const r2 = publishFactoryCandidates({
  db, workspaceId, runId: 'run:ui-demo.1',
  candidates,
  decisions: candidates.map(candidate => ({ id: candidate.id, outcome: 'supported', scopeReviewRequired: false })),
  idempotencyKey: 'idem:ui-demo-r2',
  clock: () => '2026-12-02T01:00:00Z',
})

const added = {
  id: 'claim:factory.ui.3',
  enterprise: osat,
  expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
  scope: { reportedTime: '2026', enterpriseId: osat.entity_id },
  claimType: 'descriptive',
  evidenceIds: ['ev:ui-demo:2'],
  statements: [text2],
}

const r3 = publishFactoryCandidates({
  db, workspaceId, runId: 'run:ui-demo.1',
  baseReleaseId: r2.releaseId,
  candidates: [added],
  decisions: [{ id: added.id, outcome: 'supported', scopeReviewRequired: false }],
  idempotencyKey: 'idem:ui-demo-r3',
  clock: () => '2026-12-02T02:00:00Z',
})

store.close()
console.log(JSON.stringify({ dbPath, workspaceId, releases: [r2.releaseId, r3.releaseId] }, null, 2))