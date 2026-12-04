import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import * as plugin from '../../../../src/plugin/index.mjs'
import { openStore, bootstrapGenesis, migrate } from '../../../../src/core/store.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { addScope, addClaim, addEvidenceBundle, addBinding, addPatch, gateAll, T0, WS, TASK, RUN } from '../p2a1/fixture.mjs'

function makeCtx({ guardThrows = false, extraTools = [] } = {}) {
  const state = { defs: new Map(), guard: null, restricted: [], disposed: 0, disposeHandlers: [], injected: [] }
  const ctx = {
    tools: {
      register(def) { state.defs.set(def.name, def); return () => state.defs.delete(def.name) },
      restrict(opts) { state.restricted.push(opts); return () => {} },
      guard(fn) {
        if (guardThrows) throw new Error('guard error')
        state.guard = fn
        return () => { state.guard = null }
      },
      get(name) {
        if (extraTools.includes(name)) return { name }
        return state.defs.has(name) ? { name } : undefined
      },
      schemas() { return [...new Set([...extraTools, ...state.defs.keys()])] },
    },
    on(ev, fn) {
      if (ev === 'dispose') state.disposeHandlers.push(fn)
    },
    inject(names) {
      state.injected.push(names.join(','))
      return () => {}
    },
  }
  const dispose = () => {
    state.disposed++
    for (const fn of state.disposeHandlers) fn()
  }
  return { ctx, state, dispose }
}

test('DSH plugin: host 模式只注册只读工具，不注册写工具', async () => {
  assert.equal(plugin.name, 'dsh-industry-knowledge')
  assert.deepEqual(plugin.inject, ['tools', 'subagents', 'agents'])

  const { ctx, state } = makeCtx()
  plugin.apply(ctx, { mode: 'host' })

  assert.ok(state.defs.has('ik_iso_status'))
  assert.ok(state.defs.has('knowledge_search'))
  assert.equal(state.defs.has('ik_write_asset'), false)

  const st = await state.defs.get('ik_iso_status').execute({}, {})
  assert.equal(st.mode, 'host')
  assert.deepEqual(st.hostToolsPresent, [])

  await assert.rejects(
    () => state.defs.get('knowledge_search').execute({ query: '计划' }, {}),
    (e) => e.code === 'WORKSPACE_NOT_CONFIGURED',
  )
})

test('DSH plugin: only the host instance mounts the configuration Remote', () => {
  const host = makeCtx()
  plugin.apply(host.ctx, { mode: 'host' })
  assert.ok(host.state.injected.includes('configEditor,typert'))

  const role = makeCtx()
  plugin.apply(role.ctx, { mode: 'consulting' })
  assert.equal(role.state.injected.includes('configEditor,typert'), false)
})

test('DSH plugin: configured search limit is the default for both search entry points', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-plug-limit-'))
  const dbPath = join(dir, 'ik.sqlite')
  try {
    const store = openStore(dbPath)
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
    addScope(store.db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const c1 = addClaim(store.db, 'claim:c1', {
      scopeId: 'scope:s1', expression: { text: '气派科技设有独立计划部', slot_id: 'S-05' },
    })
    const ev1 = addEvidenceBundle(store.db, { suffix: '1' })
    addBinding(store.db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: ev1.evidenceId })
    const c2 = addClaim(store.db, 'claim:c2', {
      scopeId: 'scope:s1', expression: { text: '气派科技计划部统一编排生产任务', slot_id: 'S-06' },
    })
    const gates = createGateRunner({ db: store.db, workspaceId: WS, clock: () => T0 })
    const p1 = addPatch(store.db, { patchId: 'patch:1', ops: [
      { opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1 },
      { opId: 'op:2', targetId: 'claim:c2', expectedRevision: 1 },
    ] })
    gateAll(gates, p1, { 'claim:c1': c1, 'claim:c2': c2 })
    createPublisher({ db: store.db, workspaceId: WS, clock: () => T0 }).commit({ patchId: p1.patchId, approvedOpIds: ['op:1', 'op:2'] })
    store.close()

    const { ctx, state, dispose } = makeCtx()
    plugin.apply(ctx, { mode: 'host', dbPath, workspaceId: WS, search: { defaultLimit: 1 } })
    try {
      const direct = await state.defs.get('knowledge_search').execute({ query: '气派' }, {})
      assert.equal(direct.items.length, 1)
      const explicit = await state.defs.get('knowledge_search').execute({ query: '气派', limit: 2 }, {})
      assert.equal(explicit.items.length, 2)
      const unified = await state.defs.get('industry_knowledge').execute({ action: 'search', query: '气派' }, {})
      assert.equal(unified.items.length, 1)
    } finally { dispose() }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('DSH plugin: consulting 模式 allowlist 隔离 + 真实 SQLite 查询与 dispose 关闭', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-plug-'))
  const dbPath = join(dir, 'ik.sqlite')
  try {
    const store = openStore(dbPath)
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
    addScope(store.db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const c1 = addClaim(store.db, 'claim:c1', {
      scopeId: 'scope:s1',
      expression: { text: '气派科技设有独立计划部', slot_id: 'S-05' },
    })
    const ev1 = addEvidenceBundle(store.db, { suffix: '1' })
    addBinding(store.db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: ev1.evidenceId })
    addClaim(store.db, 'claim:cand', { lifecycle: 'candidate', scopeId: 'scope:s1', expression: { text: '未发布候选' } })

    const gates = createGateRunner({ db: store.db, workspaceId: WS, clock: () => T0 })
    const p1 = addPatch(store.db, { patchId: 'patch:1', ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1 }] })
    gateAll(gates, p1, { 'claim:c1': c1 })
    createPublisher({ db: store.db, workspaceId: WS, clock: () => T0 }).commit({ patchId: p1.patchId, approvedOpIds: ['op:1'] })
    store.close()

    const { ctx, state, dispose } = makeCtx({ extraTools: ['bash', 'web_search', 'subagent'] })
    plugin.apply(ctx, { mode: 'consulting', dbPath, workspaceId: WS })

    // allowlist guard 放行 5 工具 + ik_iso_status，拒绝 bash/write/web_search/subagent
    for (const okTool of ['knowledge_search', 'knowledge_get', 'knowledge_coverage', 'knowledge_reuse', 'research_request_create', 'ik_iso_status']) {
      assert.equal(state.guard({ name: okTool }), undefined, `${okTool} 应放行`)
    }
    for (const badTool of ['bash', 'write', 'web_search', 'subagent', 'mcp__evil__x']) {
      assert.notEqual(state.guard({ name: badTool }), undefined, `${badTool} 必须拒绝`)
    }

    const sr = await state.defs.get('knowledge_search').execute({ query: '气派科技' }, {})
    assert.equal(sr.items.length, 1)
    assert.equal(sr.items[0].claimId, 'claim:c1')

    const got = await state.defs.get('knowledge_get').execute({ claimId: 'claim:c1' }, {})
    assert.equal(got.claimId, 'claim:c1')

    await assert.rejects(
      () => state.defs.get('knowledge_get').execute({ claimId: 'claim:cand' }, {}),
      (e) => e.code === 'NOT_FOUND',
    )

    const draft = await state.defs.get('research_request_create').execute({
      title: '补代工数据', questions: ['代工板块计划归属？'],
    }, {})
    assert.equal(draft.draft, true)
    assert.equal(draft.persisted, false)

    // dispose 后应正常清理（不抛错）
    dispose()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('DSH plugin: 角色模式 guard 注册失败抛 ISOLATION_UNAVAILABLE', () => {
  for (const mode of ['verifier', 'compiler', 'researcher', 'consulting']) {
    const { ctx } = makeCtx({ guardThrows: true })
    assert.throws(
      () => plugin.apply(ctx, { mode }),
      (e) => e.code === 'ISOLATION_UNAVAILABLE',
    )
  }
})

test('M0 plugin rejects an old database without migrating it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-old-schema-'))
  const dbPath = join(dir, 'knowledge.sqlite')
  const { ctx, state, dispose } = makeCtx()
  const db = new DatabaseSync(dbPath)
  try {
    migrate(db, 6)
    plugin.apply(ctx, { dbPath, workspaceId: WS })
    await assert.rejects(state.defs.get('knowledge_search').execute({ query: '计划部' }), { code: 'QUERY_SCHEMA_UNSUPPORTED' })
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 6)
  } finally {
    dispose()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the unified tool rejects self-reported and unregistered research identities', async () => {
  const { ctx, state, dispose } = makeCtx()
  const parent = { id: 'session:approved' }
  ctx.agents = { get: id => id === parent.id ? parent : undefined }
  try {
    plugin.apply(ctx, { mode: 'host', research: { sessionId: parent.id, runId: RUN, workspaceDir: '/tmp' } })
    const tool = state.defs.get('industry_knowledge')
    await assert.rejects(tool.execute({ action: 'research', sessionId: parent.id }, {}), { code: 'UNAUTHORIZED' })
    await assert.rejects(tool.execute({ action: 'research' }, { agent: { ...parent } }), { code: 'UNAUTHORIZED' })
    await assert.rejects(tool.execute({ action: 'research' }, { agent: parent }), { code: 'WORKSPACE_NOT_CONFIGURED' })
  } finally { dispose() }
})

test('only researcher and verifier can submit DSH structured output scoped to the calling agent', () => {
  const currentAgent = {}
  for (const mode of ['researcher', 'verifier', 'compiler', 'consulting']) {
    const { ctx, state, dispose } = makeCtx()
    const get = ctx.tools.get
    let globalTool = false
    ctx.tools.get = (name, agent) => name === 'structured_output'
      ? (agent === currentAgent || globalTool ? { name } : undefined)
      : get(name, agent)
    try {
      plugin.apply(ctx, { mode })
      const execution = { name: 'structured_output', agent: currentAgent }
      const permitted = mode === 'researcher' || mode === 'verifier'
      assert.equal(state.guard(execution)?.info.code, permitted ? undefined : 'UNAUTHORIZED')
      assert.equal(state.guard({ name: 'structured_output' })?.info.code, 'UNAUTHORIZED')
      globalTool = true
      assert.equal(state.guard(execution)?.info.code, 'UNAUTHORIZED')
    } finally {
      dispose()
    }
  }
})

test('DSH plugin: 所有注册工具必须声明 output { schema, render } 且不使用 type 数组', () => {
  const assertNoTypeArrays = (schema, pathLabel) => {
    if (!schema || typeof schema !== 'object') return
    if (Object.hasOwn(schema, 'type')) {
      assert.equal(typeof schema.type, 'string', `${pathLabel}.type must be a single type string, got ${JSON.stringify(schema.type)}`)
    }
    if (schema.properties && typeof schema.properties === 'object') {
      for (const [k, v] of Object.entries(schema.properties)) assertNoTypeArrays(v, `${pathLabel}.properties.${k}`)
    }
    if (schema.items) assertNoTypeArrays(schema.items, `${pathLabel}.items`)
    for (const key of ['oneOf', 'anyOf', 'allOf']) {
      if (Array.isArray(schema[key])) schema[key].forEach((s, i) => assertNoTypeArrays(s, `${pathLabel}.${key}[${i}]`))
    }
  }
  const { ctx, state, dispose } = makeCtx()
  try {
    plugin.apply(ctx, { mode: 'host', autoSetup: false })
    assert.ok(state.defs.size > 0, 'host 应至少注册 1 个工具')
    for (const [toolName, def] of state.defs.entries()) {
      assert.ok(def.output && typeof def.output === 'object', `tool "${toolName}" must declare output`)
      assert.ok(def.output.schema && typeof def.output.schema === 'object', `tool "${toolName}" must declare output.schema`)
      assert.equal(typeof def.output.render, 'function', `tool "${toolName}" must declare output.render`)
      assertNoTypeArrays(def.parameters, `${toolName}.parameters`)
      assertNoTypeArrays(def.output.schema, `${toolName}.output.schema`)
    }
  } finally {
    dispose()
  }
})
