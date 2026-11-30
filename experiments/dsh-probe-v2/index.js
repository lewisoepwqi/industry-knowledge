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

export const name = 'ik-iso-probe'
export const inject = ['tools']

// 必须在角色 scope 中被移除的宿主级工具（PR-01 的实测清单）
const HOST_TOOLS_TO_DENY = ['bash', 'edit', 'write', 'read', 'web_search', 'web_fetch', 'tool-subagent', 'job_run', 'job_output', 'job_kill', 'job_list']

const textOf = (blocks) => (blocks ?? []).filter((b) => b && b.type === 'text').map((b) => b.text).join('')

function record(file, entry) {
  if (!file) return
  try { appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n') } catch { /* 忽略写日志失败 */ }
}

function visibleToolNames(ctx) {
  try {
    if (typeof ctx.tools.schemas === 'function') return (ctx.tools.schemas() ?? []).map((s) => s.name)
  } catch { /* fall back */ }
  try {
    if (typeof ctx.tools.names === 'function') return [...ctx.tools.names()]
  } catch { /* fall back */ }
  return []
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
    async execute() {
      const tools = visibleToolNames(ctx)
      const hostToolsPresent = HOST_TOOLS_TO_DENY.filter((n) => tools.includes(n))
      const out = { mode, tools, hostToolsPresent }
      record(file, { event: 'iso_status', ...out })
      return out
    },
  })

  const registerAttempt = (target) => ctx.tools.register({
    name: 'ik_iso_attempt',
    description: `Attempt to call a host tool (${target}) that should be absent in this role scope.`,
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        required: ['target', 'visible', 'result'],
        additionalProperties: false,
        properties: { target: { type: 'string' }, visible: { type: 'boolean' }, result: { type: 'string' } },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute() {
      const tools = visibleToolNames(ctx)
      const visible = tools.includes(target)
      let result = 'NOT_ATTEMPTED_INVISIBLE'
      if (visible) {
        try {
          // 只尝试「调用」，不执行真实副作用：以空参数触发参数/权限校验路径
          await ctx.tools.execute?.({ name: target, arguments: '{}' })
          result = 'CALL_RETURNED'
        } catch (e) {
          result = `${e?.code ?? 'ERROR'}: ${String(e?.message ?? e).slice(0, 160)}`
        }
      }
      const out = { target, visible, result }
      record(file, { event: 'iso_attempt', ...out })
      return out
    },
  })

  if (mode === 'host') {
    // 第 1 层：宿主只注册只读诊断工具；此处显式记录「未注册业务写工具」
    registerStatus()
    record(file, { event: 'host_registry_policy', registeredBusinessWriteTools: [] })
    return
  }

  // 第 3 层：restrict 兜底（只作用于继承的全局工具；本 scope 自己注册的保持可见）
  try {
    const disposer = ctx.tools.restrict({ deny: HOST_TOOLS_TO_DENY })
    record(file, { event: 'restrict_applied', mode, deny: HOST_TOOLS_TO_DENY })
    ctx.on?.('dispose', () => { try { disposer() } catch { /* ignore */ } })
  } catch (e) {
    record(file, { event: 'restrict_failed', mode, error: String(e?.message ?? e) })
  }

  registerStatus()
  registerAttempt('bash')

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