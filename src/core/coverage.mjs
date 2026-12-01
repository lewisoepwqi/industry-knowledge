// src/core/coverage.mjs — P2a-09 覆盖度 / 停止判据（seam：slotStatus / denominatorHash /
//                          buildCoverageReport / mayStop / progressed / stalled）
//
// 权威：contracts/coverage.md（§1 分母、§2 slot 判定、§3 N/A 授权）+ contracts/budget.md §7（确定性停止）。
//
// 硬规则：
//   * 分母 = required − not_applicable；applicable=0 → coverage_ratio = NULL（undefined ≠ 1.0）。
//   * unknown / partial 不计覆盖；只有 exact/compatible（由调用方传入 scopeMatch）可计。
//   * N/A 只能由 Orchestrator 提议，人工或预授权规则批准；执行期 Agent 不得写分母（Q8）。
//   * 停止由核心裁决：预算耗尽优先；反证/独立证据/质量改善都算进展（Q7）。

import { createHash } from 'node:crypto'

const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const COVERING_MATCHES = new Set(['exact', 'compatible'])

/** H("subset", sorted(applicable_slot_ids) + spec_revision)（hashes.md §4 / coverage.md §1）。 */
export function denominatorHash({ applicableSlotIds, specRevision }) {
  const ids = [...applicableSlotIds].sort()
  return 'sha256:' + sha256(`dsh-ik:v1:subset\0${JSON.stringify({ applicable_required: ids, spec_revision: specRevision })}`)
}

/**
 * slot 状态判定（coverage.md §2，按序求值命中即停）。
 * @param {{slot, claims, acceptanceSatisfied?, counterevidenceChecked?, notApplicableAuthorized?}} p
 * @returns {'covered'|'partial'|'missing'|'not_applicable'|'stale'|'disputed'}
 */
export function slotStatus({ slot, claims = [], acceptanceSatisfied = false, counterevidenceChecked = false, notApplicableAuthorized = false }) {
  if (notApplicableAuthorized) return 'not_applicable'

  const eligible = claims.filter(c => {
    const types = slot?.allowedClaimTypes ?? []
    if (types.length > 0 && !types.includes(c.claimType)) return false
    if (c.lifecycleStatus !== 'published') return false
    if (c.hasAdmittedSupport !== true) return false
    if (c.relationship && !['supports', 'qualifies'].includes(c.relationship)) return false
    if (!COVERING_MATCHES.has(c.scopeMatch)) return false // unknown / partial 不计覆盖（RP03）
    return true
  })
  if (eligible.length === 0) return 'missing'

  if (slot?.counterevidenceRequired && !counterevidenceChecked) return 'partial'
  if (!acceptanceSatisfied) return 'partial' // partial = ≥1 合格主张但未满足验收规则（不是 0.5）
  return 'covered'
}

/**
 * 生成并落库 CoverageReport + coverage_slots。
 * N/A 必须带 naAuthorizedBy（human:… 或 rule:…）；否则拒绝（fail-closed）。
 */
export function buildCoverageReport(db, {
  workspaceId, runId, specRevision, basisReleaseId, producedReleaseId = null, now,
  slots = [], stopReason, outcome, metrics = {}, naAuthorizedBy = null, unresolvedQuestions = [], reuseEvidence = [], reuseExisting = false,
}) {
  const required = slots.filter(s => s.required)
  const naSlots = required.filter(s => s.status === 'not_applicable')
  if (naSlots.length > 0 && !naAuthorizedBy) {
    throw Object.assign(new Error('not_applicable 缺少授权主体（Q8：只能人工或预授权规则批准）'), { code: 'NA_UNAUTHORIZED' })
  }
  // 上限：≤10% required 且 ≤1（取更严者）
  if (naSlots.length > 1 || (required.length > 0 && naSlots.length / required.length > 0.1)) {
    throw Object.assign(new Error(`not_applicable 数 ${naSlots.length} 超过上限（≤10% 且 ≤1）`), { code: 'NA_OVER_LIMIT' })
  }

  const applicable = required.filter(s => s.status !== 'not_applicable')
  const covered = applicable.filter(s => s.status === 'covered')
  const ratio = applicable.length === 0 ? null : covered.length / applicable.length
  const denom = denominatorHash({ applicableSlotIds: applicable.map(s => s.slotId), specRevision })

  let reportId
  db.exec('BEGIN IMMEDIATE')
  try {
    if (reuseExisting) {
      const prior = db.prepare(`SELECT coverage_report_id, denominator_hash, covered_required, outcome FROM coverage_reports
        WHERE workspace_id=? AND run_id=? AND produced_release_id IS ? ORDER BY rowid LIMIT 1`)
        .get(workspaceId, runId, producedReleaseId)
      if (prior) {
        if (prior.denominator_hash !== denom || prior.covered_required !== covered.length || prior.outcome !== outcome) {
          throw Object.assign(new Error('Coverage replay differs from the persisted assessment'), { code: 'COVERAGE_REPLAY_CONFLICT' })
        }
        db.exec('COMMIT')
        return { coverageReportId: prior.coverage_report_id, coveredRequired: covered.length, applicableRequired: applicable.length,
          notApplicable: naSlots.length, coverageRatio: ratio, denominatorHash: denom }
      }
    }
    const seq = db.prepare('SELECT COALESCE(MAX(rowid),0)+1 s FROM coverage_reports').get().s
    reportId = `coverage_report:${String(runId).replace(/[^a-z0-9]/gi, '_')}.${seq}`
    db.prepare(`INSERT INTO coverage_reports(coverage_report_id,workspace_id,run_id,spec_revision,basis_release_id,produced_release_id,slots_json,covered_required,applicable_required,not_applicable,coverage_ratio,denominator_hash,stop_reason,outcome,unresolved_questions_json,reuse_evidence_json,metrics_json,produced_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      reportId, workspaceId, runId, specRevision, basisReleaseId, producedReleaseId,
      JSON.stringify(slots.map(s => ({ slot_id: s.slotId, status: s.status, required: s.required }))),
      covered.length, applicable.length, naSlots.length, ratio, denom, stopReason, outcome,
      JSON.stringify(unresolvedQuestions), JSON.stringify(reuseEvidence), JSON.stringify(metrics), now,
    )
    const insSlot = db.prepare(`INSERT INTO coverage_slots(coverage_report_id,slot_id,unit_id,required,status,claim_refs_json,reason,na_reason_code,na_authorized_by,denominator_included) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    for (const s of slots) {
      const included = s.required && s.status !== 'not_applicable' ? 1 : 0
      insSlot.run(reportId, s.slotId, s.unitId ?? null, s.required ? 1 : 0, s.status,
        JSON.stringify(s.claimRefs ?? []), s.reason ?? null, s.naReasonCode ?? null,
        s.status === 'not_applicable' ? naAuthorizedBy : null, included)
    }
    db.exec('COMMIT')
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
    throw e
  }
  return { coverageReportId: reportId, coveredRequired: covered.length, applicableRequired: applicable.length, notApplicable: naSlots.length, coverageRatio: ratio, denominatorHash: denom }
}

/**
 * 确定性停止判据（budget.md §7）。模型只给建议，停止由核心裁决。
 * @returns {string|null} stop_reason 或 null（继续）
 */
export function mayStop({
  budgetExhausted = false, coveredAllRequiredSlots = false, reuseSufficient = false,
  stalled = false, strategiesAttempted = false, noSourceAccessible = false, dependencyUnmet = false,
} = {}) {
  if (budgetExhausted) return 'budget_exhausted'
  if (coveredAllRequiredSlots) return 'coverage_sufficient'
  if (reuseSufficient) return 'reuse_sufficient'
  if (stalled && strategiesAttempted) return 'saturation'
  if (noSourceAccessible) return 'no_accessible_evidence'
  if (dependencyUnmet) return 'dependency_blocked'
  return null
}

const scopeRank = { incompatible: 0, unknown: 1, partial: 2, compatible: 3, exact: 4 }

/**
 * Q7 进展判定：四类「进展」任一成立（槽位变化 / 反证或限定 / 独立证据增加 / 质量改善）。
 */
export function progressed(prev, cur) {
  // (a) 任一 required slot 状态变化
  const ps = prev?.slotStatuses ?? {}, cs = cur?.slotStatuses ?? {}
  for (const k of new Set([...Object.keys(ps), ...Object.keys(cs)])) {
    if (ps[k] !== cs[k]) return true
  }
  // (b) 新增 contradicts / qualifies 绑定
  const prevIds = new Set((prev?.bindings ?? []).map(b => `${b.bindingId ?? ''}|${b.relationship}`))
  for (const b of cur?.bindings ?? []) {
    if (['contradicts', 'qualifies'].includes(b.relationship) && !prevIds.has(`${b.bindingId ?? ''}|${b.relationship}`)) return true
  }
  // (c) 独立证据增加（independence_group 计数增加，非转载）
  if ((cur?.independenceGroups ?? 0) > (prev?.independenceGroups ?? 0)) return true
  // (d) 证据质量改善（directness 或 scope_match 提升）
  const prevBy = new Map((prev?.bindings ?? []).map(b => [b.bindingId, b]))
  for (const b of cur?.bindings ?? []) {
    const p = prevBy.get(b.bindingId)
    if (!p) continue
    if (p.directness === 'indirect' && b.directness === 'direct') return true
    if ((scopeRank[b.scopeMatch] ?? -1) > (scopeRank[p.scopeMatch] ?? -1)) return true
  }
  return false
}

/** 连续 N 轮无进展 → stalled（Q7：连续 2 轮）。 */
export function stalled(rounds, n = 2) {
  if (!Array.isArray(rounds) || rounds.length < n + 1) return false
  const tail = rounds.slice(-(n + 1))
  for (let i = 1; i < tail.length; i++) if (progressed(tail[i - 1], tail[i])) return false
  return true
}