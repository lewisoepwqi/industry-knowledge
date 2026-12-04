import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { bootstrapGenesis, LATEST_VERSION, migrate, openStore } from '../../../../src/core/store.mjs'
import { addEntityRelation, queryEntityGraph } from '../../../../src/core/entity-graph.mjs'
import { composeDeliverableFromTemplate } from '../../../../src/core/deliverable-templates.mjs'
import { renderDeliverableHtml } from '../../../../src/core/html-renderer.mjs'
import { recordResearchTelemetry, summarizeWorkspaceTelemetry } from '../../../../src/core/telemetry.mjs'
import { recordConflict, saveBoundaryCard } from '../../../../src/core/methodology.mjs'
import { acquireResearchRequest, completeResearchRequest } from '../../../../src/core/research-requests.mjs'
import { saveDeliverable } from '../../../../src/core/deliverables.mjs'

const WS = 'workspace:w10'
const T0 = '2026-12-04T00:00:00.000Z'

function setupStore() {
  const store = openStore(':memory:')
  bootstrapGenesis(store.db, {
    workspaceId: WS,
    taskId: 'task:w10',
    runId: 'run:w10',
    now: T0,
    spec: { budget_json: '{}' },
  })
  return store
}

function seedEntity(db, entityId, canonicalName, entityType = 'Enterprise') {
  db.prepare(`INSERT OR IGNORE INTO entity_type_registry(type_id,registry_version,domain_group,label_zh,status,mvp_enabled,snapshot_at) VALUES(?,?,?,?,'active',1,?)`)
    .run(entityType, '1.0.0', 'organization', entityType, T0)
  db.prepare(`INSERT INTO entities(entity_id,workspace_id,entity_type,entity_type_registry_version,canonical_name,status,current_revision,published_in_release_id,created_at,updated_at) VALUES(?,?,?,?,?,'published',1,'release:genesis',?,?)`)
    .run(entityId, WS, entityType, '1.0.0', canonicalName, T0, T0)
}

function seedPublishedClaim(db, claimId, text) {
  const h0 = 'sha256:' + '0'.repeat(64)
  const h1 = 'sha256:' + '1'.repeat(64)
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run(`scope:${claimId}`, WS, '{}', '{}', '{}', h0, T0)
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity,published_in_release_id)
    VALUES(?,?,1,'descriptive','positive','actual',?,'direct_extraction',?,?,'published','K2','release:genesis')`)
    .run(claimId, WS, `scope:${claimId}`, T0, T0)
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at)
    VALUES(?,1,?,'descriptive',?,'positive','actual',?,'{}','{}',?,'1.0.0','1.3.0',?)`)
    .run(claimId, WS, JSON.stringify({ text, slots: {} }), `scope:${claimId}`, h1, T0)
}

test('W10-1 v14 → v15 迁移创建 entity_relations 与遥测列，拒绝自环边', () => {
  const db = new DatabaseSync(':memory:')
  migrate(db, 14)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 14)
  migrate(db, 15)
  assert.ok(LATEST_VERSION >= 15)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 15)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  db.close()

  const store = setupStore()
  try {
    seedEntity(store.db, 'ent:a', '主体A')
    assert.throws(
      () => addEntityRelation({ db: store.db, workspaceId: WS, subjectEntityId: 'ent:a', predicate: 'owns_equity', objectEntityId: 'ent:a' }),
      /不能相同/,
    )
  } finally {
    store.close()
  }
})

test('W10-2 轻量实体关系图谱：多跳递归查询与 Mermaid 导出', () => {
  const store = setupStore()
  try {
    seedEntity(store.db, 'ent:bvi', 'BVI 控股')
    seedEntity(store.db, 'ent:hk', '香港主体 (IP持有)')
    seedEntity(store.db, 'ent:us', '美国研发实体')
    seedEntity(store.db, 'ent:zs', '中山 GMP 基地')

    addEntityRelation({ db: store.db, workspaceId: WS, subjectEntityId: 'ent:bvi', predicate: 'owns_equity', objectEntityId: 'ent:hk', lifecycleStatus: 'published' })
    addEntityRelation({ db: store.db, workspaceId: WS, subjectEntityId: 'ent:hk', predicate: 'licenses_to', objectEntityId: 'ent:us', lifecycleStatus: 'published' })
    addEntityRelation({ db: store.db, workspaceId: WS, subjectEntityId: 'ent:us', predicate: 'hands_off_to', objectEntityId: 'ent:zs', lifecycleStatus: 'published' })

    const oneHop = queryEntityGraph({ db: store.db, workspaceId: WS, startEntityId: 'ent:bvi', maxHops: 1, includePending: false })
    assert.equal(oneHop.edges.length, 1)

    const twoHops = queryEntityGraph({ db: store.db, workspaceId: WS, startEntityId: 'ent:bvi', maxHops: 2, includePending: false })
    assert.equal(twoHops.edges.length, 2)
    assert.match(twoHops.mermaid, /^flowchart LR/)
    assert.match(twoHops.mermaid, /"香港主体 \(IP持有\) \(Enterprise\)"/)
    assert.match(twoHops.mermaid, /-->\|"licenses_to"\|/)
  } finally {
    store.close()
  }
})

test('W10-3 三类交付物模板自动编排（知识手册 / 诊断分析 / 访谈 DRL）', () => {
  const store = setupStore()
  try {
    seedEntity(store.db, 'ent:hq', '贵州轮胎总部')
    seedEntity(store.db, 'ent:vn', '越南基地')
    addEntityRelation({ db: store.db, workspaceId: WS, subjectEntityId: 'ent:hq', predicate: 'hands_off_to', objectEntityId: 'ent:vn', lifecycleStatus: 'published' })
    seedPublishedClaim(store.db, 'claim:gt1', '贵州轮胎入选 2025 年灯塔工厂。')
    saveBoundaryCard({
      db: store.db,
      workspaceId: WS,
      concept: '灯塔工厂实践',
      shouldUnderstandAs: '制造数字化基础证明',
      mustNotUnderstandAs: '四主线端到端流程已全部贯通',
      requiredSignoffRole: '流程架构师',
    })
    recordConflict({
      db: store.db,
      workspaceId: WS,
      topic: '源架构 L3 数量口径',
      sideASummary: 'PDF 总览宣称 616 条',
      sideBSummary: '正文可定位明细 614 条',
      requiredArtifacts: ['客户可编辑母版'],
      ownerRole: 'PMO',
    })

    const handbook = composeDeliverableFromTemplate({ db: store.db, workspaceId: WS, templateId: 'knowledge_handbook', title: '知识手册' })
    assert.match(handbook.markdown, /claim:gt1/)
    assert.match(handbook.markdown, /灯塔工厂实践/)

    const diag = composeDeliverableFromTemplate({ db: store.db, workspaceId: WS, templateId: 'diagnostic_analysis', title: '诊断报告' })
    assert.match(diag.markdown, /```mermaid/)
    assert.match(diag.markdown, /源架构 L3 数量口径/)

    const drlPack = composeDeliverableFromTemplate({ db: store.db, workspaceId: WS, templateId: 'interview_drl_pack', title: '访谈包' })
    assert.match(drlPack.markdown, /客户可编辑母版/)
  } finally {
    store.close()
  }
})

test('W10-4 HTML 研报渲染器：生成目录、结论条、修订警示卡并转义 XSS', () => {
  const html = renderDeliverableHtml({
    title: '松鹤免疫 <script>alert(1)</script> 简报',
    subtitle: '跨境治理与内控',
    meta: '2026-12-04',
    audience: 'client_ready',
    preflight: { ok: true, blockingIssues: [] },
    staleRefs: [{ claimId: 'claim:c1', reason: 'rule_superseded' }],
    markdown: '# 标题\n\n## 01 总起\n\n> 结论：所有判断需由属地律师复核。\n\n| 项 | 值 |\n|---|---|\n| 比例 | **50%以上** |\n',
  })
  assert.match(html, /<!DOCTYPE html>/)
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(html, /class="toc"/)
  assert.match(html, /class="takeaway"/)
  assert.match(html, /class="revision-alert"/)
  assert.match(html, /claim:c1/)
  assert.match(html, /对外放行版/)
})

test('W10-5 研究效能与成本可观测：未知保持 null 不按 0 计，已采集准确汇总', () => {
  const store = setupStore()
  try {
    // 1. 尚无任何遥测记录时，token 与耗时均为 null
    let summary = summarizeWorkspaceTelemetry({ db: store.db, workspaceId: WS })
    assert.equal(summary.tokens.input, null)
    assert.equal(summary.operations.wallClockMs, null)
    assert.equal(summary.quality.publishRate, null)

    // 2. 创建研究请求并仅记录部分指标（cacheReadTokens / humanReviewSeconds 留空）
    const acq = acquireResearchRequest(store.db, {
      workspaceId: WS,
      sessionId: 'sess:1',
      requestKey: 'req:w10-1',
      contentHash: 'sha256:' + 'a'.repeat(64),
      baseReleaseId: 'release:genesis',
      now: T0,
    })
    assert.equal(acq.acquired, true)
    store.db.exec('BEGIN IMMEDIATE')
    completeResearchRequest(store.db, {
      workspaceId: WS,
      sessionId: 'sess:1',
      requestKey: 'req:w10-1',
      attempt: 1,
      receipt: { ok: true },
      persistedCount: 2,
      now: T0,
    })
    store.db.exec('COMMIT')

    recordResearchTelemetry(store.db, {
      workspaceId: WS,
      sessionId: 'sess:1',
      requestKey: 'req:w10-1',
      provider: 'anthropic',
      model: 'claude-4',
      inputTokens: 12000,
      outputTokens: 3500,
      searchCalls: 4,
      fetchCalls: 6,
      criticBlockedCount: 1,
      wallClockMs: 18500,
    })

    seedPublishedClaim(store.db, 'claim:t1', '主张 1')
    seedPublishedClaim(store.db, 'claim:t2', '主张 2')
    saveDeliverable({
      db: store.db,
      workspaceId: WS,
      title: '复用测试简报',
      markdown: '# 简报\n正文',
      claimIds: ['claim:t1'],
    })

    summary = summarizeWorkspaceTelemetry({ db: store.db, workspaceId: WS })
    assert.equal(summary.requests.completed, 1)
    assert.equal(summary.tokens.input, 12000)
    assert.equal(summary.tokens.output, 3500)
    assert.equal(summary.tokens.cacheRead, null)
    assert.equal(summary.operations.searchCalls, 4)
    assert.equal(summary.operations.criticBlockedCount, 1)
    assert.equal(summary.operations.humanReviewSeconds, null)
    assert.equal(summary.quality.publishRate, 1)
    assert.equal(summary.quality.deliverableReuseRate, 0.5)
  } finally {
    store.close()
  }
})
