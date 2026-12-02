import { containsExcerpt, normalizedExcerpt } from './factory-statistics.mjs'

const titleOf = text => text.split('\n').slice(0, 3).map(line =>
  /^(.+?)\s+Sustainability Report\s+(20\d{2})(?:\s+\d+)?$/i.exec(line.trim())).find(Boolean)
const isRiskPage = text => containsExcerpt(text, 'Climate Risks') &&
  containsExcerpt(text, 'Potential Business and Financial Risks')
const list = value => value.trim().replace(/,\s*and\s+/gi, ', ').split(/\s*,\s*|\s+and\s+/i).filter(Boolean)
function assessmentLocations(quote) {
  const lines = quote.split('\n')
  const phrase = 'Manufacturing and head office sites in'
  const index = lines.findIndex(line => /\bLocations\b/i.test(line) && line.includes(phrase))
  if (index < 0) return []
  const column = lines[index].indexOf(phrase)
  const continuation = lines.slice(index + 1, index + 4).map(line => line.slice(column).trim()).find(Boolean)
  if (!continuation || !continuation.includes(' and ')) return []
  const regions = list(continuation)
  return regions.every(region => /^(?:[A-Z][A-Za-z.'-]*)(?: [A-Z][A-Za-z.'-]*)*$/.test(region)) ? regions : []
}

export function buildRiskAssessmentContext(pages, locator, targetScope) {
  const page = pages.find(row => row.page === locator.page)
  if (!page || !isRiskPage(page.text) || !targetScope?.terms?.length) return []
  const title = titleOf(page.text)
  if (!title) return []
  const sameReport = pages.filter(candidate => {
    const label = titleOf(candidate.text)
    return label?.[1] === title[1] && label[2] === title[2]
  })
  const assessment = sameReport.filter(candidate => containsExcerpt(candidate.text, 'Qualitative Scenario Analysis') &&
    assessmentLocations(candidate.text).length)
  const industry = sameReport.find(candidate => containsExcerpt(candidate.text, title[1]) &&
    /\bin the provision of manufacturing assembly and test services\b/i.test(candidate.text) &&
    targetScope.terms.some(term => containsExcerpt(candidate.text, term)))
  if (assessment.length !== 1 || !industry) return []
  return [[page, 'risk-local-page'], [assessment[0], 'risk-assessment-scope'], [industry, 'risk-industry']]
    .map(([row, kind]) => ({ id: kind + '-p' + row.page, kind, locator: { kind: 'pdf', page: row.page }, quote: row.text }))
}

export function reportedFloodRisk(source, targetScope) {
  if (!source.issuer?.name || !targetScope?.terms?.length || source.locator?.kind !== 'pdf') return []
  const context = source.context ?? []
  const local = context.find(row => row.kind === 'risk-local-page' && row.locator.page === source.locator.page)
  const boundary = context.find(row => row.kind === 'risk-assessment-scope')
  const industry = context.find(row => row.kind === 'risk-industry')
  if (!local || !boundary || !industry || !isRiskPage(local.quote) ||
      !containsExcerpt(local.quote, source.quote) ||
      !targetScope.terms.some(term => containsExcerpt(industry.quote, term))) return []
  const title = titleOf(local.quote)
  const year = title?.[2]
  if (!year || normalizedExcerpt(title[1]) !== normalizedExcerpt(source.issuer.name) ||
      ![boundary, industry].every(item => {
        const proof = titleOf(item.quote)
        return proof?.[1] === title[1] && proof[2] === year
      })) return []
  const inScope = assessmentLocations(boundary.quote)
  if (!inScope.length) return []
  const matchesAreas = areas => areas.length > 0 && areas.every(area =>
    inScope.some(region => normalizedExcerpt(region) === normalizedExcerpt(area)))
  const qualifier = /Based on our qualitative assessment, coastal floods are only material to our operations in ([A-Za-z ]+), while river floods are material to ([A-Za-z ,\s]+?), with flash floods presenting risk across all in-scope sites\./i.exec(local.quote)
  const outlook = /The severity and likelihood of floods is likely to increase materially over time, particularly in the high emission scenario, but also to an\s+extent in the low emission scenario\. For flash and river floods, this is expected to occur material for all future time horizons, however,\s+for coastal floods, the impact is expected to only materialize in the medium- to long-term time horizon/i.exec(local.quote)
  const rows = []
  if (qualifier) {
    const coastal = list(qualifier[1])
    const river = list(qualifier[2].replace(/\s+/g, ' '))
    if (matchesAreas(coastal)) rows.push({ hazard: 'coastal floods', finding: 'material_only', areas: coastal, quote: qualifier[0] })
    if (matchesAreas(river)) rows.push({ hazard: 'river floods', finding: 'material', areas: river, quote: qualifier[0] })
    rows.push({ hazard: 'flash floods', finding: 'risk_in_assessed_sites', areas: inScope, quote: qualifier[0] })
  }
  if (outlook) rows.push(
    { hazard: 'floods', finding: 'outlook', conditions: 'Severity and likelihood expected to rise, more in the high emission scenario and also in the low emission scenario', quote: outlook[0] },
    { hazard: 'flash and river floods', finding: 'outlook', conditions: 'Material impact expected across all future time horizons considered', quote: outlook[0] },
    { hazard: 'coastal floods', finding: 'outlook', conditions: 'Impact expected to materialize in the medium to long term only', quote: outlook[0] },
  )
  return rows.map(row => ({ ...row, local, boundary, industry, year }))
}
