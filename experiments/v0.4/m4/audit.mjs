import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validateSubmission } from './retrieval.mjs'

const [root, pilotRoot] = process.argv.slice(2)
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'))
const ids = cases.map(question => question.id)
const output = join(root, 'output')
const discovery = read(join(output,'A-discovery.json'))
const complete = read(join(output,'complete.json'))
const rows = ['A','B','C','D'].map(arm => {
  const { contexts } = read(join(output, arm + '-context.json'))
  const result = read(join(output, arm + '-result.json'))
  const sources = new Set(Object.values(contexts).flatMap(items => items.map(row => row.id)))
  const complete = !!result.submission && validateSubmission(result.submission, contexts, ids)
  const observedTokenFloor = result.receipts.reduce((sum, receipt) => sum + (receipt.tokens?.totalTokens ?? 0), 0)
  const tokenUsageKnown = result.ledger.llm_calls_or_unknown !== 'unknown' &&
    result.receipts.every(receipt => Number.isSafeInteger(receipt.tokens?.totalTokens))
  const pilotResult = pilotRoot ? join(pilotRoot,'output',arm+'-result.json') : null
  return {
    arm, complete, failure: result.failure, model: result.model,
    heldOutQuestions: result.submission?.answers.length ?? 0,
    citedContexts: sources.size,
    elapsedMs: result.elapsedMs, modelCalls: result.ledger.llm_calls_or_unknown,
    totalTokens: tokenUsageKnown ? observedTokenFloor : null, observedTokenFloor,
    effectiveReuse: result.effectiveReuse,
    pilot: pilotResult && existsSync(pilotResult) ? (() => {
      const pilot = read(pilotResult)
      return { failure: pilot.failure, modelCalls: pilot.ledger.llm_calls_or_unknown,
        observedTokens: pilot.receipts.reduce((sum, row) => sum + (row.tokens?.totalTokens ?? 0),0) }
    })() : null,
  }
})
const models = new Set(rows.map(row => JSON.stringify(row.model)))
const summary = { basisReleaseId: complete.basisReleaseId, fixedCorpus: complete.fixedCorpus, parsingMs: complete.parsingMs,
  completedArms: rows.filter(row => row.complete).length, modelFixed: models.size === 1,
  realDiscovery: { queries: discovery.discovery.length, successfulQueries: discovery.discovery.filter(q => !q.error).length,
    downloaded: discovery.downloads.filter(x => !x.error).length, failedDownloads: discovery.downloads.filter(x => x.error).length },
  rows, humanScores: null, monetaryCost: null }
console.log(JSON.stringify(summary,null,2))
if (summary.completedArms !== 4 || !summary.modelFixed) process.exitCode = 1
