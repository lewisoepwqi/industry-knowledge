// src/core/eval-metrics.mjs — EXP3 §3–§5 H04/H05 预注册指标计算
//
// 纪律：
//   * 未知成本（tokens=null / cost=null）严禁按 0 计，必须与已知成本分开披露；
//   * H04 成立需同时满足：重复研究量下降 + 事实准确性不降 + 错误复用率受控（提速降质判 not_supported）。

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
  const falseReusedK = treatment?.falseReusedKClaims ?? 0

  const reuseHitRate = attemptedK > 0 ? adoptedK / attemptedK : null
  const falseReuseRate = attemptedK > 0 ? falseReusedK / attemptedK : 0

  const bAcc = baseline?.factualAccuracy ?? null
  const tAcc = treatment?.factualAccuracy ?? null
  const accuracyDelta = (bAcc != null && tAcc != null) ? (tAcc - bAcc) : null

  const summarizeCost = (side) => {
    const known = side?.costKnown === true && typeof side?.tokens === 'number'
    return {
      costKnown: known,
      tokens: known ? side.tokens : null,
      status: known ? 'measured' : 'unknown',
    }
  }

  let h04Verdict = 'insufficient_evidence'
  if (searchReductionRatio != null && accuracyDelta != null) {
    const speedImproved = searchReductionRatio > 0
    const qualityPreserved = accuracyDelta >= -maxAllowedAccuracyDrop
    const falseReuseControlled = falseReuseRate <= maxAllowedFalseReuseRate
    h04Verdict = (speedImproved && qualityPreserved && falseReuseControlled)
      ? 'supported'
      : 'not_supported'
  }

  return {
    reuseHitRate,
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
