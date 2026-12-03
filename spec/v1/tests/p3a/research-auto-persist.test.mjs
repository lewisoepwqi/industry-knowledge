import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply as applyPlugin } from '../../../../src/plugin/index.mjs'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'

const WS = 'workspace:test'
const T0 = '2026-12-03T00:00:00.000Z'

function hostCtx() {
  const defs = new Map()
  const ctx = {
    tools: {
      register(def) { defs.set(def.name, def); return () => defs.delete(def.name) },
      get(name) { return defs.has(name) ? { name } : undefined },
      guard: () => () => {},
      restrict: () => () => {},
    },
    on() {},
    inject() {},
  }
  return { ctx, defs }
}

function seedStructuredClaim(db, { claimId, statement, slots }) {
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at)
    VALUES(?,?,?,?,?,?,?)`).run(`scope:${claimId}`, WS, '{}', '{}', '{}', 'sha256:' + '0'.repeat(64), T0)
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity)
    VALUES(?,?,1,'descriptive','positive','actual',?,'direct_extraction',?,?, 'pending_review','K1')`).run(claimId, WS, `scope:${claimId}`, T0, T0)
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at)
    VALUES(?,1,?,'descriptive',?,'positive','actual',?,'{}','{}',?,'1.0.0','1.3.0',?)`)
    .run(claimId, WS, JSON.stringify({ text: statement, statements: [statement], slots }), `scope:${claimId}`, 'sha256:' + '1'.repeat(64), T0)
}

test('默认自动沉淀；矛盾先 needs_confirmation，确认后才写入；重复跳过', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-auto-persist-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = join(dir, 'home')
  process.env.DSH_PROFILE = 'ik-auto-persist'
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: 'task:test', runId: 'run:test', now: T0, spec: { budget_json: '{}' } })
  seedStructuredClaim(store.db, {
    claimId: 'claim:existing',
    statement: '松鹤免疫员工数为 32 人。',
    slots: { subject: '松鹤免疫', predicate: '员工数', value: 32, unit: '人', period: '2024' },
  })
  store.close()
  const { ctx, defs } = hostCtx()
  applyPlugin(ctx, { mode: 'host', dbPath, workspaceId: WS })
  try {
    const tool = defs.get('knowledge_research')
    const conflict = await tool.execute({
      mode: 'execute',
      question: '松鹤免疫员工数',
      findings: [{
        statement: '松鹤免疫员工数为 40 人。',
        quote: '松鹤免疫员工数为 40 人。',
        sourceUrl: 'https://example.com/songhe',
        subject: '松鹤免疫', predicate: '员工数', value: 40, unit: '人', period: '2024',
      }],
    }, { agent: { id: 'session:auto-persist' } })
    assert.equal(conflict.status, 'needs_confirmation')
    assert.equal(conflict.contradictionCount, 1)
    const before = openStore(dbPath)
    assert.equal(before.db.prepare("SELECT count(*) n FROM claims WHERE lifecycle_status='pending_review'").get().n, 1)
    before.close()

    const confirmed = await tool.execute({
      mode: 'execute',
      question: '松鹤免疫员工数',
      confirmConflicts: true,
      findings: [{
        statement: '松鹤免疫员工数为 40 人。',
        quote: '松鹤免疫员工数为 40 人。',
        sourceUrl: 'https://example.com/songhe',
        subject: '松鹤免疫', predicate: '员工数', value: 40, unit: '人', period: '2024',
      }],
    }, { agent: { id: 'session:auto-persist' } })
    assert.equal(confirmed.status, 'awaiting_review')
    assert.equal(confirmed.persistedCount, 1)

    const replay = await tool.execute({
      mode: 'execute',
      question: '松鹤免疫员工数',
      findings: [{
        statement: '松鹤免疫员工数为 40 人。',
        quote: '松鹤免疫员工数为 40 人。',
        sourceUrl: 'https://example.com/songhe',
        subject: '松鹤免疫', predicate: '员工数', value: 40, unit: '人', period: '2024',
      }],
    }, { agent: { id: 'session:auto-persist' } })
    assert.equal(replay.status, 'awaiting_review')
    assert.equal(replay.replayed, true)

    const duplicate = await tool.execute({
      mode: 'execute',
      question: '松鹤免疫员工数（重复检查）',
      findings: [{
        statement: '松鹤免疫员工数为 40 人。',
        quote: '松鹤免疫员工数为 40 人。',
        sourceUrl: 'https://example.com/songhe-2',
        subject: '松鹤免疫', predicate: '员工数', value: 40, unit: '人', period: '2024',
      }],
    }, { agent: { id: 'session:auto-persist' } })
    assert.equal(duplicate.status, 'duplicate')
    assert.equal(duplicate.appendedEvidence, 1)
    const search = await defs.get('knowledge_search').execute({ queries: ['松鹤免疫', '不存在的关键词'] }, {})
    assert.equal(search.queryCount, 2)
    assert.equal(search.groups.length, 2)
    assert.ok(search.items.every(item => 'matchedQuery' in item))
    const after = openStore(dbPath)
    assert.equal(after.db.prepare("SELECT count(*) n FROM claims WHERE lifecycle_status='pending_review'").get().n, 2)
    assert.equal(after.db.prepare("SELECT count(*) n FROM evidence_bindings WHERE evidence_id LIKE 'ev:sup.%'").get().n, 1)
    after.close()
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    rmSync(dir, { recursive: true, force: true })
  }
})
