import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore } from '../../../src/core/store.mjs'

const [profileRoot, expectedCallsRaw, expectedResult] = process.argv.slice(2)
const expectedCalls = Number(expectedCallsRaw)
if (!profileRoot || !Number.isSafeInteger(expectedCalls) || !['blocked', 'draft'].includes(expectedResult)) {
  throw new Error('Usage: node model-budget-audit.mjs <isolated-profile-dir> <calls> <blocked|draft>')
}
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const stage = read(join(profileRoot, 'staged-reference.json'))
const probe = read(join(profileRoot, 'research-probe.json'))
const root = join(profileRoot, 'sessions', '_no-cwd')
const children = readdirSync(root).flatMap(childId => {
  const path = join(root, childId, 'session.v4.jsonl.zstd')
  const data = execFileSync('zstd', ['-dc', path], { encoding: 'utf8' }).trim().split('\n').map(line => JSON.parse(line))
  const role = data.find(row => row.type === 'agent-preset/selected')?.data.agentPreset
  if (!['ik-researcher', 'ik-verifier'].includes(role)) return []
  return [{
    childId, role, sessionArtifact: path,
    terminal: data.filter(row => row.type === 'turn/end').map(row => row.data.reason.kind),
    modelMessages: data.filter(row => row.type === 'assistant/message' && row.data.usage).length,
  }]
})
const { db, close } = openQueryStore(join(stage.workspaceDir, 'reference.sqlite'))
try {
  const ledger = db.prepare('SELECT subject, status, call_key, reserved_amount, settled_amount, usage_known FROM budget_ledger_v2 WHERE run_id=? ORDER BY rowid')
    .all(stage.runId)
  const events = db.prepare("SELECT event_type,payload_json FROM events WHERE run_id=? AND event_type IN ('model_dispatch_receipt','agent_model_budget_blocked') ORDER BY seq")
    .all(stage.runId).map(row => ({ event: row.event_type, payload: JSON.parse(row.payload_json) }))
  const result = {
    model: probe.model, researchError: probe.research.error ?? null,
    findings: probe.research.value?.findings?.length ?? 0,
    replayMatches: !!probe.research.value && JSON.stringify(probe.research.value) === JSON.stringify(probe.replay.value),
    children, ledger, events,
  }
  console.log(JSON.stringify(result, null, 2))
  const allocations = ledger.filter(row => row.subject === 'llm_call')
  const messages = children.reduce((sum, row) => sum + row.modelMessages, 0)
  if (allocations.length !== expectedCalls || messages !== expectedCalls) process.exitCode = 1
  if (expectedResult === 'blocked' && (!probe.research.isError ||
      !events.some(row => row.event === 'agent_model_budget_blocked' && row.payload.errorCode === 'BUDGET_EXHAUSTED') ||
      children.find(row => row.role === 'ik-verifier')?.modelMessages !== 0)) process.exitCode = 1
  if (expectedResult === 'draft' && (result.findings < 1 || !result.replayMatches)) process.exitCode = 1
} finally {
  close()
}
