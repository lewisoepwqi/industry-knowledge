import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore } from '../../../src/core/store.mjs'
import { compileFactoryEvidence } from '../../../src/core/factory-compiler.mjs'
import { k02TargetScope } from './target-scope.mjs'

const [priorRun, inputsPath, outputPath] = process.argv.slice(2)
if (!priorRun || !inputsPath || !outputPath) throw new Error('Usage: node replay-compiler.mjs <DSH run> <frozen pages> <new result>')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const currentPages = read(inputsPath)
const previous = read(join(priorRun, 'blind-pages.json'))
const run = read(join(priorRun, 'compiled.json'))
const vault = openQueryStore(join(priorRun, 'blind.sqlite'))
let calls
try {
  calls = new Map(vault.db.prepare("SELECT ledger_id,call_key FROM budget_ledger_v2 WHERE subject='agent_invocation'").all()
    .map(row => [row.ledger_id, row.call_key]))
} finally { vault.close() }
const transcripts = new Map()
for (const receipt of run.receipts) {
  const ledgerId = /^model:(.+):\d+$/.exec(receipt.callKey)?.[1]
  const callKey = calls.get(ledgerId)?.split('#')[0]
  if (!callKey || receipt.finishKind !== 'tool-calls' || !/^[a-z0-9-]+$/i.test(receipt.sessionId)) continue
  const path = join(priorRun, 'sessions', '_no-cwd', receipt.sessionId, 'session.v4.jsonl.zstd')
  const text = execFileSync('zstdcat', [path], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  for (const row of text.matchAll(/"arguments":("(?:[^"\\]|\\.)*")/g)) {
    try {
      const value = JSON.parse(JSON.parse(row[1]))
      if (Array.isArray(value?.facts) && Array.isArray(value.statistics) && Array.isArray(value.gaps)) {
        transcripts.set(callKey, value)
      }
    } catch { /* Terminal session records can include partial tool arguments. */ }
  }
}

const names = new Map(readFileSync(join(priorRun, 'sources.tsv'), 'utf8').trim().split('\n')
  .map(line => line.split('\t')).map(([name, issuer]) => [name + '.pdf', issuer]))
const results = []
for (const page of currentPages) {
  const index = previous.findIndex(row => row.file === page.file && row.locator.page === page.locator.page &&
    row.textHash === page.textHash && row.sha256 === page.sha256)
  if (index < 0) throw new Error('Original sampled page changed')
  const evidenceId = 'ev:k02.blind.' + (index + 1)
  const argumentsValue = transcripts.get('k02-blind:' + evidenceId)
  let used = 'blank_model_output_after_failure'
  const prior = run.results[index]
  const executor = { async invoke({ schemaValidate }) {
    if (!argumentsValue || !schemaValidate(argumentsValue)) return { structured: { facts: [], statistics: [], gaps: [] } }
    used = 'fixed_model_output'
    return { structured: argumentsValue }
  } }
  const result = await compileFactoryEvidence({ targetScope: k02TargetScope, executor,
    evidence: [{ evidenceId, issuer: { name: names.get(page.file) }, locator: page.locator,
      quote: page.pageText, documentContext: page.firstPageContext, context: page.context, textViews: page.textViews,
      rawHash: 'sha256:' + page.sha256, parsedHash: 'sha256:' + page.textHash }] })
  results.push({ file: page.file, page: page.locator.page, used, priorModelError: prior.error ?? prior.modelStageError ?? null, ...result })
}
writeFileSync(outputPath, JSON.stringify({ mode: 'offline_fixed_model_output_replay', networkCalls: 0,
  inputSha256: hash(readFileSync(inputsPath)), priorRunCompiledSha256: hash(readFileSync(join(priorRun, 'compiled.json'))), results }, null, 2) + '\n', { flag: 'wx' })
