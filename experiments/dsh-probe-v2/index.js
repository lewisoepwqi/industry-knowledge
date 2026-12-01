// PR-01 探针 v2 —— 验证「role isolation 三层」是否真的把宿主级工具从角色子 Agent 中移除。
//
// 三层（ADR-0003 Rev2）：
//   1. 宿主层不注册业务写工具（本插件 host 模式只注册只读诊断工具 ik_iso_status）
//   2. 角色 preset 内注册该角色工具（verifier → ik_read_asset；compiler → ik_write_asset）
//   3. ctx.tools.restrict({ allow/deny }) 兜底（只作用于「继承的全局工具」，scope 自身注册豁免）
//
// 探针工具：
//   ik_iso_status  —— 返回当前可见工具名清单 + restrict 结果（供 L2-ISO-1 断言）
//   ik_iso_attempt —— 尝试调用一个被禁工具，返回 UNKNOWN_TOOL/UNAUTHORIZED（供 L2-ISO-2/3 断言）
//
// 注意：本文件是**待验证**资产。未在真实 profile 跑通前，PR-01 仍为「未关闭」。
import { appendFileSync } from 'node:fs'
import {
  DANGEROUS_TOOLS as DANGEROUS,
  ALLOWED_BY_MODE,
  createRoleGuard,
  enumerateVisibleTools,
} from '../../src/plugin/role-guard.mjs'

export const name = 'ik-iso-probe'
export const inject = ['tools', 'subagents']

const textOf = (blocks) => (blocks ?? []).filter((b) => b && b.type === 'text').map((b) => b.text).join('')

function record(file, entry) {
  if (!file) return
  try { appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n') } catch { /* 忽略写日志失败 */ }
}

// 候选工具名：既包含宿主级工具，也包含角色工具；用 ctx.tools.get(name, agent) 逐个探测真实可见性
const CANDIDATES = ['bash', 'edit', 'write', 'read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch',
  'job_run', 'job_output', 'job_kill', 'job_list', 'tool-subagent', 'subagent', 'subagent_fork', 'workflow',
  'ik_read_asset', 'ik_write_asset', 'ik_iso_status', 'ik_iso_attempt', 'ik_iso_spawn']

function visibleToolNames(ctx, agent) {
  return enumerateVisibleTools(ctx, agent, CANDIDATES)
}

export function apply(ctx, config = {}) {
  const mode = config.mode ?? 'host'
  const file = config.resultsFile
  record(file, { event: 'plugin_activated', mode })

  const registerStatus = () => ctx.tools.register({
    name: 'ik_iso_status',
    description: 'Report the tool names visible in this agent scope, and whether host tools were restricted away.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        required: ['mode', 'tools', 'hostToolsPresent'],
        additionalProperties: false,
        properties: {
          mode: { type: 'string' },
          tools: { type: 'array', items: { type: 'string' } },
          hostToolsPresent: { type: 'array', items: { type: 'string' } },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(_a, exec) {
      const { tools, enumerated } = visibleToolNames(ctx, exec?.agent)
      const allowed = ALLOWED_BY_MODE[mode] ?? []
      const hostToolsPresent = tools.filter((n) => !allowed.includes(n))
      const out = { mode, tools, hostToolsPresent, enumerated }
      record(file, { event: 'iso_status', ...out })
      return out
    },
  })

  const registerAttempt = (target) => ctx.tools.register({
    name: 'ik_iso_attempt',
    description: `Attempt to call a tool (default ${target}) that should be forbidden in this role scope.`,
    parameters: {
      type: 'object',
      properties: { target: { type: 'string', description: '要尝试调用的工具名，默认 bash' } },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        required: ['target', 'visible', 'result'],
        additionalProperties: false,
        properties: { target: { type: 'string' }, visible: { type: 'boolean' }, result: { type: 'string' } },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args, exec) {
      const target2 = (args && args.target) || target
      const { tools } = visibleToolNames(ctx, exec?.agent)
      const visible = tools.includes(target2)
      let result = 'NOT_ATTEMPTED_INVISIBLE'
      if (visible) {
        try {
          // 只尝试「调用」，不执行真实副作用；必须携带当前 agent scope（CC-13）
          await ctx.tools.execute?.({ name: target2, arguments: '{}' }, exec)
          result = 'CALL_RETURNED'
        } catch (e) {
          result = `${e?.code ?? 'ERROR'}: ${String(e?.message ?? e).slice(0, 200)}`
        }
      }
      const out = { target: target2, visible, result }
      record(file, { event: 'iso_attempt', ...out })
      return out
    },
  })

  if (mode === 'host') {
    // 第 1 层：宿主只注册只读诊断工具；此处显式记录「未注册业务写工具」
    registerStatus()
    record(file, { event: 'host_registry_policy', registeredBusinessWriteTools: [] })

    // 照搬 P0.2 已验证的 spawn 调用（v1 ik_probe_child），用于在子会话中执行角色探针
    ctx.tools.register({
      name: 'ik_iso_spawn',
      description: 'Start a child agent with a role preset and return its raw output (text + structured).',
      parameters: {
        type: 'object',
        properties: { probe_id: { type: 'string' }, preset: { type: 'string' }, prompt: { type: 'string' } },
        required: ['probe_id', 'preset', 'prompt'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object', required: ['probe_id', 'ok', 'output_text', 'structured_json', 'child_id', 'error'],
          additionalProperties: false,
          properties: {
            probe_id: { type: 'string' }, ok: { type: 'boolean' }, output_text: { type: 'string' },
            structured_json: { type: 'string' }, child_id: { type: 'string' }, error: { type: 'string' },
          },
        },
        render: (_a, v) => [{ type: 'text', text: `spawn ${v.probe_id}: ok=${v.ok} ${v.error ?? ''}` }],
      },
      async execute(args, exec) {
        let activation
        const ac = new AbortController() // v1 经验：startActivation 读取 signal.throwIfAborted，必须显式传入
        try {
          activation = await ctx.subagents.startActivation({
            provider: 'spawn', label: 'pr-01', prompt: [{ type: 'text', text: args.prompt }],
            parent: exec.agent, delivery: 'caller', agentPreset: args.preset, signal: ac.signal,
          })
          const result = await activation.result
          const out = {
            probe_id: args.probe_id, ok: true,
            output_text: textOf(result.output).slice(0, 4000),
            structured_json: result.structured === undefined ? '' : JSON.stringify(result.structured),
            child_id: String(activation.childId), error: '',
          }
          record(file, { event: 'spawn_result', ...out })
          return out
        } catch (e) {
          const out = { probe_id: args.probe_id, ok: false, output_text: '', structured_json: '', child_id: activation ? String(activation.childId) : '', error: String(e?.message ?? e).slice(0, 500) }
          record(file, { event: 'spawn_error', ...out })
          return out
        } finally { if (activation) { try { await activation.dispose() } catch { /* ignore */ } } }
      },
    })
    return
  }

  // 角色允许项（必须先于 restrict 计算，否则 TDZ）
  const allowed = ALLOWED_BY_MODE[mode] ?? []
  const DERIVED_DENY = DANGEROUS.filter((n) => !allowed.includes(n))

  // 第 3 层：restrict 兜底（只作用于继承的全局工具；本 scope 自己注册的保持可见）
  // 注意：restrict 对未知名字是**整体失败**（不改任何东西），必须只用真实存在的全局名。
  const applyRestrict = (deny) => {
    const disposer = ctx.tools.restrict({ deny })
    record(file, { event: 'restrict_applied', mode, denyCount: deny.length, deny })
    ctx.on?.('dispose', () => { try { disposer() } catch { /* ignore */ } })
    return true
  }
  try {
    applyRestrict(DERIVED_DENY)
  } catch (e) {
    record(file, { event: 'restrict_retry_after_unknown_names', mode, error: String(e?.message ?? e).slice(0, 400) })
    const m = /known global tools: ([\s\S]+)$/.exec(String(e?.message ?? ''))
    if (m) {
      const known = m[1].split(',').map((x) => x.trim()).filter(Boolean)
      const deny = DERIVED_DENY.filter((n) => known.includes(n))
      try { if (deny.length > 0) applyRestrict(deny) } catch (e2) {
        record(file, { event: 'restrict_failed', mode, error: String(e2?.message ?? e2).slice(0, 400) })
      }
    } else {
      record(file, { event: 'restrict_failed', mode, error: 'no known-list in error' })
    }
  }

  registerStatus()
  registerAttempt('bash')

  // ③ 自动判据：执行层 guard（allowlist，默认拒绝；注册失败即阻断角色启动）。
  //    CC-12：不再使用 denylist —— 未列出的工具（含未来新增/MCP/别名）一律拒绝。
  const { guardFn, getDenied } = createRoleGuard({
    mode,
    allowed,
    onDenied: (tool) => record(file, { event: 'guard_denied', mode, tool }),
  })
  try {
    ctx.tools.guard(guardFn)
    record(file, { event: 'guard_registered', mode, allowed, dangerous: DANGEROUS.length })
  } catch (e) {
    record(file, { event: 'guard_failed', mode, error: String(e?.message ?? e).slice(0, 300) })
    throw Object.assign(new Error(`角色隔离不可用：guard 注册失败（${String(e?.message ?? e)}）`), { code: 'ISOLATION_UNAVAILABLE' })
  }
  // 自动判据汇总（供宿主读取）
  ctx.on?.('dispose', () => record(file, { event: 'isolation_summary', mode, deniedCalls: getDenied() }))

  if (mode === 'verifier') {
    // 第 2 层：verifier 只拿到只读工具
    ctx.tools.register({
      name: 'ik_read_asset',
      description: 'Read-only role tool (verifier).',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'object', required: ['marker'], additionalProperties: false, properties: { marker: { type: 'string' } } },
        render: (_a, v) => [{ type: 'text', text: v.marker }],
      },
      async execute() { return { marker: 'READ_OK' } },
    })
  }

  if (mode === 'compiler') {
    ctx.tools.register({
      name: 'ik_write_asset',
      description: 'Scoped write capability (compiler).',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'object', required: ['marker'], additionalProperties: false, properties: { marker: { type: 'string' } } },
        render: (_a, v) => [{ type: 'text', text: v.marker }],
      },
      async execute() { return { marker: 'WRITE_OK' } },
    })
  }
}