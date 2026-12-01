import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelBudget } from '../../../../src/providers/model-budget.mjs'
import { createAgentExecutor } from '../../../../src/providers/agent-executor.mjs'
import { createBudgetLedger } from '../../../../src/core/budget.mjs'
import { setup, WS, RUN, TASK } from '../p2a1/fixture.mjs'

test('real-request budget blocks a second model dispatch inside a single agent activation', async () => {
  const { db, close } = setup()
  try {
    db.prepare('UPDATE research_specs SET budget_json=? WHERE task_id=?')
      .run('{"max_model_calls":1,"max_agent_invocations":4}', TASK)
    const budget = createBudgetLedger({ db, workspaceId: WS })
    const modelBudget = createModelBudget()
    let dispatches = 0
    let childId
    const stream = sessionId => modelBudget.stream({ sessionId }, async function* () {
      dispatches++
      yield { type: 'finish' }
    })
    const executor = createAgentExecutor({ db, workspaceId: WS, runId: RUN, budget, modelBudget, subagents: {
      startActivation(options) {
        childId = options.childId
        return { result: (async () => {
          try {
            for await (const _ of stream(childId)) {}
            for await (const _ of stream(childId)) {}
          } catch {
            return { stopReason: 'error' }
          }
          return { stopReason: 'completed' }
        })() }
      },
    } })
    await assert.rejects(executor.invoke({ role: 'researcher', presetId: 'ik-researcher', callKey: 'tested' }), { code: 'BUDGET_EXHAUSTED' })
    assert.equal(dispatches, 1)
    await assert.rejects(async () => { for await (const _ of stream(childId)) {} }, { code: 'MODEL_ACTIVATION_CLOSED' })
    for await (const _ of stream('unrelated-session')) {}
    assert.equal(dispatches, 2)
    const usage = budget.usage({ runId: RUN })
    assert.equal(usage.agent_invocations, 1)
    assert.equal(usage.llm_calls_or_unknown, 1)
  } finally {
    close()
  }
})

test('recovery can correlate failed model streams with a provider receipt without storing response bodies', async () => {
  const { createRecovery } = await import('../../../../src/core/recovery.mjs')
  const { db, close } = setup()
  try {
    const budget = createBudgetLedger({ db, workspaceId: WS })
    const modelBudget = createModelBudget()
    const executor = createAgentExecutor({ db, workspaceId: WS, runId: RUN, budget, modelBudget, subagents: {
      startActivation({ childId }) {
        return { result: (async () => {
          for await (const _ of modelBudget.stream({ sessionId: childId, provider: 'demonstration', model: 'example' }, async function* () {
            yield { type: 'finish', reason: { kind: 'error', failure: { code: 'TRANSIENT_PROVIDER_ERROR',
              requestId: 'req-test-failed', message: 'raw error body should not enter the ledger' } } }
          })) {}
          return { stopReason: 'error' }
        })() }
      },
    } })
    await assert.rejects(executor.invoke({ role: 'researcher', presetId: 'ik-researcher', callKey: 'failed' }), { code: 'AGENT_PROVIDER_FAILED' })
    const report = createRecovery({ db, workspaceId: WS }).scan()
    assert.equal(report.modelDispatchesToReconcile.length, 1)
    assert.equal(report.modelDispatchesToReconcile[0].providerRequestId, 'req-test-failed')
    assert.equal(report.modelDispatchesToReconcile[0].provider, 'demonstration')
    assert.doesNotMatch(JSON.stringify(report), /raw error body/)
  } finally {
    close()
  }
})
