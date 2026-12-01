// src/core/eval-metrics.mjs — EXP3 §3–§5 H04/H05 预注册指标计算
//
// 纪律：
//   * 未知成本（tokens=null / cost=null）严禁按 0 计，必须与已知成本分开披露；
//   * H04 成立需同时满足：重复研究量下降 + 事实准确性不降 + 错误复用率受控（提速降质判 not_supported）。

const ratio = (numerator, denominator) =>
  Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0 ? numerator / denominator : null

export function computeReuseMetrics({
  baseline,
  treatment,
  maxAllowedFalseReuseRate = 0.05,
  maxAllowedAccuracyDrop = 0.02,
} = {}) {
  const bSearches = (baseline?.searchCalls ?? 0) + (baseline?.fetchCalls ?? 0)
  const tSearches = (treatment?.searchCalls ?? 0) + (treatment?.fetchCalls ?? 0)
  const searchReductionRatio = bSearches > 0 ? (bSearches - tSearches) / bSearches : null

  const attemptedK = treatment?.attemptedKClaims ?? 0
  const adoptedK = treatment?.adoptedKClaims ?? 0
  const falseReusedK = treatment?.falseReusedKClaims

  const reuseHitRate = attemptedK > 0 ? adoptedK / attemptedK : null
  const falseReuseRate = ratio(falseReusedK, adoptedK)

  const bAcc = baseline?.factualAccuracy ?? null
  const tAcc = treatment?.factualAccuracy ?? null
  const accuracyDelta = (bAcc != null && tAcc != null) ? (tAcc - bAcc) : null

  const summarizeCost = (side) => {
    const measured = value => Number.isFinite(value) && value >= 0 ? value : null
    const tokens = side?.costKnown === true ? measured(side.tokens) : null
    const minutes = Object.fromEntries(['initialProcessing', 'review', 'maintenance', 'reuse']
      .map(stage => [stage, measured(side?.minutes?.[stage])]))
    const allMinutesKnown = Object.values(minutes).every(value => value !== null)
    const money = measured(side?.totalCost)
    const currency = money !== null ? side?.currency ?? null : null
    const known = tokens !== null && allMinutesKnown && currency !== null
    return {
      costKnown: known,
      tokens,
      minutes,
      totalMinutes: allMinutesKnown ? Object.values(minutes).reduce((sum, value) => sum + value, 0) : null,
      totalCost: currency !== null ? money : null,
      currency,
      status: known ? 'measured' : 'unknown',
    }
  }

  // Historical EXP3 diagnostic. V0.4 acceptance uses the individual measures.
  let h04Verdict = 'insufficient_evidence'
  if (searchReductionRatio != null && accuracyDelta != null && falseReuseRate != null) {
    const speedImproved = searchReductionRatio > 0
    const qualityPreserved = accuracyDelta >= -maxAllowedAccuracyDrop
    const falseReuseControlled = falseReuseRate <= maxAllowedFalseReuseRate
    h04Verdict = (speedImproved && qualityPreserved && falseReuseControlled)
      ? 'supported'
      : 'not_supported'
  }

  return {
    reuseHitRate,
    adoptionRate: reuseHitRate,
    effectiveReuseCoverage: ratio(treatment?.sufficientReuseSlots, treatment?.requiredSlots),
    correctRefusalRate: ratio(treatment?.correctRefusals, treatment?.mustRefuseCases),
    falseConfidenceRate: ratio(treatment?.falseConfidentAnswers, treatment?.evaluatedAnswers),
    searchReductionRatio,
    falseReuseRate,
    accuracyDelta,
    costReport: {
      baseline: summarizeCost(baseline),
      treatment: summarizeCost(treatment),
    },
    h04Verdict,
  }
}
