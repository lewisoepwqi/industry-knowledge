import { factoryScopeAnchor } from './factory-context.mjs'
import { canonicalDecimal, containsExcerpt, normalizeNumeric } from './factory-statistics.mjs'

const clause = /on ([A-Z][a-z]+ \d{1,2}, 20\d{2}), .*? acquired all of the issued and outstanding shares of ([^“(\n]+?)\s*\([“"]([^”"]+)[”"]/i
const currencyDeclaration = /\breporting currency,\s+the U\.S\. dollar\b|financial statements are denominated in U\.S\. dollars/i
const priceMetrics = /^(goodwill|intangible assets|total purchase price)$/i
const assetMetrics = /^(developed technology|trademarks? and trade\s?names?|customer relationships|total intangible assets)$/i
const amount = /^(?:\$\s*)?(\(?-?\d{1,3}(?:,\d{3})*(?:\.\d+)?\)?)$/

function columns(line) {
  const fields = line.trim().split(/\s{2,}/)
  return fields.reduce((cells, value) => {
    if (cells.at(-1) === '$') cells[cells.length - 1] += ' ' + value
    else cells.push(value)
    return cells
  }, [])
}

export function extractAcquisitionStatistics(source, targetScope) {
  if (!source.issuer?.name || !targetScope) return []
  const lines = source.quote.split(/\r?\n/)
  const introduction = lines.findIndex(line => /the total purchase price was allocated as follows:/i.test(line))
  if (introduction < 0) return []
  const priceHeadingEnd = lines.findIndex((line, index) => index > introduction && /\(in thousands\)/i.test(line))
  const priceHeader = lines.slice(introduction, priceHeadingEnd + 1).join('\n').trim()
  if (priceHeadingEnd < 0 || !/Purchase Price\s+Allocation\s+\(in thousands\)/i.test(priceHeader)) return []
  const context = source.context ?? []
  const previous = context.find(row => row.kind === 'period')
  const acquisition = previous && clause.exec(previous.quote)
  const currency = context.find(row => row.kind === 'currency' && currencyDeclaration.test(row.quote))
  if (!acquisition || !currency) return []
  const [, time, subject, shortName] = acquisition
  const local = lines.find(line => containsExcerpt(line, shortName + "'s standalone contribution"))
  if (!local) return []
  const base = { evidenceId: source.evidenceId, enterprise: source.issuer.name, subject: subject.trim(),
    subjectType: 'Enterprise', time, sampleFrame: subject.trim() + ' acquisition',
    scopeEntity: shortName, relevanceQuote: local.trim() }
  const scope = context.find(row => row.kind === 'scope' && factoryScopeAnchor(source, { ...base, scopeContextId: row.id }, targetScope))
  if (!scope) return []

  function candidate(metric, unit, valueQuote, basisQuote, periodKind, columnLabel) {
    const match = amount.exec(valueQuote)
    if (!match) return null
    return {
      ...base, scopeContextId: scope.id, metric, value: normalizeNumeric(match[1]), unit, periodKind,
      denominator: '收购时点 ' + subject.trim() + ' 的披露口径', valueQuote, basisQuote,
      statement: `${subject.trim()} 收购时点 ${metric} ${normalizeNumeric(match[1])} ${unit}`,
      table: { kind: 'acquisition_allocation', columnLabel,
        transactionAnchor: { locator: previous.locator, quote: acquisition[0] },
        ...(unit === 'USD thousand' ? { currencyAnchor: { locator: currency.locator, quote: currency.quote } } : {}) },
    }
  }
  const price = []
  for (const line of lines.slice(priceHeadingEnd + 1)) {
    if (!line.trim()) break
    const values = columns(line)
    const [label, figure] = values
    if (priceMetrics.test(label) && figure && values.length === 2) price.push(candidate(label, 'USD thousand', figure,
      priceHeader, /^total/i.test(label) ? 'historical' : 'estimate', 'Purchase Price Allocation'))
    if (/^total purchase price$/i.test(label)) break
  }
  const fairHeading = lines.findIndex(line => /fair value\s{2,}life\s*$/i.test(line))
  if (fairHeading <= priceHeadingEnd) return price.filter(Boolean)
  const fairHeader = lines.slice(fairHeading - 1, fairHeading + 2).join('\n').trim()
  if (!/\(in thousands\)\s+\(in years\)/i.test(fairHeader)) return price.filter(Boolean)
  const assets = []
  for (const line of lines.slice(fairHeading + 2)) {
    if (!line.trim()) break
    const values = columns(line)
    const [label, value, life] = values
    if (assetMetrics.test(label) && value && life && values.length === 3) {
      const fair = candidate(label + ' fair value', 'USD thousand', value, fairHeader, 'estimate', 'Fair Value')
      if (fair && (!/^total intangible assets$/i.test(label) || !price.some(row =>
        row?.metric.toLowerCase() === 'intangible assets' && canonicalDecimal(row.value) === canonicalDecimal(fair.value)))) assets.push(fair)
      assets.push(candidate(label + ' estimated useful life', 'years', life, fairHeader, 'estimate', 'Estimated Useful Life'))
    }
    if (/^total intangible assets$/i.test(label)) break
  }
  return [...price, ...assets].filter(Boolean)
}

// A reported acquisition paragraph can describe one acquired technology or
// team. It is a transaction scope under the buyer, not a new legal entity.
export function extractTechnologyTransactionStatistics(source, targetScope) {
  if (!source.issuer?.name || !targetScope) return []
  const text = source.quote.replace(/\s+/g, ' ')
  const report = /\bOn ([A-Z][a-z]+ \d{1,2}, 20\d{2}), ([^,.]{2,55}) acquired from ([^.]+?) its ([^.]+?) for a total purchase price of ([\d,.]+\s+million) (Euros|U\.S\. dollars), equivalent\s+to \$([\d,.]+) million, subject to customary adjustments\./i.exec(text)
  if (!report || !containsExcerpt(source.issuer.name, report[2])) return []
  const section = text.slice(report.index + report[0].length, report.index + report[0].length + 1800)
  const locality = /\bthe results have been included in (.{2,100}? Semiconductor Test segment) from the date of acquisition\b/i.exec(section)
  if (!locality || !factoryScopeAnchor(source, { relevanceQuote: locality[0] }, targetScope)) return []
  const currency = source.context?.find(row => row.kind === 'currency' && currencyDeclaration.test(row.quote))
  if (!currency) return []
  const [basis, time, , seller, perimeter, originalAmount, originalCurrency, usd] = report
  const scope = { evidenceId: source.evidenceId, enterprise: source.issuer.name, subject: source.issuer.name,
    subjectType: 'Enterprise', time, relevanceQuote: locality[0], sampleFrame: perimeter + ' from ' + seller }
  const observed = [{
    ...scope, metric: 'technology acquisition purchase price', value: usd, unit: 'USD million',
    periodKind: 'estimate', denominator: '披露的该次收购总价，仍可能按惯例调整',
    statement: '披露的该次技术收购对价折合 ' + usd + ' 百万美元，可能按惯例调整。',
    valueQuote: 'equivalent to $' + usd + ' million', basisQuote: basis,
    table: { kind: 'technology_acquisition', originalAmount, originalCurrency, currencyAnchor: { locator: currency.locator, quote: currency.quote } },
  }]
  const allocations = /As of the acquisition date, (.{0,1200}?)The fair values of the tangible and identifiable intangible assets acquired and liabilities assumed are based on management's estimates and assumptions/i.exec(section)
  if (!allocations || !containsExcerpt(allocations[1], 'purchase price allocation')) return observed
  const items = [
    ['allocated goodwill', /goodwill of \$([\d,.]+) million/i, 'USD million'],
    ['acquired intangible assets', /(?:acquired )?intangible assets of \$([\d,.]+) million/i, 'USD million'],
    ['intangible assets estimated useful life', /weighted average estimated useful life of ([\d,.]+) years/i, 'years'],
    ['net tangible assets', /\$([\d,.]+) million of net tangible assets/i, 'USD million'],
    ['inventory included in acquired assets', /\$([\d,.]+) million of inventory/i, 'USD million'],
  ]
  return [...observed, ...items.flatMap(([metric, pattern, unit]) => {
    const item = pattern.exec(allocations[1])
    if (!item) return []
    return [{ ...scope, metric, value: item[1], unit, periodKind: 'estimate', denominator: '该次收购日管理层分配估算',
      statement: metric + ' ' + item[1] + ' ' + unit + '（估计）', valueQuote: item[0],
      basisQuote: allocations[0], table: { kind: 'technology_acquisition',
        ...(unit === 'USD million' ? { currencyAnchor: { locator: currency.locator, quote: currency.quote } } : {}) } }]
  })]
}
