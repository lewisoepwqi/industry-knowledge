import { containsExcerpt, normalizedExcerpt } from './factory-statistics.mjs'

const trainingHead = 'Foundational Safety Training for All'
const trainingRight = 'Job-Specific and Hazard-Based Training'
const performanceHead = /^\s*Sustainability Performance Highlights\s*$/im
const yearOf = text => /financial\s+year ended 31 December (20\d{2})/i.exec(text)?.[1]
const groupLabel = text => text.split('\n').slice(0, 4).map(line =>
  /^(.+?)\s+Sustainability Report\s+(20\d{2})(?:\s+\d+)?$/i.exec(line.trim())).find(Boolean)
const flat = text => text.replace(/\s+/g, ' ').trim()

function reportedBaseline(text) {
  const lines = text.split('\n')
  const index = lines.findIndex(line => /^\s*Reduction against\b/i.test(line))
  if (index < 0) return null
  const prefix = lines.slice(Math.max(0, index - 11), index)
  const headers = prefix.map(line => line.match(/\bFY20\d{2}\b/g) ?? []).find(tokens => tokens.length === 4)
  const baselineYear = /FY(20\d{2})/i.exec(lines.slice(index, index + 2).join(' '))?.[1]
  const values = [...lines[index].matchAll(/(\d+(?:\.\d+)?)%\s+(increase|reduction)/gi)]
  if (!headers || !baselineYear || headers[0] !== 'FY' + baselineYear || values.length !== headers.length - 1) return null
  const context = flat(prefix.join(' '))
  const metric = /GHG Emissions? Intensity\*+/i.test(context) ? 'GHG emission intensity'
    : /Energy Consumption Intensity\*/i.test(context) ? 'energy intensity'
    : /Water Consumption Intensity/i.test(context) ? 'water consumption intensity' : null
  if (!metric) return null
  const emissionScope = metric === 'GHG emission intensity'
    ? /Scope 1 & 2 emissions intensity .{0,100}FY20\d{2}/i.test(flat(text)) ? 'Scope 1 & 2' : null
    : null
  if (metric === 'GHG emission intensity' && !emissionScope) return null
  return { metric, baselineYear, year: headers.at(-1).slice(2), value: values.at(-1)[1],
    direction: values.at(-1)[2].toLowerCase(), ...(emissionScope ? { emissionScope } : {}) }
}

export function buildReportedPerformanceContext(pages, locator, targetScope) {
  const local = pages.find(row => row.page === locator.page)
  if (!local || !targetScope?.terms?.length) return []
  const context = []
  const push = (row, kind) => {
    if (row) context.push({ id: kind + '-p' + row.page, kind, locator: { kind: 'pdf', page: row.page }, quote: row.text })
  }
  if (containsExcerpt(local.text, trainingHead) && containsExcerpt(local.text, trainingRight)) {
    const title = groupLabel(local.text)
    if (!title) return []
    const same = page => {
      const other = groupLabel(page.text)
      return other?.[1] === title[1] && other[2] === title[2]
    }
    const trainingScope = pages.find(page => page.page === local.page - 1 && same(page) &&
      /Safety Training and Competency Development/i.test(page.text) &&
      /facilities in .{10,100}and .{3,30}, all individuals entering/i.test(page.text) &&
      /our production environment/i.test(page.text))
    const business = pages.find(page => same(page) &&
      /\bin the provision of manufacturing assembly and test services\b/i.test(page.text) &&
      targetScope.terms.some(term => containsExcerpt(page.text, term)))
    if (trainingScope && business) {
      push(local, 'safety-local')
      push(trainingScope, 'safety-manufacturing-perimeter')
      push(business, 'safety-industry')
    }
  }
  if (performanceHead.test(local.text)) {
    // Impact reporting and energy accounting can declare different perimeters.
    const scope = pages.filter(page => page.page < local.page &&
      /SCOPE AND BASIS OF SCOPE/i.test(page.text) && yearOf(page.text) &&
      /mainly covers the key operating sites/i.test(page.text) &&
      /scope referred to above is relevant to all sustainability subjects/i.test(page.text))
    if (scope.length !== 1) return context
    const boundary = scope[0]
    const energy = pages.find(page => page.page === boundary.page + 1 &&
      /Reporting scope for energy and greenhouse gas/i.test(page.text) &&
      /consolidated accounting group/i.test(page.text))
    const industry = pages.find(page => /provides semiconductor assembly/i.test(page.text) &&
      /and test services and offers turnkey/i.test(page.text) &&
      targetScope.terms.some(term => containsExcerpt(page.text, term) ||
        normalizedExcerpt(term) === 'semiconductorassembly'))
    if (industry) {
      push(local, 'performance-local')
      push(boundary, 'performance-perimeter')
      push(energy, 'performance-energy-perimeter')
      push(industry, 'performance-industry')
      const water = pages.find(page => /In FY20\d{2}, we achieved (?:an? )?\d+(?:\.\d+)?% reduction in water consumption intensity/i.test(flat(page.text)))
      push(water, 'performance-water-confirmation')
      for (const page of pages.filter(row => reportedBaseline(row.text))) push(page, 'performance-baseline')
    }
  }
  return context
}

function safetyCards(quote) {
  const lines = quote.split('\n')
  const offset = lines.findIndex(line => line.includes(trainingHead) && line.includes(trainingRight))
  if (offset < 0) return []
  const split = lines[offset].indexOf(trainingRight) - 2
  // The original short-column rows have a shared whitespace gutter. Both
  // halves are processed independently so the adjacent subject cannot leak.
  return [true, false].flatMap(left => {
    const cards = []
    let card
    for (const original of lines.slice(offset + 1)) {
      const line = (left ? original.slice(0, split) : original.slice(split)).replace(/[\u001f•]/g, '').trim()
      if (!line) continue
      const heading = /^([A-Za-z][A-Za-z0-9 -]{4,66}):\s*(.+)$/.exec(line)
      if (heading) {
        card = { title: heading[1], lines: [heading[2]], originals: [original] }
        cards.push(card)
      } else if (card) {
        card.lines.push(line)
        card.originals.push(original)
      }
    }
    return cards.map(card => ({ title: card.title, detail: card.lines.join(' '), quote: card.originals.join('\n'),
      column: { from: left ? 0 : split, to: left ? split : null } }))
  })
}

export function extractSiteTrainingCards(source) {
  const context = source.context ?? []
  const local = context.find(item => item.kind === 'safety-local' && item.locator?.page === source.locator?.page)
  const scope = context.find(item => item.kind === 'safety-manufacturing-perimeter')
  const industry = context.find(item => item.kind === 'safety-industry')
  const title = local && groupLabel(local.quote)
  if (!title || !source.issuer?.name || !containsExcerpt(local.quote, source.quote) ||
      normalizedExcerpt(title[1]) !== normalizedExcerpt(source.issuer.name) ||
      ![scope, industry].every(item => {
        const label = item && groupLabel(item.quote)
        return label?.[1] === title[1] && label?.[2] === title[2]
      })) return []
  const areas = /facilities in ([A-Za-z ,]+?), all individuals entering/i.exec(flat(scope.quote))?.[1]
  if (!areas || !/our production environment/i.test(scope.quote)) return []
  const regions = areas.split(/,\s*(?:and\s+)?|\s+and\s+/).filter(Boolean)
  if (regions.length < 2 || regions.some(name => !/^[A-Z][A-Za-z ]+$/.test(name))) return []
  const cards = safetyCards(local.quote)
  if (cards.length < 3 || cards.some(card => card.detail.length < 16 || card.detail.length > 300)) return []
  return cards.flatMap(card => {
    const { title, detail } = card
    const values = [{ title, detail, normative: /\brequired for\b|\bright to\b/i.test(detail) }]
    if (/\brequired for\b/i.test(detail) && /, managed through the /i.test(detail)) {
      const parts = detail.split(/, (?=managed through the )/i)
      values[0].detail = parts[0]
      values.push({ title, detail: parts[1], normative: false })
    }
    return values.map(value => ({ ...card, ...value, regions, local, scope, industry, year: groupLabel(local.quote)[2] }))
  })
}

const percent = '(\\d+(?:\\.\\d+)?)%'
const missed = new RegExp('^Missed our target of ' + percent + ' reduction in (GHG emission intensity|energy intensity) - FY(20\\d{2}): ' +
  percent + ' (reduction|increased)$', 'i')
const exceeded = new RegExp('^Exceeded our target of ' + percent + ' reduction in (water consumption intensity) by ' + percent + ' reduction$', 'i')
const recycled = new RegExp('^Recycled ' + percent + ' of hazardous waste compared to a target of ' + percent + '$', 'i')

export function extractPerformanceComparisons(source) {
  const contexts = source.context ?? []
  const local = contexts.find(row => row.kind === 'performance-local' && row.locator?.page === source.locator?.page)
  const boundary = contexts.find(row => row.kind === 'performance-perimeter')
  const energy = contexts.find(row => row.kind === 'performance-energy-perimeter')
  const industry = contexts.find(row => row.kind === 'performance-industry')
  const year = boundary && yearOf(boundary.quote)
  if (!local || !year || !source.issuer?.name || !industry ||
      !containsExcerpt(local.quote, source.quote) ||
      !containsExcerpt(boundary.quote, source.issuer.name) || !containsExcerpt(industry.quote, source.issuer.name)) return []
  const section = local.quote.split(performanceHead)[1]?.split(/^\s*Our Environmental Management Approach\s*$/im)[0]
  if (!section || section.length > 1800) return []
  const bases = contexts.filter(row => row.kind === 'performance-baseline').flatMap(proof => {
    const basis = reportedBaseline(proof.quote)
    return basis ? [{ ...basis, proof }] : []
  })
  const findBasis = (metric, value, direction) => bases.find(item => item.metric === metric && item.year === year &&
    Number(item.value) === Number(value) && item.direction === direction)
  const rows = section.split(/(?:^|\n)\s*[•\u001f]\s*/u).map(value => value.trim()).filter(Boolean)
  return rows.flatMap(quote => {
    const text = flat(quote)
    const miss = missed.exec(text)
    const exceed = exceeded.exec(text)
    const recycle = recycled.exec(text)
    if (miss && miss[3] === year && energy &&
        /included in .*consolidated accounting group/i.test(flat(energy.quote))) {
      const difference = miss[5].toLowerCase() === 'increased' ? 'increase' : 'reduction'
      const basis = findBasis(miss[2], miss[4], difference)
      if (!basis || difference === 'reduction' && Number(miss[4]) >= Number(miss[1])) return []
      return [{ metric: miss[2], target: miss[1], value: miss[4], direction: difference, result: 'missed',
        scope: 'applicable entities in the consolidated accounting group', boundary: energy, local, quote, year, industry, basis }]
    }
    const water = contexts.find(row => row.kind === 'performance-water-confirmation')
    const measuredWater = water && /In FY(20\d{2}), we achieved (?:an? )?(\d+(?:\.\d+)?)% reduction in water consumption intensity/i.exec(flat(water.quote))
    const basis = exceed && findBasis(exceed[2], exceed[3], 'reduction')
    if (basis && Number(exceed[3]) > Number(exceed[1]) && measuredWater?.[1] === year &&
        Number(measuredWater[2]) === Number(exceed[3])) return [{
      metric: exceed[2], target: exceed[1], value: exceed[3], direction: 'reduction', result: 'exceeded',
      scope: 'key operating sites covered by the sustainability report', boundary, local, quote, year, industry, confirmation: water, basis,
    }]
    if (recycle && Number(recycle[1]) <= 100 && Number(recycle[2]) <= 100 && Number(recycle[1]) > Number(recycle[2])) return [{
      metric: 'hazardous waste recycling', target: recycle[2], value: recycle[1], direction: 'recycling rate', result: 'exceeded',
      scope: 'key operating sites covered by the sustainability report', boundary, local, quote, year, industry,
    }]
    return []
  })
}

export function extractReportedEnvironmentalGovernance(source) {
  const contexts = source.context ?? []
  const local = contexts.find(row => row.kind === 'performance-local' && row.locator?.page === source.locator?.page)
  const boundary = contexts.find(row => row.kind === 'performance-perimeter')
  const industry = contexts.find(row => row.kind === 'performance-industry')
  const year = boundary && yearOf(boundary.quote)
  if (!local || !year || !source.issuer?.name || !industry ||
      !containsExcerpt(local.quote, source.quote) ||
      !containsExcerpt(boundary.quote, source.issuer.name) || !containsExcerpt(industry.quote, source.issuer.name) ||
      !/^\s*Our Environmental Management Approach\s*$/im.test(local.quote)) return []
  const localText = flat(local.quote)
  const disclosures = [
    ['reported_air_compliance', /Compliant with air emissions laws and regulations/i, true],
    ['reported_water_discharge_compliance', /Compliant with effluents and wastewater discharge regulations/i, true],
    ['precautionary_environmental_practice', /We adopt a precautionary approach to address any potential adverse environmental effects resulting from our operations/i, false],
    ['reported_environmental_certification', /All the Group’s production sites are certified with ISO14001:2015 Environmental Management System/i, false],
    ['reported_environmental_audits', /All the Group’s production sites are certified with ISO14001:2015 Environmental Management System and are subject to regular independent audits, including SAQ, VAP, customer audits, and internal audits/i, false],
    ['environmental_policy_alignment', /It serves as a principal guidance for the environmental management and operations of all sites, in alignment with the RBA Code of Conduct/i, true],
    ['environmental_site_oversight', /The site’s environmental management and performance are overseen by the respective Environmental Working Committee/i, false],
    ['environmental_performance_assessment', /Environmental performance is assessed by the Site Working Committees/i, false],
    ['environmental_board_reporting', /Environmental performance is assessed by the Site Working Committees .{0,20}? and reported annually to the Board through the ESG Committee/i, false],
  ]
  return disclosures.flatMap(([practice, matcher, review]) => {
    const match = matcher.exec(localText)
    if (!match) return []
    const policy = practice === 'environmental_policy_alignment'
      ? /The Group’s environmental management practices are guided by an Environmental Policy[^.]{15,480}\. It serves as a principal guidance for the environmental management and operations of all sites, in alignment with the RBA Code of Conduct/i.exec(localText)
      : null
    if (practice === 'environmental_policy_alignment' && !policy) return []
    const quote = policy?.[0] ?? match[0]
    const detail = practice === 'reported_environmental_audits'
      ? 'Production sites are ' + quote.slice(quote.indexOf('subject to regular independent audits'))
      : practice === 'environmental_board_reporting'
        ? 'Environmental performance is ' + quote.slice(quote.indexOf('reported annually'))
        : quote
    return [{ practice, quote, detail, review, year, local, boundary, industry }]
  })
}
