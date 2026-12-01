// src/core/scope-subset.mjs — 唯一的 scope 包含语义（P2a.1 / CC-10）
//
// 权威：contracts/scope-match.md §2 + contracts/gates.md §5。
// 纪律：gates 与 scope-match 必须共用本文件，禁止各写一套（P8-valueSubset-direction 的根因）。

/** a 落在 b 之内：a === b，或 b 是 a 的祖先（closure(a) 包含 b）。 */
export function isWithin(a, b, closure = () => []) {
  return a === b || (closure(a) ?? []).includes(b)
}

/** A ⊆ B：A 中每个取值都落在 B 的某个取值之内。 */
export function valuesSubset(aValues, bValues, closure = () => []) {
  return aValues.every(a => bValues.some(b => isWithin(a, b, closure)))
}

const canon = (v) => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
}
const conditionKey = (c) => canon(c)

/**
 * 条件包含：C 至少要有 Pset 中每个前提的每个条件；C 多出的条件表示收窄，不算扩张。
 * 返回 { broadened, missing[] }。
 */
export function conditionsWithin(C, Pset) {
  const own = new Set((C ?? []).map(conditionKey))
  const missing = []
  for (const p of Pset) {
    for (const cond of p.conditions ?? []) {
      if (!own.has(conditionKey(cond))) missing.push(cond)
    }
  }
  return { broadened: missing.length > 0, missing }
}

/**
 * 有效时间包含：C 的时间窗必须落在 Pset 的并集之内。
 * - Pset 无 specified 且 C 无 specified → 不扩张
 * - Pset 有 specified，C 非 specified → 扩张（无时间限制更宽）
 * - C 的 [from,to] 超出 Pset 并集 → 扩张
 */
export function validTimeWithin(C, Pset) {
  const c = C && C.status === 'specified' ? C : null
  const specified = Pset.map(p => p.valid_time).filter(v => v && v.status === 'specified')
  if (specified.length === 0) return { broadened: false }
  if (!c) return { broadened: true }
  const minFrom = specified.map(v => v.valid_from).filter(Boolean).sort()[0]
  const maxTo = specified.map(v => v.valid_to).filter(Boolean).sort().slice(-1)[0]
  if (minFrom && c.valid_from && c.valid_from < minFrom) return { broadened: true }
  if (maxTo && c.valid_to && c.valid_to > maxTo) return { broadened: true }
  if (minFrom && !c.valid_from) return { broadened: true }
  if (maxTo && !c.valid_to) return { broadened: true }
  return { broadened: false }
}
