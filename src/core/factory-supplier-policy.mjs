import { documentBoundaryNames, factoryScopeAnchor } from './factory-context.mjs'
import { containsExcerpt, normalizedExcerpt } from './factory-statistics.mjs'

const boundaryHeading = /^\s*Organizational boundary\s*$/im
const boundaryIntroducer = /this statement covers the following businesses in its scope/i
const supplierPolicy = /we require our suppliers to commit to compliance with our (Group Supplier Code of Conduct and\s+Ethics), upholding standards including, but not limited to:/i

export function extractSupplierPolicy(source, targetScope) {
  if (!targetScope || !source.issuer?.name) return []
  const match = supplierPolicy.exec(source.quote)
  if (!match || !/^\s*sustainability statement\s*$/im.test(source.quote)) return []
  const context = source.context ?? []
  const boundary = context.find(row => row.kind === 'document-boundary' &&
    boundaryHeading.test(row.quote) && boundaryIntroducer.test(row.quote))
  if (!boundary) return []
  const sites = documentBoundaryNames(boundary.quote).flatMap(({ name, quote }) => {
    // A site's name must also be present in a scope-bearing page and local
    // audit text. The sustainability boundary does not imply issuer-wide scope.
    const anchor = context.find(row => row.kind === 'scope' && factoryScopeAnchor(source, {
      subject: name, relevanceQuote: name, scopeEntity: name, scopeContextId: row.id,
    }, targetScope))
    const localLine = source.quote.split(/\r?\n/).find(line => containsExcerpt(line, name + ':'))
    if (!anchor || !localLine) return []
    return [{ name, boundaryQuote: quote, scopeLocator: anchor.locator, scopeQuote: anchor.quote, localQuote: localLine.trim() }]
  })
  if (sites.length < 1 || new Set(sites.map(site => normalizedExcerpt(site.name))).size !== sites.length) return []
  const year = /\bannual report\s+(20\d{2})\b/i.exec(source.quote)?.[1]
  if (!year) return []
  const requirements = [{ term: match[1].replace(/\s+/g, ' '), quote: match[0] }]
  let item
  for (const line of source.quote.slice(match.index + match[0].length).trimStart().split(/\r?\n/)) {
    if (!line.trim()) break
    const bullet = /^\s*(?:r|•|▪)\s{2,}(.+)$/.exec(line)
    if (bullet) {
      item = { term: bullet[1].trim(), quote: bullet[1].trim() }
      requirements.push(item)
    } else if (item && /^\s{3,}\S/.test(line)) {
      item.term += ' ' + line.trim()
      item.quote += '\n' + line
    } else break
  }
  return requirements.map(row => ({
    evidenceId: source.evidenceId, issuer: source.issuer.name, year,
    boundary: { locator: boundary.locator, quote: boundary.quote }, sites,
    scopeDeclaration: { locator: source.locator, quote: match[0] },
    sourceLocator: source.locator, clauseQuote: row.quote, term: row.term,
  }))
}

export function extractSupplierProgram(source, verifiedScope) {
  if (!verifiedScope) return { practices: [], statistics: [] }
  const text = source.quote.replace(/\s+/g, ' ')
  const practices = [
    ['supplier communication', /regular communication and updates on relevant policies and compliance with RBA standards/i],
    ['assessment focus', /evaluations or audits of key direct material suppliers, focusing on responsible practices, particularly the environmental, social and governance aspects/i],
    ['assessment standards', /Key direct material suppliers and service providers undergo holistic assessment based on RBA standards and ISO 14001 certified Environmental Management system/i],
    ['assessment applicability', /ISO 14001 certified Environmental Management system\. This applies to both new and existing suppliers/i],
  ].flatMap(([kind, pattern]) => {
    const match = pattern.exec(text)
    return match ? [{ kind, quote: match[0] }] : []
  })
  const shared = /group of (\d+) shared key direct material suppliers, with whom our direct material spending comprises (\d+(?:\.\d+)?)% of the Group’s total direct material procurement/i.exec(text)
  const target = /strategy aims to cover (\d+(?:\.\d+)?)% of the (\d+) suppliers every (\d+-\d+) years/i.exec(text)
  const conflict = /Confirmation of compliance from[^\n]*\n[^\n]*?\b(\d+) suppliers\b/i.exec(source.quote)
  const statistics = []
  if (shared && Number(shared[1]) > 0 && Number(shared[2]) <= 100) {
    statistics.push({ metric: '共享关键直接材料供应商数量', value: shared[1], unit: 'suppliers',
      denominator: '披露的共享关键直接材料供应商群体', quote: shared[0], periodKind: 'historical' })
    statistics.push({ metric: '共享关键供应商直接材料采购占比', value: shared[2], unit: '%',
      denominator: '集团直接材料采购总额', quote: shared[0], periodKind: 'historical' })
  }
  if (target && shared && target[2] === shared[1] && Number(target[1]) <= 100) statistics.push({
    metric: '供应链策略目标覆盖率', value: target[1], unit: '%', denominator: target[2] + ' 家共享关键直接材料供应商',
    quote: target[0], periodKind: 'forecast', cadence: target[3] + ' years',
  })
  if (conflict && containsExcerpt(source.quote, 'Conflict mineral')) statistics.push({
    metric: '已收到冲突矿产合规确认的供应商家数', value: conflict[1], unit: 'suppliers',
    denominator: '披露的收到确认数，原文未给全体分母', quote: conflict[0], periodKind: 'historical',
  })
  return { practices, statistics }
}
