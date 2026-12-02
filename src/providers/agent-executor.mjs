// src/providers/agent-executor.mjs — P3a-01 / P3a-06 / P3a-09 真实 Agent 执行器
//
// 权威：p3a-integration-plan.md §2 (P3a-01/06/09) + errors.json + compatibility.md §12。
// 纪律：
//   * 强制 provider='spawn'（禁止 fork），保证角色冷启动隔离；
//   * 超时/abort 必须调用 activation.dispose() 并丢弃迟到结果；
//   * 结构化校验失败最多修复重试 1 次，仍失败抛 INVALID_SCHEMA；
//   * 未知 token 用量记 usageKnown=false + budgetMode='counted_with_unknown_usage'，绝不按 0 计。

import { randomUUID } from 'node:crypto'
import { appendEvent } from '../core/store.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

const textOf = (blocks) => {
  if (typeof blocks === 'string') return blocks
  if (!Array.isArray(blocks)) return ''
  return blocks.filter(b => b && b.type === 'text').map(b => b.text).join('')
}

export function createAgentExecutor({
  subagents,
  db,
  workspaceId,
  runId,
  budget = null,
  modelBudget = null,
  maxSchemaRepairRetries = 1,
  defaultTimeoutMs = 30000,
  clock = () => new Date().toISOString(),
}) {
  async function runSingleActivation({ presetId, prompt, parent, timeoutMs, signal, outputSchema, unitId, activationKey }) {
    if (!subagents || typeof subagents.startActivation !== 'function') {
      throw err('PROVIDER_UNAVAILABLE', 'subagents.startActivation 不可用')
    }
    const ac = new AbortController()
    let timedOut = false
    let externalAborted = Boolean(signal?.aborted)

    const onExternalAbort = () => {
      externalAborted = true
      ac.abort(signal.reason)
    }
    if (signal) {
      if (signal.aborted) ac.abort(signal.reason)
      else signal.addEventListener('abort', onExternalAbort, { once: true })
    }
    const timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true
      ac.abort(new Error('DEADLINE_EXCEEDED'))
    }, timeoutMs) : null

    let activation = null
    let tracked = null
    try {
      if (ac.signal.aborted) {
        throw err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED', timedOut ? '调用超时' : '调用已取消')
      }
      const childId = modelBudget ? randomUUID() : undefined
      if (childId) {
        if (!budget) throw err('MODEL_BUDGET_UNAVAILABLE', '缺少模型调用账本')
        tracked = modelBudget.track(childId, { budget, runId, unitId, activationKey: activationKey ?? childId })
      }
      let abortHandler
      const aborted = new Promise((_resolve, reject) => {
        abortHandler = () => reject(err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED',
          timedOut ? '调用超时' : '调用已取消'))
        ac.signal.addEventListener('abort', abortHandler, { once: true })
      })
      try {
        const starting = Promise.resolve(subagents.startActivation({
          provider: 'spawn',
          ...(childId ? { childId } : {}),
          label: presetId,
          prompt: Array.isArray(prompt) ? prompt : [{ type: 'text', text: String(prompt ?? '') }],
          parent,
          delivery: 'caller',
          agentPreset: presetId,
          outputSchema,
          signal: ac.signal,
        })).then(async value => {
          if (ac.signal.aborted) {
            Promise.resolve(value?.result).catch(() => {})
            await value?.dispose?.()
            return null
          }
          return value
        })
        activation = await Promise.race([starting, aborted])
        const result = await Promise.race([activation.result, aborted])
        if (tracked?.failure()) throw tracked.failure()
        if (ac.signal.aborted) throw err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED', '丢弃迟到结果')
        return result
      } finally {
        ac.signal.removeEventListener('abort', abortHandler)
      }
    } finally {
      tracked?.close()
      if (timer) clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onExternalAbort)
      if (activation && typeof activation.dispose === 'function') {
        try { await activation.dispose() } catch { /* ignore */ }
      }
    }
  }

  async function invoke({
    role,
    presetId,
    prompt,
    parent = null,
    unitId = null,
    schemaValidate = null,
    outputSchema = undefined,
    timeoutMs = defaultTimeoutMs,
    signal = null,
    callKey = null,
    onAdmission = null,
  }) {
    const startMs = Date.now()
    let totalTokens = 0
    let usageKnown = true
    let attempts = 0
    let lastResult = null
    let currentPrompt = prompt

    for (let tryIdx = 0; tryIdx <= maxSchemaRepairRetries; tryIdx++) {
      attempts++
      let resId = null
      if (budget) {
        const r = budget.reserve({
          runId,
          unitId,
          subject: 'agent_invocation',
          amount: 1,
          callKey: callKey ? `${callKey}#${attempts}` : null,
        })
        if (r.replayed) throw err('AGENT_RECONCILIATION_REQUIRED', '已有同键调用，须核对既有结果与用量', {
          callKey, ledgerId: r.ledgerId, ledgerStatus: r.status,
        })
        resId = r.ledgerId
      }

      try {
        if (onAdmission) {
          if (!resId) throw err('MODEL_BUDGET_UNAVAILABLE', '缺少派发前预算预留')
          onAdmission()
        }
        lastResult = await runSingleActivation({
          presetId,
          prompt: currentPrompt,
          parent,
          timeoutMs,
          outputSchema,
          unitId,
          activationKey: resId,
          signal,
        })
      } catch (e) {
        if (budget && resId) {
          try {
            budget.settle({ ledgerId: resId, actualAmount: 1, usageKnown: false })
          } catch { /* ignore */ }
        }
        if (db) appendEvent(db, {
          workspaceId, runId, unitId, eventType: e.code === 'BUDGET_EXHAUSTED' ? 'agent_model_budget_blocked' : 'agent_invocation_result_unknown',
          actor: 'core', actorType: 'system',
          payload: { role, presetId, callKey, attempt: attempts, ledgerId: resId, errorCode: e.code ?? null },
          now: clock(),
        })
        throw e
      }

      if (lastResult?.stopReason && lastResult.stopReason !== 'completed') {
        if (budget && resId) budget.settle({ ledgerId: resId, actualAmount: 1, usageKnown: false })
        const failure = err('AGENT_PROVIDER_FAILED', lastResult.diagnostic || `DSH stop reason: ${lastResult.stopReason}`)
        if (db) appendEvent(db, {
          workspaceId, runId, unitId, eventType: 'agent_invocation_failed',
          actor: 'core', actorType: 'system',
          payload: { role, presetId, callKey, attempt: attempts, ledgerId: resId, stopReason: lastResult.stopReason },
          now: clock(),
        })
        throw failure
      }

      const rawTokens = lastResult?.usage?.tokens
      if (typeof rawTokens === 'number' && Number.isFinite(rawTokens)) {
        totalTokens += rawTokens
      } else {
        usageKnown = false
      }
      if (budget && resId) {
        budget.settle({ ledgerId: resId, actualAmount: 1, usageKnown })
      }

      if (!schemaValidate) break
      const check = schemaValidate(lastResult?.structured)
      if (check === true || check?.ok === true) break
      if (tryIdx === maxSchemaRepairRetries) {
        throw err('INVALID_SCHEMA', `角色 ${role} 结构化输出校验失败（已重试 ${maxSchemaRepairRetries} 次）：${check?.reason ?? 'schema mismatch'}`)
      }
      const repair = `[STRUCTURE_REPAIR] 上次输出未通过 Schema 校验：${check?.reason ?? 'invalid structure'}。请仅输出合法 JSON 对象。`
      currentPrompt = Array.isArray(prompt) ? [...prompt, { type: 'text', text: repair }]
        : `${String(prompt ?? '')}\n\n${repair}`
    }

    const durationMs = Date.now() - startMs
    const budgetMode = usageKnown ? 'exact' : 'counted_with_unknown_usage'
    const usage = {
      known: usageKnown,
      tokens: usageKnown ? totalTokens : null,
      durationMs,
    }

    if (db) {
      appendEvent(db, {
        workspaceId,
        runId,
        unitId,
        eventType: 'agent_invocation_recorded',
        actor: 'core',
        actorType: 'system',
        payload: { role, presetId, callKey, attempts, usage, budgetMode },
        now: clock(),
      })
    }

    return {
      text: textOf(lastResult?.output),
      structured: lastResult?.structured ?? null,
      usage,
      budgetMode,
      attempts,
    }
  }

  return { invoke }
}
