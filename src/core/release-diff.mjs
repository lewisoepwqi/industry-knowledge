// src/core/release-diff.mjs — Stage 2 S2-3 版本真 Diff 与 30 秒影响摘要
//
// 职责：
//   1. 对比两个 Release 视图（target vs base），真实计算 4 类变更：
//      disputed（争议） > retracted（撤回/废弃） > revised（修订） > added（新增）；
//   2. 按对结论的影响排序，并生成一句话“30 秒影响摘要”；
//   3. 供 GET /api/ik/diff 与 knowledge_diff 工具共用。

import { createReleaseView } from './release-view.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

export const KNOWLEDGE_DIFF_INPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    releaseId: { type: 'string', description: '目标版本 ID（默认当前发布版本）' },
    compareReleaseId: { type: 'string', description: '基线对比版本 ID（默认目标版本的父版本）' },
  },
}

function safeJson(raw, fallback = {}) {
  try { return JSON.parse(raw ?? '') ?? fallback } catch { return fallback }
}

function statementOf(db, workspaceId, claimId, revision) {
  const row = db.prepare('SELECT expression_json FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=?')
    .get(workspaceId, claimId, revision)
  const expr = safeJson(row?.expression_json, {})
  return expr?.statements?.[0] ?? expr?.text ?? expr?.free_text ?? ''
}

function resolveTargetAndBase(db, workspaceId, releaseId, compareReleaseId) {
  let targetReleaseId = releaseId
  if (!targetReleaseId) {
    const cur = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (!cur) throw err('NO_CURRENT_RELEASE', `workspace ${workspaceId} 无 current_release`)
    targetReleaseId = cur.release_id
  }

  let baseReleaseId = compareReleaseId
  if (!baseReleaseId) {
    const row = db.prepare('SELECT parent_release_id FROM releases WHERE workspace_id=? AND release_id=?').get(workspaceId, targetReleaseId)
    if (!row) throw err('RELEASE_NOT_FOUND', `release ${targetReleaseId} 不存在`)
    baseReleaseId = row.parent_release_id || 'release:genesis'
  }
  return { targetReleaseId, baseReleaseId }
}

export function computeReleaseDiff({ db, workspaceId, releaseId = null, compareReleaseId = null }) {
  const { targetReleaseId, baseReleaseId } = resolveTargetAndBase(db, workspaceId, releaseId, compareReleaseId)
  const view = createReleaseView({ db, workspaceId })
  const targetState = view.stateAt(targetReleaseId)
  const baseState = view.stateAt(baseReleaseId)

  const groups = { disputed: [], retracted: [], revised: [], added: [] }
  const allIds = new Set([...Object.keys(targetState.claims), ...Object.keys(baseState.claims)])

  for (const claimId of [...allIds].sort()) {
    const cur = targetState.claims[claimId] ?? null
    const prev = baseState.claims[claimId] ?? null

    if (cur && ['disputed', 'conflicted'].includes(cur.lifecycle_status)) {
      if (!prev || prev.lifecycle_status !== cur.lifecycle_status || prev.revision !== cur.revision) {
        groups.disputed.push({
          claimId,
          changeType: 'disputed',
          releaseId: targetReleaseId,
          revision: cur.revision,
          statement: statementOf(db, workspaceId, claimId, cur.revision),
        })
      }
      continue
    }

    if (prev && prev.lifecycle_status === 'published' && (!cur || ['deprecated', 'superseded'].includes(cur.lifecycle_status))) {
      groups.retracted.push({
        claimId,
        changeType: 'retracted',
        releaseId: baseReleaseId,
        revision: prev.revision,
        previousStatement: statementOf(db, workspaceId, claimId, prev.revision),
        statement: statementOf(db, workspaceId, claimId, prev.revision),
      })
      continue
    }

    if (cur && cur.lifecycle_status === 'published' && prev && prev.lifecycle_status === 'published') {
      if (cur.revision !== prev.revision) {
        groups.revised.push({
          claimId,
          changeType: 'revised',
          releaseId: targetReleaseId,
          revision: cur.revision,
          previousRevision: prev.revision,
          previousStatement: statementOf(db, workspaceId, claimId, prev.revision),
          currentStatement: statementOf(db, workspaceId, claimId, cur.revision),
          statement: statementOf(db, workspaceId, claimId, cur.revision),
        })
      }
      continue
    }

    if (cur && cur.lifecycle_status === 'published' && !prev) {
      groups.added.push({
        claimId,
        changeType: 'added',
        releaseId: targetReleaseId,
        revision: cur.revision,
        statement: statementOf(db, workspaceId, claimId, cur.revision),
      })
    }
  }

  // 按对结论的影响排序：争议 > 撤回 > 修订 > 新增
  const changes = [
    ...groups.disputed,
    ...groups.retracted,
    ...groups.revised,
    ...groups.added,
  ]

  const counts = {
    disputed: groups.disputed.length,
    retracted: groups.retracted.length,
    revised: groups.revised.length,
    added: groups.added.length,
    total: changes.length,
  }

  let impactSummary
  if (counts.total === 0) {
    impactSummary = `对比 ${baseReleaseId}，当前版本 ${targetReleaseId} 无影响结论的变化。`
  } else {
    const parts = []
    if (counts.disputed > 0) parts.push(`争议 ${counts.disputed} 条`)
    if (counts.retracted > 0) parts.push(`撤回 ${counts.retracted} 条`)
    if (counts.revised > 0) parts.push(`修订 ${counts.revised} 条`)
    if (counts.added > 0) parts.push(`新增 ${counts.added} 条`)
    const top = changes[0]
    const topHint = top.statement ? `；首要变化：「${top.statement.slice(0, 60)}」` : ''
    impactSummary = `对比 ${baseReleaseId}，共 ${counts.total} 项变化（${parts.join('、')}）${topHint}。`
  }

  const recentReleases = db.prepare(`SELECT release_id, parent_release_id, seq, published_at
    FROM releases WHERE workspace_id=? ORDER BY seq DESC LIMIT 5`).all(workspaceId).map(r => ({
    releaseId: r.release_id,
    parentReleaseId: r.parent_release_id,
    seq: r.seq,
    publishedAt: r.published_at,
  }))
  const targetPublishedAt = db.prepare('SELECT published_at FROM releases WHERE workspace_id=? AND release_id=?').get(workspaceId, targetReleaseId)?.published_at ?? null
  const basePublishedAt = db.prepare('SELECT published_at FROM releases WHERE workspace_id=? AND release_id=?').get(workspaceId, baseReleaseId)?.published_at ?? null
  const pendingClaimsCount = db.prepare(`SELECT count(*) AS n FROM claims WHERE workspace_id=? AND lifecycle_status='pending_review'`).get(workspaceId)?.n ?? 0

  return {
    targetReleaseId,
    baseReleaseId,
    targetPublishedAt,
    basePublishedAt,
    pendingClaimsCount,
    recentReleases,
    counts,
    impactSummary,
    groups,
    changes,
  }
}
