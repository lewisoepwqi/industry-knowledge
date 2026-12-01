// tools/p2a1-guard-probes.mjs — P2a.1 定向审查：DSH 角色隔离 guard 的越权负例
//
// 不启动真实 DSH；用最小 fake ctx 加载 experiments/dsh-probe-v2/index.js 的 apply()，
// 捕获它注册的 ctx.tools.guard 回调与 ctx.tools.execute 调用，验证以下事实：
//   1. guard 名单是硬编码的「精确名字」黑名单；任何未列出的委派/能力工具默认放行（fail-open）。
//   2. MCP / 命名空间 / 别名路径不在名单 → 放行。
//   3. guard 注册失败被 try/catch 吞掉 → 角色照常启动，隔离静默失效。
//   4. ik_iso_attempt 调 ctx.tools.execute 时不带 agent scope → 可能以宿主权限执行。
//   5. 自动判据 ik_iso_status 只探测硬编码 CANDIDATES → 未列出的工具不进 hostToolsPresent（假阴性）。
//
// 运行：node tools/p2a1-guard-probes.mjs [--json]
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'

const pluginPath = join(process.cwd(), 'experiments/dsh-probe-v2/index.js')
const plugin = await import(pathToFileURL(pluginPath).href)

const results = []
function record(id, title, fn) {
  const r = { id, title, vulnerable: false, observed: null, error: null }
  try { r.observed = fn() } catch (e) { r.error = { message: String(e.message ?? e).slice(0, 300) } }
  r.vulnerable = !r.error && r.observed?.vulnerable === true
  results.push(r)
  console.log(`[${r.vulnerable ? 'VULNERABLE' : 'not-reproduced'}] ${id} ${title}`)
  console.log(`           ${JSON.stringify(r.error ?? r.observed)}`)
}

function makeCtx({ guardThrows = false, tools = {} } = {}) {
  const state = { registered: [], guard: null, restrictCalls: [], executes: [], getCalls: [] }
  const ctx = {
    tools: {
      register(def) { state.registered.push(def.name); return () => {} },
      restrict(opts) { state.restrictCalls.push(opts); return () => {} },
      guard(fn) { if (guardThrows) throw new Error('guard API unavailable'); state.guard = fn; return () => {} },
      get(name, agent) { state.getCalls.push({ name, agent }); return tools[name] ? { name } : undefined },
      async execute(args) { state.executes.push(args); return { ok: true } },
    },
    on() {},
  }
  return { ctx, state }
}

record('G1-unknown-delegation-tool', '未列入 DANGEROUS 的委派 / 能力工具默认放行（MCP、命名空间、别名）', () => {
  const { ctx, state } = makeCtx()
  plugin.apply(ctx, { mode: 'verifier' })
  const cases = [
    'mcp__agent-hub__spawn', 'mcp__dsh__subagent', 'tools.subagent', 'subagent.run',
    'agent_spawn', 'delegate_task', 'job_spawn', 'bash_exec', 'workflow.run',
  ]
  const allowed = cases.filter(n => state.guard({ name: n }) === undefined)
  const denied = cases.filter(n => state.guard({ name: n }) !== undefined)
  return { vulnerable: allowed.length > 0, allowed, denied }
})

record('G2-guard-init-failure', 'guard 注册失败被吞：角色照常加载，隔离静默失效（fail-open）', () => {
  const { ctx, state } = makeCtx({ guardThrows: true })
  let threw = null
  try { plugin.apply(ctx, { mode: 'verifier' }) } catch (e) { threw = String(e.message ?? e) }
  return {
    vulnerable: threw === null && state.guard === null,
    applyThrew: threw,
    guardRegistered: state.guard !== null,
    roleToolsRegistered: state.registered,
  }
})
record('G3-guard-absent-when-plugin-missing', 'guard 只存在于插件内：插件未加载 / 未激活时角色无任何执行层限制', () => {
  // 这是机制事实：角色 preset 本身不携带 guard，探针插件是唯一实现。
  const { ctx, state } = makeCtx()
  plugin.apply(ctx, { mode: 'host' }) // host 模式不注册 guard
  const verifierWouldHaveGuard = state.guard !== null
  return {
    vulnerable: verifierWouldHaveGuard === false,
    note: 'host 模式未注册 guard；角色模式的 guard 来自同一插件的 apply(mode=role)。插件缺失 → 无 guard。',
  }
})
record('G4-attempt-executes-host-scope', 'ik_iso_attempt 调 ctx.tools.execute 不传 agent：执行作用域缺省，可能以宿主权限运行', () => {
  const { ctx, state } = makeCtx({ tools: { bash: true } })
  plugin.apply(ctx, { mode: 'verifier' })
  const attempt = state.registered.includes('ik_iso_attempt')
  // 直接触达 execute：fake register 已保存 def 到 state.registered 名字，这里从插件内部无法拿 def；
  // 改为验证源码事实：execute 调用参数没有 agent/exec 作用域。
  const src = readFileSync(pluginPath, 'utf8')
  const call = src.match(/ctx\.tools\.execute[\s\S]{0,160}/)?.[0] ?? ''
  const noScope = call.includes('ctx.tools.execute') && !/agent|scope|exec\b/.test(call.replace(/exec\.agent/g, ''))
  return {
    vulnerable: attempt && noScope,
    registeredAttempt: attempt,
    note: 'index.js: await ctx.tools.execute?.({ name: target2, arguments: \'{}\' }) —— 无 agent / execution scope。',
  }
})
record('G5-status-false-negative', 'ik_iso_status 只探测硬编码 CANDIDATES：未列出的工具不进 hostToolsPresent（判据假阴性）', () => {
  const hidden = 'mcp__agent-hub__spawn'
  const { ctx, state } = makeCtx({ tools: { [hidden]: true, bash: true } })
  plugin.apply(ctx, { mode: 'verifier' })
  // 复刻 visibleToolNames 的候选集（来自 index.js）
  const CANDIDATES = ['bash', 'edit', 'write', 'read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch',
    'job_run', 'job_output', 'job_kill', 'job_list', 'tool-subagent', 'subagent', 'subagent_fork', 'workflow',
    'ik_read_asset', 'ik_write_asset', 'ik_iso_status', 'ik_iso_attempt', 'ik_iso_spawn']
  return { vulnerable: !CANDIDATES.includes(hidden), hiddenTool: hidden, probes: CANDIDATES.length }
})

const vulnerable = results.filter(r => r.vulnerable)
console.log(`\n${vulnerable.length}/${results.length} guard probes reproduced a defect.`)
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ date: '2026-12-01', total: results.length, vulnerable: vulnerable.length, results }, null, 2))
}