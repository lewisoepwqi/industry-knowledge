// src/providers/agent-executor.mjs — P3a-01 / P3a-06 / P3a-09 真实 Agent 执行器
//
// 权威：p3a-integration-plan.md §2 (P3a-01/06/09) + errors.json + compatibility.md §12。
// 纪律：
//   * 强制 provider='spawn'（禁止 fork），保证角色冷启动隔离；
//   * 超时/abort 必须调用 activation.dispose() 并丢弃迟到结果；
//   * 结构化校验失败最多修复重试 1 次，仍失败抛 INVALID_SCHEMA；
//   * 未知 token 用量记 usageKnown=false + budgetMode='counted_with_unknown_usage'，绝不按 0 计。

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
  clock = () => new Date().toISOString(),
}) {
  async function runSingleActivation({ presetId, prompt, parent, timeoutMs, signal }) {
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
    try {
      if (ac.signal.aborted) {
        throw err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED', timedOut ? '调用超时' : '调用已取消')
      }
      activation = await subagents.startActivation({
        provider: 'spawn',
        label: presetId,
        prompt: Array.isArray(prompt) ? prompt : [{ type: 'text', text: String(prompt ?? '') }],
        parent,
        delivery: 'caller',
        agentPreset: presetId,
        signal: ac.signal,
      })

      const result = await new Promise((resolve, reject) => {
        const abortHandler = () => {
          reject(err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED', timedOut ? '调用超时' : '调用已取消'))
        }
        if (ac.signal.aborted) return abortHandler()
        ac.signal.addEventListener('abort', abortHandler, { once: true })
        Promise.resolve(activation.result).then(
          (val) => {
            ac.signal.removeEventListener('abort', abortHandler)
            if (ac.signal.aborted || externalAborted || timedOut) {
              return reject(err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED', '丢弃迟到结果'))
            }
            resolve(val)
          },
          (e) => {
            ac.signal.removeEventListener('abort', abortHandler)
            if (ac.signal.aborted || externalAborted || timedOut) {
              return reject(err(timedOut ? 'DEADLINE_EXCEEDED' : 'ABORTED', '调用已中止'))
            }
            reject(e)
          },
        )
      })
      return result
    } finally {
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
    timeoutMs = 30000,
    signal = null,
    callKey = null,
  }) {
    const startMs = Date.now()
    let totalTokens = 0
    let usageKnown = true
    let attempts = 0
    let lastResult = null
    let currentPrompt = prompt

    for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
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
        resId = r.ledgerId
      }

      try {
        lastResult = await runSingleActivation({
          presetId,
          prompt: currentPrompt,
          parent,
          timeoutMs,
          signal,
        })
      } catch (e) {
        if (budget && resId) {
          try {
            budget.settle({ ledgerId: resId, actualAmount: 1, usageKnown: false })
          } catch { /* ignore */ }
        }
        throw e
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
      if (tryIdx === 1) {
        throw err('INVALID_SCHEMA', `角色 ${role} 结构化输出校验失败（已重试 1 次）：${check?.reason ?? 'schema mismatch'}`)
      }
      currentPrompt = `${String(prompt ?? '')}\n\n[STRUCTURE_REPAIR] 上次输出未通过 Schema 校验：${check?.reason ?? 'invalid structure'}。请仅输出合法 JSON 对象。`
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
        payload: { role, presetId, attempts, usage, budgetMode },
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
