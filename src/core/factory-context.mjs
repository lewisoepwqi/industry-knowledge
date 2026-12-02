import { buildExecutiveRosterContext } from './factory-executive-roster.mjs'
import { findOperatingProfiles, findPrintedIssuerAliases } from './factory-operating-profile.mjs'
import { buildReportedPerformanceContext } from './factory-reported-performance.mjs'
import { buildRiskAssessmentContext } from './factory-risk-assessment.mjs'
import { hasRuledTableHeader } from './factory-ruled-table.mjs'
import { buildReportedEmissionsContext } from './factory-reported-emissions.mjs'
import { buildGovernanceEvidence } from './factory-governance-evidence.mjs'
import { buildPositionEvidence } from './factory-position-evidence.mjs'
import { containsExcerpt, matchesFactoryScope, normalizedExcerpt } from './factory-statistics.mjs'

const connecting = new Set(['the', 'to', 'of', 'for', 'in', 'at', 'a', 'and', 'or', 'on', 'by', 'as', 'from', 'with'])
export function isResidualReportingGroup(name) {
  return /^(?:all(?:\s+the)?\s+others?|(?:all\s+)?other(?:\s+(?:operating|reportable))?\s+segments?|others|其他(?:分部)?|其它(?:分部)?|其余(?:分部)?)$/iu.test(
    typeof name === 'string' ? name.normalize('NFKC').trim() : '')
}

const genericEntities = new Set(['company', 'enterprise', 'group', 'issuer', 'equipment', 'industry', 'employees', 'suppliers'])

function phrases(quote) {
  const words = quote.normalize('NFKC').toLowerCase().match(/[a-z]+[a-z0-9-]*/g) ?? []
  return new Set(words.flatMap((word, index) => {
    const next = words[index + 1]
    if (!next || connecting.has(word) || connecting.has(next) || word.length + next.length < 7) return []
    return [word + ' ' + next]
  }))
}

export function documentBoundaryNames(quote) {
  if (!/^\s*Organizational boundary\s*$/im.test(quote) ||
      !/this statement covers the following businesses in its scope/i.test(quote)) return []
  return quote.split(/\r?\n/).flatMap(line => {
    const columns = line.trim().split(/\s{2,}/)
    const name = columns.at(-1)
    return columns.length === 3 && name.length >= 6 && !/^referred to as/i.test(name)
      ? [{ name, quote: line.trim() }] : []
  })
}

function continuedAssessment(quote, nextPage) {
  const columns = ['Assessment Item', 'Implementation Status', 'Summary Explanation']
  const currentLines = quote.split(/\r?\n/).filter(line => line.trim() && !/^\s*-?\d+-?\s*$/.test(line))
  const nextLines = nextPage?.text.split(/\r?\n/).filter(line => line.trim()) ?? []
  if (!columns.every(label => containsExcerpt(currentLines.slice(0, 6).join(' '), label) &&
      containsExcerpt(nextLines.slice(0, 6).join(' '), label))) return null
  const last = currentLines.at(-1)?.trim()
  const start = nextLines.findIndex(line => containsExcerpt(line, 'Summary Explanation')) + 1
  const first = nextLines[start]?.trim()
  if (!last || /[.!?。！？]$/.test(last) || !/^[a-z]/.test(first ?? '')) return null
  return nextLines.slice(0, start + 12).join('\n')
}

function photovoltaicContext(pages, locator) {
  const page = pages.find(row => row.page === locator.page)
  if (!hasRuledTableHeader(page?.text)) return []
  const rows = []
  for (const item of pages) {
    const lines = item.text.split('\n')
    const business = lines.findIndex(line => /(?:provider of|specializ(?:es|ing) in).*(?:integrated circuit manufacturing|semiconductor manufacturing)/i.test(line))
    const boundary = lines.findIndex(line => /(?:\b8 existing plants\b|\beight manufacturing plants\b)/i.test(line))
    if (business >= 0) {
      const quote = lines.slice(business, business + 6).join('\n').trim()
      if (/\bpackaging\b/i.test(quote) && /\b(?:final testing|assembly and testing)\b/i.test(quote)) rows.push({
        id: 'photovoltaic-industry-p' + item.page, kind: 'photovoltaic-industry', locator: { kind: 'pdf', page: item.page }, quote,
      })
    }
    if (boundary >= 0) {
      const details = lines.slice(boundary, boundary + 10)
      const end = details.findIndex((line, index) => index > 0 && /^(?:two plants under construction|Coverage Scope|Report Content)\s*$/i.test(line.trim()))
      const quote = details.slice(0, end < 0 ? undefined : end).join('\n').trim()
      rows.push({ id: 'photovoltaic-boundary-p' + item.page, kind: 'photovoltaic-boundary',
        locator: { kind: 'pdf', page: item.page }, quote })
    }
  }
  return rows
}

export function buildFactoryContext(pages, locator, quote, targetScope) {
  if (locator?.kind !== 'pdf') return []
  const context = []
  const previous = pages.find(page => page.page === locator.page - 1)
  if (previous?.text.trim()) context.push({
    id: 'period-p' + previous.page, kind: 'period', locator: { kind: 'pdf', page: previous.page }, quote: previous.text.slice(-2500),
  })
  const next = pages.find(page => page.page === locator.page + 1)
  const continuation = continuedAssessment(quote, next)
  if (continuation) context.push({
    id: 'continuation-p' + next.page, kind: 'continuation', locator: { kind: 'pdf', page: next.page }, quote: continuation,
  })
  if (/dollar amounts in|purchase price was allocated/i.test(quote)) {
    for (const page of pages) {
      const lines = page.text.split(/\r?\n/)
      const index = lines.findIndex(line => /\breporting currency,\s+the U\.S\. dollar\b|financial statements are denominated in U\.S\. dollars/i.test(line))
      if (index < 0) continue
      context.push({ id: 'currency-p' + page.page, kind: 'currency',
        locator: { kind: 'pdf', page: page.page }, quote: lines[index].trim() })
      break
    }
  }
  if (/^\s*sustainability statement\s*$/im.test(quote)) {
    for (const page of pages) {
      const declaration = /^\s*Organizational boundary\s*$[\s\S]{0,900}?This statement covers the following businesses in its scope:[\s\S]{0,900}?(?=\n\s*Statement of Assurance\s*$)/im.exec(page.text)
      if (!declaration) continue
      context.push({ id: 'boundary-p' + page.page, kind: 'document-boundary',
        locator: { kind: 'pdf', page: page.page }, quote: declaration[0].trim() })
      break
    }
  }
  if (!targetScope?.terms?.length) return context
  for (const profile of findOperatingProfiles(pages, targetScope)) context.push({
    ...profile, id: 'operating-profile-p' + profile.page, kind: 'operating-profile',
    locator: { kind: 'pdf', page: profile.page },
  })
  for (const alias of findPrintedIssuerAliases(pages)) context.push({
    ...alias, id: 'printed-issuer-alias-p' + alias.page + '-' + alias.alias, kind: 'printed-issuer-alias',
    locator: { kind: 'pdf', page: alias.page },
  })
  context.push(...buildReportedPerformanceContext(pages, locator, targetScope))
  context.push(...buildRiskAssessmentContext(pages, locator, targetScope))
  context.push(...photovoltaicContext(pages, locator))
  context.push(...buildReportedEmissionsContext(pages, locator, targetScope))
  context.push(...buildExecutiveRosterContext(pages, locator, targetScope))
  context.push(...buildPositionEvidence(pages, locator, quote, targetScope))
  context.push(...buildGovernanceEvidence(pages, locator, quote, targetScope,
    context.find(item => item.kind === 'continuation')))
  const local = phrases(quote)
  if (!local.size) return context
  const boundary = context.find(item => item.kind === 'document-boundary')
  const names = boundary ? documentBoundaryNames(boundary.quote) : []
  const ranked = []
  for (const page of pages) {
    if (page.page === locator.page || !targetScope.terms.some(term => containsExcerpt(page.text, term))) continue
    const lines = page.text.split(/\r?\n/)
    let best
    for (let index = 0; index < lines.length; index++) {
      if (!targetScope.terms.some(term => containsExcerpt(lines.slice(index, index + 2).join('\n'), term))) continue
      const excerpt = lines.slice(Math.max(0, index - 13), index + 23).join('\n').trim()
      const shared = [...phrases(excerpt)].filter(phrase => local.has(phrase))
      const score = shared.reduce((sum, phrase) => sum + Math.min(phrase.length, 22), 0) +
        100 * names.filter(site => containsExcerpt(excerpt, site.name)).length
      if (score > 0 && (!best || score > best.score)) best = { score, excerpt }
    }
    if (best) ranked.push({ ...best, page: page.page })
  }
  ranked.sort((a, b) => b.score - a.score || a.page - b.page)
  for (const row of ranked.slice(0, 5)) context.push({
    id: 'scope-p' + row.page, kind: 'scope', locator: { kind: 'pdf', page: row.page }, quote: row.excerpt,
  })
  return context
}

export function factoryScopeAnchor(source, fact, targetScope) {
  if (!targetScope) return null
  const view = [ { quote: source.quote }, ...(source.textViews ?? []) ]
    .find(item => containsExcerpt(item.quote, fact.relevanceQuote))
  const layout = view?.kind === 'layout-column' ? {
    textView: { id: view.id, fromColumn: view.fromColumn, toColumn: view.toColumn },
  } : {}
  if (view && matchesFactoryScope(view.quote, fact.relevanceQuote, targetScope)) {
    return { evidenceId: source.evidenceId, locator: source.locator ?? null, quote: fact.relevanceQuote, ...layout }
  }
  const entity = fact.scopeEntity?.trim()
  if (!entity || normalizedExcerpt(entity).length < 6 || genericEntities.has(normalizedExcerpt(entity)) ||
      normalizedExcerpt(entity) === normalizedExcerpt(source.issuer?.name) ||
      targetScope.terms.some(term => normalizedExcerpt(term) === normalizedExcerpt(entity)) ||
      !view || !containsExcerpt(fact.relevanceQuote, entity) ||
      ![fact.subject, fact.object, fact.sampleFrame].some(value => containsExcerpt(value, entity))) return null
  const anchor = source.context?.find(row => row.kind === 'scope' && row.id === fact.scopeContextId)
  if (!anchor || !matchesFactoryScope(anchor.quote, anchor.quote, targetScope) ||
      !containsExcerpt(anchor.quote, entity)) return null
  return { evidenceId: source.evidenceId, locator: anchor.locator, quote: anchor.quote,
    entity, localLocator: source.locator ?? null, localQuote: fact.relevanceQuote, ...layout }
}
