import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parsePdfBuffer, verifyQuote } from '../../../src/providers/parser.mjs'
import { buildFactoryContext } from '../../../src/core/factory-context.mjs'
import { buildFactoryTextViews } from '../../../src/core/factory-layout-views.mjs'
import { containsExcerpt } from '../../../src/core/factory-statistics.mjs'
import { k02TargetScope } from './target-scope.mjs'

const [sourceDirectory, outputDirectory, caseId] = process.argv.slice(2)
const cases = JSON.parse(readFileSync(new URL('./evidence-pair-cases.json', import.meta.url), 'utf8'))
const selected = cases.find(row => row.id === caseId)
if (!sourceDirectory || !outputDirectory || !selected) {
  throw new Error('Usage: node prepare-evidence-pair.mjs <PDF directory> <new output directory> <case id>')
}

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const raw = readFileSync(join(sourceDirectory, selected.file))
if (hash(raw) !== selected.sha256) throw new Error('PDF hash differs from frozen case')
const parsed = parsePdfBuffer(raw)
if (!parsed.ok) throw new Error('PDF parsing failed')
const locate = page => {
  const found = parsed.pages.find(row => row.page === page)
  if (!found) throw new Error('Missing physical page: ' + page)
  return found
}
const target = locate(selected.physicalPage)
const locator = { kind: 'pdf', page: target.page }
const context = buildFactoryContext(parsed.pages, locator, target.text, k02TargetScope)
const automatic = {
  file: selected.file, sha256: selected.sha256, locator, pageText: target.text, textHash: hash(target.text),
  firstPageContext: locate(1).text.slice(0, 1600), textViews: buildFactoryTextViews(target.text), context,
}
const required = selected.requiredEvidence.map(({ role, page, from, through }) => {
  const lines = locate(page).text.split('\n')
  const start = lines.findIndex(line => line.includes(from))
  const end = lines.findIndex((line, index) => index >= start && line.includes(through))
  const loc = { kind: 'pdf', page }
  const quote = lines.slice(start, end + 1).join('\n').trim()
  if (start < 0 || end < start || !verifyQuote(parsed, loc, quote).matched) throw new Error('Evidence did not reopen: ' + role)
  const available = page === locator.page ? automatic.pageText : context.filter(item => item.locator?.page === page).map(item => item.quote)
  const spans = Array.isArray(available) ? available : [available]
  return { role, locator: loc, quote, automaticContains: spans.some(span => containsExcerpt(span, quote)) }
})
const supplied = required.filter(item => item.locator.page !== locator.page && !item.automaticContains)
const augmented = { ...automatic, context: [...context, ...supplied.map(({ role, locator, quote }) => ({
  id: 'paired-' + role + '-p' + locator.page, kind: 'scope', locator, quote,
}))] }
mkdirSync(outputDirectory)
for (const [variant, page] of Object.entries({ automatic, augmented })) {
  const folder = join(outputDirectory, variant)
  mkdirSync(folder)
  const data = JSON.stringify([page], null, 2) + '\n'
  writeFileSync(join(folder, 'blind-pages.json'), data)
  // The existing long-page mode selects the same 170-second deadline for both arms.
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({
    sourceCount: 1, sampledPages: 1, mode: 'segment-regression', variant, blindPagesSha256: hash(data),
  }, null, 2) + '\n')
}
console.log(JSON.stringify({
  caseId, physicalPage: locator.page, sourceSha256: selected.sha256, developmentOnly: true,
  required: required.map(({ role, locator, automaticContains }) => ({ role, physicalPage: locator.page, automaticContains })),
  automaticEvidence: context.map(({ kind, locator }) => ({ kind, physicalPage: locator.page })),
  addedExcerpts: supplied.length,
}, null, 2))
