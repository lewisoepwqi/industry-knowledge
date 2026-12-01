// Child process acknowledges dispatch then exits before a result is delivered.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createBudgetLedger } from '../../../src/core/budget.mjs'
import { createAgentExecutor } from '../../../src/providers/agent-executor.mjs'
import { createRecovery } from '../../../src/core/recovery.mjs'

const workspaceId = 'workspace:restart-probe'
const runId = 'run:restart-probe'
const call = { role: 'researcher', presetId: 'ik-researcher', callKey: 'restart-probe:researcher' }
const makeExecutor = (db, startActivation) => createAgentExecutor({
  db, workspaceId, runId, budget: createBudgetLedger({ db, workspaceId }), subagents: { startActivation },
})

if (process.argv[2] === 'child') {
  const { db } = openStore(process.argv[3])
  await makeExecutor(db, () => {
    process.kill(process.pid, 'SIGKILL')
  }).invoke(call)
} else {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'ik-restart-probe-')), 'restart.sqlite')
  const original = openStore(dbPath)
  bootstrapGenesis(original.db, { workspaceId, runId, taskId: 'task:restart-probe', now: new Date().toISOString() })
  original.close()
  const child = spawnSync(process.execPath, [process.argv[1], 'child', dbPath])
  const { db, close } = openStore(dbPath)
  try {
    const recovery = createRecovery({ db, workspaceId }).scan({ now: new Date(Date.now() + 1800000).toISOString() })
    let redispatches = 0
    let replayError
    try {
      await makeExecutor(db, () => { redispatches++; return { result: {} } }).invoke(call)
    } catch (error) {
      replayError = error.code
    }
    const report = { dbPath, childSignal: child.signal, recovery, redispatches, replayError }
    console.log(JSON.stringify(report, null, 2))
    if (child.signal !== 'SIGKILL' || recovery.budgetReaped !== 1 || redispatches !== 0 ||
        replayError !== 'AGENT_RECONCILIATION_REQUIRED') process.exitCode = 1
  } finally {
    close()
  }
}
