import { factoryScopeAnchor, isResidualReportingGroup } from './factory-context.mjs'
import { containsExcerpt } from './factory-statistics.mjs'

// Compile explicit management attributions as reports of what management
// attributed. They still require human review before any release.
export function extractReportedChangeDrivers(source, targetScope) {
  if (!source.issuer?.name || !targetScope) return []
  const text = source.quote.replace(/\s+/g, ' ')
  const records = []
  const attribution = /For fiscal (20\d{2}), the (increase|decrease) in ([^.]{3,70}?) net revenue as compared to fiscal (20\d{2}) was primarily due to ([^.]+)\./gi
  for (const match of text.matchAll(attribution)) {
    const [, actualYear, direction, label, priorYear, explanation] = match
    if (Number(actualYear) !== Number(priorYear) + 1 || isResidualReportingGroup(label)) continue
    const scope = source.context?.find(row => row.kind === 'scope' && factoryScopeAnchor(source, {
      subject: label, scopeEntity: label, scopeContextId: row.id, relevanceQuote: match[0],
    }, targetScope))
    const anchor = factoryScopeAnchor(source, { subject: label, scopeEntity: label, scopeContextId: scope?.id ?? '',
      relevanceQuote: match[0] }, targetScope)
    if (!anchor) continue
    const [drivers, offset] = explanation.split(/\s+(?:and\s+)?partially offset by\s+/i)
    function add(factor, effect) {
      let term = factor.trim().replace(/^and\s+|[,;]\s*$/gi, '')
      if (!term) return
      const step = term.indexOf(' as a result of ')
      if (step > 0) term = term.slice(0, step) // Do not flatten the downstream basis.
      if (!containsExcerpt(match[0], term)) return
      records.push({ evidenceId: source.evidenceId, issuer: source.issuer.name, label, actualYear, priorYear,
        direction, effect, factor: term, quote: match[0], locator: source.locator, scopeAnchor: anchor })
    }
    drivers.split(/\s+and\s+(?=(?:higher|lower|unfavorable|favorable)\s)/i)
      .forEach(driver => add(driver, 'primary_driver'))
    if (offset) add(offset, 'partial_offset')
  }
  return records
}
