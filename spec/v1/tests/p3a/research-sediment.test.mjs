import test from 'node:test'
import assert from 'node:assert/strict'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { classifyFindings } from '../../../../src/core/research-sediment.mjs'

const WS = 'workspace:test'
const T0 = '2026-12-03T00:00:00.000Z'

function seedClaim(db, { claimId, scopeId, statement, slots = {}, lifecycle = 'published' }) {
  db.prepare(`INSERT OR IGNORE INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at)
    VALUES(?,?,?,?,?,?,?)`).run(scopeId, WS, '{}', '{}', '{}', 'sha256:' + '0'.repeat(64), T0)
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity,published_in_release_id)
    VALUES(?,?,1,'descriptive','positive','actual',?,'direct_extraction',?,?,?, 'K1', ?)`).run(claimId, WS, scopeId, T0, T0, lifecycle, lifecycle === 'published' ? 'release:genesis' : null)
  const expression = JSON.stringify({ text: statement, statements: [statement], slots })
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at)
    VALUES(?,1,?,'descriptive',?,'positive','actual',?,'{}','{}',?, '1.0.0','1.3.0',?)`)
    .run(claimId, WS, expression, scopeId, 'sha256:' + '1'.repeat(64), T0)
}

test('结构化沉淀分类：重复、矛盾、口径不同、无法判定与新条目', () => {
  const store = openStore(':memory:')
  try {
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: 'task:test', runId: 'run:test', now: T0, spec: { budget_json: '{}' } })
    seedClaim(store.db, {
      claimId: 'claim:existing', scopeId: 'scope:existing',
      statement: '松鹤免疫员工数为 32 人。',
      slots: { subject: '松鹤免疫', predicate: '员工数', value: 32, unit: '人', period: '2024' },
    })
    const findings = [
      { statement: '松鹤免疫员工数为 32 人。', subject: '松鹤免疫', predicate: '员工数', value: 32, unit: '人', period: '2024' },
      { statement: '松鹤免疫员工数为 40 人。', subject: '松鹤免疫', predicate: '员工数', value: 40, unit: '人', period: '2024' },
      { statement: '松鹤免疫 2025 年员工数为 40 人。', subject: '松鹤免疫', predicate: '员工数', value: 40, unit: '人', period: '2025' },
      { statement: '松鹤免疫员工数暂缺。', subject: '松鹤免疫' },
      { statement: '松鹤免疫注册资本为 1.5 亿元。', subject: '松鹤免疫', predicate: '注册资本', value: 1.5, unit: '亿元', period: '2024' },
    ]
    const result = classifyFindings({ db: store.db, workspaceId: WS, findings })
    assert.deepEqual(result.items.map(item => item.kind), ['duplicate', 'contradiction', 'different_scope', 'unstructured', 'new'])
    assert.equal(result.summary.contradiction, 1)
  } finally {
    store.close()
  }
})

test('批次内同键相反取值也判为矛盾', () => {
  const store = openStore(':memory:')
  try {
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: 'task:test', runId: 'run:test', now: T0, spec: { budget_json: '{}' } })
    const result = classifyFindings({
      db: store.db,
      workspaceId: WS,
      findings: [
        { statement: 'A 公司 2024 年产能为 1000 剂。', subject: 'A 公司', predicate: '产能', value: 1000, unit: '剂', period: '2024' },
        { statement: 'A 公司 2024 年产能为 1200 剂。', subject: 'A 公司', predicate: '产能', value: 1200, unit: '剂', period: '2024' },
      ],
    })
    assert.deepEqual(result.items.map(item => item.kind), ['new', 'contradiction'])
    assert.equal(result.items[1].matches.length, 1)
  } finally {
    store.close()
  }
})
