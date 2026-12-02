import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'
import { buildFactoryContext } from '../../../src/core/factory-context.mjs'
import { compileFactoryEvidence } from '../../../src/core/factory-compiler.mjs'
import { containsExcerpt } from '../../../src/core/factory-statistics.mjs'
import { k02TargetScope } from './target-scope.mjs'

const [run, pdfRoot, goldPath] = process.argv.slice(2)
if (!run || !pdfRoot || !goldPath) throw new Error('Usage: node audit-position-evidence.mjs <DSH run> <PDF directory> <gold>')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const compiledBytes = readFileSync(join(run, 'compiled.json'))
const compiled = JSON.parse(compiledBytes)
const data = readFileSync(join(run, 'blind-pages.json'))
if (hash(data) !== compiled.blindPagesSha256) throw new Error('Input hash mismatch')
const [input] = JSON.parse(data)
const [live] = compiled.results
const pdfBytes = readFileSync(join(pdfRoot, input.file))
if (hash(pdfBytes) !== input.sha256 || live.error) throw new Error('Live run or PDF unavailable')
const snap = parsePdfBuffer(pdfBytes)
const pages = new Map(snap.pages.map(row => [row.page, row]))
const page = pages.get(input.locator.page)
if (page.text !== input.pageText) throw new Error('Original row source changed')

const gold = JSON.parse(readFileSync(goldPath))
const expected = new Set(gold.entries.filter(row => row.file === input.file && row.outcome === 'include' &&
  row.canonical.ref.includes(':' + page.page + ':')).map(row => [row.canonical.subject, row.canonical.object].join('|')))
const source = { ...input, evidenceId: live.evidenceId, issuer: { name: 'ChipMOS Technologies' }, quote: page.text }
const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
const replay = context => compileFactoryEvidence({ targetScope: k02TargetScope, executor, evidence: [{ ...source, context }] })
const current = buildFactoryContext(snap.pages, input.locator, page.text, k02TargetScope)
const oraclePages = [21, 22, 27, 28, 109].map(number => pages.get(number))
const oracle = buildFactoryContext(oraclePages, input.locator, page.text, k02TargetScope)
const match = ({ candidates }) => {
  const matches = new Set()
  const positionRows = candidates.filter(row => row.expression?.template_id === 'reported_position_holder')
  for (const row of positionRows) {
    const anchor = row.anchors[0]
    const { person, position } = row.expression.slots
    if (!containsExcerpt(page.text, anchor.quote) ||
        !containsExcerpt(pages.get(anchor.identityProfile.locator.page)?.text, anchor.identityProfile.quote) ||
        !containsExcerpt(pages.get(anchor.businessScope.locator.page)?.text, anchor.businessScope.quote)) {
      throw new Error('One of the three book anchors cannot be reopened')
    }
    if (expected.has([person, position].join('|'))) matches.add([person, position].join('|'))
  }
  return { targetFacts: expected.size, matched: matches.size, positionCandidates: positionRows.length,
    otherCandidates: candidates.length - positionRows.length }
}
const controls = await Promise.all([
  replay(current.filter(row => row.kind !== 'position-evidence')), replay(current), replay(oracle),
])
const power = parsePdfBuffer(readFileSync(join(pdfRoot, 'powertech.pdf'))).pages
const page48 = power.find(row => row.page === 48)
const continued = buildFactoryContext(power, { kind: 'pdf', page: 48 }, page48.text, k02TargetScope)
  .find(row => row.kind === 'continuation')
if (!continued || continued.locator.page !== 49 ||
    !containsExcerpt(power.find(row => row.page === 49)?.text, continued.quote)) throw new Error('Expected continuation cannot be reopened')
console.log(JSON.stringify({
  mode: 'known_position_page_evidence_comparison', compiledSha256: hash(compiledBytes),
  withoutPositionEvidence: match(controls[0]), automaticDocumentSearch: match(controls[1]), humanSelectedSourcePages: match(controls[2]),
  live: { ...match(live), modelStageError: live.modelStageError ?? null },
  crossPageContinuation: { file: 'powertech.pdf', from: 48, to: continued.locator.page, scopeAdmission: false },
}, null, 2))
