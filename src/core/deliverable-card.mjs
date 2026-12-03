// src/core/deliverable-card.mjs — Stage 2 S2-4 可交付简报卡片与来源标签校验
//
// 职责：
//   1. 声明 render_deliverable_card 工具输入 Schema；
//   2. 严格区分三类来源标签 [知识] / [推理] / [缺口]：
//      - [知识] 必须绑定至少 1 条真实 claimId；若命中 pending_review 显式标出 pendingReview=true；
//      - [推理] 必须绑定至少 1 条前提 premiseClaimIds（或 claimIds）；
//      - [缺口] 保留建议访谈问题 interviewQuestion；
//   3. 生成可直接粘贴进客户交付物的 Markdown 简报文本。

import { createReleaseView } from './release-view.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

export const DELIVERABLE_TAGS = Object.freeze(['[知识]', '[推理]', '[缺口]'])

export const DELIVERABLE_CARD_INPUT_SCHEMA = {
  type: 'object',
  required: ['title', 'items'],
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 300 },
    clientContext: { type: 'string', maxLength: 500 },
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        required: ['tag', 'text'],
        additionalProperties: false,
        properties: {
          tag: { type: 'string', enum: DELIVERABLE_TAGS },
          text: { type: 'string', minLength: 1, maxLength: 2000 },
          claimIds: { type: 'array', items: { type: 'string' }, default: [] },
          premiseClaimIds: { type: 'array', items: { type: 'string' }, default: [] },
          interviewQuestion: { type: 'string', maxLength: 500 },
        },
      },
    },
  },
}

function resolveReleaseId(db, workspaceId, releaseId) {
  if (releaseId) return releaseId
  const row = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
  if (!row) throw err('NO_CURRENT_RELEASE', `workspace ${workspaceId} 无 current_release`)
  return row.release_id
}

export function buildDeliverableCard({ db, workspaceId, releaseId = null, input }) {
  if (!input?.title || !Array.isArray(input.items) || input.items.length === 0) {
    throw err('INVALID_ARGUMENT', 'title 与 items 必填')
  }

  const activeReleaseId = resolveReleaseId(db, workspaceId, releaseId)
  const state = createReleaseView({ db, workspaceId }).stateAt(activeReleaseId)
  const claimStmt = db.prepare('SELECT revision, lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?')

  const claimCache = new Map()
  function resolveClaim(claimId) {
    if (claimCache.has(claimId)) return claimCache.get(claimId)
    const relEntry = Object.hasOwn(state.claims, claimId) ? state.claims[claimId] : null
    const dbMeta = claimStmt.get(workspaceId, claimId)
    let resolved
    if (relEntry) {
      resolved = {
        claimId,
        releaseId: relEntry.since_release,
        lifecycleStatus: relEntry.lifecycle_status,
      }
    } else if (dbMeta && dbMeta.lifecycle_status === 'pending_review') {
      resolved = {
        claimId,
        releaseId: null,
        lifecycleStatus: 'pending_review',
      }
    } else {
      throw err('UNKNOWN_CLAIM_REF', `引用的 claimId 不存在或未开放可见: ${claimId}`)
    }
    claimCache.set(claimId, resolved)
    return resolved
  }

  const counts = { knowledge: 0, inference: 0, gap: 0 }
  const normalizedItems = input.items.map((item, idx) => {
    if (!DELIVERABLE_TAGS.includes(item?.tag) || !item?.text?.trim()) {
      throw err('INVALID_ARGUMENT', `items[${idx}] 必须包含合法 tag 与非空 text`)
    }
    const rawClaimIds = [...new Set((item.claimIds ?? []).filter(Boolean))]
    const rawPremiseIds = [...new Set((item.premiseClaimIds ?? []).filter(Boolean))]

    if (item.tag === '[知识]') {
      if (rawClaimIds.length === 0) {
        throw err('MISSING_EVIDENCE_FOR_STATUS', `items[${idx}] 为 [知识] 标签，必须至少绑定 1 个 claimId`)
      }
      counts.knowledge += 1
    } else if (item.tag === '[推理]') {
      if (rawPremiseIds.length === 0 && rawClaimIds.length === 0) {
        throw err('MISSING_PREMISE_REFS', `items[${idx}] 为 [推理] 标签，必须至少绑定 1 个 premiseClaimIds`)
      }
      counts.inference += 1
    } else {
      counts.gap += 1
    }

    const refs = [...new Set([...rawClaimIds, ...rawPremiseIds])].map(resolveClaim)
    const pendingReview = refs.some(r => r.lifecycleStatus === 'pending_review')

    return {
      tag: item.tag,
      text: item.text.trim(),
      pendingReview,
      claims: refs,
      interviewQuestion: item.tag === '[缺口]' ? (item.interviewQuestion?.trim() || '') : '',
    }
  })

  const mdLines = [
    `## ${input.title}`,
    ...(input.clientContext ? [`> 适用情境：${input.clientContext}`] : []),
    '',
  ]
  for (const item of normalizedItems) {
    const pendingMark = item.pendingReview ? '（待人工确认）' : ''
    const refMark = item.claims.length ? ` [${item.claims.map(c => c.claimId).join(', ')}]` : ''
    mdLines.push(`- **${item.tag}**${pendingMark} ${item.text}${refMark}`)
    if (item.tag === '[缺口]' && item.interviewQuestion) {
      mdLines.push(`  - 建议访谈问题：${item.interviewQuestion}`)
    }
  }

  return {
    deliverableVersion: '1.0',
    title: input.title,
    clientContext: input.clientContext ?? '',
    counts,
    items: normalizedItems,
    markdown: mdLines.join('\n'),
  }
}
