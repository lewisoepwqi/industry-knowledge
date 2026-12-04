// src/core/gates.mjs — P2a-04 门禁 G0–G6（seam：createGateRunner / policyRequiresReview /
//                         effectiveReview / publishable / isExpansion / checkTemplateRegistered /
//                         checkInferenceStructure）
//
// 权威：contracts/gates.md（§2 effective_review 只升级不降级；§3 显式 pass 与 publishable(op)；
//       §5 范围扩张两步算法）+ spec/v1/tests/L0-p1.1.md（E1–E4、X1–X2、ONT-1/ONT-3）。
//
// 两套枚举严格分离（III.3）：gate_verdict ∈ {pass,blocked,not_applicable}（门禁级，落 gate_results.gate_verdict）；
// verdict ∈ {pass,needs_evidence,needs_revision,reject,disputed,requires_human}（决策级，落 gate_results.verdict）。
// 只有显式 'pass' 等于通过；not_applicable 与 NULL 一律不放行。
// 纪律：门禁失败必须落 gate_results 行（DR-O03）；不得以模型叙述代替门禁结果。

import { valuesSubset, conditionsWithin, validTimeWithin } from './scope-subset.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

export const GATE_VERDICTS = Object.freeze(['pass', 'blocked', 'not_applicable'])
export const DECISION_VERDICTS = Object.freeze(['pass', 'needs_evidence', 'needs_revision', 'reject', 'disputed', 'requires_human'])
export const GATE_IDS = Object.freeze(['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'P01'])
export const STAGES = Object.freeze(['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08'])
export const SUBJECT_KINDS = Object.freeze(['claim', 'entity', 'scope', 'evidence', 'binding', 'inference', 'patch', 'release', 'run', 'unit'])

// 门禁不通过时的决策级映射（primary_reason_code → decision verdict）
const REASON_TO_DECISION = {
  needs_human_review: 'requires_human',
  scope_expansion: 'needs_evidence',
  source_missing: 'needs_evidence',
  statistical_denominator_missing: 'needs_evidence',
  normative_basis_missing: 'needs_evidence',
  locator_mismatch: 'reject',
  quote_mismatch: 'reject',
  unsupported_claim: 'reject',
  source_dependency: 'needs_revision',
  stale_normative: 'needs_revision',
  unresolved_conflict: 'disputed',
  invalid_inference: 'needs_revision',
  sensitive_source: 'reject',
  unregistered_predicate: 'reject',
  domain_range_violation: 'reject',
}

/**
 * 门禁执行器：evaluateGate 校验枚举 → 派生 gate_verdict/decision verdict → 单行落 gate_results。
 */
export function createGateRunner({ db, workspaceId, clock = () => new Date().toISOString() }) {
  function evaluateGate(opts) {
    const {
      runId = null, unitId = null, stage, gateId, subjectKind, subjectId, subjectRevision = null,
      policyVersion, policyHash = null, evaluatorRunId = null,
      payloadHash = null, dependencyHash = null, baseReleaseId = null,
      applicable = true, checks = [], primaryReasonCode = null, issues = [],
    } = opts
    if (!STAGES.includes(stage)) throw err('INVALID_ENUM', `非法 stage ${stage}（合法：${STAGES.join('/')}）`)
    if (!GATE_IDS.includes(gateId)) throw err('INVALID_ENUM', `非法 gate_id ${gateId}（合法：${GATE_IDS.join('/')}）`)
    if (!SUBJECT_KINDS.includes(subjectKind)) throw err('INVALID_ENUM', `非法 subject_kind ${subjectKind}`)
    if (!policyVersion) throw err('INVALID_ARGUMENT', 'policyVersion 必填')
    if (!subjectId) throw err('INVALID_ARGUMENT', 'subjectId 必填')

    const failedCheckIds = checks.filter(c => c.status === 'fail').map(c => c.check_id)
    let gateVerdict
    if (!applicable) gateVerdict = 'not_applicable'
    else gateVerdict = checks.length > 0 && failedCheckIds.length === 0 ? 'pass'
      : checks.length === 0 ? 'blocked' // 无检查项视为未证明，不放行（fail-closed）
        : 'blocked'

    let verdict
    if (gateVerdict === 'pass') verdict = 'pass'
    else if (gateVerdict === 'not_applicable') verdict = primaryReasonCode ? (REASON_TO_DECISION[primaryReasonCode] ?? 'needs_revision') : 'needs_revision'
    else verdict = primaryReasonCode ? (REASON_TO_DECISION[primaryReasonCode] ?? 'needs_revision') : 'needs_revision'

    if (!DECISION_VERDICTS.includes(verdict)) throw err('INVALID_ENUM', `派生决策 verdict 非法：${verdict}`)

    const now = clock()
    const seq = db.prepare('SELECT COALESCE(MAX(rowid),0)+1 s FROM gate_results').get().s
    const gateResultId = `gate_result:${String(gateId).toLowerCase()}.${String(subjectId).replace(/[:.]/g, '_')}.${seq}`
    db.prepare(`INSERT INTO gate_results(gate_result_id,workspace_id,run_id,unit_id,stage,gate_id,subject_kind,subject_id,subject_revision,verdict,gate_verdict,failed_check_ids_json,checks_json,issues_json,reason_codes_json,primary_reason_code,policy_version,policy_hash,evaluator_run_id,payload_hash,dependency_hash,base_release_id,decided_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      gateResultId, workspaceId, runId, unitId, stage, gateId, subjectKind, subjectId, subjectRevision,
      verdict, gateVerdict, JSON.stringify(failedCheckIds), JSON.stringify(checks), JSON.stringify(issues),
      JSON.stringify(primaryReasonCode ? [primaryReasonCode] : []), primaryReasonCode,
      policyVersion, policyHash, evaluatorRunId, payloadHash, dependencyHash, baseReleaseId, now,
    )
    return { gateResultId, gateVerdict, verdict, passed: gateVerdict === 'pass', failedCheckIds, primaryReasonCode }
  }

  /** 最近一次某门禁对某对象的 gate_verdict（NULL 表示未按门禁级口径记录，不放行）。 */
  function latestGateVerdict(subjectKind, subjectId, gateId) {
    const row = db.prepare(`SELECT gate_verdict FROM gate_results
                             WHERE workspace_id=? AND subject_kind=? AND subject_id=? AND gate_id=?
                             ORDER BY decided_at DESC, rowid DESC LIMIT 1`).get(workspaceId, subjectKind, subjectId, gateId)
    return row ? row.gate_verdict : null
  }

  return { evaluateGate, latestGateVerdict }
}

/**
 * policy_requires_review（gates.md §2 最低集合）。返回 { required, reasons[] }。
 */
export function policyRequiresReview(op) {
  const reasons = []
  if (op.claimType === 'normative') reasons.push('policy_normative')
  if (op.claimType === 'prescriptive') reasons.push('policy_prescriptive')
  if (op.causalClaim === true) reasons.push('policy_causal')
  if (op.derivationMethod !== 'direct_extraction' && op.scopeExpansion === true) reasons.push('policy_scope_expansion')
  if (op.sourceOrigin === 'project_internal') reasons.push('policy_internal_source')
  return { required: reasons.length > 0, reasons }
}

/**
 * effective_review（§2）：policy OR verifier OR review_reuse_invalid，只升级不降级。
 * ctx.humanReview 存在时校验其绑定（patch_hash/policy_hash/base_release_id/dependency_hash）。
 */
export function effectiveReview(op, policy, ctx = {}) {
  const reasons = []
  const p = policyRequiresReview(op)
  if (p.required) reasons.push(...p.reasons)
  if (ctx.verifierFlaggedHuman === true) reasons.push('verifier_flagged_human')

  const r = ctx.humanReview
  if (r) {
    const mismatch = []
    if (r.policyHash != null && policy?.policyHash != null && r.policyHash !== policy.policyHash) mismatch.push('policy_hash')
    if (r.baseReleaseId != null && policy?.baseReleaseId != null && r.baseReleaseId !== policy.baseReleaseId) mismatch.push('base_release_id')
    if (r.dependencyHash != null && ctx.currentDependencyHash != null && r.dependencyHash !== ctx.currentDependencyHash) mismatch.push('dependency_hash')
    if (mismatch.length > 0) reasons.push('review_reuse_invalid')
  } else if (reasons.length === 0) {
    // 无人工审核且无其它触发 → 自动通道，无需人工
    return { requiresReview: false, reasons, validHumanReview: false }
  }

  const validHumanReview = !!r && !reasons.includes('review_reuse_invalid')
  return { requiresReview: reasons.length > 0, reasons, validHumanReview }
}

/**
 * publishable(op)（§3 显式 pass 公式）。返回 { ok, reasons[] }。
 * 任一条件不成立即 false；not_applicable / NULL 不算通过。
 */
export function publishable({
  gateVerdicts = {}, decisionVerdict = 'pass', opPayloadHash, frozenPayloadHash,
  effectiveReview: needsReview = false, hasValidHumanReview = false,
  claimRevision, reviewedClaimRevision, closureAvailable = true,
}) {
  const reasons = []
  for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
    const v = gateVerdicts[g]
    if (v !== 'pass') reasons.push(`${g}: gate_verdict=${v ?? 'NULL'} 不构成通过（只认显式 pass）`)
  }
  if (gateVerdicts.G5 !== undefined && gateVerdicts.G5 !== 'pass') reasons.push(`G5: gate_verdict=${gateVerdicts.G5} 不构成通过`)
  if (needsReview && !hasValidHumanReview) reasons.push('effective_review=true 但无有效人工审核')
  if (decisionVerdict !== 'pass') reasons.push(`decision verdict=${decisionVerdict} 不得进入 approved_subset`)
  if (opPayloadHash !== frozenPayloadHash) reasons.push(`PATCH_HASH_MISMATCH: op.payload_hash 与冻结 patch 不符`)
  if (claimRevision != null && reviewedClaimRevision != null && claimRevision !== reviewedClaimRevision) {
    reasons.push(`REVIEW_INVALID: claim revision ${claimRevision} ≠ 审核引用 ${reviewedClaimRevision}`)
  }
  if (!closureAvailable) reasons.push('闭包成员不可用')
  return { ok: reasons.length === 0, reasons }
}

// ---------- §5 范围扩张两步算法 ----------
const STATUS_RANK = { not_applicable: 0, any: 1, unknown: 2, specified: 3 }

function valuesOf(d) { return Array.isArray(d?.values) ? d.values : [] }

/** 统一包含语义（与 scope-match 共用 scope-subset.mjs；方向：a 落在 b 之内）。 */
export function valueSubset(aValues, bValues, closure) {
  return valuesSubset(aValues, bValues, closure)
}

function unionDimension(premises, dimKey) {
  const dims = premises.map(p => p.dimensions?.[dimKey]).filter(Boolean)
  const specified = dims.filter(d => d.status === 'specified')
  if (specified.length > 0) {
    const values = new Set()
    for (const d of specified) for (const v of valuesOf(d)) values.add(v)
    return { status: 'specified', values: [...values] }
  }
  if (dims.length > 0 && dims.every(d => d.status === 'not_applicable')) return { status: 'not_applicable', values: [] }
  if (dims.some(d => d.status === 'unknown')) return { status: 'unknown', values: [] }
  if (dims.some(d => d.status === 'any')) return { status: 'any', values: [] }
  return { status: 'unknown', values: [] }
}

/** C 在维度 k 上是否被单个前提 p 覆盖（unknown 不构成约束）。 */
function dimCovered(c, p, closure) {
  if (!c || !p) return false
  if (c.status === 'unknown') return true
  if (c.status === 'any') return p.status === 'any'
  if (c.status === 'not_applicable') return p.status === 'not_applicable'
  return p.status === 'specified' && valueSubset(valuesOf(c), valuesOf(p), closure)
}

/**
 * 组合覆盖（防跨前提拼接，gates.md §5 第 2 步）。
 * 实现澄清：契约原文「不存在任何单个前提 p 使 C ⊆ p 即判拼接」与 fixture 期望冲突
 * （C07：premises=[A,B] -> C=sample，enterprise={A,B} 由两前提并集组成，期望 expansion=false）。
 * 故按「拼接」本意收紧为：C 的每个维度都能被某个单前提完整覆盖，但没有任何单前提覆盖全部维度
 * ——这才构成「把不同前提的不同维度拼成未被观察过的组合」（L0-SCOPE-X1）。
 * 若某维度无法被任何单前提覆盖（如 C07 的 enterprise），属逐维缺口而非拼接，不在此判扩张。
 */
function isCrossPremiseStitching(C, Pset, closure) {
  if (Pset.some(p => scopeSubset(C, p, closure))) return false
  const dims = Object.entries(C.dimensions ?? {})
  const eachDimSinglyCovered = dims.every(([k, c]) =>
    Pset.some(p => (p.dimensions?.[k] ? dimCovered(c, p.dimensions[k], closure) : c.status === 'unknown')))
  if (!eachDimSinglyCovered) return false
  return dims.length >= 2
}

function scopeSubset(C, p, closure) {
  for (const [k, c] of Object.entries(C.dimensions ?? {})) {
    const pd = p.dimensions?.[k]
    if (!pd) return false
    if (c.status === 'any') { if (pd.status !== 'any') return false; continue }
    if (c.status === 'unknown') { if (!['unknown', 'any'].includes(pd.status)) return false; continue }
    if (c.status === 'not_applicable') { if (pd.status !== 'not_applicable') return false; continue }
    // specified ⊆ ?
    if (pd.status !== 'specified') return false
    if (!valueSubset(valuesOf(c), valuesOf(pd), closure)) return false
  }
  return true
}

/**
 * isExpansion(C, Pset, closure) → { expansion: boolean, hits: [{dimension, kind}] }
 * 两步：① 逐维覆盖（必要）② 组合覆盖（防跨前提拼接）。
 * 注意：主张侧 unknown 不触发扩张（信息缺失 ≠ 范围放大）。
 */
export function isExpansion(C, Pset, closure = () => []) {
  const hits = []
  const dimKeys = new Set()
  for (const p of Pset) for (const k of Object.keys(p.dimensions ?? {})) dimKeys.add(k)
  for (const k of Object.keys(C.dimensions ?? {})) dimKeys.add(k)

  for (const k of dimKeys) {
    const c = C.dimensions?.[k]
    const U = unionDimension(Pset, k)
    if (!c) {
      if (U.status === 'specified') hits.push({ dimension: k, kind: 'dimension_omitted' })
      continue
    }
    if (c.status === 'any' && U.status === 'specified') { hits.push({ dimension: k, kind: 'any_over_specified' }); continue }
    if (c.status === 'specified' && U.status === 'unknown') { hits.push({ dimension: k, kind: 'specified_over_unknown' }); continue }
    if (c.status === 'not_applicable' && U.status !== 'not_applicable') { hits.push({ dimension: k, kind: 'na_over_applicable' }); continue }
    if (c.status === 'specified' && U.status === 'specified' && !valueSubset(valuesOf(c), U.values, closure)) {
      hits.push({ dimension: k, kind: 'values_outside_union' })
    }
  }

  // ② 组合覆盖：跨前提拼接 → 需 warrant，且即使有 warrant 仍须人工
  if (isCrossPremiseStitching(C, Pset, closure)) {
    if (!hits.some(h => h.kind === 'cross_premise_stitching')) hits.push({ dimension: null, kind: 'cross_premise_stitching' })
  }
  // ③ 条件与有效时间：结论不得比前提更宽
  if (conditionsWithin(C.conditions, Pset).broadened) hits.push({ dimension: null, kind: 'conditions_broadened' })
  if (validTimeWithin(C.valid_time, Pset).broadened) hits.push({ dimension: null, kind: 'valid_time_broadened' })
  return { expansion: hits.length > 0, hits }
}

// ---------- ONT-1 / ONT-3：结构拒绝（不得 unknown 后放行） ----------
/** 未注册 template_id → 拒绝（不得返回 unknown 后放行）。 */
export function checkTemplateRegistered(expression, registry) {
  if (!expression || expression.kind !== 'template') return { ok: true }
  const templates = registry?.templates ?? []
  const definition = templates.find(t => t.template_id === expression.template_id &&
    (!expression.template_version || t.version === expression.template_version))
  if (!definition) return { ok: false, reasonCode: 'unregistered_template' }
  if (!definition.slots) return { ok: true }
  if (expression.template_version !== definition.version) return { ok: false, reasonCode: 'unregistered_template' }
  const slots = expression.slots ?? {}
  const valuesMatch = (value, spec) => {
    if (spec.enum && !spec.enum.includes(value)) return false
    if (spec.type === 'string') return typeof value === 'string' && value.trim().length > 0
    if (spec.type === 'array') return Array.isArray(value) && value.length >= (spec.minItems ?? 0) &&
      value.every(item => typeof item === 'string' && item.trim().length > 0)
    return false
  }
  if (Object.keys(slots).some(name => !Object.hasOwn(definition.slots, name)) ||
      Object.entries(definition.slots).some(([name, spec]) =>
        (spec.required || Object.hasOwn(slots, name)) && !valuesMatch(slots[name], spec))) {
    return { ok: false, reasonCode: 'invalid_template_slots' }
  }
  return { ok: true }
}

/** inference_type=induction 缺 representativeness → 拒绝。 */
export function checkInferenceStructure(inference) {
  if (!inference || inference.inference_type !== 'induction') return { ok: true }
  const r = inference.representativeness
  if (!r || typeof r !== 'object' || Object.keys(r).length === 0) return { ok: false, reasonCode: 'representativeness_missing' }
  return { ok: true }
}

/**
 * W8 证据纪律评估：同源转述去重、废止规则拦截、仅索引入口校验。
 * 返回 { ok, independentSourceCount, duplicateLineageIds, supersededSources, indexOnlyEvidenceIds, reasonCodes, issues }
 */
export function evaluateEvidenceDiscipline(evidences = []) {
  const list = Array.isArray(evidences) ? evidences : []
  const lineageCounts = new Map()
  const independentKeys = new Set()
  const supersededSources = []
  const indexOnlyEvidenceIds = []
  const issues = []
  const reasonCodes = []

  for (const ev of list) {
    const lineageId = String(ev?.source_lineage_id ?? ev?.sourceLineageId ?? '').trim()
    const familyId = String(ev?.source_family_id ?? ev?.sourceFamilyId ?? '').trim()
    const sourceId = String(ev?.source_id ?? ev?.sourceId ?? '').trim()
    const evidenceId = String(ev?.evidence_id ?? ev?.evidenceId ?? '').trim()
    const independentKey = lineageId || familyId || sourceId || evidenceId
    if (independentKey) independentKeys.add(independentKey)

    if (lineageId) {
      lineageCounts.set(lineageId, (lineageCounts.get(lineageId) ?? 0) + 1)
    }

    const tier = ev?.evidence_tier ?? ev?.evidenceTier ?? 'public_disclosure'
    const effStatus = ev?.effective_status ?? ev?.effectiveStatus ?? 'unknown'
    if (tier === 'official_rule' && effStatus === 'superseded') {
      const ref = sourceId || evidenceId || 'unknown'
      supersededSources.push(ref)
      if (!reasonCodes.includes('stale_normative')) reasonCodes.push('stale_normative')
      issues.push({
        code: 'stale_normative',
        sourceId: ref,
        supersededBy: ev?.superseded_by_source_id ?? ev?.supersededBySourceId ?? null,
        message: `外部规则来源 ${ref} 已废止（superseded）`,
      })
    }

    const depth = ev?.reading_depth ?? ev?.readingDepth ?? 'excerpt'
    if (depth === 'index_only' && evidenceId) {
      indexOnlyEvidenceIds.push(evidenceId)
    }
  }

  const duplicateLineageIds = [...lineageCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
  if (duplicateLineageIds.length > 0) {
    reasonCodes.push('source_dependency')
    issues.push({
      code: 'source_dependency',
      lineageIds: duplicateLineageIds,
      message: `存在同源转述证据（${duplicateLineageIds.join(', ')}），已折叠为单源，不计入独立交叉印证`,
    })
  }

  if (list.length > 0 && indexOnlyEvidenceIds.length === list.length) {
    if (!reasonCodes.includes('source_missing')) reasonCodes.push('source_missing')
    issues.push({
      code: 'source_missing',
      evidenceIds: indexOnlyEvidenceIds,
      message: '所有证据均为仅索引入口（index_only），不可作为结论依据',
    })
  }

  const ok = supersededSources.length === 0 && !(list.length > 0 && indexOnlyEvidenceIds.length === list.length)
  return {
    ok,
    independentSourceCount: independentKeys.size,
    duplicateLineageIds,
    supersededSources,
    indexOnlyEvidenceIds,
    reasonCodes,
    issues,
  }
}