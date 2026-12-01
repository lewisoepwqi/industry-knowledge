import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'

export const name = 'ik-m3-case'
export const inject = ['agentDefaultModel', 'agents', 'subagents']

export function apply(ctx, { taskPath, packagePath, output }) {
  const timer = setTimeout(() => { void run() }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
  async function run() {
    let store
    const parents = []
    try {
      const { task, workspaceDir, workspaceId, basisReleaseId, arms } = JSON.parse(readFileSync(taskPath, 'utf8'))
      const load = source => import(join(packagePath, 'src', source))
      const [{ openStore }, { createRetrieval }, { createReuse }, { createBudgetLedger },
        { createAgentExecutor }, { createResearchEntry }, { createModelBudget }, { createResearchRunner }] = await Promise.all(
        ['core/store.mjs', 'core/retrieval.mjs', 'core/reuse.mjs', 'core/budget.mjs', 'providers/agent-executor.mjs',
          'core/research-entry.mjs', 'providers/model-budget.mjs', 'core/research-runner.mjs'].map(load),
      )
      store = openStore(join(workspaceDir, 'reference.sqlite'))
      const { db } = store
      const model = ctx.agentDefaultModel.currentSelection()
      const modelBudget = createModelBudget()
      const detach = ctx.on('llm/stream', modelBudget.stream)
      ctx.on('dispose', () => detach?.())
      const slots = task.slots.map(slot => ({
        slotId: slot.slotId, question: slot.question, required: true, allowedClaimTypes: ['descriptive'],
        scope: {
          dimensions: { enterprise: { status: 'specified', values: [slot.company] } },
          valid_time: { status: 'specified', valid_from: slot.date, valid_to: slot.date },
        },
      }))
      function existing() {
        const retrieval = createRetrieval({ db, workspaceId })
        const reuse = createReuse({ retrieval, semanticVerifier: ({ slot, candidates }) => ({
          covered: candidates.some(c => c.claimId === task.slots.find(s => s.slotId === slot.slotId)?.claimId && c.revision === 1),
        }) })
        return reuse.gapReport({ spec: { slots }, basisReleaseId })
      }

      const started = performance.now()
      const precompiled = { elapsedMs: 0, result: existing(), modelCalls: 0, tokens: 0 }
      precompiled.elapsedMs = Math.round(performance.now() - started)
      const hybridStart = performance.now()
      const hybridGate = existing()
      const hybridLookupMs = Math.round(performance.now() - hybridStart)

      async function execute(strategy, gate) {
        const start = performance.now()
        const { runId, candidates } = arms[strategy]
        const covered = gate?.slots.filter(slot => slot.sufficient) ?? []
        const open = slots.filter(slot => !covered.some(coveredSlot => coveredSlot.slotId === slot.slotId))
        const budget = createBudgetLedger({ db, workspaceId })
        let result = null
        let failure = null
        if (open.length) {
          try {
            const parent = await ctx.agents.create({ sessionId: randomUUID(), agentOptions: model })
            parents.push(parent)
            const executor = createAgentExecutor({ subagents: ctx.subagents, db, workspaceId, runId, budget, modelBudget })
            const signal = AbortSignal.timeout(65000)
            if (open.length === slots.length) {
              const entry = createResearchEntry({ db, workspaceId, workspaceDir, runId, executor,
                referenceWorkflow: task.id === 'T2' && strategy === 'hybrid' })
              result = await entry.execute({ parent: parent.agent, signal })
            } else {
              const keys = new Set(task.slots.filter(slot => open.some(item => item.slotId === slot.slotId)).flatMap(slot => slot.evidence))
              result = await createResearchRunner({ executor }).runDraft({
                slots: open, evidence: [...keys].map(key => candidates[key]), callKey: 'm3-fallback:' + runId, parent: parent.agent, signal,
              })
            }
          } catch (error) { failure = { code: error.code ?? null, message: error.message } }
        }
        const receipts = db.prepare("SELECT payload_json FROM events WHERE run_id=? AND event_type='model_dispatch_receipt' ORDER BY seq")
          .all(runId).map(row => JSON.parse(row.payload_json))
        const modelCalls = budget.usage({ runId }).llm_calls_or_unknown
        const tokens = receipts.every(row => Number.isSafeInteger(row.tokens?.totalTokens))
          ? receipts.reduce((sum, row) => sum + row.tokens.totalTokens, 0)
          : null
        return {
          elapsedMs: Math.round(performance.now() - start), modelCalls,
          tokens: modelCalls === 'unknown' ? null : tokens, reusedSlots: covered.map(slot => slot.slotId), result, failure, receipts,
        }
      }
      const [onDemand, hybrid] = await Promise.all([execute('on_demand'), execute('hybrid', hybridGate)])
      hybrid.elapsedMs += hybridLookupMs
      writeFileSync(output, JSON.stringify({ taskId: task.id, basisReleaseId, model, onDemand, precompiled, hybridGate, hybrid }, null, 2) + '\n')
    } catch (error) {
      writeFileSync(output, JSON.stringify({ error: { code: error.code ?? null, message: error.message } }, null, 2) + '\n')
    } finally {
      for (const parent of parents) await parent.dispose()
      store?.close()
    }
  }
}
