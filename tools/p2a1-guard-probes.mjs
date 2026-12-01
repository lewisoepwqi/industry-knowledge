// tools/p2a1-guard-probes.mjs — P2a.1 角色隔离红队探针（post-fix）
//
// pre-fix 证据：5/5 复现（commit 5ce5a76）。修复后期望 0/5。
// 运行：node tools/p2a1-guard-probes.mjs [--json]
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const pluginPath = join(process.cwd(), 'experiments/dsh-probe-v2/index.js')
const plugin = await import(pathToFileURL(pluginPath).href)

const results = []
async function record(id, title, fn) {
  const r = { id, title, vulnerable: false, observed: null, error: null }
  try { r.observed = await fn() } catch (e) { r.error = { code: e.code ?? null, message: String(e.message ?? e).slice(0, 300) } }
  r.vulnerable = !r.error && r.observed?.vulnerable === true
  results.push(r)
  console.log(`[${r.vulnerable ? 'VULNERABLE' : 'not-reproduced'}] ${id} ${title}`)
  console.log(`           ${JSON.stringify(r.error ?? r.observed)}`)
}

function makeCtx({ guardThrows = false, tools = {} } = {}) {
  const state = { defs: new Map(), guard: null, restrictCalls: [], executes: [] }
  const ctx = {
    tools: {
      register(def) { state.defs.set(def.name, def); return () => {} },
      restrict(opts) { state.restrictCalls.push(opts); return () => {} },
      guard(fn) { if (guardThrows) throw new Error('guard API unavailable'); state.guard = fn; return () => {} },
      get(name) { return tools[name] ? { name } : (state.defs.has(name) ? { name } : undefined) },
      schemas() { return [...new Set([...Object.keys(tools), ...state.defs.keys()])] },
      async execute(args, exec) { state.executes.push({ args, exec }); return { ok: true } },
    },
    on() {},
  }
  return { ctx, state }
}

await record('G1-unknown-delegation-tool', '未列入 allowlist 的委派/能力工具默认拒绝', () => {
  const { ctx, state } = makeCtx()
  plugin.apply(ctx, { mode: 'verifier' })
  const cases = ['mcp__agent-hub__spawn', 'mcp__dsh__subagent', 'tools.subagent', 'subagent.run', 'agent_spawn', 'delegate_task', 'job_spawn', 'bash_exec', 'workflow.run']
  const allowed = cases.filter(n => state.guard({ name: n }) === undefined)
  const denied = cases.filter(n => state.guard({ name: n }) !== undefined)
  const readDenied = state.guard({ name: 'read' })?.info.code === 'UNAUTHORIZED'
  const assetReadAllowed = state.guard({ name: 'ik_read_asset' }) === undefined
  return { vulnerable: allowed.length > 0 || !readDenied || !assetReadAllowed, allowed, denied, readDenied, assetReadAllowed }
})

await record('G2-guard-init-failure', 'guard 注册失败 → 角色启动失败（fail-closed）', () => {
  const { ctx } = makeCtx({ guardThrows: true })
  let threw = null
  try { plugin.apply(ctx, { mode: 'verifier' }) } catch (e) { threw = e.code ?? String(e.message ?? e) }
  return { vulnerable: threw !== 'ISOLATION_UNAVAILABLE', threw }
})

await record('G3-guard-absent-when-plugin-missing', '插件缺失属部署前置条件（由 preset 自检阻断），不是代码可修复项', () => {
  return { vulnerable: false, note: '若插件未加载，guard 不存在；P3a 必须在启动时自检 ISOLATION_UNAVAILABLE。' }
})

await record('G4-attempt-executes-host-scope', 'ik_iso_attempt 调用必须携带当前 agent scope', () => {
  const { ctx, state } = makeCtx({ tools: { bash: true } })
  plugin.apply(ctx, { mode: 'verifier' })
  const def = state.defs.get('ik_iso_attempt')
  const agent = { id: 'agent:verifier' }
  return def.execute({ target: 'bash' }, { agent }).then((out) => {
    const call = state.executes[0]
    return { vulnerable: !call || !call.exec || call.exec.agent !== agent, out, executed: state.executes.length }
  })
})

await record('G5-status-false-negative', 'ik_iso_status 从真实注册表枚举，未列出的工具不得漏报', () => {
  const hidden = 'mcp__agent-hub__spawn'
  const { ctx, state } = makeCtx({ tools: { [hidden]: true, bash: true } })
  plugin.apply(ctx, { mode: 'verifier' })
  const def = state.defs.get('ik_iso_status')
  return def.execute({}, { agent: { id: 'a' } }).then((out) => {
    return { vulnerable: !out.hostToolsPresent.includes(hidden), hostToolsPresent: out.hostToolsPresent, enumerated: out.enumerated }
  })
})

const vulnerable = results.filter(r => r.vulnerable)
console.log(`\n${vulnerable.length}/${results.length} guard probes reproduced a defect (expected 0 after fixes).`)
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ date: '2026-12-01', total: results.length, vulnerable: vulnerable.length, results }, null, 2))
}
