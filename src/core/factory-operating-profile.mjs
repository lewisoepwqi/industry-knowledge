import { containsExcerpt, normalizedExcerpt } from './factory-statistics.mjs'

const assembly = /\bprovides semiconductor assembly\b/i
const fullService = /\bin the provision of manufacturing assembly and test services for semiconductor\b/i
const packageTest = /\b(?:device|advanced|semiconductor) packaging, final testing\b/i
const fullBusiness = /\b(?:provider of|provides) integrated circuit manufacturing\b/i

export function findOperatingProfiles(pages, targetScope) {
  if (!targetScope?.terms?.some(term => /semiconductor|封测|封装|封裝/i.test(term))) return []
  const profiles = []
  for (const page of pages) {
    const rows = page.text.split('\n')
    for (let index = 0; index < rows.length; index++) {
      const line = rows[index]
      const pieces = rows.slice(index, index + 7)
      if (assembly.test(line)) {
        const start = line.search(assembly)
        const issuerText = line.slice(0, start).trim().split(/\s{3,}/).at(-1)
        const column = issuerText && line.lastIndexOf(issuerText, start)
        if (!issuerText || column < 0 || !/and test services\b/i.test(pieces.map(row => row.slice(column)).join(' '))) continue
        profiles.push({ issuerText, quote: pieces.join('\n'), line: line.slice(column), fromColumn: column, page: page.page })
      } else if (fullBusiness.test(line) || /privately-owned company specializing/i.test(line)) {
        const excerpt = pieces.map(row => row.trim().split(/\s{3,}/)[0]).join(' ')
        if (!fullService.test(excerpt) && !packageTest.test(excerpt)) continue
        const prefix = rows.slice(Math.max(0, index - 3), index)
        const shortName = prefix.map(row => /^\s*About ([A-Z][A-Z0-9-]{2,12})\s*$/.exec(row)?.[1]).find(Boolean)
        profiles.push({ quote: [...(shortName ? prefix : []), ...pieces].join('\n'),
          line: line.trim().split(/\s{3,}/)[0], fromColumn: 0, page: page.page, ...(shortName ? { shortName } : {}) })
      }
      if (profiles.length >= 4) return profiles
    }
  }
  return profiles
}

// Report attribution grounds an issuer's own statements. It does not
// establish a site name, an execution period, or a legal conclusion.
export function issuerOperatingProfile(source, issuer) {
  const key = normalizedExcerpt(issuer)
  const entry = source.context?.find(row => row.kind === 'operating-profile' &&
    row.locator && containsExcerpt(row.quote, row.line) &&
    ['is', 'provides'].some(verb => normalizedExcerpt(row.line).startsWith(key + verb)) &&
    (!row.issuerText || normalizedExcerpt(row.issuerText) === normalizedExcerpt(issuer)))
  return entry ?? null
}

export function findPrintedIssuerAliases(pages) {
  return pages.slice(0, 16).flatMap(page => page.text.split('\n').flatMap(line => {
    const found = /([^()“”"]{5,110})\s*\([“"]([A-Z][A-Z0-9-]{2,12})[”"]\)/.exec(line)
    return found ? [{ quote: line.trim(), namePrefix: found[1].trim(), alias: found[2], page: page.page }] : []
  })).slice(0, 12)
}

export function printedIssuerAliases(source, issuer) {
  const exact = issuer.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp('(?:^|\\s)' + exact + '(?:\\s+(?:Bhd\\.?|Berhad|Ltd\\.?|Limited|Inc\\.?|Co\\.,?\\s*Ltd\\.?))?$', 'i')
  return (source.context ?? []).filter(row => row.kind === 'printed-issuer-alias' && row.locator && pattern.test(row.namePrefix))
}

export function issuerProfileShortName(source) {
  const name = source.issuer?.name
  if (!name) return null
  const profile = issuerOperatingProfile(source, name)
  const stem = name.replace(/\s+Group$/i, '')
  return profile?.shortName && normalizedExcerpt(profile.shortName) === normalizedExcerpt(stem)
    ? { name: profile.shortName, profile } : null
}
