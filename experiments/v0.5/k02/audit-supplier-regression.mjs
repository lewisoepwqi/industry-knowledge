import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'
import { containsExcerpt } from '../../../src/core/factory-statistics.mjs'

const [run, pdfPath, goldPath] = process.argv.slice(2)
if (!run || !pdfPath || !goldPath) throw new Error('Usage: node audit-supplier-regression.mjs <run> <PDF> <gold candidate>')
const hash = data => createHash('sha256').update(data).digest('hex')
const bytes = readFileSync(join(run, 'compiled.json'))
const compiled = JSON.parse(bytes)
const inputBytes = readFileSync(join(run, 'blind-pages.json'))
if (hash(inputBytes) !== compiled.blindPagesSha256) throw new Error('Input hash mismatch')
const [input] = JSON.parse(inputBytes)
const [result] = compiled.results
if (result.error || result.file !== input.file || result.page !== input.locator.page) throw new Error('Compilation unavailable')
const pdf = readFileSync(pdfPath)
if (hash(pdf) !== input.sha256) throw new Error('Original PDF hash mismatch')
const parsed = parsePdfBuffer(pdf)
if (!parsed.ok) throw new Error('Could not reopen original PDF')
const pages = new Map(parsed.pages.map(page => [page.page, page.text]))
const page = pages.get(result.page)
const targets = new Set()
const goldBytes = readFileSync(goldPath)
for (const row of JSON.parse(goldBytes).entries) {
  if (row.outcome !== 'include' || row.file !== result.file ||
      !row.canonical.ref.includes(':' + result.page + ':')) continue
  const scope = row.canonical.location
  const focus = ['RBA standards', 'Environmental management system', 'Ethics'].find(term => scope.includes(term))
  const site = ['Carsem SZ', 'Carsem M'].find(term => row.canonical.fact.includes(term))
  const fraction = /^\d+\/\d+$/.test(row.canonical.object) ? row.canonical.object : null
  if (focus && site && fraction) targets.add([site, focus, fraction].join('|'))
}
const findings = result.candidates.flatMap(candidate => {
  const anchor = candidate.anchors?.find(anchor => anchor.table?.kind === 'supplier_audit')
  if (!anchor) return []
  const scope = candidate.scopeAnchors.find(row => row.localLocator &&
    row.entity === candidate.subject.name && row.localLocator.page === result.page)
  const { focus, focusResultQuote, denominatorQuote, periodQuote } = anchor.table
  const { value, denominator, unit } = candidate.object.literal
  if (!scope || !containsExcerpt(pages.get(scope.locator.page), scope.quote) ||
      ![scope.localQuote, focusResultQuote, denominatorQuote, periodQuote, anchor.basisQuote]
        .every(quote => containsExcerpt(page, quote)) ||
      !containsExcerpt(focusResultQuote, denominatorQuote) || !containsExcerpt(denominatorQuote, value + '/' + denominator + ' suppliers audited') ||
      unit !== 'suppliers' || !candidate.metric.endsWith(' / ' + focus)) throw new Error('Supplier audit evidence is incomplete')
  return [{ site: candidate.subject.name, focus, value, denominator, period: candidate.scope.reportedTime,
    scopePage: scope.locator.page, key: [candidate.subject.name, focus, value + '/' + denominator].join('|') }]
})
const emitted = new Set(findings.map(row => row.key))
console.log(JSON.stringify({
  mode: 'known_supplier_audit_failure_regression', compiledSha256: hash(bytes), blindPagesSha256: compiled.blindPagesSha256,
  goldCandidateSha256: hash(goldBytes), file: result.file, page: result.page, expectedCoverageFacts: targets.size,
  matchedCoverageFacts: [...targets].filter(key => emitted.has(key)).length,
  unexpectedCoverageFacts: [...emitted].filter(key => !targets.has(key)),
  duplicateCoverageFacts: findings.length - emitted.size,
  reopenedCoverageAnchors: findings.length, findings,
  otherCandidates: result.candidates.length - findings.length,
  deferred: result.deferred.length, modelCalls: compiled.receipts.length,
  modelStageError: result.modelStageError ?? null,
}, null, 2))
