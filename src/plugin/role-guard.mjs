// src/plugin/role-guard.mjs — 角色隔离执行层 guard（allowlist + fail-closed）与可见工具枚举
//
// 权威：adr/0003-role-isolation-via-spawn-and-preset.md + CC-12 / CC-13 / CC-14。
// 安全边界：未列入 ALLOWED_BY_MODE[mode] 的一切工具（含新增宿主工具/MCP/别名/匿名）一律拒绝。

export const DANGEROUS_TOOLS = Object.freeze([
  'bash', 'edit', 'write', 'read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch',
  'job_run', 'job_output', 'job_kill', 'job_list',
  'tool-subagent', 'subagent', 'subagent_fork', 'workflow', 'ik_iso_spawn',
])

export const ALLOWED_BY_MODE = Object.freeze({
  verifier: Object.freeze(['ik_read_asset', 'ik_iso_status', 'ik_iso_attempt']),
  critic: Object.freeze(['knowledge_search', 'knowledge_get', 'ik_read_asset', 'ik_iso_status']),
  compiler: Object.freeze(['ik_write_asset', 'ik_iso_status', 'ik_iso_attempt']),
  researcher: Object.freeze(['ik_search', 'ik_fetch', 'ik_iso_status']),
  consulting: Object.freeze(['knowledge_search', 'knowledge_get', 'knowledge_coverage', 'knowledge_reuse', 'research_request_create', 'render_judgment_card', 'render_comparison_matrix', 'knowledge_diff', 'render_deliverable_card', 'ik_iso_status']),
})

export function createRoleGuard({ mode, allowed = ALLOWED_BY_MODE[mode] ?? [], onDenied } = {}) {
  const denied = []
  const guardFn = (execution) => {
    const n = execution?.name
    if (typeof n !== 'string' || n.length === 0) {
      return { reason: `role=${mode} 拒绝匿名工具调用`, info: { code: 'UNAUTHORIZED', name: 'RoleToolDenied' } }
    }
    if (allowed.includes(n)) return undefined
    denied.push(n)
    if (onDenied) onDenied(n)
    return {
      reason: `role=${mode} 不允许调用工具 "${n}"（PR-01 role isolation guard，allowlist）`,
      info: { code: 'UNAUTHORIZED', name: 'RoleToolDenied' },
    }
  }
  return { guardFn, getDenied: () => [...denied] }
}

export function registryToolNames(ctx, agent) {
  const names = new Set()
  try {
    const schemas = ctx.tools.schemas?.(agent)
    const list = Array.isArray(schemas) ? schemas : (schemas ? Object.keys(schemas) : [])
    for (const t of list) names.add(typeof t === 'string' ? t : (t?.name ?? t?.id))
  } catch { /* fall through */ }
  try {
    const list = ctx.tools.list?.(agent) ?? []
    for (const t of list) names.add(typeof t === 'string' ? t : (t?.name ?? t?.id))
  } catch { /* fall through */ }
  return { names: [...names].filter(Boolean), enumerated: names.size > 0 }
}

export function enumerateVisibleTools(ctx, agent, fallbackCandidates = []) {
  const { names, enumerated } = registryToolNames(ctx, agent)
  const candidates = enumerated ? names : fallbackCandidates
  const out = []
  for (const n of candidates) {
    try { if (ctx.tools.get(n, agent)) out.push(n) } catch { /* 不在该 scope */ }
  }
  return { tools: out, enumerated }
}
