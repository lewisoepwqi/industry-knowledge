import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore } from '../../../src/core/store.mjs'
import { createBudgetLedger } from '../../../src/core/budget.mjs'

const [root, goldPath, sealedPath, goldManifestPath] = process.argv.slice(2)
if (!root || !goldPath || !sealedPath) throw new Error('Usage: node audit-blind.mjs <run root> <gold candidate> <new sealed-output path>')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const pageBytes = readFileSync(join(root, 'blind-pages.json'))
const manifest = read(join(root, 'blind-input-manifest.json'))
if (hash(pageBytes) !== manifest.blindPagesSha256) throw new Error('Frozen blind input changed')
if (manifest.visualModel) {
  execFileSync('sha256sum', ['-c', '--status', 'run-inputs.sha256'], { cwd: root })
  if (existsSync(join(root, 'chart.jpg'))) throw new Error('Known-case probe image present in unified run')
}
const pages = JSON.parse(pageBytes)
const failure = join(root, 'failure.json')
const sealedPages = pages.map((page, index) => {
  const path = join(root, 'page-' + (index + 1) + '.json')
  if (!existsSync(path)) throw new Error('Missing compiler page receipt: ' + (index + 1))
  const bytes = readFileSync(path)
  const result = JSON.parse(bytes)
  if (result.file !== page.file || result.page !== page.locator.page) throw new Error('Compiler output page mismatch')
  return { sha256: hash(bytes), result }
})
const store = openQueryStore(join(root, 'blind.sqlite'))
let sealed
try {
  const receipts = store.db.prepare(
    "SELECT payload_json FROM events WHERE event_type='model_dispatch_receipt' ORDER BY seq"
  ).all().map(row => JSON.parse(row.payload_json))
  sealed = {
    blindInput: manifest, pinnedInputsSha256: hash(readFileSync(join(root, 'run-inputs.sha256'))),
    finalizerFailure: existsSync(failure) ? read(failure) : null,
    sealedPages, receipts,
    usage: createBudgetLedger({ db: store.db, workspaceId: 'workspace:k02' }).usage({ runId: 'run:k02.blind' }),
  }
} finally {
  store.close()
}
// Refuse to overwrite an earlier seal. This happens before reading the labels.
const sealedBytes = JSON.stringify(sealed, null, 2) + '\n'
writeFileSync(sealedPath, sealedBytes, { flag: 'wx' })

if (goldPath === '--seal-only') {
  console.log(JSON.stringify({ sealedOutputSha256: hash(sealedBytes), pages: sealedPages.length, path: sealedPath }))
  process.exit(0)
}
const goldBytes = readFileSync(goldPath)
const goldManifest = read(goldManifestPath ?? new URL('./gold-candidate-manifest.json', import.meta.url))
if (hash(goldBytes) !== goldManifest.candidate_sha256) throw new Error('Unexpected scoring-basis hash')
const gold = JSON.parse(goldBytes)
const counts = new Map()
for (const row of gold.entries) {
  if (row.outcome !== 'include') continue
  const page = Number(row.canonical.ref.split(':')[1])
  const key = row.file + ':' + page
  counts.set(key, (counts.get(key) ?? 0) + 1)
}
const audit = sealedPages.map(({ result }) => {
  const target = counts.get(result.file + ':' + result.page) ?? 0
  const candidates = new Set((result.candidates ?? []).map(row => row.id)).size
  return {
    file: result.file, page: result.page, target, candidates,
    deferred: result.deferred?.length ?? 0, error: result.error ?? null,
    maxPossibleMatches: Math.min(target, candidates), elapsedMs: result.elapsedMs,
  }
})
const sum = key => audit.reduce((total, row) => total + row[key], 0)
if (sum('target') !== gold.outcomes.include) throw new Error('Labels outside frozen pages')
const reported = sealed.receipts.filter(row => Number.isInteger(row.tokens?.totalTokens))
const known = reported.filter(row => row.usageKnown === true)
console.log(JSON.stringify({
  sealedOutputSha256: hash(sealedBytes),
  blindPagesSha256: manifest.blindPagesSha256,
  goldCandidateSha256: hash(goldBytes),
  completedPages: audit.length, errorPages: audit.filter(row => row.error).length,
  candidates: sum('candidates'), deferred: sum('deferred'),
  labeledTargetFacts: sum('target'), maxPossibleMatches: sum('maxPossibleMatches'),
  maxPossibleRecall: sum('maxPossibleMatches') / sum('target'),
  modelCalls: sealed.receipts.length, modelCallsWithReportedTokenCount: reported.length,
  modelCallsWithKnownTokenCount: known.length,
  knownTokenTotal: known.reduce((total, row) => total + row.tokens.totalTokens, 0),
  finalizerFailure: sealed.finalizerFailure, audit,
}, null, 2))
