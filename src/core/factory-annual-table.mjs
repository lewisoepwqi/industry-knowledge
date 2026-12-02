import { canonicalDecimal, containsExcerpt, matchesFactoryScope, normalizeNumeric } from './factory-statistics.mjs'

const yearColumn = /^(20\d{2})(\s*\(e\))?$/i
const amount = /^-?\d[\d,]*(?:\.\d+)?$/
const percent = /^-?\d+(?:\.\d+)?%$/
const cells = line => line.trim().split(/\s{2,}/)
const compact = value => value.replaceAll(',', '')

// This parser recognizes consecutive annual amount/YoY columns. A competing
// unit in the header requires explicit prose with the same row and amount.
export function extractAnnualStatistics(source, targetScope) {
  if (!targetScope || !source.issuer?.name) return []
  const lines = source.quote.split(/\r?\n/)
  const index = lines.findIndex(line => {
    const columns = cells(line).slice(1)
    return columns.length >= 4 && columns.length % 2 === 0 && columns.every(
      (cell, position) => position % 2 === 0 ? yearColumn.test(cell) : /^yoy$/i.test(cell))
  })
  if (index < 2) return []
  const header = lines[index].trim()
  // Skip nonconsecutive periods and ambiguous amount bases.
  const years = cells(header).slice(1).filter((_, i) => i % 2 === 0).map(column => yearColumn.exec(column))
  if (years.some((period, i) => i > 0 && Number(period[1]) !== Number(years[i - 1][1]) + 1)) return []
  const unitLine = lines[index - 1].trim()
  const unitMatch = /^unit\s*[:：]\s*(NT\s*\$)\s*(billions|millions|thousands)$/i.exec(unitLine)
  const caption = lines[index - 2].trim()
  if (!unitMatch || !/^20\d{2}[-–]20\d{2}\s+.+(?:industry value|revenue|output)$/i.test(caption)) return []
  const geographicFrame = caption.replace(/^20\d{2}[-–]20\d{2}\s+/, '')
  const prose = lines.slice(0, index - 2).join(' ').replace(/\s+/g, ' ')
  const estimateContext = (source.context ?? []).flatMap(item => item.quote.split(/(?<=\.)\s+/))
    .find(sentence => /\bexpected that the revenue of\b/i.test(sentence) &&
      containsExcerpt(sentence, geographicFrame.split(' ')[0]))
  const estimatedYear = estimateContext?.match(/\bin (20\d{2})\b/i)?.[1]
  const estimateAnchor = estimateContext?.trim().slice(-500)
  const hasCompetingUnit = /^in\s+ntd\s+[mbk]\b/i.test(header) &&
    !new RegExp('^in\\s+ntd\\s+' + unitMatch[2][0] + '\\b', 'i').test(header)

  return lines.slice(index + 1).flatMap(line => {
    const [segment, ...values] = cells(line)
    if (values.length !== years.length * 2 ||
        !matchesFactoryScope(source.quote, segment, targetScope) ||
        !values.every((value, i) => (i % 2 === 0 ? amount : percent).test(value))) return []
    const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const corroboration = new RegExp(escape(segment) +
      '\\s+industry\\s+(?:amounted to|was|will be)\\s+NT\\$([\\d,.]+)\\s+' + unitMatch[2].slice(0, -1) + '\\b', 'i').exec(prose)
    const estimateIndex = estimatedYear ? years.findIndex(year => year[1] === estimatedYear) : -1
    if (hasCompetingUnit && (!corroboration || estimateIndex < 0 ||
        compact(corroboration[1]) !== compact(values[estimateIndex * 2]))) return []
    const sampleFrame = geographicFrame + ' / ' + segment
    return years.flatMap((year, position) => {
      const time = year[1]
      if (time === estimatedYear && year[2]) return [] // Conflicting period labels.
      const periodKind = year[2] ? 'forecast' : time === estimatedYear ? 'estimate' : 'historical'
      // Rows without an explicit or contextual time basis for the reporting
      // year are excluded rather than inferred from release timing.
      if (!estimatedYear && position === years.length - 2 && years.at(-1)[2]) return []
      return [0, 1].map(metricIndex => {
        const growth = metricIndex === 1
        const metric = growth ? '同比增长率' : '产业产值'
        const value = values[position * 2 + metricIndex].replace(/%$/, '')
        const unit = growth ? '%' : 'NT$ ' + unitMatch[2].toLowerCase()
        return {
          evidenceId: source.evidenceId, enterprise: source.issuer.name, subject: sampleFrame, subjectType: 'Industry',
          metric, value, unit, denominator: growth ? '同一产业上一年度产值' : sampleFrame,
          time, periodKind, sampleFrame, relevanceQuote: segment, valueQuote: line.trim(),
          basisQuote: periodKind === 'estimate' ? estimateAnchor : header,
          unitQuote: unitLine, unitCorroborationQuote: hasCompetingUnit ? corroboration[0] : null,
          statement: `${sampleFrame} ${time} ${metric} ${value} ${unit}（${periodKind}）`,
        }
      })
    })
  })
}


export function overlapsAnnualStatistic(fact, table) {
  if (table.evidenceId !== fact.evidenceId) return false
  if (containsExcerpt(table.valueQuote, fact.valueQuote) && containsExcerpt(fact.valueQuote, table.relevanceQuote)) return true
  const value = normalizeNumeric(fact.value)
  const tableValue = normalizeNumeric(table.value)
  if (!value || !tableValue || !/^[+-]?\d+(?:\.\d+)?$/.test(value) || !/^[+-]?\d+(?:\.\d+)?$/.test(tableValue)) return false
  const sameMetric = table.unit === '%' ? /yoy|growth|增长|增率|同比/i.test(fact.metric) : /revenue|industry value|产值/i.test(fact.metric)
  const unit = text => {
    const compact = text.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    const bilingual = /^nt\$((?:billion|million|thousand)s?)\((十亿|百万|千)新台币\)$/.exec(compact)
    if (!bilingual) return compact.replace(/s$/, '')
    const names = { 十亿: 'billion', 百万: 'million', 千: 'thousand' }
    const english = bilingual[1].replace(/s$/, '')
    return english === names[bilingual[2]] ? 'nt$' + english : compact
  }
  return sameMetric && fact.time.trim() === table.time && unit(fact.unit) === unit(table.unit) &&
    canonicalDecimal(value) === canonicalDecimal(tableValue) &&
    (containsExcerpt(fact.subject, table.relevanceQuote) || containsExcerpt(fact.relevanceQuote, table.relevanceQuote))
}
