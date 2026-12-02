import { containsExcerpt } from './factory-statistics.mjs'

const environmentalStart = /\(1\)\s+([A-Z][\w.-]{1,20}) has established an environmental/i
const workplace = /\bSafe Workplace\b/i
const targetTerms = (quote, scope) => scope.terms.some(term => containsExcerpt(quote, term))

export function buildGovernanceEvidence(pages, locator, quote, targetScope, continuation) {
  if (!targetScope?.terms?.length || locator?.kind !== 'pdf') return []
  const environmental = environmentalStart.exec(quote)
  if (environmental && /Environmental Issues/i.test(quote) && continuation?.locator.page === locator.page + 1 &&
      /environmental|sustainability/i.test(continuation.quote) && /production process/i.test(continuation.quote) &&
      containsExcerpt(continuation.quote, environmental[1])) {
    for (const page of pages) {
      if (page.page === locator.page || page.page === continuation.locator.page) continue
      const lines = page.text.split(/\r?\n/)
      const point = lines.findIndex(line => /primarily provides Integrated Circuit/i.test(line))
      if (point < 0) continue
      const business = lines.slice(Math.max(0, point - 2), point + 4).join('\n').trim()
      if (!/company(?:[’']s)? primarily provides/i.test(business) || !targetTerms(business, targetScope)) continue
      return [{ id: 'governance-production-p' + page.page, kind: 'governance-evidence', profile: 'issuer-production',
        locator: { kind: 'pdf', page: page.page }, quote: business, continuation }]
    }
  }
  if (!workplace.test(quote) || !/key manufacturing\s+and R&D sites/i.test(quote) || !/EHS Committee/.test(quote)) return []
  for (const page of pages) {
    if (page.page === locator.page) continue
    const lines = page.text.split(/\r?\n/)
    const point = lines.findIndex(line => /our ball bonder, wedge bonder/i.test(line))
    if (point < 0) continue
    const business = lines.slice(point, point + 29).join('\n').trim()
    if (!/manufacturing and assembly is done at our facility/i.test(business) || !targetTerms(business, targetScope)) continue
    return [{ id: 'governance-sites-p' + page.page, kind: 'governance-evidence', profile: 'key-manufacturing-and-rd-sites',
      locator: { kind: 'pdf', page: page.page }, quote: business }]
  }
  return []
}

function collect(text, patterns) {
  return patterns.flatMap(([kind, pattern]) => {
    const match = pattern.exec(text)
    if (!match) return []
    return [{ kind, quote: match[0], year: /\bin ((?:19|20)\d{2})\b/i.exec(match[0])?.[1] ?? null }]
  })
}

export function extractReportedGovernance(source, targetScope) {
  if (!targetScope || !source.issuer?.name) return []
  const proof = source.context?.find(row => row.kind === 'governance-evidence' && row.locator.page !== source.locator?.page &&
    targetTerms(row.quote, targetScope))
  if (!proof) return []
  const lines = source.quote.split(/\r?\n/)
  if (proof.profile === 'issuer-production') {
    const index = lines.findIndex(line => environmentalStart.test(line))
    const continuation = proof.continuation
    if (index < 0 || !/Environmental Issues/i.test(source.quote) || continuation?.locator.page !== source.locator.page + 1 ||
        !/production process/i.test(continuation.quote) || !/primarily provides Integrated Circuit/i.test(proof.quote)) return []
    const column = lines[index].search(environmentalStart)
    const rawBlock = lines.slice(index).join('\n')
    const text = lines.slice(index).map(line => line.slice(column).trim()).filter(Boolean).join(' ')
    return collect(text, [
      ['environmental_management_system', /\b[A-Z][\w.-]+ has established an environmental management system based on the characteristics of our industry/i],
      ['environmental_certification', /Certification for ISO 14001 environmental management system was obtained in (?:19|20)\d{2}/i],
      ['occupational_safety_certification', /OHSAS 18001 \(now ISO 45001\) occupational safety and health management system in (?:19|20)\d{2}/i],
      ['energy_management_adoption', /began deploying and adopting the ISO\s*50001 energy management system in (?:19|20)\d{2}/i],
      ['reviewed_goals', /Environmental\s+safety and sustainability goals were formulated and periodically reviewed/i],
      ['implemented_measures', /Environmental,\s+safety and health management measures were implemented in accordance with the system/i],
    ]).map(row => ({ ...row, proof, rawBlock, column,
      ...(row.kind === 'occupational_safety_certification' ? { qualification: '披露年份对应 OHSAS 18001，原文同时标注现行标准 ISO 45001。' } : {}) }))
  }
  if (proof.profile !== 'key-manufacturing-and-rd-sites' || !workplace.test(source.quote) ||
      !/manufacturing and assembly is done at our facility/i.test(proof.quote)) return []
  const text = source.quote.replace(/\s+/g, ' ')
  return collect(text, [
    ['site_safety_vision', /The Safety Committee, together with key site and operations leadership responsible for the Company’s workplace safety and health, works together to establish and communicate a vision for the Company’s workplace safety/i],
    ['site_practices', /Each of our key manufacturing and R&D sites have also established Environment, Health and Safety \([“"]EHS[”"]\) practices, objectives and performance targets/i],
    ['site_oversight', /EHS[”"]\) practices, objectives and performance targets, which are overseen by an EHS Committee/i],
    ['site_leadership', /EHS Committee, led by an EHS Manager or a Safety Representative from each key operations function/i],
  ]).filter(row => containsExcerpt(source.quote, row.quote))
    .map(row => ({ ...row, proof }))
}
