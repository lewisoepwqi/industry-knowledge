import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { containsExcerpt } from '../../../src/core/factory-statistics.mjs'
import { normalizeFactoryFacts } from '../../../src/core/factory-compiler.mjs'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'
import { k02TargetScope } from './target-scope.mjs'

const [run, original, previousInput, previousStructured] = process.argv.slice(2)
if (!run || !original || !previousInput || !previousStructured) {
  throw new Error('Usage: node audit-segment-regression.mjs <run> <PDF> <previous pages> <previous model fields>')
}
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = readFileSync(join(run, 'compiled.json'))
const live = JSON.parse(bytes)
const input = read(join(run, 'blind-pages.json'))[0]
const result = live.results[0]
if (result.error) throw new Error(JSON.stringify(result.error))
const pdf = readFileSync(original)
if (hash(pdf) !== input.sha256) throw new Error('原件版本不匹配')
const parsed = parsePdfBuffer(pdf)
if (!parsed.ok) throw new Error('无法复开分部统计原件')
const actual = parsed.pages.find(row => row.page === input.locator.page)
if (actual.text !== input.pageText) throw new Error('目标页版式文本不一致')
const archived = read(previousInput).find(row => row.file === input.file && row.locator.page === input.locator.page)
const structured = read(previousStructured)
const evidenceId = structured.statistics[0].evidenceId
const issuer = readFileSync(join(run, 'sources.tsv'), 'utf8').split('\n').map(row => row.split('\t'))
  .find(row => row[0] + '.pdf' === result.file)?.[1]
if (!issuer) throw new Error('发行人目录缺失')
if (archived.pageText !== actual.text || archived.sha256 !== input.sha256) throw new Error('固定提议使用了其他原件版本')

function audit(candidates) {
  const segments = Object.create(null)
  const structuredColumns = Object.create(null)
  const stats = candidates.filter(row => row.claimType === 'statistical' && row.subject.entity_type === 'OrganizationUnit')
  for (const row of stats) {
    const [anchor] = row.anchors
    if (row.scope.organizationUnitId !== row.subject.entity_id ||
        row.scope.enterpriseId === row.subject.entity_id ||
        !row.object.literal.denominator?.trim() ||
        anchor.unitValueLocator.page !== input.locator.page ||
        !containsExcerpt(actual.text, anchor.unitValueRow) ||
        !containsExcerpt(anchor.unitValueRow, row.subject.name) ||
        !containsExcerpt(anchor.unitValueRow, anchor.valueQuote)) throw new Error('候选缺少分部或数值表行绑定')
    for (const scope of row.scopeAnchors.filter(item => item.localLocator)) {
      const source = parsed.pages.find(page => page.page === scope.locator.page)
      if (!containsExcerpt(source?.text, scope.quote) || !containsExcerpt(actual.text, scope.localQuote)) {
        throw new Error('候选无法复开跨页范围锚点')
      }
    }
    if (anchor.table) {
      const { column, currencyAnchor, denominatorQuote, comparisonQuote } = anchor.table
      if (!Number.isInteger(column) || column < 1 || column > 6 ||
          (denominatorQuote && !containsExcerpt(actual.text, denominatorQuote)) ||
          (comparisonQuote && !containsExcerpt(anchor.unitValueRow, comparisonQuote))) throw new Error('表列口径不可复开')
      if (currencyAnchor) {
        const currency = parsed.pages.find(page => page.page === currencyAnchor.locator.page)
        if (!containsExcerpt(currency?.text, currencyAnchor.quote)) throw new Error('币种原文不可复开')
      }
      const positions = structuredColumns[row.subject.name] ??= []
      positions.push(column)
    }
    segments[row.subject.name] = (segments[row.subject.name] ?? 0) + 1
  }
  for (const columns of Object.values(structuredColumns)) columns.sort((a, b) => a - b)
  return { segmentStatistics: stats.length, segments, reopenedRows: stats.length,
    ...(Object.keys(structuredColumns).length ? { structuredColumns } : {}) }
}

const replay = registryVersion => normalizeFactoryFacts({ ...structured, registryVersion,
  evidence: [{ evidenceId, locator: archived.locator, quote: archived.pageText, context: archived.context,
    issuer: { name: issuer } }],
  targetScope: k02TargetScope })
const old = replay('1.2.0')
const newResult = replay('1.3.0')
const comparisonUnit = unit => {
  if (/%|percent|百分/i.test(unit)) return '%'
  if (/^USD thousands?$|^千美元$/i.test(unit)) return 'USD thousand'
  return unit
}
const valueKeys = candidates => candidates.filter(c => c.claimType === 'statistical' && c.subject.entity_type === 'OrganizationUnit')
  .map(c => JSON.stringify([c.subject.name, c.scope.reportedTime.match(/20\d{2}/)?.[0] ?? c.scope.reportedTime,
    comparisonUnit(c.object.literal.unit), c.object.literal.value]))
const priorValues = new Set(valueKeys(newResult.candidates))
const liveValues = valueKeys(result.candidates)
console.log(JSON.stringify({
  mode: 'known_segment_failure_regression', file: result.file, page: result.page,
  compiledSha256: hash(bytes), blindPagesSha256: live.blindPagesSha256,
  previousStructuredSha256: hash(readFileSync(previousStructured)), modelCalls: live.receipts.length,
  registryVersion: result.registryVersion,
  fixedModelOutput: {
    proposals: structured.statistics.length,
    version_1_2: audit(old.candidates), version_1_3: audit(newResult.candidates),
  },
  live: { ...audit(result.candidates), modelStageError: result.modelStageError ?? null, candidates: result.candidates.length, deferred: result.deferred.length,
    previouslyProposedValuesMatched: new Set(liveValues.filter(key => priorValues.has(key))).size,
    unmatchedValueKeys: liveValues.filter(key => !priorValues.has(key)).map(key => JSON.parse(key)) },
}, null, 2))
