import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore } from '../../../src/core/store.mjs'

const [root] = process.argv.slice(2)
if (!root) throw new Error('Usage: node cost.mjs <m3-workspace>')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const entries = ['T1', 'T2', 'T2-context', 'T3', 'T3-context'].map(label => {
  const dir = join(root, label)
  const profile = readFileSync(join(dir, 'dsh-path'), 'utf8').trim()
  const a = read(join(profile, 'result.json'))
  const task = read(join(dir, 'task.json'))
  const arm = strategy => ({
    elapsedMs: strategy.elapsedMs, modelCalls: strategy.modelCalls, totalTokens: strategy.tokens,
    observedTokens: (strategy.receipts ?? []).reduce((sum, receipt) => sum + (receipt.tokens?.totalTokens ?? 0), 0),
    researchMs: strategy.result?.usage?.research?.durationMs ?? null,
    draftVerificationMs: strategy.result?.usage?.verification?.durationMs ?? null,
    failed: strategy.failure?.code ?? null, gaps: strategy.result?.gaps ?? null,
  })
  if (strategyDatesMismatch(task, a)) throw new Error('Attempt basis or denominator differs')
  return { label, basisReleaseId: a.basisReleaseId, initialStageMs: task.initialStageMs,
    onDemand: arm(a.onDemand), precompiled: { ...arm(a.precompiled), reused: a.precompiled.result.coveredRequired },
    hybrid: { ...arm(a.hybrid), reused: a.hybrid.reusedSlots.length } }
})

function strategyDatesMismatch(task, result) {
  if (task.basisReleaseId !== result.basisReleaseId) return true
  const ids = task.task.slots.map(slot => slot.slotId)
  return [result.onDemand.result, result.hybrid.result].some(arm =>
    arm?.frozenSlotIds.some(id => !ids.includes(id)))
}

const { db, close } = openQueryStore(join(root, 'reference.sqlite'))
try {
  const promotionRows = db.prepare(`SELECT a.call_key, e.payload_json FROM budget_ledger_v2 a
    JOIN events e ON e.event_type='model_dispatch_receipt' AND e.run_id=a.run_id AND
      json_extract(e.payload_json,'$.callKey') LIKE ('model:' || a.ledger_id || ':%')
    WHERE a.subject='agent_invocation' AND a.call_key LIKE 'reference-verification:run:m3.%'
    ORDER BY e.seq`).all()
  const promotion = promotionRows.map(row => {
    const p = JSON.parse(row.payload_json)
    return { callKey: row.call_key, tokens: p.tokens?.totalTokens ?? null, usageKnown: p.usageKnown }
  })
  const time = read(join(root,'T2-repair','promotion-time.json'))
  const verifiedAttempts = ['T2-context', 'T2-repair'].map(label => {
    const verdict = read(join(root,label,'verification.json'))
    return { label, elapsedMs: verdict.usage?.durationMs ?? null, accepted: verdict.decisions.some(d => d.semantic === 'pass' && d.scope === 'pass') }
  })
  const totals = Object.fromEntries(['onDemand','precompiled','hybrid'].map(arm => {
    const slices = entries.map(entry => entry[arm])
    return [arm, {
      elapsedMs: slices.reduce((sum, slice) => sum + slice.elapsedMs, 0),
      totalTokens: slices.some(slice => slice.totalTokens == null) ? null : slices.reduce((sum, slice) => sum + slice.totalTokens,0),
      observedTokens: slices.reduce((sum, slice) => sum + slice.observedTokens, 0),
      effectiveReuseSlots: arm === 'onDemand' ? null : slices.reduce((sum, slice) => sum + slice.reused, 0),
    }]
  }))
  console.log(JSON.stringify({ entries, totals, promotion, verifiedAttempts, time,
    humanReviewMinutes: null, monetaryCost: null }, null, 2))
} finally { close() }
