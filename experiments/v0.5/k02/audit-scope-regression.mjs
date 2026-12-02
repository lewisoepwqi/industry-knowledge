import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'
import { containsExcerpt } from '../../../src/core/factory-statistics.mjs'

const [runRoot, pdfRoot, priorAuditPath] = process.argv.slice(2)
if (!runRoot || !pdfRoot || !priorAuditPath) throw new Error('Usage: node audit-scope-regression.mjs <run> <PDFs> <prior audit>')
const hash = value => createHash('sha256').update(value).digest('hex')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const bytes = readFileSync(join(runRoot, 'compiled.json'))
const compiled = JSON.parse(bytes)
const frozenBytes = readFileSync(join(runRoot, 'blind-pages.json'))
if (hash(frozenBytes) !== compiled.blindPagesSha256) throw new Error('Frozen context input changed')
const frozen = JSON.parse(frozenBytes)
const baseline = read(priorAuditPath)
const originals = new Map()
const pages = compiled.results.map(result => {
  const input = frozen.find(row => row.file === result.file && row.locator.page === result.page)
  const before = baseline.audit.find(row => row.file === result.file && row.page === result.page)
  if (!input || !before) throw new Error('Missing comparison page')
  if (!originals.has(result.file)) {
    const original = readFileSync(join(pdfRoot, result.file))
    if (hash(original) !== input.sha256) throw new Error('Original document version changed')
    const parsed = parsePdfBuffer(original)
    if (!parsed.ok) throw new Error('Failed to reopen original PDF')
    originals.set(result.file, parsed.pages)
  }
  const byPage = new Map(originals.get(result.file).map(page => [page.page, page.text]))
  const anchors = (result.candidates ?? []).flatMap(row => row.scopeAnchors ?? []).filter(row => row.localLocator)
  const verified = anchors.filter(anchor =>
    anchor.localLocator.page === result.page &&
    anchor.locator.page !== result.page &&
    containsExcerpt(byPage.get(anchor.locator.page), anchor.quote) &&
    containsExcerpt(byPage.get(anchor.localLocator.page), anchor.localQuote) &&
    containsExcerpt(anchor.quote, anchor.entity) && containsExcerpt(anchor.localQuote, anchor.entity))
  if (anchors.length !== verified.length) throw new Error('Cross-page anchor cannot be reopened')
  return {
    file: result.file, page: result.page, labelCount: before.target,
    previousCandidates: before.candidates, candidates: result.candidates?.length ?? 0,
    deferred: result.deferred?.length ?? 0, error: result.error ?? null,
    verifiedBridges: verified.length,
    bridgePages: [...new Set(verified.map(anchor => anchor.locator.page))].sort((a, b) => a - b),
  }
})
console.log(JSON.stringify({
  mode: 'known_cross_page_failure_regression',
  compiledSha256: hash(bytes), blindPagesSha256: compiled.blindPagesSha256, pages,
  modelCalls: compiled.receipts.length,
}, null, 2))
