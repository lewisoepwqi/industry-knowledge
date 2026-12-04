import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { bootstrapGenesis, LATEST_VERSION, migrate, openStore } from '../../../../src/core/store.mjs'
import { buildResearchPlan } from '../../../../src/core/research-planner.mjs'
import { runCriticReview } from '../../../../src/core/critic-review.mjs'
import {
  exportDrl,
  listBoundaryCards,
  listConflicts,
  recordConflict,
  resolveConflict,
  saveBoundaryCard,
} from '../../../../src/core/methodology.mjs'
import { executeInteractiveResearch, previewInteractiveResearch } from '../../../../src/core/interactive-research.mjs'
import { createArtifactStore } from '../../../../src/core/artifact-store.mjs'
import { createImporter } from '../../../../src/providers/importer.mjs'
import { createRoleGuard } from '../../../../src/plugin/role-guard.mjs'

const WS = 'workspace:w9'
const T0 = '2026-12-04T00:00:00.000Z'

function setupStore() {
  const store = openStore(':memory:')
  bootstrapGenesis(store.db, {
    workspaceId: WS,
    taskId: 'task:w9',
    runId: 'run:w9',
    now: T0,
    spec: { budget_json: '{}' },
  })
  return store
}

test('W9-1 v13 → v14 迁移创建 boundary_cards 与 conflict_ledger 表并校验约束', () => {
  const db = new DatabaseSync(':memory:')
  migrate(db, 13)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 13)
  migrate(db, 14)
  assert.ok(LATEST_VERSION >= 14)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 14)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  db.close()
})

test('W9-2 多视角研究规划器：自动识别生物医药/制造业 playbook 并融入 preview', () => {
  const bio = buildResearchPlan({ question: '松鹤免疫 CAR-T 赴港 18A 上市与人遗合规边界' })
  assert.equal(bio.playbook, 'biotech_pre_ipo')
  assert.equal(bio.perspectives.length, 4)
  assert.ok(bio.suggestedBoundaryChecks.length >= 3)

  const mfg = buildResearchPlan({ question: '贵州轮胎 L1-L4 流程体系与 IPD/LTC 治理' })
  assert.equal(mfg.playbook, 'manufacturing_process_governance')
  assert.equal(mfg.perspectives.length, 4)

  const store = setupStore()
  try {
    const preview = previewInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: { mode: 'preview', question: '松鹤免疫 18A 营运资金要求' },
    })
    assert.equal(preview.playbook, 'biotech_pre_ipo')
    assert.equal(preview.perspectives.length, 4)
  } finally {
    store.close()
  }
})

test('W9-3 对抗式 Critic 复核：拦截概念误用、废止规则、过度外推并检出数值冲突', () => {
  const store = setupStore()
  try {
    executeInteractiveResearch({
      db: store.db,
      workspaceId: WS,
      input: {
        mode: 'execute',
        confirmed: true,
        question: '核查拟上市主体',
        findings: [{
          statement: '材料记录拟上市主体为 BVI 公司',
          quote: '拟以 BVI 作为后续申报主体',
          sourceUrl: 'https://example.com/m01',
          subject: '松鹤免疫',
          predicate: 'listing_entity',
          value: 'BVI',
          period: '2026',
        }],
      },
    })

    const review = runCriticReview({
      db: store.db,
      workspaceId: WS,
      findings: [
        {
          statement: '客户有7个孤儿药资格，因此已获批上市可以商业销售。',
          evidenceTier: 'public_disclosure',
          readingDepth: 'excerpt',
        },
        {
          statement: '材料记录拟上市主体为香港公司',
          subject: '松鹤免疫',
          predicate: 'listing_entity',
          value: 'HK',
          period: '2026',
          sourceLineageId: 'lin:m03',
        },
        {
          statement: '所有企业必然符合 Part 11，且 UAT 等同于 CSV 验证。',
          evidenceTier: 'official_rule',
          effectiveStatus: 'superseded',
          sourceLineageId: 'lin:m03',
        },
      ],
    })

    assert.equal(review.ok, false)
    assert.equal(review.verdict, 'blocked')
    assert.ok(review.criticNotes.some(n => n.code === 'misuse_orphan_approval'))
    assert.ok(review.criticNotes.some(n => n.code === 'misuse_uat_csv'))
    assert.ok(review.criticNotes.some(n => n.code === 'stale_normative'))
    assert.ok(review.criticNotes.some(n => n.code === 'overgeneralization'))
    assert.ok(review.criticNotes.some(n => n.code === 'source_dependency'))
    assert.equal(review.detectedConflicts.length, 1)
  } finally {
    store.close()
  }
})

test('W9-4 边界/反误区知识卡、冲突台账与 DRL 一键导出', () => {
  const store = setupStore()
  try {
    const card = saveBoundaryCard({
      db: store.db,
      workspaceId: WS,
      concept: '孤儿药资格认定（ODD）',
      shouldUnderstandAs: '针对罕见病开发的资格及激励路径，与上市审批独立',
      mustNotUnderstandAs: '已获准销售、已证明疗效或一定取得市场独占',
      applicableCondition: 'FDA 语境',
      requiredSignoffRole: '药政/临床负责人',
    })
    assert.ok(card.cardId.startsWith('bcard:'))
    assert.equal(listBoundaryCards({ db: store.db, workspaceId: WS }).length, 1)

    const conf = recordConflict({
      db: store.db,
      workspaceId: WS,
      topic: '拟上市主体口径冲突',
      entityName: '松鹤免疫',
      dimension: 'listing_entity',
      sideASummary: 'M01 电话纪要称 BVI 为申报主体',
      sideBSummary: 'M03 工作清单第5项称香港公司为拟上市主体',
      requiredArtifacts: ['最新股权结构图', '境外重组法律意见书'],
      ownerRole: '客户高管 / 境外律师',
    })
    assert.equal(listConflicts({ db: store.db, workspaceId: WS, status: 'open' }).length, 1)

    const drl = exportDrl({ db: store.db, workspaceId: WS, format: 'markdown' })
    assert.equal(drl.conflictCount, 1)
    assert.match(drl.markdown, /拟上市主体口径冲突/)
    assert.match(drl.markdown, /最新股权结构图/)

    resolveConflict({
      db: store.db,
      workspaceId: WS,
      conflictId: conf.conflictId,
      status: 'resolved',
      resolutionNote: '律师已书面确认以香港主体作为发行人候选',
    })
    assert.equal(listConflicts({ db: store.db, workspaceId: WS, status: 'open' }).length, 0)
  } finally {
    store.close()
  }
})

test('W9-5 客户内部材料安全导入（不可变 SRC 编码 + client_fact）与 Critic 角色只读隔离', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-w9-client-'))
  const store = setupStore()
  try {
    writeFileSync(join(dir, 'm04-list.md'), '# 制度清单\nQ01 公司章程：空\nQ34 GMP：Y\n')
    const artifactStore = createArtifactStore({ workspaceDir: dir, db: store.db, workspaceId: WS, runId: 'run:w9' })
    const importer = createImporter({
      db: store.db,
      workspaceId: WS,
      workspaceDir: dir,
      runId: 'run:w9',
      artifactStore,
    })
    const res = importer.importFile({
      relativePath: 'm04-list.md',
      sourceId: 'src:client.SRC-M04',
      sourceFamilyId: 'sf:client.SRC-M04',
      origin: 'project_internal',
      sourceCode: 'SRC-M04',
      rights: {
        access_level: 'internal',
        usage_scope: 'internal_analysis_only',
        use_scope: 'local_copy',
        retention: 'full_text',
      },
    })
    const row = store.db.prepare('SELECT origin, evidence_tier, independence_note FROM sources WHERE source_id=?').get(res.sourceId)
    assert.equal(row.origin, 'project_internal')
    assert.equal(row.evidence_tier, 'client_fact')
    assert.equal(row.independence_note, 'immutable_source_code:SRC-M04')

    const criticGuard = createRoleGuard({ mode: 'critic' })
    assert.equal(criticGuard.guardFn({ name: 'knowledge_search' }), undefined)
    assert.equal(criticGuard.guardFn({ name: 'knowledge_get' }), undefined)
    assert.ok(criticGuard.guardFn({ name: 'web_search' }))
    assert.ok(criticGuard.guardFn({ name: 'bash' }))
    assert.ok(criticGuard.guardFn({ name: 'deliverable_save' }))
    assert.ok(criticGuard.guardFn({ name: 'subagent' }))
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
