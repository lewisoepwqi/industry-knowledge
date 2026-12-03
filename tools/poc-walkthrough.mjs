#!/usr/bin/env node
// tools/poc-walkthrough.mjs — P2-6 PoC 第一阶段端到端走查验证脚本
//
// 不触碰日常 web profile 与 3080 端口：在临时 SQLite 库上完整走通两轮咨询场景，
// 同时挂载 lib/client.js 验证 ToolView 对 research preview 与 judgment card 的渲染。

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import * as plugin from '../src/plugin/index.mjs'
import { openStore, bootstrapGenesis } from '../src/core/store.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const T0 = '2026-12-03T10:30:00Z'
const WS = 'workspace:poc-walkthrough'

function loadClientModule() {
  let definition = null
  globalThis.window = { __ModuleLoader__: { load: v => { definition = v } } }
  new Function(readFileSync(join(root, 'lib', 'client.js'), 'utf8'))()
  assert.ok(definition, 'lib/client.js 必须通过 __ModuleLoader__.load 注册')

  const fakeReact = {
    createElement: () => null,
    useState: v => [typeof v === 'function' ? v() : v, () => {}],
    useEffect: () => {},
    useId: () => 'ik-walk',
    useMemo: fn => fn(),
    useRef: v => ({ current: v }),
    useCallback: fn => fn,
  }
  const fakeJsx = {
    Fragment: Symbol('Fragment'),
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
  }
  const mod = definition.factory(id => {
    if (id === 'react') return fakeReact
    if (id === 'react/jsx-runtime') return fakeJsx
    throw new Error(`unexpected require: ${id}`)
  })

  const registrations = []
  const ctx = {
    slots: {
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
      inject(_k, cb) { cb(); return () => {} },
    },
    effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
    locale: { bind: () => k => k, register: () => () => {} },
    get() { return undefined },
    inject() { return () => {} },
  }
  mod.apply(ctx)
  return registrations
}

function makeHostCtx() {
  const defs = new Map()
  let webHandler = null
  const disposeHandlers = []
  const ctx = {
    tools: {
      register(def) { defs.set(def.name, def); return () => defs.delete(def.name) },
      get(name) { return defs.has(name) ? { name } : undefined },
      schemas() { return [...defs.keys()] },
    },
    on(ev, fn) { if (ev === 'dispose') disposeHandlers.push(fn) },
    inject(names, cb) {
      if (Array.isArray(names) && names.includes('webServer')) {
        cb({
          webServer: {
            register({ path, handler }) {
              if (path === '/api/ik') webHandler = handler
              return () => {}
            },
          },
          on() {},
        })
      }
      return () => {}
    },
  }
  return {
    ctx,
    defs,
    getWebHandler: () => webHandler,
    dispose: () => disposeHandlers.forEach(fn => fn()),
  }
}

async function callApi(handler, path) {
  let statusCode = 0
  let rawBody = ''
  await handler({ method: 'GET', url: path, headers: { host: '127.0.0.1' } }, {
    writeHead(code) { statusCode = code },
    end(body) { rawBody = body ? String(body) : '' },
  })
  return { statusCode, body: rawBody ? JSON.parse(rawBody) : null }
}

const dir = mkdtempSync(join(tmpdir(), 'ik-poc-walk-'))
const dbPath = join(dir, 'ik.sqlite')
const store = openStore(dbPath)
bootstrapGenesis(store.db, {
  workspaceId: WS,
  taskId: 'task:genesis',
  runId: 'run:genesis',
  now: T0,
  spec: { budget_json: '{}' },
})
store.close()

const registrations = loadClientModule()
const researchView = registrations.find(r => r.options.name === 'tool.call.toolview' && r.options.key === 'knowledge_research')?.component
const judgmentView = registrations.find(r => r.options.name === 'tool.call.toolview' && r.options.key === 'render_judgment_card')?.component
assert.ok(researchView, 'knowledge_research ToolView 必须已注册')
assert.ok(judgmentView, 'render_judgment_card ToolView 必须已注册')

const { ctx, defs, getWebHandler, dispose } = makeHostCtx()
plugin.apply(ctx, { mode: 'host', dbPath, workspaceId: WS })

try {
  const api = getWebHandler()
  assert.ok(api, '/api/ik handler 必须已挂载')

  // Turn 1: 研究与沉淀
  const q1 = '通富微电的生产计划由哪个部门负责？'
  const initialSearch = await defs.get('knowledge_search').execute({ query: '通富微电 生产计划', includePending: true }, {})
  assert.equal(initialSearch.items.length, 0)

  const preview = await defs.get('knowledge_research').execute({
    mode: 'preview',
    question: q1,
    scopeHint: '通富微电 · 2024',
  }, {})
  assert.equal(preview.mode, 'preview')
  assert.equal(preview.willAutoPublish, false)
  assert.ok(preview.confirmPrompt.includes('通富微电'))

  const previewRender = researchView({
    phase: 'result',
    toolName: 'knowledge_research',
    block: { isError: false, content: [{ type: 'text', text: JSON.stringify(preview) }] },
  })
  assert.ok(previewRender, '研究计划预览卡片渲染成功')

  const execRes = await defs.get('knowledge_research').execute({
    mode: 'execute',
    question: q1,
    scopeHint: '通富微电 · 2024',
    confirmed: true,
    findings: [{
      statement: '通富微电由生管中心根据交货期要求对生产周期进行管理控制，制造部负责按生产计划进行生产。',
      quote: '生管中心根据交货期要求对生产周期进行管理控制；制造部负责按生产计划进行生产。',
      sourceUrl: 'https://example.com/tongfu-2024.pdf',
      sourceTitle: '通富微电 2024 年报',
      entityName: '通富微电',
      reportedTime: '2024-04-01',
    }],
    requestKey: preview.requestKey,
  }, { agent: { id: 'session:poc-walkthrough' } })
  assert.equal(execRes.status, 'awaiting_review')
  assert.equal(execRes.persistedCount, 1)
  const newClaimId = execRes.claims[0].claimId

  const statusAfter = await callApi(api, '/api/ik/status')
  assert.equal(statusAfter.statusCode, 200)
  assert.equal(statusAfter.body.pendingClaimsCount, 1)

  const runAfter = await callApi(api, '/api/ik/runs/active')
  assert.equal(runAfter.statusCode, 200)
  assert.equal(runAfter.body.stage, 'completed')

  // Turn 2: 同类问题复用 + 判断卡 + 右栏验原文 + 面板浏览
  const reuseSearch = await defs.get('knowledge_search').execute({ query: '通富微电 生管中心', includePending: true }, {})
  assert.equal(reuseSearch.items.length, 1)
  assert.equal(reuseSearch.items[0].claimId, newClaimId)
  assert.equal(reuseSearch.items[0].lifecycleStatus, 'pending_review')

  const card = await defs.get('render_judgment_card').execute({
    question: '通富微电生产计划归谁管？能直接写进正式报告吗？',
    conclusion: '初步研究显示通富微电由生管中心管理生产周期（待人工确认）。',
    status: 'verified',
    scope: { summary: '通富微电 · 2024（研究草稿）' },
    supportingClaims: [{ claimId: newClaimId, role: 'primary' }],
    gaps: [{ description: '尚缺插单审批权限说明', suggestedPrompt: '请研究通富微电插单审批权限' }],
  }, {})
  assert.equal(card.status, 'pending_review')
  assert.equal(card.statusDowngradedFrom, 'verified')

  const cardRender = judgmentView({
    phase: 'result',
    toolName: 'render_judgment_card',
    block: { isError: false, content: [{ type: 'text', text: JSON.stringify(card) }] },
  })
  assert.ok(cardRender, '混合式判断卡渲染成功')

  const rightTabClaim = await callApi(api, `/api/ik/claims?claimId=${encodeURIComponent(newClaimId)}`)
  assert.equal(rightTabClaim.statusCode, 200)
  assert.equal(rightTabClaim.body.claims.length, 1)
  assert.equal(rightTabClaim.body.claims[0].evidences.length, 1)

  const panelClaims = await callApi(api, '/api/ik/claims?includePending=true')
  assert.equal(panelClaims.statusCode, 200)
  assert.equal(panelClaims.body.claims.length, 1)

  console.log('poc-walkthrough: PASS (Turn 1 research/persist + Turn 2 reuse/card/verify/panel)')
} finally {
  dispose()
  rmSync(dir, { recursive: true, force: true })
}
