// src/core/comparison-matrix.mjs — Stage 2 S2-1 多企业横向对比矩阵与防幻觉校验
//
// 职责：
//   1. 声明 render_comparison_matrix 工具输入 Schema；
//   2. 逐格校验引用 claimId 的存在性与可见性（fail-closed）；
//   3. 强制执行防越权降级（引用 pending_review 或无证据时禁止标为 verified）；
//   4. 生成可直接复制的 GFM Markdown 对比表。

import { claimEvidence } from './evidence-access.mjs'
import { mapIrToJudgmentStatus } from './judgment-card.mjs'
import { createReleaseView } from './release-view.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

const CELL_STATUSES = ['verified', 'pending_review', 'disputed', 'inference_only', 'gap']

export const COMPARISON_MATRIX_INPUT_SCHEMA = {
  type: 'object',
  required: ['title', 'dimensions', 'rows'],
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 300 },
    summary: { type: 'string', maxLength: 1000 },
    dimensions: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: { type: 'string', minLength: 1 },
      description: 'Use 2-5 concise business dimensions. Do not add a redundant "证据状态 / Status" column because every cell already displays its own status badge and source links.',
    },
    rows: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      items: {
        type: 'object',
        required: ['entity', 'cells'],
        additionalProperties: false,
        properties: {
          entity: { type: 'string', minLength: 1 },
          cells: {
            type: 'array',
            items: {
              type: 'object',
              required: ['dimension', 'value', 'status'],
              additionalProperties: false,
              properties: {
                dimension: { type: 'string', minLength: 1 },
                value: { type: 'string', minLength: 1 },
                status: { type: 'string', enum: CELL_STATUSES },
                claimIds: { type: 'array', items: { type: 'string' }, default: [] },
              },
            },
          },
        },
      },
    },
  },
}

const STATUS_TAG = {
  verified: '[已核]',
  pending_review: '[待审]',
  disputed: '[争议]',
  inference_only: '[推理]',
  gap: '[缺口]',
}

function safeJson(raw, fallback = {}) {
  try { return JSON.parse(raw ?? '') ?? fallback } catch { return fallback }
}

function resolveReleaseId(db, workspaceId, releaseId) {
  if (releaseId) return releaseId
  const row = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
  if (!row) throw err('NO_CURRENT_RELEASE', `workspace ${workspaceId} 无 current_release`)
  return row.release_id
}

function escapeMd(text) {
  return String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

export function buildComparisonMatrix({ db, workspaceId, releaseId = null, input }) {
  if (!input?.title || !Array.isArray(input.dimensions) || !input.dimensions.length || !Array.isArray(input.rows) || !input.rows.length) {
    throw err('INVALID_ARGUMENT', 'title、dimensions、rows 必填')
  }

  const activeReleaseId = resolveReleaseId(db, workspaceId, releaseId)
  const state = createReleaseView({ db, workspaceId }).stateAt(activeReleaseId)
  const claimMetaStmt = db.prepare('SELECT revision, maturity, derivation_method, lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?')
  const revStmt = db.prepare('SELECT derivation_json FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=?')

  const claimCache = new Map()
  function resolveClaim(claimId) {
    if (claimCache.has(claimId)) return claimCache.get(claimId)
    const relEntry = Object.hasOwn(state.claims, claimId) ? state.claims[claimId] : null
    const dbMeta = claimMetaStmt.get(workspaceId, claimId)
    let revision, sinceRelease, lifecycleStatus
    if (relEntry) {
      revision = relEntry.revision
      sinceRelease = relEntry.since_release
      lifecycleStatus = relEntry.lifecycle_status
    } else if (dbMeta && dbMeta.lifecycle_status === 'pending_review') {
      revision = dbMeta.revision
      sinceRelease = null
      lifecycleStatus = 'pending_review'
    } else {
      throw err('UNKNOWN_CLAIM_REF', `引用的 claimId 不存在或未开放可见: ${claimId}`)
    }
    const rev = revStmt.get(workspaceId, claimId, revision)
    const der = safeJson(rev?.derivation_json, {})
    const maturity = dbMeta?.maturity ?? 'K0'
    const derivationMethod = der?.method ?? dbMeta?.derivation_method ?? 'direct_extraction'
    const ev = claimEvidence(db, workspaceId, claimId, revision, 'query', sinceRelease)
    const resolved = {
      claimId,
      releaseId: sinceRelease,
      lifecycleStatus,
      mappedStatus: mapIrToJudgmentStatus({ lifecycleStatus, maturity, derivationMethod }),
      evidenceCount: ev.rows.length,
    }
    claimCache.set(claimId, resolved)
    return resolved
  }

  const normalizedRows = input.rows.map(row => {
    const cells = (row.cells ?? []).map(cell => {
      if (!CELL_STATUSES.includes(cell.status)) {
        throw err('INVALID_ARGUMENT', `未知单元格状态: ${cell.status}`)
      }
      const claimIds = Array.isArray(cell.claimIds) ? [...new Set(cell.claimIds.filter(Boolean))] : []
      if (claimIds.length === 0 && cell.status !== 'gap' && cell.status !== 'inference_only') {
        throw err('MISSING_EVIDENCE_FOR_STATUS', `单元格 "${row.entity} / ${cell.dimension}" 无引用 claimId，状态不能为 ${cell.status}`)
      }
      const resolvedClaims = claimIds.map(resolveClaim)
      let finalStatus = cell.status
      let downgraded = false
      if (finalStatus === 'verified' && resolvedClaims.length > 0) {
        if (resolvedClaims.some(c => c.mappedStatus === 'disputed')) {
          finalStatus = 'disputed'
          downgraded = true
        } else if (resolvedClaims.some(c => c.mappedStatus === 'pending_review' || c.evidenceCount === 0)) {
          finalStatus = 'pending_review'
          downgraded = true
        } else if (resolvedClaims.every(c => c.mappedStatus === 'inference_only')) {
          finalStatus = 'inference_only'
          downgraded = true
        }
      }
      return {
        dimension: cell.dimension,
        value: cell.value,
        status: finalStatus,
        downgraded,
        claims: resolvedClaims.map(c => ({ claimId: c.claimId, releaseId: c.releaseId, lifecycleStatus: c.lifecycleStatus })),
      }
    })
    return { entity: row.entity, cells }
  })

  const header = ['企业 / 对象', ...input.dimensions]
  const mdLines = [
    `### ${input.title}`,
    ...(input.summary ? ['', input.summary] : []),
    '',
    `| ${header.map(escapeMd).join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...normalizedRows.map(row => {
      const byDim = new Map(row.cells.map(c => [c.dimension, c]))
      const cols = input.dimensions.map(dim => {
        const cell = byDim.get(dim)
        if (!cell) return '—'
        const tag = STATUS_TAG[cell.status] ?? ''
        return escapeMd(`${tag} ${cell.value}`.trim())
      })
      return `| ${escapeMd(row.entity)} | ${cols.join(' | ')} |`
    }),
  ]

  return {
    matrixVersion: '1.0',
    title: input.title,
    summary: input.summary ?? '',
    dimensions: input.dimensions,
    rows: normalizedRows,
    markdown: mdLines.join('\n'),
  }
}
