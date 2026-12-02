import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'
import { containsExcerpt } from '../../../src/core/factory-statistics.mjs'

const [run, pdfRoot, goldPath] = process.argv.slice(2)
if (!run || !pdfRoot || !goldPath) throw new Error('Usage: node audit-governance-regression.mjs <run> <PDFs> <gold>')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const hash = data => createHash('sha256').update(data).digest('hex')
const preparedBytes = readFileSync(join(run, 'blind-pages.json'))
const compiledBytes = readFileSync(join(run, 'compiled.json'))
const compiled = JSON.parse(compiledBytes)
if (hash(preparedBytes) !== compiled.blindPagesSha256) throw new Error('Frozen input changed')
const prepared = JSON.parse(preparedBytes)
const gold = read(goldPath)
const pages = compiled.results.map(result => {
  const input = prepared.find(row => row.file === result.file && row.locator.page === result.page)
  const raw = readFileSync(join(pdfRoot, result.file))
  if (result.error || !input || hash(raw) !== input.sha256) throw new Error('Missing output or wrong source')
  const parsed = parsePdfBuffer(raw)
  const pageText = new Map(parsed.pages.map(row => [row.page, row.text]))
  const expected = gold.entries.filter(row => row.file === result.file && row.outcome === 'include' &&
    row.canonicalRef.includes(':' + result.page + ':'))
  const matches = new Set()
  const proofPages = new Set()
  const candidates = result.candidates.filter(row => row.expression?.template_id === 'reported_production_governance')
  for (const row of candidates) {
    const [anchor] = row.anchors
    const { scopeProof, explanationView } = anchor
    const rawPage = pageText.get(anchor.locator.page)
    const local = explanationView ? explanationView.rawBlock.split('\n')
      .map(line => line.slice(explanationView.fromColumn).trim()).join('\n') : rawPage
    if (!containsExcerpt(local, anchor.quote) || explanationView && !containsExcerpt(rawPage, explanationView.rawBlock) ||
        !containsExcerpt(pageText.get(scopeProof.locator.page), scopeProof.quote)) throw new Error('Evidence anchor cannot be reopened')
    proofPages.add(scopeProof.locator.page)
    if (scopeProof.continuation) {
      const next = scopeProof.continuation
      if (!containsExcerpt(pageText.get(next.locator.page), next.quote)) throw new Error('Continuation cannot be reopened')
      proofPages.add(next.locator.page)
    }
    const label = expected.find(item => containsExcerpt(anchor.quote, item.canonical.quote) ||
      containsExcerpt(item.canonical.quote, anchor.quote))
    if (label) matches.add(label.canonicalRef)
  }
  return { file: result.file, page: result.page, targetFacts: expected.length, excerptCorrespondences: matches.size,
    reopened: candidates.length, scopePages: [...proofPages].sort((a, b) => a - b),
    modelStageError: result.modelStageError ?? null }
})
console.log(JSON.stringify({ mode: 'known_governance_page_anchor_regression', semanticScoring: false,
  compiledSha256: hash(compiledBytes), blindPagesSha256: compiled.blindPagesSha256, pages }, null, 2))
