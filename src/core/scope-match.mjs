// src/core/scope-match.mjs — Scope 匹配（权威：contracts/scope-match.md）
//
// 逐维判定 + 聚合。要点（L0.md §4）：
//   Q.status ∈ {unknown, any} → 该维 unknown（查询侧 unknown/any 表示情境未知）
//   C.status = unknown → 该维 unknown（unknown ≠ any，RP03）
//   两侧 NA → exact；一侧 NA → incompatible
//   C.status = any → compatible
//   集合相等 → exact；C ⊆ Q → compatible；Q ⊆ C → partial；不相交 → incompatible
//   聚合优先级 incompatible > unknown > partial > compatible > exact（全 exact 才 exact）
// 集合包含按 taxonomy 祖先闭包计算（closure 由调用方注入，不硬编码词表）。

import { isWithin, valuesSubset } from './scope-subset.mjs'

export const SCOPE_MATCH_RANK = Object.freeze({ incompatible: 4, unknown: 3, partial: 2, compatible: 1, exact: 0 })

const valuesOf = (d) => (Array.isArray(d?.values) ? d.values : [])

function closureOf(values, closure) {
  const s = new Set()
  for (const v of values) { s.add(v); for (const a of closure(v) ?? []) s.add(a) }
  return s
}

export { isWithin, valuesSubset } from './scope-subset.mjs'

function matchTime(claim, query) {
  if (!claim && !query) return 'exact'
  if (query?.status !== 'specified' || !query.valid_from) return 'unknown'
  if (claim?.status === 'any') return 'compatible'
  if (claim?.status !== 'specified' || !claim.valid_from) return 'unknown'
  const claimEnd = claim.valid_to ?? '9999-12-31'
  const queryEnd = query.valid_to ?? '9999-12-31'
  if (queryEnd < claim.valid_from || claimEnd < query.valid_from) return 'incompatible'
  if (claim.valid_from === query.valid_from && claimEnd === queryEnd) return 'exact'
  if (claim.valid_from <= query.valid_from && queryEnd <= claimEnd) return 'compatible'
  return 'partial'
}

function matchDimension(c, q, closure) {
  if (!q || q.status === 'unknown' || q.status === 'any') return 'unknown'
  if (!c || c.status === 'unknown') return 'unknown'
  if (c.status === 'not_applicable' || q.status === 'not_applicable') {
    return c.status === q.status ? 'exact' : 'incompatible'
  }
  if (c.status === 'any') return 'compatible'
  if (q.status !== 'specified' || c.status !== 'specified') return 'unknown'

  const cv = valuesOf(c), qv = valuesOf(q)
  if (valuesSubset(cv, qv, closure) && valuesSubset(qv, cv, closure)) return 'exact'
  if (valuesSubset(qv, cv, closure)) return 'compatible' // Q ⊆ C：客户情境落在主张范围内（契约 §2）
  if (valuesSubset(cv, qv, closure)) return 'partial'    // C ⊂ Q：主张只覆盖客户情境的一部分
  return 'incompatible'
}

/**
 * matchScope(C, Q, closure) → 'exact'|'compatible'|'partial'|'unknown'|'incompatible'
 * @param C claim.scope（或其 dimensions）
 * @param Q 查询/情境（或其 dimensions）
 */
export function matchScope(C, Q, closure = () => []) {
  const cd = C?.dimensions ?? C ?? {}
  const qd = Q?.dimensions ?? Q ?? {}
  const keys = new Set([...Object.keys(cd), ...Object.keys(qd)])
  let worst = matchTime(C?.valid_time, Q?.valid_time)
  for (const k of keys) {
    const m = matchDimension(cd[k], qd[k], closure)
    if (SCOPE_MATCH_RANK[m] > SCOPE_MATCH_RANK[worst]) worst = m
  }
  return worst
}

/** 只有 exact / compatible 可计覆盖（coverage.md §2）。 */
export function countsForCoverage(match) {
  return match === 'exact' || match === 'compatible'
}