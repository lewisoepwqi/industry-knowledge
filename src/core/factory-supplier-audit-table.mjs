import { factoryScopeAnchor } from './factory-context.mjs'
import { canonicalDecimal, containsExcerpt, normalizeNumeric, normalizedExcerpt } from './factory-statistics.mjs'

const headerPattern = /^\s*Focus\s{2,}Key items\s{2,}Performance indicators\s{2,}Results\s*$/i
const resultPattern = /^([A-Za-z][\w .&()/-]{2,70}):\s*(\d+)\s*\/\s*(\d+)\s+suppliers audited\s*$/i

function auditBlocks(lines, start, keyOffset, indicatorOffset, resultsOffset) {
  const blocks = []
  let block
  for (const line of lines.slice(start)) {
    if (!line.trim() || line.length < keyOffset) break
    const focus = line.slice(0, keyOffset).trim()
    if (/^[A-Z]/.test(focus)) {
      block = { labels: [], results: [], lines: [], keyItems: [], indicators: [] }
      blocks.push(block)
    }
    if (!block) continue
    if (focus) block.labels.push(focus)
    block.lines.push(line)
    for (const [from, to, list] of [[keyOffset, indicatorOffset, block.keyItems],
      [indicatorOffset, resultsOffset, block.indicators]]) {
      const cell = line.slice(from, to).trim()
      const bullet = /^(?:r|•|▪)\s{2,}(.+)$/.exec(cell)
      if (bullet) list.push(bullet[1].trim())
      else if (cell && list.length) list[list.length - 1] += ' ' + cell
    }
    const result = line.slice(Math.max(0, resultsOffset - 3)).trim().replace(/^(?:r|•|▪)\s+/, '')
    const match = resultPattern.exec(result)
    if (match) block.results.push({ site: match[1].trim(), audited: match[2], total: match[3], quote: result })
  }
  return blocks
}

// A supplier count belongs to the intersection of its named site and its
// specific assessment focus. An audited count is not a compliance verdict.
function assessmentTable(source, targetScope) {
  if (!source.issuer?.name || !targetScope) return null
  const lines = source.quote.split(/\r?\n/)
  const index = lines.findIndex(line => headerPattern.test(line))
  if (index < 0 || !/\bsocial and environmental assessment in supply chain\b/i.test(lines.slice(0, index).join(' '))) return null
  const annual = lines.map(line => ({ line, match: /\bannual report\s+(20\d{2})\b/i.exec(line) })).find(row => row.match)
  if (!annual) return null
  const [, year] = annual.match
  const header = lines[index]
  const columnHeader = header.toLowerCase()
  const blocks = auditBlocks(lines, index + 1, columnHeader.indexOf('key items'),
    columnHeader.indexOf('performance indicators'), columnHeader.indexOf('results'))
  return { blocks, year, annual, header }
}

export function extractSupplierAuditStatistics(source, targetScope) {
  const table = assessmentTable(source, targetScope)
  if (!table) return []
  const { blocks, year, annual, header } = table
  return blocks.flatMap(block => {
    const dimension = block.labels.join(' ')
    if (!dimension || new Set(block.results.map(row => normalizedExcerpt(row.site))).size !== block.results.length) return []
    return block.results.flatMap(({ site, audited, total, quote }) => {
      if (![Number(audited), Number(total)].every(Number.isSafeInteger) || Number(total) <= 0 || Number(audited) > Number(total)) return []
      const fact = { evidenceId: source.evidenceId, enterprise: source.issuer.name, subject: site,
        subjectType: 'Enterprise', scopeEntity: site, relevanceQuote: quote, sampleFrame: site + ' / ' + dimension }
      const scope = (source.context ?? []).find(row => row.kind === 'scope' &&
        factoryScopeAnchor(source, { ...fact, scopeContextId: row.id }, targetScope))
      const scopeContextId = scope?.id ?? ''
      if (!factoryScopeAnchor(source, { ...fact, scopeContextId }, targetScope)) return []
      return [{
        ...fact, scopeContextId, metric: '供应商已审核家数 / ' + dimension,
        value: audited, unit: 'suppliers', denominator: total, time: year,
        periodKind: 'historical', valueQuote: quote, basisQuote: header.trim(),
        statement: `${site} 在 ${year} 年报披露，${dimension} 项已审核 ${audited} 家，共 ${total} 家。`,
        table: {
          kind: 'supplier_audit', columnLabel: 'Results', focus: dimension, reportYear: year,
          periodQuote: annual.line.trim(), denominatorQuote: quote, focusResultQuote: block.lines.join('\n').trim(),
        },
      }]
    })
  })
}

export function extractSupplierAssessmentItems(source, targetScope, statistics) {
  const table = assessmentTable(source, targetScope)
  if (!table) return []
  const siteEvidence = statistics.filter(row => row.evidenceId === source.evidenceId)
  if (!siteEvidence.length) return []
  const sites = [...new Set(siteEvidence.map(row => row.subject))].sort()
  return table.blocks.flatMap(block => [
    ...block.keyItems.map(item => ({ column: 'Key items', item })),
    ...block.indicators.map(item => ({ column: 'Performance indicators', item })),
  ].map(({ column, item }) => ({
    evidenceId: source.evidenceId, issuer: source.issuer.name, reportYear: table.year,
    focus: block.labels.join(' '), column, item, sites,
    scopeContextIds: [...new Set(siteEvidence.map(row => row.scopeContextId).filter(Boolean))].sort(),
    locator: source.locator, headerQuote: table.header.trim(), blockQuote: block.lines.join('\n').trim(),
  })))
}

export function overlapsSupplierAuditStatistic(fact, table) {
  if (fact.evidenceId !== table.evidenceId ||
      ![fact.subject, fact.scopeEntity].some(name => normalizedExcerpt(name) === normalizedExcerpt(table.subject))) return false
  if (!containsExcerpt(table.valueQuote, fact.valueQuote) && !containsExcerpt(fact.valueQuote, table.valueQuote)) return false
  const numeric = normalizeNumeric(fact.value)
  if (!numeric || !/^[+-]?\d+(?:\.\d+)?$/.test(numeric)) return false
  return canonicalDecimal(numeric) === canonicalDecimal(table.value) ||
    (/^(?:%|percent|percentage)$/i.test(fact.unit.trim()) && /audit|审核|审计/i.test(fact.metric))
}
