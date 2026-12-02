// A bounded parser for ruled photovoltaic disclosure tables. It preserves
// merged value cells as evidence without inventing an entity for their group.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalDecimal, containsExcerpt, normalizedExcerpt, normalizeNumeric } from './factory-statistics.mjs'

const dpi = 144
const scale = dpi / 72
const headerWords = ['Plants', 'Status', 'Installed', 'Generation', 'Reduction']
const headerUnits = ['MW', '10,000 kWh/year', 'tons of CO₂ equivalent/year']
const labels = ['Installed PV Capacity', 'Power Generation', 'Estimated Carbon Reduction']
const hash = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex')
const decode = value => value.replace(/&(?:amp|lt|gt|quot|apos);/g,
  token => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" })[token])

export function hasRuledTableHeader(text) {
  return ['Plants', 'Project Status', 'Installed PV', 'Generation', 'Reduction', '(MW)', 'kWh/year']
    .every(heading => containsExcerpt(text, heading))
}

function parseWords(xml) {
  return [...xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map(([, left, top, right, bottom, label]) => ({
      x: scale * (Number(left) + Number(right)) / 2,
      y: scale * (Number(top) + Number(bottom)) / 2,
      label: decode(label),
    }))
}

function findHeader(words) {
  for (const first of words.filter(word => word.label === headerWords[0])) {
    const headers = [first, ...headerWords.slice(1).map(label => words.find(word =>
      word.label === label && Math.abs(word.y - first.y) < 28 && word.x > first.x))]
    if (headers.every((word, i) => word && (!i || word.x > headers[i - 1].x))) return headers
  }
  return null
}

function readPixmap(bytes) {
  const header = /^P6\s+(\d+) (\d+)\s+255\n/.exec(bytes.subarray(0, 64).toString('ascii'))
  if (!header) return null
  const width = Number(header[1])
  const height = Number(header[2])
  const pixels = bytes.subarray(header[0].length)
  return pixels.length === width * height * 3 ? { width, height, pixels } : null
}

function rulings(pixmap, center, from) {
  const { width, pixels } = pixmap
  const rows = []
  const left = Math.round(center) - 17
  const right = left + 34
  if (left < 0 || right >= width) return rows
  for (let y = from; y < Math.min(pixmap.height, from + 620); y++) {
    let colored = 0
    for (let x = left; x < right; x++) {
      const i = 3 * (y * width + x)
      if (pixels[i + 1] - pixels[i] > 40 && pixels[i + 2] - pixels[i] > 35) colored++
    }
    if (colored > 0.7 * (right - left) && (rows.length === 0 || y - rows.at(-1) > 1)) rows.push(y)
  }
  return rows
}

function textIn(words, left, right, top, bottom) {
  const rows = []
  for (const word of words.filter(word => left < word.x && word.x < right && top < word.y && word.y < bottom)
    .sort((a, b) => a.y - b.y)) {
    const line = rows.at(-1)
    if (line && word.y - line[0].y < 5) line.push(word)
    else rows.push([word])
  }
  return rows.flatMap(row => row.sort((a, b) => a.x - b.x).map(word => word.label)).join(' ')
}

function bindRows(words, image, headers) {
  const left = Math.max(0, headers[0].x - (headers[1].x - headers[0].x) / 2)
  const edges = [left, ...headers.slice(1).map((head, i) => (head.x + headers[i].x) / 2),
    Math.min(image.width, headers[4].x + (headers[4].x - headers[3].x) / 2)]
  const top = Math.ceil(Math.max(...headers.map(header => header.y)))
  const [names, statuses, capacity, generation, reduction] = headers.map(header => rulings(image, header.x, top))
  const start = capacity.find(row => names.includes(row) && statuses.includes(row) && generation.includes(row) && reduction.includes(row))
  if (start == null) return null
  const segments = rows => rows.filter(row => row >= start)
  const metricEdges = segments(capacity)
  if (metricEdges.length < 3 || metricEdges.length > 30 ||
      [generation, reduction].some(rows => segments(rows).join() !== metricEdges.join()) ||
      !metricEdges.every(row => names.includes(row))) return null
  const text = (column, lo, hi) => textIn(words, edges[column], edges[column + 1], lo, hi)
  const headerTop = Math.min(...headers.map(word => word.y)) - 34
  const headings = labels.map((label, i) => ({
    label, unit: headerUnits[i], printed: text(i + 2, headerTop, start + 2),
    headerBoxPx: [edges[i + 2], headerTop, edges[i + 3], start + 2].map(Math.round),
  }))
  if (headings.some(({ unit, printed }) => !containsExcerpt(printed, unit))) return null
  const bands = metricEdges.slice(1).map((bottom, i) => {
    const lo = metricEdges[i]
    const stops = names.filter(row => row >= lo && row <= bottom)
    const members = stops.slice(1).map((hi, index) => ({
      name: text(0, stops[index], hi), boxPx: [edges[0], stops[index], edges[1], hi].map(Math.round),
    }))
    const statusStart = statuses.findLast(row => row <= lo)
    const statusEnd = statuses.find(row => row >= bottom)
    const values = headings.map(({ label, unit, printed, headerBoxPx }, index) => ({
      label, unit, printedHeader: printed, headerBoxPx, value: text(index + 2, lo, bottom),
      boxPx: [edges[index + 2], lo, edges[index + 3], bottom].map(Math.round),
    }))
    const total = members.length === 1 && /^total$/i.test(members[0].name)
    return { subjects: total ? [] : members.map(member => member.name), subjectCells: members, total,
      values, status: text(1, statusStart, statusEnd), top: lo, bottom }
  })
  if (!bands.at(-1)?.total || bands.some(band => (!band.total && !band.subjects.every(Boolean)) ||
      !band.status || band.values.some(cell => !canonicalValue(cell.value)))) return null
  return bands
}

export function readRuledTable(raw, originalHash, physicalPage) {
  if (!Number.isSafeInteger(physicalPage) || physicalPage < 1 || hash(raw) !== originalHash) {
    throw new Error('表格原件与物理页校验失败')
  }
  const dir = mkdtempSync(join(tmpdir(), 'ik-ruled-table-'))
  try {
    const file = join(dir, 'source.pdf')
    writeFileSync(file, raw)
    const page = String(physicalPage)
    const options = { timeout: 15000, maxBuffer: 12 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }
    const xml = execFileSync('pdftotext', ['-f', page, '-l', page, '-bbox-layout', file, '-'], options)
    const words = parseWords(xml.toString('utf8'))
    const heads = findHeader(words)
    if (!heads) return null
    const render = execFileSync('pdftoppm', ['-f', page, '-l', page, '-r', String(dpi), '-singlefile', file], options)
    const image = readPixmap(render)
    const bands = image && bindRows(words, image, heads)
    const heading = image && textIn(words, 0, image.width, 0, 155)
    const label = /^([0-9]+) Plants$/i.exec(image && textIn(words, heads[0].x - 85, heads[0].x + 85, heads[0].y - 12, heads[0].y + 12))
    return bands ? { originalHash, renderHash: hash(render), locator: { kind: 'pdf', page: physicalPage }, dpi, heading, plantCount: label ? Number(label[1]) : null, bands } : null
  } catch (error) {
    if (!error.code && !Number.isInteger(error.status)) throw error
    return null
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function canonicalValue(value) {
  const normalized = normalizeNumeric(value)
  return normalized && /^[-+]?\d+(?:\.\d+)?$/.test(normalized) ? canonicalDecimal(normalized) : null
}

export function conflictingSharedCell(table, fact) {
  if (!table) return false
  const photovoltaic = /installed.*(?:pv|solar)|power generation|carbon reduction|avoided emissions|photovoltaic|光伏|减碳/i.test(fact.metric)
  if (table.unresolved) return photovoltaic
  const value = canonicalValue(fact.value)
  if (!value) return false
  const quotedValues = (fact.valueQuote?.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? []).map(canonicalValue)
  return table.bands.some(band => band.subjects.length > 1 && band.values.some(cell =>
    canonicalValue(cell.value) === value &&
    (photovoltaic || normalizedExcerpt(fact.unit) === normalizedExcerpt(cell.unit) ||
      containsExcerpt(fact.basisQuote, cell.printedHeader) ||
      (quotedValues.includes(value) &&
        band.values.some(other => other !== cell && quotedValues.includes(canonicalValue(other.value)))))))
}

// The manufacturing boundary has to name every row member. General issuer
// relevance is established independently from the boundary and table itself.
export function photovoltaicTableScope(source, targetScope) {
  const table = source.tableEvidence
  if (!table?.bands || !source.issuer?.name || !targetScope?.terms?.length ||
      table.originalHash !== source.rawHash || table.locator.page !== source.locator?.page) return null
  const reportYear = /\b(20\d{2}) Environmental, Social, and Governance \(ESG\) Report\b/i.exec(table.heading)?.[1]
  const members = table.bands.flatMap(row => row.subjects)
  if (!reportYear || !table.plantCount || members.length !== table.plantCount ||
      table.bands.some(band => band.values.some(cell => !canonicalValue(cell.value))) ||
      new Set(members.map(normalizedExcerpt)).size !== members.length) return null
  const context = source.context ?? []
  const industryProof = context.find(row => row.kind === 'photovoltaic-industry' &&
    containsExcerpt(row.quote, source.issuer.name) &&
    /\b(?:integrated circuit manufacturing|semiconductor manufacturing)\b/i.test(row.quote) &&
    /\bpackaging\b/i.test(row.quote) && /\b(?:final testing|assembly and testing)\b/i.test(row.quote) &&
    (targetScope.terms.some(term => containsExcerpt(row.quote, term)) ||
      (/semiconductor/i.test(targetScope.name) && /packaging/i.test(targetScope.name) && /test/i.test(targetScope.name))))
  const isEightPlants = row => row.kind === 'photovoltaic-boundary' &&
    /\b(?:eight|8) (?:existing|manufacturing) plants\b/i.test(row.quote)
  const boundaries = context.filter(isEightPlants)
  if (!industryProof || members.some(name => !boundaries.some(row => containsExcerpt(row.quote, name)))) return null
  return { reportYear, members, industryProof, boundaries }
}
