// src/core/methodology.mjs — W9 边界/反误区知识卡、冲突台账与资料请求清单（DRL）导出
import { randomUUID } from 'node:crypto'
import { buildResearchGapView } from './research-slot-projection.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })
const shortId = prefix => `${prefix}:${randomUUID().replace(/-/g, '').slice(0, 12)}`
const safeJson = (raw, fallback) => {
  try { return JSON.parse(raw ?? '') ?? fallback } catch { return fallback }
}

const BOUNDARY_STATUSES = Object.freeze(['pending_review', 'published', 'rejected', 'deprecated'])
const CONFLICT_STATUSES = Object.freeze(['open', 'resolved', 'deferred'])

// ---------- 边界 / 反误区知识卡 ----------

export function saveBoundaryCard({
  db,
  workspaceId,
  cardId = null,
  concept,
  shouldUnderstandAs,
  mustNotUnderstandAs,
  applicableCondition = null,
  requiredSignoffRole = null,
  linkedClaimIds = [],
  lifecycleStatus = 'pending_review',
  releaseId = null,
  now = new Date().toISOString(),
}) {
  if (!String(concept ?? '').trim()) throw err('INVALID_ARGUMENT', 'concept 必填')
  if (!String(shouldUnderstandAs ?? '').trim()) throw err('INVALID_ARGUMENT', 'shouldUnderstandAs 必填')
  if (!String(mustNotUnderstandAs ?? '').trim()) throw err('INVALID_ARGUMENT', 'mustNotUnderstandAs 必填')
  if (!BOUNDARY_STATUSES.includes(lifecycleStatus)) throw err('INVALID_ARGUMENT', `未知 lifecycleStatus: ${lifecycleStatus}`)

  const id = cardId ?? shortId('bcard')
  const claimsJson = JSON.stringify([...new Set((linkedClaimIds ?? []).filter(Boolean))])
  const existing = db.prepare('SELECT card_id FROM boundary_cards WHERE workspace_id=? AND card_id=?').get(workspaceId, id)
  if (existing) {
    db.prepare(`
      UPDATE boundary_cards
         SET concept=?, should_understand_as=?, must_not_understand_as=?,
             applicable_condition=?, required_signoff_role=?, linked_claim_ids_json=?,
             lifecycle_status=?, release_id=?, updated_at=?
       WHERE workspace_id=? AND card_id=?
    `).run(
      String(concept).trim(), String(shouldUnderstandAs).trim(), String(mustNotUnderstandAs).trim(),
      applicableCondition, requiredSignoffRole, claimsJson,
      lifecycleStatus, releaseId, now, workspaceId, id,
    )
  } else {
    db.prepare(`
      INSERT INTO boundary_cards(
        card_id, workspace_id, concept, should_understand_as, must_not_understand_as,
        applicable_condition, required_signoff_role, linked_claim_ids_json,
        lifecycle_status, release_id, created_at, updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, workspaceId, String(concept).trim(), String(shouldUnderstandAs).trim(), String(mustNotUnderstandAs).trim(),
      applicableCondition, requiredSignoffRole, claimsJson,
      lifecycleStatus, releaseId, now, now,
    )
  }
  return { cardId: id, concept: String(concept).trim(), lifecycleStatus }
}

export function listBoundaryCards({ db, workspaceId, status = null } = {}) {
  const rows = status
    ? db.prepare('SELECT * FROM boundary_cards WHERE workspace_id=? AND lifecycle_status=? ORDER BY updated_at DESC').all(workspaceId, status)
    : db.prepare('SELECT * FROM boundary_cards WHERE workspace_id=? ORDER BY updated_at DESC').all(workspaceId)
  return rows.map(r => ({
    cardId: r.card_id,
    concept: r.concept,
    shouldUnderstandAs: r.should_understand_as,
    mustNotUnderstandAs: r.must_not_understand_as,
    applicableCondition: r.applicable_condition,
    requiredSignoffRole: r.required_signoff_role,
    linkedClaimIds: safeJson(r.linked_claim_ids_json, []),
    lifecycleStatus: r.lifecycle_status,
    releaseId: r.release_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }))
}

// ---------- 冲突台账 ----------

export function recordConflict({
  db,
  workspaceId,
  conflictId = null,
  topic,
  entityName = null,
  dimension = null,
  sideAClaimId = null,
  sideASummary,
  sideBClaimId = null,
  sideBSummary,
  requiredArtifacts = [],
  ownerRole = null,
  status = 'open',
  resolutionNote = null,
  now = new Date().toISOString(),
}) {
  if (!String(topic ?? '').trim()) throw err('INVALID_ARGUMENT', 'topic 必填')
  if (!String(sideASummary ?? '').trim() || !String(sideBSummary ?? '').trim()) {
    throw err('INVALID_ARGUMENT', 'sideASummary 与 sideBSummary 必填')
  }
  if (!CONFLICT_STATUSES.includes(status)) throw err('INVALID_ARGUMENT', `未知 conflict status: ${status}`)

  const id = conflictId ?? shortId('conf')
  const artifactsJson = JSON.stringify((requiredArtifacts ?? []).map(s => String(s).trim()).filter(Boolean))
  db.prepare(`
    INSERT INTO conflict_ledger(
      conflict_id, workspace_id, topic, entity_name, dimension,
      side_a_claim_id, side_a_summary, side_b_claim_id, side_b_summary,
      status, required_artifacts_json, owner_role, resolution_note, created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    id, workspaceId, String(topic).trim(), entityName, dimension,
    sideAClaimId, String(sideASummary).trim(), sideBClaimId, String(sideBSummary).trim(),
    status, artifactsJson, ownerRole, resolutionNote, now, now,
  )
  return { conflictId: id, topic: String(topic).trim(), status }
}

export function resolveConflict({
  db,
  workspaceId,
  conflictId,
  status = 'resolved',
  resolutionNote,
  now = new Date().toISOString(),
}) {
  if (!CONFLICT_STATUSES.includes(status)) throw err('INVALID_ARGUMENT', `未知 status: ${status}`)
  const res = db.prepare(`
    UPDATE conflict_ledger
       SET status=?, resolution_note=?, updated_at=?
     WHERE workspace_id=? AND conflict_id=?
  `).run(status, resolutionNote ?? null, now, workspaceId, conflictId)
  if (res.changes === 0) throw err('NOT_FOUND', `冲突记录不存在: ${conflictId}`)
  return { conflictId, status, resolutionNote: resolutionNote ?? null }
}

export function listConflicts({ db, workspaceId, status = null } = {}) {
  const rows = status
    ? db.prepare('SELECT * FROM conflict_ledger WHERE workspace_id=? AND status=? ORDER BY updated_at DESC').all(workspaceId, status)
    : db.prepare('SELECT * FROM conflict_ledger WHERE workspace_id=? ORDER BY updated_at DESC').all(workspaceId)
  return rows.map(r => ({
    conflictId: r.conflict_id,
    topic: r.topic,
    entityName: r.entity_name,
    dimension: r.dimension,
    sideAClaimId: r.side_a_claim_id,
    sideASummary: r.side_a_summary,
    sideBClaimId: r.side_b_claim_id,
    sideBSummary: r.side_b_summary,
    status: r.status,
    requiredArtifacts: safeJson(r.required_artifacts_json, []),
    ownerRole: r.owner_role,
    resolutionNote: r.resolution_note,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }))
}

// ---------- 资料请求清单（DRL）自动导出 ----------

export function exportDrl({ db, workspaceId, format = 'json' } = {}) {
  const openConflicts = listConflicts({ db, workspaceId, status: 'open' })
  let openGaps = []
  try {
    const gapView = buildResearchGapView({ db, workspaceId })
    openGaps = (gapView?.gaps ?? []).filter(g => g?.status !== 'covered')
  } catch {
    openGaps = []
  }

  const items = [
    ...openConflicts.map(c => ({
      kind: 'conflict',
      id: c.conflictId,
      topic: c.topic,
      entityName: c.entityName,
      summary: `口径A：${c.sideASummary} ｜ 口径B：${c.sideBSummary}`,
      requiredArtifacts: c.requiredArtifacts,
      ownerRole: c.ownerRole ?? '客户业务Owner / 专业复核人',
      suggestedInterviewQuestion: `请提供原始文件核实「${c.topic}」的准确口径，并确认口径A与口径B的适用边界。`,
    })),
    ...openGaps.map((g, idx) => ({
      kind: 'gap',
      id: g.slotId ?? `gap-${idx + 1}`,
      topic: g.domain || '公开资料缺口',
      entityName: null,
      summary: g.question ?? g.reason ?? '公开资料未披露',
      requiredArtifacts: ['对应原始合同/台账/内部制度或系统记录'],
      ownerRole: '客户对应职能负责人',
      suggestedInterviewQuestion: g.counterQuestion || g.question || '请补充相关事实证据。',
    })),
  ]

  if (format === 'markdown') {
    const lines = [
      '# 首轮资料请求与口径核验清单（DRL）',
      '',
      `> 共 ${items.length} 项（口径冲突 ${openConflicts.length} 项，资料缺口 ${openGaps.length} 项）`,
      '',
      '| 类型 | 编号 | 主题 | 冲突/缺口说明 | 所需原始资料 | 建议责任/复核角色 | 建议访谈问题 |',
      '|---|---|---|---|---|---|---|',
      ...items.map(it => `| ${it.kind === 'conflict' ? '口径冲突' : '资料缺口'} | ${it.id} | ${it.topic} | ${it.summary} | ${(it.requiredArtifacts || []).join('；') || '待定'} | ${it.ownerRole} | ${it.suggestedInterviewQuestion} |`),
    ]
    return { workspaceId, count: items.length, conflictCount: openConflicts.length, gapCount: openGaps.length, items, markdown: lines.join('\n') }
  }

  return { workspaceId, count: items.length, conflictCount: openConflicts.length, gapCount: openGaps.length, items }
}
