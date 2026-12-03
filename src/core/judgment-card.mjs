// src/core/judgment-card.mjs — P2-2 混合式判断卡核心构建与防幻觉校验
//
// 依据：docs/planning/p0-2-judgment-card-contract.md
// 职责：
//   1. 声明 render_judgment_card 工具输入 Schema；
//   2. 确定性映射 IR 状态 (lifecycle_status, maturity, derivation.method) → 展示状态；
//   3. 校验所有引用 claimId 真实存在且未废弃（fail-closed）；
//   4. 强制执行状态上限钳制（防越权升级），并从 SQLite 权威补全证据计数与陈述文本。

import { claimEvidence } from './evidence-access.mjs'
import { createReleaseView } from './release-view.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

export const JUDGMENT_STATUSES = Object.freeze([
  'verified',
  'pending_review',
  'disputed',
  'inference_only',
  'gap',
  'stale',
])

export const JUDGMENT_CARD_INPUT_SCHEMA = {
  type: 'object',
  required: ['question', 'conclusion', 'status', 'scope'],
  additionalProperties: false,
  properties: {
    question: {
      type: 'string',
      minLength: 1,
      maxLength: 500,
      description: '用户当前提问或追问的核心问题',
    },
    conclusion: {
      type: 'string',
      minLength: 1,
      maxLength: 1000,
      description: '一句话判断；status=gap 时诚实说明缺口，不得编造结论',
    },
    status: {
      type: 'string',
      enum: JUDGMENT_STATUSES,
    },
    scope: {
      type: 'object',
      required: ['summary'],
      additionalProperties: false,
      properties: {
        summary: { type: 'string', minLength: 1 },
        entities: { type: 'array', items: { type: 'string' } },
        timeRange: { type: 'string' },
        sampleSize: { oneOf: [{ type: 'integer', minimum: 0 }, { type: 'null' }] },
        notApplicableNote: { type: 'string' },
      },
    },
    supportingClaims: {
      type: 'array',
      default: [],
      items: {
        type: 'object',
        required: ['claimId'],
        additionalProperties: false,
        properties: {
          claimId: { type: 'string' },
          role: { type: 'string', enum: ['primary', 'context'] },
        },
      },
    },
    inferencePremises: {
      type: 'array',
      default: [],
      items: { type: 'string' },
      description: '推理所依赖的前提 claimId 列表',
    },
    limitations: {
      type: 'array',
      default: [],
      items: { type: 'string' },
    },
    gaps: {
      type: 'array',
      default: [],
      items: {
        type: 'object',
        required: ['description'],
        additionalProperties: false,
        properties: {
          description: { type: 'string' },
          suggestedPrompt: { type: 'string' },
        },
      },
    },
    nextAction: {
      type: 'string',
      enum: ['verify_source', 'fill_gap', 'reuse', 'none'],
      default: 'verify_source',
    },
  },
}

/**
 * 确定性映射 IR 状态 → PoC 展示状态。
 */
export function mapIrToJudgmentStatus({ lifecycleStatus, maturity, derivationMethod }) {
  if (lifecycleStatus === 'disputed' || lifecycleStatus === 'conflicted') return 'disputed'
  if (lifecycleStatus === 'pending_review') return 'pending_review'
  if (derivationMethod === 'inference') return 'inference_only'
  if (lifecycleStatus === 'published' && ['K2', 'K3', 'K4'].includes(maturity)) return 'verified'
  return 'pending_review'
}

function safeJson(raw, fallback = {}) {
  try {
    return JSON.parse(raw ?? '') ?? fallback
  } catch {
    return fallback
  }
}

function resolveReleaseId(db, workspaceId, releaseId) {
  if (releaseId) return releaseId
  const row = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
  if (!row) throw err('NO_CURRENT_RELEASE', `workspace ${workspaceId} 无 current_release`)
  return row.release_id
}

export function buildJudgmentCard({ db, workspaceId, releaseId = null, input }) {
  if (!input || typeof input !== 'object') throw err('INVALID_ARGUMENT', 'input 必填')
  const {
    question,
    conclusion,
    status: requestedStatus,
    scope,
    supportingClaims = [],
    inferencePremises = [],
    limitations = [],
    gaps = [],
    nextAction = 'verify_source',
  } = input

  if (!question || !conclusion || !scope?.summary) {
    throw err('INVALID_ARGUMENT', 'question、conclusion、scope.summary 必填')
  }
  if (!JUDGMENT_STATUSES.includes(requestedStatus)) {
    throw err('INVALID_ARGUMENT', `未知判断卡状态: ${requestedStatus}`)
  }

  const activeReleaseId = resolveReleaseId(db, workspaceId, releaseId)
  const state = createReleaseView({ db, workspaceId }).stateAt(activeReleaseId)

  const claimMetaStmt = db.prepare('SELECT revision, maturity, derivation_method, lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?')
  const revStmt = db.prepare('SELECT expression_json, derivation_json FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=?')

  function resolveClaim(claimId) {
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
    const expr = safeJson(rev?.expression_json, {})
    const der = safeJson(rev?.derivation_json, {})
    const maturity = dbMeta?.maturity ?? 'K0'
    const derivationMethod = der?.method ?? dbMeta?.derivation_method ?? 'direct_extraction'
    const ev = claimEvidence(db, workspaceId, claimId, revision, 'query', sinceRelease)
    const statement = expr?.statements?.[0] ?? expr?.text ?? expr?.free_text ?? ''

    return {
      claimId,
      releaseId: sinceRelease,
      lifecycleStatus,
      maturity,
      derivationMethod,
      mappedStatus: mapIrToJudgmentStatus({ lifecycleStatus, maturity, derivationMethod }),
      statement,
      evidenceCount: ev.rows.length,
      verifiedQuotes: ev.rows.filter(r => r.status === 'admitted').length,
    }
  }

  const seenIds = new Set()
  const resolvedSupport = []
  for (const item of supportingClaims) {
    const cid = item?.claimId
    if (!cid || seenIds.has(cid)) continue
    seenIds.add(cid)
    resolvedSupport.push(resolveClaim(cid))
  }

  const resolvedPremises = []
  for (const pid of inferencePremises) {
    if (!pid) continue
    const resolved = resolveClaim(pid)
    resolvedPremises.push(resolved)
    if (!seenIds.has(pid)) {
      seenIds.add(pid)
    }
  }

  if (resolvedSupport.length === 0 && resolvedPremises.length === 0) {
    if (requestedStatus !== 'gap') {
      throw err('MISSING_EVIDENCE_FOR_STATUS', '无任何支撑 Claim 或推理前提时，status 必须为 gap')
    }
  }

  let finalStatus = requestedStatus
  let statusDowngradedFrom = null

  if (resolvedSupport.length === 0 && resolvedPremises.length > 0) {
    if (requestedStatus !== 'inference_only') {
      statusDowngradedFrom = requestedStatus
      finalStatus = 'inference_only'
    }
  } else if (resolvedSupport.length > 0 && requestedStatus === 'verified') {
    if (resolvedSupport.some(c => c.mappedStatus === 'disputed')) {
      statusDowngradedFrom = 'verified'
      finalStatus = 'disputed'
    } else if (resolvedSupport.some(c => c.mappedStatus === 'pending_review' || c.evidenceCount === 0)) {
      statusDowngradedFrom = 'verified'
      finalStatus = 'pending_review'
    } else if (resolvedSupport.every(c => c.mappedStatus === 'inference_only')) {
      statusDowngradedFrom = 'verified'
      finalStatus = 'inference_only'
    }
  }

  const allClaims = [...resolvedSupport]
  for (const p of resolvedPremises) {
    if (!allClaims.some(c => c.claimId === p.claimId)) allClaims.push(p)
  }

  const totalBindings = allClaims.reduce((sum, c) => sum + c.evidenceCount, 0)
  const verifiedQuotes = allClaims.reduce((sum, c) => sum + c.verifiedQuotes, 0)

  return {
    cardVersion: '1.0',
    question,
    conclusion,
    status: finalStatus,
    statusDowngradedFrom,
    scope: {
      summary: scope.summary,
      entities: Array.isArray(scope.entities) ? scope.entities : [],
      timeRange: scope.timeRange ?? '',
      sampleSize: scope.sampleSize ?? null,
      notApplicableNote: scope.notApplicableNote ?? '',
    },
    evidenceSummary: {
      totalBindings,
      verifiedQuotes,
    },
    claims: allClaims.map(({ claimId, releaseId: cReleaseId, lifecycleStatus, statement, evidenceCount }) => ({
      claimId,
      releaseId: cReleaseId,
      lifecycleStatus,
      statement,
      evidenceCount,
    })),
    limitations: Array.isArray(limitations) ? limitations : [],
    gaps: Array.isArray(gaps) ? gaps : [],
    nextAction: finalStatus === 'gap' ? 'fill_gap' : nextAction,
  }
}
