import { factoryScopeAnchor, isResidualReportingGroup } from './factory-context.mjs'
import { canonicalDecimal, containsExcerpt, normalizeNumeric, normalizedExcerpt } from './factory-statistics.mjs'

const integer = /^(?:-?(?:\d{1,3}(?:,\d{3})+|\d+)|\((?:\d{1,3}(?:,\d{3})+|\d+)\))$/
const ratio = /^(?:-?\d+(?:\.\d+)?|\(\d+(?:\.\d+)?\))\s*%$/
const moneyCell = /\$?\s*(?:-?\d[\d,]*|\(\d[\d,]*\))/
const percentCell = /(?:-?\d+(?:\.\d+)?|\(\d+(?:\.\d+)?\))\s*%/
const columns = new RegExp('^\\s*(' + moneyCell.source + ')\\s+(' + percentCell.source + ')\\s+(' +
  moneyCell.source + ')\\s+(' + percentCell.source + ')\\s+(' + moneyCell.source + ')\\s+(' + percentCell.source + ')\\s*$')

function tableRow(line, continuation) {
  const row = /^(\S.*?)(?: {2,}|\t+)([$(\-\d].*)$/.exec(line.trim())
  if (!row) return null
  const [, name, first] = row
  const wrapped = /\brevenue\s*$/i.test(first) && /^\s*\d/.test(continuation)
  const body = wrapped ? first.replace(/\s+revenue\s*$/i, '') + ' ' + continuation.trim() : first
  const match = columns.exec(body)
  if (!match) return null
  const raw = match.slice(1).map(value => value.trim())
  const values = raw.map((value, i) => {
    const cell = value.replace(/^\$\s*/, '').trim()
    return (i % 2 === 0 ? integer : ratio).test(cell) ? normalizeNumeric(cell.replace(/\s*%$/, '')) : null
  })
  if (values.some(value => value === null)) return null
  return { name, values, raw, wrapped, quote: wrapped ? line.trim() + '\n' + continuation : line.trim() }
}

function roundedShare(numerator, denominator, reported) {
  return denominator !== 0 && Math.abs(numerator * 100 / denominator - reported) <= 0.05000001
}

export function extractSegmentStatistics(source, targetScope) {
  if (!source.issuer?.name || !targetScope) return []
  const lines = source.quote.split(/\r?\n/)
  const index = lines.findIndex(line => /\(dollar amounts in\s{2,}20\d{2}\s{2,}20\d{2}\s{2,}\$ change\s{2,}% change\s*$/i.test(line))
  const introduction = lines.slice(Math.max(0, index - 6), index).join(' ')
  if (index < 0 || !/\bnet revenue by reportable segments?\b/i.test(introduction)) return []
  const header = lines.slice(index, index + 3).join('\n').trim()
  if (!/thousands\)/i.test(header) || (header.match(/net revenue/gi) ?? []).length !== 2 ||
      (header.match(/% of total/gi) ?? []).length !== 2) return []
  const [current, previous] = lines[index].match(/20\d{2}/g)
  if (Number(current) !== Number(previous) + 1) return []
  const currency = source.context?.find(row => row.kind === 'currency' && /\breporting currency,\s+the U\.S\. dollar\b/i.test(row.quote))
  if (!currency) return []

  const rows = []
  for (let offset = index + 3; offset < lines.length; offset++) {
    const row = tableRow(lines[offset], lines[offset + 1] ?? '')
    if (!row) break
    rows.push(row)
    if (row.wrapped) offset++
  }
  const totals = rows.find(row => /^total net revenue$/i.test(row.name))
  if (!totals || Number(totals.values[1]) !== 100 || Number(totals.values[3]) !== 100 ||
      [0, 2].some(index => !Number.isSafeInteger(Number(totals.values[index])) || Number(totals.values[index]) <= 0)) return []
  const definitions = [
    ['分部净营收', current, 'USD thousand', '分部净营收金额'],
    ['分部净营收占集团净营收比重', current, '%', '集团净营收 ' + totals.values[0] + ' 千美元'],
    ['分部净营收', previous, 'USD thousand', '分部净营收金额'],
    ['分部净营收占集团净营收比重', previous, '%', '集团净营收 ' + totals.values[2] + ' 千美元'],
    ['分部净营收金额变动', current, 'USD thousand', previous + ' 财年分部净营收'],
    ['分部净营收同比变动率', current, '%', previous + ' 财年分部净营收'],
  ]
  return rows.flatMap(row => {
    if (row === totals || isResidualReportingGroup(row.name)) return []
    const [latest, share, earlier, priorShare, change, yoy] = row.values.map(Number)
    if (!row.values.every((value, i) => i % 2 || Number.isSafeInteger(Number(value))) ||
        latest - earlier !== change || !roundedShare(change, earlier, yoy) ||
        !roundedShare(latest, Number(totals.values[0]), share) ||
        !roundedShare(earlier, Number(totals.values[2]), priorShare)) return []
    const evidence = {
      evidenceId: source.evidenceId, enterprise: source.issuer.name, subject: row.name,
      subjectType: 'OrganizationUnit', sampleFrame: row.name, periodKind: 'historical', relevanceQuote: row.name,
      scopeEntity: row.name,
    }
    const scope = (source.context ?? []).find(item => item.kind === 'scope' &&
      factoryScopeAnchor(source, { ...evidence, scopeContextId: item.id }, targetScope))
    const scopeContextId = scope?.id ?? ''
    if (!factoryScopeAnchor(source, { ...evidence, scopeContextId }, targetScope)) return []
    return definitions.map(([metric, time, unit, denominator], column) => ({
      ...evidence, scopeContextId, metric, time: 'FY' + time, unit, denominator,
      value: row.values[column], valueQuote: row.raw[column], basisQuote: header, statisticRow: row.quote,
      statement: `${row.name} FY${time} ${metric} ${row.values[column]} ${unit}`,
      table: {
        column: column + 1, columnLabel: metric, year: time,
        ...(column >= 4 ? { comparisonYear: previous, comparisonQuote: row.raw[2] } : {}),
        ...(column === 1 || column === 3 ? { denominatorQuote: totals.quote } : {}),
        ...(unit !== '%' ? { currencyAnchor: { locator: currency.locator, quote: currency.quote } } : {}),
      },
    }))
  })
}

export function overlapsSegmentStatistic(fact, table) {
  if (fact.evidenceId !== table.evidenceId || normalizedExcerpt(fact.subject) !== normalizedExcerpt(table.subject)) return false
  const value = normalizeNumeric(fact.value)
  if (!value || !/^[-+]?\d+(?:\.\d+)?$/.test(value)) return false
  return canonicalDecimal(value) === canonicalDecimal(table.value) &&
    (containsExcerpt(table.statisticRow, fact.valueQuote) || containsExcerpt(fact.valueQuote, table.statisticRow))
}
