import { containsExcerpt } from './factory-statistics.mjs'

const heading = /List of executives\s+Position\s+appointment\s+Skills and expertise/i
const yearOf = text => /Annual Report\s+(20\d{2})/i.exec(text)?.[1]
const name = /^\s*\d+\.\s*(?:Mr\.|Mrs\.|Ms\.|Dr\.)\s+([A-Za-z][A-Za-z .'-]+?)\s*$/i
const semiconductor = /\bfor Semiconductor\b/i

export function buildExecutiveRosterContext(pages, locator, targetScope) {
  const local = pages.find(page => page.page === locator.page)
  const cover = pages.find(page => page.page === 1)
  if (!local || !cover || !heading.test(local.text) || !yearOf(cover.text) || !targetScope?.terms?.length) return []
  const business = pages.flatMap(page => page.text.split('\n').flatMap((line, index, lines) => {
    const provider = /^\s*([A-Za-z][A-Za-z0-9 -]{2,70}?) provides integrated circuit \(IC\) assembly and test services/i.exec(line)
    if (!provider || !targetScope.terms.some(term => containsExcerpt(line, term))) return []
    return [{ page: page.page, text: lines.slice(index, index + 2).join('\n').trim(), provider: provider[1] }]
  }))
  if (!business.length) return []
  return [[local, 'executive-roster'], [cover, 'executive-report-cover'], ...business.slice(0, 3).map(row => [row, 'executive-business'])]
    .map(([row, kind]) => ({ id: kind + '-p' + row.page, kind, locator: { kind: 'pdf', page: row.page },
      quote: row.text, ...(row.provider ? { provider: row.provider } : {}) }))
}

function rosterRows(quote) {
  const lines = quote.split('\n')
  const header = lines.findIndex(line => heading.test(line))
  if (header < 0) return []
  const position = lines[header].indexOf('Position') - 2
  const appointment = lines[header].indexOf('appointment') - 2
  const expertise = lines[header].indexOf('Skills and expertise') - 2
  if (!(position > 0 && appointment > position && expertise > appointment)) return []
  const rows = []
  for (let index = header + 1; index < lines.length; index++) {
    const fullName = name.exec(lines[index].slice(0, position))?.[1]?.trim()
    if (!fullName) continue
    const end = lines.findIndex((line, i) => i > index && (name.test(line.slice(0, position)) ||
      /Part 2 Corporate Governance|^#MARKER/i.test(line.trim())))
    const span = lines.slice(index, Math.min(end < 0 ? lines.length : end, index + 12))
    const title = span.map(line => line.slice(position, appointment).trim()).filter(Boolean).join(' ')
      .replace(/\s*\(The highest-ranking executive\)$/i, '')
    if (!semiconductor.test(title)) continue
    const roles = title.split(/,\s*(?=(?:Chief|Executive|Senior|Vice)\b)|\s+and\s+(?=(?:Chief|Executive|Senior|Vice)\b)/i)
      .map(value => value.trim()).filter(Boolean)
    const skills = span.map(line => line.slice(expertise).trim()).filter(Boolean).join(' ')
      .split(/\s*,\s*/).map(value => value.trim()).filter(Boolean)
    if (!roles.some(role => semiconductor.test(role)) || roles.length > 5 ||
        roles.some(role => !/^(?:Chief|Executive|Senior|Vice)\b/i.test(role)) ||
        skills.length > 10 || skills.some(skill => skill.length > 85 || /^(?:#|Part \d)/.test(skill))) continue
    rows.push({ person: fullName, roles, skills, quote: span.join('\n'), column: { position, appointment, expertise } })
  }
  return rows
}

export function extractExecutiveRoster(source) {
  const context = source.context ?? []
  const local = context.find(item => item.kind === 'executive-roster' && item.locator?.page === source.locator?.page)
  const cover = context.find(item => item.kind === 'executive-report-cover')
  const issuer = source.issuer?.name
  const year = cover && yearOf(cover.quote)
  if (!issuer || !year || !local || !containsExcerpt(cover.quote, issuer) || !containsExcerpt(local.quote, source.quote)) return []
  const publisher = issuer.toLowerCase().replace(/\s+/g, ' ').trim()
  const business = context.find(item => {
    const provider = item.provider?.toLowerCase().replace(/\s+/g, ' ').trim()
    return item.kind === 'executive-business' && provider &&
      (publisher === provider || publisher.startsWith(provider + ' '))
  })
  if (!business) return []
  return rosterRows(local.quote).map(row => ({ ...row, local, cover, business, year }))
}
