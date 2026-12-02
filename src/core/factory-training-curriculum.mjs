import { documentBoundaryNames } from './factory-context.mjs'
import { containsExcerpt, matchesFactoryScope } from './factory-statistics.mjs'

function trainingBoundary(source, targetScope) {
  const quote = source.quote
  if (!source.issuer?.name || !targetScope ||
      !/^\s*sustainability statement\s*$/im.test(quote) || !/^\s*training and education\s*$/im.test(quote)) return {}
  const context = source.context ?? []
  const boundary = context.find(item => item.kind === 'document-boundary')
  const year = /\bannual report\s+(20\d{2})\b/i.exec(quote)?.[1]
  if (!boundary || !year) return {}
  const siteProof = documentBoundaryNames(boundary.quote).flatMap(site => {
    const scope = context.find(item => item.kind === 'scope' &&
      matchesFactoryScope(item.quote, item.quote, targetScope) && containsExcerpt(item.quote, site.name))
    return scope ? [{ name: site.name, boundaryQuote: site.quote, scopeLocator: scope.locator, scopeQuote: scope.quote }] : []
  })
  // The reported curriculum is scoped to the declared sustainability
  // perimeter. Require evidence for every named site before using that scope.
  if (!siteProof.length || siteProof.length !== documentBoundaryNames(boundary.quote).length) return {}
  return { evidenceId: source.evidenceId, issuer: source.issuer.name, year,
    sites: siteProof.map(site => site.name).sort(), locator: source.locator,
    boundary: { locator: boundary.locator, quote: boundary.quote }, siteProof }
}

export function extractTrainingCurriculum(source, targetScope) {
  const proof = trainingBoundary(source, targetScope)
  if (!proof.issuer) return []
  const match = /the training curriculum covers key areas including\s+([^.]+)\./i.exec(source.quote)
  if (!match) return []
  const topics = match[1].replace(/\s+/g, ' ').split(/,\s*/)
    .map(item => item.replace(/^and\s+/i, '').trim())
  if (topics.length < 2 || topics.some(item => !item || item.length > 150)) return []
  return topics.map(item => ({ ...proof, item, quote: match[0] }))
}

export function extractWorkforcePractices(source, targetScope) {
  const proof = trainingBoundary(source, targetScope)
  if (!proof.issuer) return []
  const text = source.quote.replace(/\s+/g, ' ')
  return [
    ['career_development_practice', /providing skills training and career development programs/i],
    ['employee_engagement_practice', /ongoing employee engagement initiatives/i],
    ['training_program_range', /a broad range of fit-for-purpose technical and non-technical training programs/i],
    ['training_focus', /our learning and development approach focuses on strengthening technical competencies/i],
  ].flatMap(([kind, pattern]) => {
    const match = pattern.exec(text)
    return match && containsExcerpt(source.quote, match[0]) ? [{ ...proof, kind, quote: match[0] }] : []
  })
}
