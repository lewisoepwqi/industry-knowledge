// CC-12/13/14（F12）：角色隔离 guard 必须 allowlist + fail-closed + 真实注册表判据。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'

const pluginPath = join(process.cwd(), 'experiments/dsh-probe-v2/index.js')
const plugin = await import(pathToFileURL(pluginPath).href)

function makeCtx({ guardThrows = false, tools = {} } = {}) {
  const state = { defs: new Map(), guard: null, executes: [] }
  const ctx = {
    tools: {
      register(def) { state.defs.set(def.name, def); return () => {} },
      restrict() { return () => {} },
      guard(fn) { if (guardThrows) throw new Error('guard unavailable'); state.guard = fn; return () => {} },
      get(name) { return tools[name] ? { name } : (state.defs.has(name) ? { name } : undefined) },
      schemas() { return [...new Set([...Object.keys(tools), ...state.defs.keys()])] },
      async execute(args, exec) { state.executes.push({ args, exec }); return { ok: true } },
    },
    on() {},
  }
  return { ctx, state }
}

test('CC-12a 未列入 allowlist 的工具（含 MCP/别名/新增）默认拒绝', () => {
  const { ctx, state } = makeCtx()
  plugin.apply(ctx, { mode: 'verifier' })
  for (const name of ['mcp__agent-hub__spawn', 'tools.subagent', 'agent_spawn', 'delegate_task', 'bash', 'edit', 'web_search', 'ik_iso_spawn']) {
    assert.notEqual(state.guard({ name }), undefined, `${name} 必须被拒绝`)
  }
  assert.equal(state.guard({ name: 'read' })?.info.code, 'UNAUTHORIZED')
  assert.equal(state.guard({ name: 'ik_read_asset' }), undefined)
})

test('CC-12b guard 注册失败 → ISOLATION_UNAVAILABLE（角色不启动）', () => {
  const { ctx } = makeCtx({ guardThrows: true })
  assert.throws(() => plugin.apply(ctx, { mode: 'verifier' }), (e) => e.code === 'ISOLATION_UNAVAILABLE')
})

test('CC-13 attempt 调用携带 agent scope，且只尝试 allowlist 内工具', async () => {
  const { ctx, state } = makeCtx({ tools: { bash: true } })
  plugin.apply(ctx, { mode: 'verifier' })
  const agent = { id: 'agent:verifier' }
  await state.defs.get('ik_iso_attempt').execute({ target: 'bash' }, { agent })
  assert.equal(state.executes.length, 1)
  assert.equal(state.executes[0].exec.agent, agent)
})

test('CC-14 状态判据从真实注册表枚举：未列出的工具必须出现在 hostToolsPresent', async () => {
  const hidden = 'mcp__agent-hub__spawn'
  const { ctx, state } = makeCtx({ tools: { [hidden]: true, bash: true } })
  plugin.apply(ctx, { mode: 'verifier' })
  const out = await state.defs.get('ik_iso_status').execute({}, { agent: { id: 'a' } })
  assert.ok(out.hostToolsPresent.includes(hidden), JSON.stringify(out))
  assert.equal(out.enumerated, true)
})

test('CC-14b 源码不得再用 denylist 作为唯一判据', () => {
  const pluginSrc = readFileSync(pluginPath, 'utf8')
  const guardSrc = readFileSync(join(process.cwd(), 'src/plugin/role-guard.mjs'), 'utf8')
  assert.ok(/allowed\.includes\(n\)/.test(guardSrc), 'guard 必须基于 allowlist')
  assert.ok(/ISOLATION_UNAVAILABLE/.test(pluginSrc), 'guard 失败必须抛稳定错误码')
})
