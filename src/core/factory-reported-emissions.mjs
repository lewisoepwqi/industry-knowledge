import { containsExcerpt, matchesFactoryScope, normalizedExcerpt, normalizeNumeric } from './factory-statistics.mjs'

const reportTitle = /^(.+?)\s+Sustainability Report\s+(20\d{2})(?:\s+\d+)?$/i
const tableHeader = /^\s*Emissions\s*\(tCO2e\)\s{2,}(20\d{2})\s{2,}(20\d{2})\s*$/i
const valueRow = /^\s*(Scope 3 Emissions|Category (\d{1,2})(?: \(Market-based\))?)\s{2,}([\d,]+)\s{2,}([\d,]+)(?:\s{2,}.*)?$/id
const scope3Heading = /^\s*Scope\s+3\s+(?:GHG\s+)?emissions\s*$/i
const scope3Inventory = /\bour current scope 3 inventory covers categories (\d{1,2}) to (\d{1,2}), as presented above\b/i
const possibleException = /\b(?:exclud\w*|except\w*|only|limited to|outside (?:the|our) boundary|restated|estimated|forecast|not included)\b/i

const linesOf = quote => quote.split(/\r?\n/)
const firstColumn = quote => linesOf(quote).map(line =>
  line.trimEnd().replace(/^ {8,}.*$/, '').trim().split(/\s{3,}/)[0]).join('\n')
const flat = quote => quote.replace(/\s+/g, ' ').trim()

function parseReport(quote) {
  const title = linesOf(quote).slice(0, 4).map(line => reportTitle.exec(line.trim())).find(Boolean)
  if (!title) return null
  return { issuer: title[1], year: title[2] }
}

function parseBoundary(quote, report) {
  const body = firstColumn(quote)
  if (!/^About This Report$/im.test(body) || !/^Reporting Scope$/im.test(body) ||
      !containsExcerpt(body, report.issuer) || !/\bunder its operational control\b/i.test(flat(body))) return null
  const section = body.split(/^Reporting Scope$/im)[1]?.trim().split(/\n\s*\n/)[0]
  const disclosure = flat(section ?? '')
  const period = /^The report covers the calendar year from 1 January to December 31, (20\d{2})\./i.exec(disclosure)
  const coverage = /\bIt includes data and information from the following [^.]{1,90}?(?:business )?entities unless otherwise noted:\s*(.+)\.$/i.exec(disclosure)
  if (period?.[1] !== report.year || !coverage ||
      !/\b(?:Ltd\.?|Limited|LLC|Inc\.?)\b/i.test(coverage[1]) ||
      !/(?:,|\band\b)/i.test(coverage[1])) return null
  return disclosure
}

function parseBusiness(quote, report, targetScope) {
  const lines = linesOf(firstColumn(quote))
  const offset = lines.findIndex(line => normalizedExcerpt(line) === normalizedExcerpt('About ' + report.issuer))
  if (offset < 0) return null
  const text = flat(lines.slice(offset + 1, offset + 8).filter(Boolean).join(' '))
  const sentence = /^[^.]+\./.exec(text)?.[0]
  if (!sentence || !normalizedExcerpt(sentence).startsWith(normalizedExcerpt(report.issuer)) ||
      !/\b(?:specializing|specializing in|specializes in|specialising|specialises in|primarily provides|principally engaged)\b/i.test(sentence) ||
      /\b(?:not|formerly|subsidiary|third.party)\b/i.test(sentence) ||
      !/\bsemiconductor\b/i.test(sentence) ||
      !matchesFactoryScope(sentence, sentence, targetScope)) return null
  return sentence
}

function findTable(quote) {
  const lines = linesOf(quote)
  const index = lines.findIndex(line => tableHeader.test(line))
  const years = tableHeader.exec(lines[index] ?? '')
  if (!years || lines.filter(line => tableHeader.test(line)).length !== 1 ||
      !lines.slice(0, index).some(line => scope3Heading.test(line))) return null
  const rows = lines.slice(index + 1).map(line => valueRow.exec(line)).filter(Boolean)
  return { rows, years, header: lines[index].trim(), belowHeader: lines.slice(index + 1) }
}

function confirmInventory(table, report, quote) {
  if (table.years[2] !== report.year || Number(table.years[1]) + 1 !== Number(report.year) ||
      possibleException.test(quote) || new Set(table.rows.map(row => row[2] ?? 'total')).size !== table.rows.length) return null
  // In a two-column layout the original prose may sit next to the table.
  const right = table.belowHeader.map(line => line.slice(table.header.length)).join('\n')
  const inventory = [flat(right), flat(table.belowHeader.join('\n'))].map(text => scope3Inventory.exec(text)).find(Boolean)
  if (!inventory || Number(inventory[1]) < 1 || Number(inventory[1]) > Number(inventory[2]) ||
      Number(inventory[2]) > 15 ||
      table.rows.some(row => row[2] && (Number(row[2]) < Number(inventory[1]) || Number(row[2]) > Number(inventory[2])))) return null
  return inventory
}

export function buildReportedEmissionsContext(pages, locator, targetScope) {
  if (!targetScope?.terms?.length) return []
  const local = pages.find(page => page.page === locator.page)
  const report = local && parseReport(local.text)
  if (!report || !findTable(local.text)) return []
  const sameReport = pages.filter(page => {
    const title = parseReport(page.text)
    return title?.issuer === report.issuer && title.year === report.year
  })
  const boundaries = sameReport.filter(page => parseBoundary(page.text, report))
  const business = sameReport.find(page => parseBusiness(page.text, report, targetScope))
  return [[local, 'reporting-emissions-table'],
    [boundaries.length === 1 ? boundaries[0] : null, 'reporting-boundary'], [business, 'reporting-business']]
    .filter(([page]) => page).map(([page, kind]) => ({ kind, id: kind + '-p' + page.page, locator: { kind: 'pdf', page: page.page }, quote: page.text.trim() }))
}

// Propose only cells visible in the admitted local excerpt. The normalizer
// applies the same report, boundary, industry and row checks as for model proposals.
export function extractReportedEmissions(source, targetScope) {
  if (!targetScope?.terms?.length || source.locator?.kind !== 'pdf') return []
  const local = source.context?.find(item => item.kind === 'reporting-emissions-table' && item.locator?.page === source.locator.page)
  const table = local && findTable(local.quote)
  if (!table) return []
  const enterprise = source.issuer?.name
  return table.rows.flatMap(row => {
    const valueQuote = row[0].slice(0, row.indices[4][1]).trim()
    if (!enterprise || !containsExcerpt(source.quote, valueQuote)) return []
    const fact = { evidenceId: source.evidenceId, enterprise, subject: enterprise, subjectType: 'Enterprise',
      metric: row[1], value: row[4], valueQuote, time: table.years[2], periodKind: 'historical', unit: 'tCO2e' }
    return matchReportedEmissions(source, fact, targetScope, local, table) ? [fact] : []
  })
}

export function checkReportedEmissions(source, fact, targetScope) {
  if (!targetScope?.terms?.length || source.locator?.kind !== 'pdf') return null
  const local = source.context?.find(row => row.kind === 'reporting-emissions-table' && row.locator?.page === source.locator.page)
  const table = local && findTable(local.quote)
  if (!table || !table.rows.some(row => containsExcerpt(row[0].slice(0, row.indices[4][1]), fact.valueQuote))) return null
  return matchReportedEmissions(source, fact, targetScope, local, table) ??
    { reason: '集团排放表缺少相符的报告范围、业务、期间或行列依据' }
}

function matchReportedEmissions(source, fact, targetScope, local, table) {
  if (!source.issuer?.name || normalizedExcerpt(fact.enterprise) !== normalizedExcerpt(source.issuer.name) ||
      fact.periodKind !== 'historical' || normalizedExcerpt(fact.unit) !== 'tco2e') return null
  const boundary = source.context?.find(row => row.kind === 'reporting-boundary')
  const business = source.context?.find(row => row.kind === 'reporting-business')
  if (!boundary || !business || !containsExcerpt(local.quote, source.quote)) return null
  const report = parseReport(local.quote)
  if (!report || report.year !== fact.time.trim() ||
      normalizedExcerpt(report.issuer) !== normalizedExcerpt(source.issuer.name)) return null
  if (![boundary,business].every(anchor => {
    const title = parseReport(anchor.quote)
    return anchor.locator?.kind === 'pdf' && title?.issuer === report.issuer && title.year === report.year
  })) return null
  const disclosure = parseBoundary(boundary.quote, report)
  const activity = parseBusiness(business.quote, report, targetScope)
  const inventory = confirmInventory(table, report, local.quote)
  if (!disclosure || !activity || !inventory) return null
  const category = /\bcategory\s+(\d{1,2})\b/i.exec(fact.metric)?.[1]
  if (/\bscope\s+[12]\b|\b(?:intensity|change|growth|reduction|percentage|forecast|estimate)\b/i.test(fact.metric)) return null
  if (!category && (!/\bscope 3\b/i.test(fact.metric) || !/\bemissions\b/i.test(fact.metric) ||
      /\bcategor(?:y|ies)\b/i.test(fact.metric) && !new RegExp('\\bcategories\\s+' + inventory[1] + '\\s*(?:to|[-–])\\s*' + inventory[2] + '\\b', 'i').test(fact.metric))) return null
  const row = table.rows.find(item => (item[2] ?? undefined) === category)
  const value = row && normalizeNumeric(row[4])
  const rawRow = row?.[0].slice(0, row.indices[4][1]).trim()
  if (!value || !containsExcerpt(rawRow, fact.valueQuote) || value !== normalizeNumeric(fact.value)) return null
  const subject = normalizedExcerpt(fact.subject)
  const namesIssuer = fact.subjectType === 'Enterprise' && subject === normalizedExcerpt(report.issuer)
  const namesRow = ['Activity', 'Enterprise'].includes(fact.subjectType) && subject === normalizedExcerpt(row[1])
  if (!namesIssuer && !namesRow) return null
  const metric = category ? 'Scope 3 emissions / ' + row[1] : 'Scope 3 emissions / total'
  const sampleFrame = report.issuer + ' reported Scope 3 inventory, Categories ' + inventory[1] + ' to ' + inventory[2]
  return {
    subject: { name: report.issuer, type: 'Enterprise' },
    statistic: { metric, sampleFrame, periodKind: 'historical',
      literal: { value, unit: 'tCO2e', denominator: 'absolute emissions' },
      valueQuote: rawRow, basisQuote: table.header, basisLocator: local.locator },
    statement: [report.issuer, report.year, metric, row[4], 'tCO2e'].join(' '),
    anchor: { evidenceId: source.evidenceId, kind: 'reported-emissions-boundary', rawHash: source.rawHash,
      locator: local.locator, quote: rawRow, inventoryQuote: inventory[0], inventoryPageQuote: local.quote,
      reportingBoundary: { locator: boundary.locator, quote: boundary.quote, disclosure },
      industryEvidence: { locator: business.locator, quote: business.quote, activity } },
  }
}
