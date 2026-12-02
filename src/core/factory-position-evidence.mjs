import { containsExcerpt } from './factory-statistics.mjs'

const title = /^(?:(?:Executive |Senior |Assistant )?Vice President|President)\b/i
const name = /^[A-Z][a-z]+(?:-[A-Z][a-z]+)?(?: [A-Z][a-z]+(?:-[A-Z][a-z]+)?){1,3}$/
const functionSuffix = /(?:[A-Z0-9][A-Za-z0-9& -]+ )?(?:Production Group|Operation Manufacturing Center)$/i

function positionRows(quote) {
  if (!/remuneration to president and vice presidents/i.test(quote)) return []
  const year = /\bYear (20\d{2})\s+\(Unit:/i.exec(quote)?.[1]
  if (!year) return []
  return quote.split(/\r?\n/).flatMap(line => {
    const [position, person] = line.trim().split(/\s{2,}/)
    if (!title.test(position ?? '') || !person || !name.test(person)) return []
    return [{ person, position, quote: line.trim(), year }]
  })
}

function findProfiles(pages, targetNames) {
  const profiles = new Map()
  for (const page of pages) {
    const lines = page.text.split(/\r?\n/)
    const header = lines.findIndex(line => /Nationality\s+Gender\s+appointed/i.test(line))
    if (header < 0) continue
    const border = lines[header].indexOf('Nationality')
    let start = -1
    for (let index = header + 1; index < lines.length; index++) {
      const cell = lines[index].slice(0, border).trim()
      if (title.test(cell)) start = cell.includes(',') ? index : -1
      if (!targetNames.has(cell)) continue
      const titleStart = start
      start = -1
      if (titleStart < 0 || index - titleStart > 8) continue
      const role = lines.slice(titleStart, index).map(line => line.slice(0, border).trim())
        .filter(value => value && !/^[-\d]+$/.test(value)).join(' ')
      const split = /^([^,]+),\s*(.+)$/.exec(role)
      if (!split || !functionSuffix.test(split[2])) continue
      const profile = { role: split[1], unit: split[2], locator: { kind: 'pdf', page: page.page },
        quote: lines.slice(titleStart, index + 1).join('\n').trim(), titleColumnEnd: border }
      const options = profiles.get(cell) ?? []
      options.push(profile)
      profiles.set(cell, options)
    }
  }
  return profiles
}

export function buildPositionEvidence(pages, locator, quote, targetScope) {
  if (!targetScope?.terms?.length || locator?.kind !== 'pdf') return []
  const rows = positionRows(quote)
  if (!rows.length) return []
  const profiles = findProfiles(pages, new Set(rows.map(row => row.person)))
  return rows.flatMap(row => {
    const choices = profiles.get(row.person) ?? []
    if (choices.length !== 1) return []
    const [profile] = choices
    if (profile.role.toLowerCase() !== row.position.toLowerCase() || profile.locator.page === locator.page) return []
    // A branch prefix on a manufacturing-center title does not identify
    // branches with each other. It links only the reported kind of work.
    const businessUnit = /Operation Manufacturing Center$/i.test(profile.unit)
      ? 'Operation Manufacturing Center' : profile.unit
    for (const page of pages) {
      if (page.page === locator.page || page.page === profile.locator.page) continue
      const lines = page.text.split(/\r?\n/)
      const index = lines.findIndex(line => containsExcerpt(line, businessUnit))
      if (index < 0) continue
      const window = lines.slice(Math.max(0, index - 10), index + 5).join('\n').trim()
      if (!targetScope.terms.some(term => containsExcerpt(window, term)) ||
          !/business groups|main business|products of assembly|report to/i.test(window)) continue
      return [{ id: 'position-' + row.person.toLowerCase().replace(/\s+/g, '-'), kind: 'position-evidence',
        locator, quote: row.quote, person: row.person, position: row.position, year: row.year,
        profile, business: { locator: { kind: 'pdf', page: page.page }, quote: window, matchedUnit: businessUnit } }]
    }
    return []
  })
}
