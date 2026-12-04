import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { bootstrapGenesis, migrate, openStore, LATEST_VERSION } from '../../../../src/core/store.mjs'
import { evaluateEvidenceDiscipline } from '../../../../src/core/gates.mjs'
import { executeInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import {
  getDeliverable,
  listDeliverables,
  runDeliverablePreflight,
  saveDeliverable,
} from '../../../../src/core/deliverables.mjs'

const WS = 'workspace:w8'
const T0 = '2026-12-04T00:00:00.000Z'

function setupStore() {
  const store = openStore(':memory:')
  bootstrapGenesis(store.db, {
    workspaceId: WS,
    taskId: 'task:w8',
    runId: 'run:w8',
    now: T0,
    spec: { budget_json: '{}' },
  })
  return store
}

function seedClaimWithSource(db, {
  claimId,
  lifecycleStatus = 'published',
  revision = 1,
  evidenceTier = 'public_disclosure',
  effectiveStatus = 'unknown',
  readingDepth = 'excerpt',
  sourceLineageId = null,
}) {
  const scopeId = `scope:${claimId}`
  const sourceId = `src:${claimId}`
  const snapId = `snap:${claimId}`
  const evId = `ev:${claimId}`
  const bindId = `bind:${claimId}`
  const runId = 'run:w8'
  const h0 = 'sha256:' + '0'.repeat(64)
  const h1 = 'sha256:' + '1'.repeat(64)

  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at)
    VALUES(?,?,?,?,?,?,?)`).run(scopeId, WS, '{}', '{}', '{}', h0, T0)

  db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,evidence_tier,effective_status,source_lineage_id,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(sourceId, WS, `sf:${claimId}`, 'public', 'primary', JSON.stringify({ access_level: 'public', retention: 'short_excerpt', use_scope: 'cite_only' }), evidenceTier, effectiveStatus, sourceLineageId, T0)

  db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json,text_available)
    VALUES(?,?,?,?,?,?,?,?,?,?,1)`)
    .run(snapId, WS, sourceId, T0, h1, 'text/plain', 'test', '1.0', `inline:${snapId}`, '{}')

  db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,normalized_text,extraction_method,research_run_id,reading_depth,status,admitted_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(evId, WS, snapId, 'text', '{}', h1, '原文引文', '原文引文', 'text_extraction', runId, readingDepth, 'admitted', T0, T0)

  const pubRel = lifecycleStatus === 'published' ? 'release:genesis' : null
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity,published_in_release_id)
    VALUES(?,?,?,'descriptive','positive','actual',?,'direct_extraction',?,?,?,'K2',?)`)
    .run(claimId, WS, revision, scopeId, T0, T0, lifecycleStatus, pubRel)

  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at)
    VALUES(?,?,?,'descriptive',?,'positive','actual',?,'{}','{}',?,'1.0.0','1.3.0',?)`)
    .run(claimId, revision, WS, JSON.stringify({ text: '已发布结论', slots: {} }), scopeId, h1, T0)

  db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,assessed_by_run_id,recorded_at)
    VALUES(?,1,?,?,?,?,'supports','direct','exact',?,?,?)`)
    .run(bindId, WS, claimId, revision, evId, T0, runId, T0)

  return { sourceId, evId }
}

test('W8-1 v12 → v13 迁移升级：默认列值与 CHECK 约束生效', () => {
  const db = new DatabaseSync(':memory:')
  migrate(db, 12)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 12)
  migrate(db, 13)
  assert.ok(LATEST_VERSION >= 13)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 13)
  const fk = db.prepare('PRAGMA foreign_key_check').all()
  assert.equal(fk.length, 0)
  db.prepare(`INSERT INTO workspaces(workspace_id,name,schema_version,ontology_version,predicate_registry_version,policy_version,settings_json,created_at) VALUES('w','W','1.0.0','1','1.1.0','p','{}','2026-12-04T00:00:00Z')`).run()
  assert.throws(
    () => db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,evidence_tier,created_at) VALUES('s','w','sf','public','primary','{}','invalid_tier','2026-12-04T00:00:00Z')`).run(),
    /CHECK/,
  )
  db.close()
})

test('W8-2 evaluateEvidenceDiscipline：同源去重、废止规则拦截、仅索引入口拦截', () => {
  const dup = evaluateEvidenceDiscipline([
    { source_id: 's1', evidence_id: 'e1', source_lineage_id: 'lin:interview-1', evidence_tier: 'client_fact', reading_depth: 'full_text' },
    { source_id: 's2', evidence_id: 'e2', source_lineage_id: 'lin:interview-1', evidence_tier: 'client_fact', reading_depth: 'excerpt' },
  ])
  assert.equal(dup.ok, true)
  assert.equal(dup.independentSourceCount, 1)
  assert.deepEqual(dup.duplicateLineageIds, ['lin:interview-1'])
  assert.ok(dup.reasonCodes.includes('source_dependency'))

  const sup = evaluateEvidenceDiscipline([
    { source_id: 's3', evidence_id: 'e3', evidence_tier: 'official_rule', effective_status: 'superseded', reading_depth: 'full_text' },
  ])
  assert.equal(sup.ok, false)
  assert.ok(sup.reasonCodes.includes('stale_normative'))

  const idxOnly = evaluateEvidenceDiscipline([
    { source_id: 's4', evidence_id: 'e4', evidence_tier: 'official_rule', effective_status: 'in_force', reading_depth: 'index_only' },
  ])
  assert.equal(idxOnly.ok, false)
  assert.ok(idxOnly.reasonCodes.includes('source_missing'))
})

test('W8-3 interactive-research 透传证据纪律元数据落盘', () => {
  const store = setupStore()
  try {
    const res = executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        confirmed: true,
        question: '核查人遗细则第59条权益比例',
        findings: [{
          statement: '卫健委第16号令第59条权益条件为50%以上。',
          quote: '境外组织、个人设立或者实际控制……百分之五十以上',
          sourceUrl: 'https://www.nhc.gov.cn/example.pdf',
          sourceTitle: '卫健委第16号令',
          evidenceTier: 'official_rule',
          readingDepth: 'full_text',
          effectiveStatus: 'in_force',
          effectiveDate: '2026-11-05',
          sourceLineageId: 'lin:nhc-16',
        }],
      },
    })
    assert.equal(res.persistedCount, 1)
    const src = store.db.prepare('SELECT evidence_tier, effective_status, effective_date, source_lineage_id FROM sources WHERE workspace_id=?').get(WS)
    assert.equal(src.evidence_tier, 'official_rule')
    assert.equal(src.effective_status, 'in_force')
    assert.equal(src.effective_date, '2026-11-05')
    assert.equal(src.source_lineage_id, 'lin:nhc-16')
    const ev = store.db.prepare('SELECT reading_depth FROM evidence WHERE workspace_id=?').get(WS)
    assert.equal(ev.reading_depth, 'full_text')
  } finally {
    store.close()
  }
})

test('W8-4 交付物纠错反向传播：claim 修订/驳回或规则废止自动标红 needsUpdate', () => {
  const store = setupStore()
  try {
    const { sourceId } = seedClaimWithSource(store.db, {
      claimId: 'claim:pub1',
      lifecycleStatus: 'published',
      revision: 1,
      evidenceTier: 'official_rule',
      effectiveStatus: 'in_force',
      readingDepth: 'full_text',
    })
    const saved = saveDeliverable({
      db: store.db,
      workspaceId: WS,
      title: '松鹤合规简报',
      markdown: '# 合规简报\n\n本结论需由属地律师复核确认。',
      audience: 'client_ready',
      claimIds: ['claim:pub1'],
    })
    assert.equal(saved.audience, 'client_ready')
    assert.equal(saved.preflight.ok, true)

    // 初始无过期引用
    let detail = getDeliverable({ db: store.db, workspaceId: WS, deliverableId: saved.deliverableId })
    assert.equal(detail.needsUpdate, false)
    assert.equal(detail.staleRefs.length, 0)

    // 场景 A：外部规则被标记为 superseded
    store.db.prepare(`UPDATE sources SET effective_status='superseded' WHERE source_id=?`).run(sourceId)
    detail = getDeliverable({ db: store.db, workspaceId: WS, deliverableId: saved.deliverableId })
    assert.equal(detail.needsUpdate, true)
    assert.equal(detail.staleRefs[0].reason, 'rule_superseded')

    // 场景 B：恢复规则，但主张被修订为 revision 2
    store.db.prepare(`UPDATE sources SET effective_status='in_force' WHERE source_id=?`).run(sourceId)
    store.db.prepare(`UPDATE claims SET revision=2 WHERE claim_id='claim:pub1'`).run()
    const list = listDeliverables({ db: store.db, workspaceId: WS })
    assert.equal(list[0].needsUpdate, true)
    assert.equal(list[0].staleRefCount, 1)

    // 场景 C：主张被驳回（通过 publish_guard 模拟发布事务状态变更）
    store.db.exec('BEGIN IMMEDIATE')
    store.db.prepare(`INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,'release:genesis','patch:w8',?)`).run(T0)
    store.db.prepare(`UPDATE claims SET lifecycle_status='rejected' WHERE claim_id='claim:pub1'`).run()
    store.db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()
    store.db.exec('COMMIT')
    detail = getDeliverable({ db: store.db, workspaceId: WS, deliverableId: saved.deliverableId })
    assert.equal(detail.staleRefs[0].reason, 'claim_revoked')
  } finally {
    store.close()
  }
})

test('W8-5 对外放行预检：拦截未审主张、内部泄漏与无边界绝对承诺', () => {
  const store = setupStore()
  try {
    seedClaimWithSource(store.db, { claimId: 'claim:pending', lifecycleStatus: 'pending_review' })
    seedClaimWithSource(store.db, { claimId: 'claim:pub2', lifecycleStatus: 'published', readingDepth: 'full_text' })

    // 1. internal_draft 不阻断但记录 warnings
    const draft = saveDeliverable({
      db: store.db,
      workspaceId: WS,
      title: '内部底稿',
      markdown: '# 内部\n来自 workspace:default，确定不用备案。',
      audience: 'internal_draft',
      claimIds: ['claim:pending'],
    })
    assert.equal(draft.preflight.ok, true)
    assert.ok(draft.preflight.warnings.length >= 3)

    // 2. client_ready 拦截全部 3 类问题
    assert.throws(
      () => saveDeliverable({
        db: store.db,
        workspaceId: WS,
        title: '客户版',
        markdown: '# 客户版\nworkspace:default 显示确定不用备案。',
        audience: 'client_ready',
        claimIds: ['claim:pending'],
      }),
      err => err.code === 'DELIVERABLE_PREFLIGHT_BLOCKED' &&
        err.preflight.blockingIssues.some(i => i.code === 'unverified_claims') &&
        err.preflight.blockingIssues.some(i => i.code === 'internal_leak') &&
        err.preflight.blockingIssues.some(i => i.code === 'unqualified_external_promise'),
    )

    // 3. 加注专业复核边界、清理内部标识、仅引用已发布主张 → 放行
    const pre = runDeliverablePreflight({
      db: store.db,
      workspaceId: WS,
      markdown: '# 客户版\n初步判断需律师复核确认，不构成法律意见。',
      claimIds: ['claim:pub2'],
      audience: 'client_ready',
    })
    assert.equal(pre.ok, true)
  } finally {
    store.close()
  }
})
