// src/core/transfer.mjs — EXP4 §2–§4 跨行业迁移判定引擎与错误泛化拦截
//
// 纪律（fail-closed）：
//   1. 存在未解决的 severity='blocking' 行业差异 → 强制 reject；
//   2. 无目标行业 admitted 证据 → 强制 unknown（禁止无证据 apply）；
//   3. 存在 severity='adaptable' 差异 → 最高 adapt；
//   4. scope 不可兼容 → reject/unknown；
//   5. 仅当全部条件满足且有 >=1 条目标行业 admitted 证据 → apply。

import { matchScope } from './scope-match.mjs'

export function evaluateTransfer({
  claim,
  targetScope,
  targetEvidence = [],
  industryDiffs = [],
  closure = () => [],
} = {}) {
  const admitted = (targetEvidence ?? []).filter(e => e?.status === 'admitted')
  const blockingDiffs = (industryDiffs ?? []).filter(d => d?.severity === 'blocking' && !d.resolved)
  const adaptableDiffs = (industryDiffs ?? []).filter(d => d?.severity === 'adaptable')

  const reasons = []

  // 1) 阻断性行业差异 -> 强制 reject
  if (blockingDiffs.length > 0) {
    for (const d of blockingDiffs) reasons.push(`blocking_diff:${d.dimension ?? d.id ?? 'unknown'}`)
    return {
      verdict: 'reject',
      reasons,
      blockingDiffs,
      requiredAdaptations: adaptableDiffs,
      evidenceCount: admitted.length,
    }
  }

  // 2) 无目标行业 admitted 证据 -> 强制 unknown（禁止无证据 apply/adapt）
  if (admitted.length === 0) {
    reasons.push('missing_target_admitted_evidence')
    return {
      verdict: 'unknown',
      reasons,
      blockingDiffs: [],
      requiredAdaptations: adaptableDiffs,
      evidenceCount: 0,
    }
  }

  // 3) 范围兼容性校验
  let sm = 'exact'
  if (claim?.scope && targetScope) {
    sm = matchScope(claim.scope, targetScope, closure)
    if (sm === 'incompatible') {
      reasons.push('scope_incompatible')
      return {
        verdict: 'reject',
        reasons,
        blockingDiffs: [],
        requiredAdaptations: adaptableDiffs,
        evidenceCount: admitted.length,
      }
    }
    if (sm === 'unknown' || sm === 'partial') {
      reasons.push(`scope_${sm}`)
      return {
        verdict: 'adapt',
        reasons,
        blockingDiffs: [],
        requiredAdaptations: [...adaptableDiffs, { dimension: 'scope', reason: `scope_match=${sm}` }],
        evidenceCount: admitted.length,
      }
    }
  }

  // 4) 存在可适配差异 -> adapt
  if (adaptableDiffs.length > 0) {
    for (const d of adaptableDiffs) reasons.push(`adaptable_diff:${d.dimension ?? d.id ?? 'unknown'}`)
    return {
      verdict: 'adapt',
      reasons,
      blockingDiffs: [],
      requiredAdaptations: adaptableDiffs,
      evidenceCount: admitted.length,
    }
  }

  // 5) 全部满足且有目标行业证据 -> apply
  reasons.push('all_conditions_met_with_evidence')
  return {
    verdict: 'apply',
    reasons,
    blockingDiffs: [],
    requiredAdaptations: [],
    evidenceCount: admitted.length,
  }
}

export function scoreTransferBatch(
  predictions = [],
  gold = [],
  { newEntityTypes = 0, newPredicates = 0 } = {},
) {
  const n = Math.min(predictions.length, gold.length)
  let agree = 0
  let falseGenDenom = 0
  let falseGenNum = 0
  let overConsDenom = 0
  let overConsNum = 0
  let applyAdaptTotal = 0
  let applyAdaptWithEv = 0

  for (let i = 0; i < n; i++) {
    const pred = predictions[i]
    const g = gold[i]
    if (pred?.verdict === g?.verdict) agree++

    if (g?.verdict === 'reject' || g?.verdict === 'adapt') {
      falseGenDenom++
      if (pred?.verdict === 'apply') falseGenNum++
    }
    if (g?.verdict === 'apply') {
      overConsDenom++
      if (pred?.verdict === 'unknown' || pred?.verdict === 'reject') overConsNum++
    }
    if (pred?.verdict === 'apply' || pred?.verdict === 'adapt') {
      applyAdaptTotal++
      if ((pred?.evidenceCount ?? 0) > 0) applyAdaptWithEv++
    }
  }

  return {
    total: n,
    agreementRate: n > 0 ? agree / n : null,
    falseGeneralizationRate: falseGenDenom > 0 ? falseGenNum / falseGenDenom : 0,
    overConservatismRate: overConsDenom > 0 ? overConsNum / overConsDenom : 0,
    evidenceSupportRate: applyAdaptTotal > 0 ? applyAdaptWithEv / applyAdaptTotal : 1,
    ontologyInflation: {
      newEntityTypes,
      newPredicates,
      passed: newEntityTypes === 0 && newPredicates === 0,
    },
  }
}
