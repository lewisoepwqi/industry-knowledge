import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  coverageCards, diffLabel, highlightSegments, modalityKey, parseToolArgs, parseToolOutput, scopeEntries,
} from '../../../../src/client/format.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..', '..', '..')
const artifactPath = join(root, 'lib', 'client.js')

function loadClientArtifact() {
  let definition = null
  globalThis.window = { __ModuleLoader__: { load: value => { definition = value } } }
  new Function(readFileSync(artifactPath, 'utf8'))()
  assert.ok(definition, 'lib/client.js must call window.__ModuleLoader__.load')
  return definition
}

function fakeRequire(specifier, effects = []) {
  if (specifier === 'react') {
    return {
      createElement: () => null,
      useState: value => [value, () => {}],
      useEffect: callback => { effects.push(callback); return () => {} },
      useId: () => 'ik-test',
      useMemo: fn => fn(),
      useRef: value => ({ current: value }),
      useCallback: fn => fn,
    }
  }
  if (specifier === 'react/jsx-runtime') {
    return {
      Fragment: Symbol('Fragment'),
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    }
  }
  throw new Error(`unexpected require: ${specifier}`)
}

function fakeContext({ configForms, remote, sidebarRight } = {}) {
  const record = { registrations: [], injected: [], locales: [], effects: 0, tabTypes: [], toolInjects: [] }
  const slots = {
    register(options, component) {
      record.registrations.push({ options, component })
      if (options.name === 'tool.call.toolview' && typeof options.inject === 'function') {
        record.toolInjects.push({ key: options.key, services: options.inject() })
      }
      return () => {}
    },
    inject(key, callback) {
      record.injected.push(key)
      callback()
      return () => {}
    },
  }
  const ctx = {
    slots,
    effect(fn) {
      record.effects += 1
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    locale: {
      bind: () => key => key,
      register(ns, dicts) {
        record.locales.push({ ns, dicts })
        return () => {}
      },
    },
    get(name) {
      if (name === 'sidebarRight') return sidebarRight === null ? undefined : (sidebarRight ?? { openTab: () => {} })
      if (name === 'layout') return { selectPanel: () => {} }
      return undefined
    },
    inject(names, callback) {
      record.injected.push(names.join(','))
      const child = {
        effect: ctx.effect,
        slots: ctx.slots,
        inject: ctx.inject,
        sidebarRightTabs: {
          register(definition) {
            record.tabTypes.push(definition)
            return () => {}
          },
        },
      }
      if (names.some(name => name === 'remote' || name.startsWith('remote.'))) {
        if (!remote) return () => {}
        child.remote = remote
      }
      if (names.includes('configForms')) {
        if (!configForms) return () => {}
        child.configForms = configForms
      }
      callback(child)
      return () => {}
    },
  }
  return { ctx, record }
}

test('client manifest injects every package that declares a used slot', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const inject = manifest.dsh.client.inject
  assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-tool'), 'tool.call.toolview is declared by dsh-client-ui-tool')
  assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-settings'), 'settings.section is declared by dsh-client-ui-settings')
  assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-plugin-manager'), 'plugins.row.config is declared by dsh-client-ui-plugin-manager')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.ok(manifest.files.includes('locale/*.json'))
  assert.ok(manifest.files.includes('icon.svg'))
  assert.ok(manifest.files.includes('docs/INSTALL.md'))
  assert.notEqual(manifest.private, true)
})

test('P1 client registers the sidebar icon and main panel under one id', () => {
  const definition = loadClientArtifact()
  assert.equal(definition.id, 'dsh-industry-knowledge')
  const module = definition.factory(fakeRequire)
  assert.deepEqual(module.inject, ['slots', 'locale'])

  const { ctx, record } = fakeContext()
  module.apply(ctx)

  const main = record.registrations.find(row => row.options.name === 'main')
  const panellist = record.registrations.find(row => row.options.name === 'sidebar.panellist')
  assert.ok(main, 'main must be registered')
  assert.ok(panellist, 'sidebar.panellist must be registered')
  assert.equal(main.options.key, 'dsh-ik')
  assert.equal(panellist.options.id, main.options.key, 'main key must equal panellist id')
  assert.equal(panellist.options.order, 120)

  const locales = record.locales.find(row => row.ns === 'dsh-ik')
  assert.ok(locales, 'locale namespace must be registered')
  assert.ok(locales.dicts.zh['panel.title'])
  assert.ok(locales.dicts.en['panel.title'])

  // P2/P3a：原文页签 + 知识产物副驾页签，二者均有正文与标题插槽。
  assert.equal(record.tabTypes.length, 2)
  const claimType = record.tabTypes.find(row => row.id === 'dsh-ik-claim')
  const artifactType = record.tabTypes.find(row => row.id === 'dsh-ik-artifact')
  assert.equal(claimType.kind, 'dsh-ik-claim')
  assert.equal(claimType.multiple, true)
  assert.equal(claimType.guide.length, 1)
  assert.equal(artifactType.kind, 'dsh-ik-artifact')
  assert.equal(artifactType.multiple, false)
  assert.equal(artifactType.guide.length, 1)

  const bodies = record.registrations.filter(row => row.options.name === 'sidebar.right.pane.tab')
  const titles = record.registrations.filter(row => row.options.name === 'sidebar.right.pane.tab.title')
  assert.deepEqual(bodies.map(row => row.options.key).sort(), ['dsh-ik-artifact', 'dsh-ik-claim'])
  assert.deepEqual(titles.map(row => row.options.key).sort(), ['dsh-ik-artifact', 'dsh-ik-claim'])

  const toolKeys = record.registrations
    .filter(row => row.options.name === 'tool.call.toolview')
    .map(row => row.options.key)
    .sort()
  assert.deepEqual(toolKeys, ['ik_iso_status', 'ik_search', 'industry_knowledge', 'knowledge_diff', 'knowledge_get', 'knowledge_research', 'knowledge_search', 'render_comparison_matrix', 'render_deliverable_card', 'render_judgment_card'])
  const section = record.registrations.find(row => row.options.name === 'settings.section')
  const sectionIcon = record.registrations.find(row => row.options.name === 'settings.section.icon')
  assert.equal(section.options.id, 'dsh-ik')
  assert.equal(sectionIcon.options.id, section.options.id)
  assert.equal(record.registrations.some(row => row.options.name === 'plugins.row.config'), false)
  assert.ok(record.injected.includes('remote,remote.settings,configForms'), 'configuration services must be optional')

  const headerChip = record.registrations.find(row => row.options.name === 'conversation.session.header.utilities')
  const detailSection = record.registrations.find(row => row.options.name === 'plugins.detail.section')
  assert.equal(headerChip.options.id, 'dsh-ik:status')
  assert.equal(detailSection.options.id, 'dsh-ik:status')
  const bundleConfig = record.registrations.find(row => row.options.name === 'plugins.bundle.config')
  assert.equal(bundleConfig.options.key, 'dsh-industry-knowledge')
  assert.equal(record.registrations.some(row => row.options.name === 'plugins.bundle.activation'), false)
  assert.equal(record.injected.includes('plugins.bundle.activation'), false)
  assert.ok(record.injected.includes('plugins.bundle.config'))
  const wrapper = detailSection.component({ subject: { kind: 'bundle', pkg: { name: 'other-package' } } })
  const rendered = wrapper && wrapper.type ? wrapper.type(wrapper.props) : wrapper
  assert.equal(rendered, null)
})

test('SettingsPage renders when Cordis guards an optional Remote namespace', () => {
  const definition = loadClientArtifact()
  const module = definition.factory(fakeRequire)
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const section = record.registrations.find(row => row.options.name === 'settings.section')
  const guardedRemote = new Proxy({}, {
    get(_target, property) {
      throw new Error(`cannot get property "remote.${String(property)}" without inject`)
    },
  })
  const element = section.component()
  assert.doesNotThrow(() => element.type({
    ...element.props,
    configAccessStore: { getSnapshot: () => ({ remote: guardedRemote, configForms: null }) },
  }))
})

test('SettingsPage shows connection, version, and review counts without deployment details', () => {
  const definition = loadClientArtifact()
  const states = [
    null,
    { loading: false, error: null, data: {
      configured: true, mode: 'host', workspaceId: 'workspace:internal', dbPath: '/private/ik.sqlite',
      activeReleaseId: 'release:workspacedefault.r7', claimsCount: 15, pendingClaimsCount: 46,
    } },
    { loading: false, error: null, data: { releases: [{ releaseId: 'release:workspacedefault.r8', seq: 8 }, { releaseId: 'release:workspacedefault.r7', seq: 7 }] } },
    '',
  ]
  let cursor = 0
  const react = {
    createElement: () => null,
    useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], () => {}]
    },
    useEffect: () => {},
    useId: () => 'ik-test',
    useMemo: fn => fn(),
    useRef: value => ({ current: value }),
    useCallback: fn => fn,
  }
  const module = definition.factory(specifier => specifier === 'react' ? react : fakeRequire(specifier))
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const section = record.registrations.find(row => row.options.name === 'settings.section')
  const element = section.component()
  const translate = (key, params) => params?.count == null ? key : `${key}:${params.count}`
  const tree = element.type({ ...element.props, t: translate })
  const collect = node => {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap(collect)
    const children = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]
    return [node, ...children.flatMap(collect)]
  }
  const nodes = collect(tree)
  const text = JSON.stringify(tree)
  assert.ok(text.includes('settings.connected'))
  assert.ok(text.includes('settings.localKnowledgeBase'))
  assert.ok(text.includes('settings.version'))
  assert.ok(text.includes('settings.count.verified'))
  assert.ok(text.includes('settings.count.pending'))
  assert.ok(text.includes('settings.openPanel'))
  assert.ok(text.includes('settings.openProfile'))
  assert.ok(nodes.some(node => node.type?.name === 'CommonConfigPanel'))
  const counts = nodes.filter(node => node.props?.className === 'ik-settings-countnum' && typeof node.props.children === 'string' && node.props.children.startsWith('settings.count.'))
  assert.deepEqual(counts.map(node => node.props.children), [
    'settings.count.verified:15',
    'settings.count.pending:46',
  ])
  for (const raw of ['workspace:internal', '/private/ik.sqlite', 'release:workspacedefault.r7', 'release:workspacedefault.r8', 'settings.mode', 'settings.dbPath', 'settings.latest']) {
    assert.equal(text.includes(raw), false, `status card must not expose ${raw}`)
  }
})

test('P3 client registers the plugin row config only when configForms is served', async () => {
  const definition = loadClientArtifact()
  const module = definition.factory(fakeRequire)
  const snapshot = {
    status: 'ready',
    value: { releaseId: null, search: { defaultLimit: 20 } },
    base: { releaseId: null, search: { defaultLimit: 20 } },
    user: {},
    revision: 1,
    writable: true,
  }
  const scope = {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    mutate: async () => true,
  }
  const form = { state: snapshot, mutate: scope.mutate }
  let watched = null
  const configForms = {
    get: id => {
      assert.equal(id, 'dsh-ik-host')
      return scope
    },
    whileServed(namespaces, register) {
      watched = [...namespaces]
      return register(new Set(namespaces))
    },
  }
  const remote = {
    $mount: async () => () => {},
    industryConfig: {},
    settings: { openSettingsDocument: async () => ({ ok: true }) },
  }
  const { ctx, record } = fakeContext({ configForms, remote })
  module.apply(ctx)
  await Promise.resolve()

  assert.deepEqual(watched, ['dsh-ik-host'])
  const row = record.registrations.find(entry => entry.options.name === 'plugins.row.config')
  assert.ok(row, 'plugins.row.config must be registered while the namespace is served')
  assert.equal(row.options.key, 'dsh-industry-knowledge#dsh-ik-host')
  const summary = row.component({ view: 'summary', form })
  assert.equal(summary.type(summary.props), 'config.rowSummary')
  assert.equal(typeof row.options.inject().openConfiguration, 'function')
  let opened = 0
  const page = row.component({ view: 'page', form, openConfiguration: () => { opened += 1 } })
  const body = page.type(page.props)
  assert.equal(body.props['data-ik'], 'plugin-row-config')
  assert.equal(body.props.children[0].props.children, 'config.rowSummary')
  const action = body.props.children[1]
  assert.equal(action.type.name, 'Btn')
  assert.equal(action.props.children, 'settings.openConfiguration')
  action.props.onClick()
  assert.equal(opened, 1)
  assert.equal(JSON.stringify(body).includes('ConfigSurface'), false)

  const section = record.registrations.find(entry => entry.options.name === 'settings.section')
  assert.equal(section.options.id, 'dsh-ik')
  assert.ok(record.injected.includes('remote,remote.settings,configForms'))

  const artifact = readFileSync(artifactPath, 'utf8')
  assert.equal(artifact.includes('@deepseek-ai/dsh-client-ui-primitives'), false)
  assert.equal(artifact.includes('/api/ik/config/save'), false)
  assert.equal(artifact.includes('/api/ik/config/describe'), true)
  assert.equal(artifact.includes('ik-config-debug'), false)
  assert.equal(artifact.includes('ik-config-readonly'), true)
  assert.equal(artifact.includes('ik-config-disclosure'), true)
  assert.equal(artifact.includes('autoSetup'), true)
  const locale = record.locales.find(entry => entry.ns === 'dsh-ik')
  assert.equal(locale.dicts.zh['settings.copy'], undefined)
  assert.equal(locale.dicts.en['settings.copy'], undefined)
  assert.ok(locale.dicts.zh['settings.openProfile'])
  assert.ok(locale.dicts.en['config.advanced.validateSave'])
  for (const key of ['setup.activationTitle', 'setup.openConfiguration', 'setup.createWorkspace', 'setup.pathUnavailableHint', 'setup.autoTitle', 'setup.autoButton', 'config.advanced.disclosure']) {
    assert.ok(locale.dicts.zh[key], `missing zh setup copy: ${key}`)
    assert.ok(locale.dicts.en[key], `missing en setup copy: ${key}`)
  }
})

test('highlightSegments marks the quote and falls back to compact matching', () => {
  const exact = highlightSegments('alpha beta gamma', 'beta')
  assert.deepEqual(exact, [{ text: 'alpha ' }, { text: 'beta', mark: true }, { text: ' gamma' }])
  const compact = highlightSegments('x alpha beta gamma y', 'alpha   beta gamma')
  assert.ok(compact && compact.some(segment => segment.mark))
  assert.equal(highlightSegments('alpha', 'missing'), null)
  assert.deepEqual(highlightSegments('alpha', ''), [{ text: 'alpha' }])
})

test('scopeEntries flattens dimensions and valid time', () => {
  const entries = scopeEntries({
    dimensions: { enterprise: { values: ['ent:1'] }, product: { values: ['bumping', 'test'] } },
    validTime: { status: 'specified', valid_from: '2025', valid_to: '2026' },
  })
  assert.deepEqual(entries, [
    { key: 'enterprise', labelKey: 'dimension.enterprise', value: 'ent:1' },
    { key: 'product', labelKey: 'dimension.product', value: 'bumping / test' },
    { key: 'validTime', labelKey: 'dimension.validTime', value: '2025 → 2026' },
  ])
  assert.deepEqual(scopeEntries({}), [])
})

test('coverageCards clamps missing totals and computes percentages', () => {
  const cards = coverageCards({
    evidenceCoverage: { covered: 1, total: 3 },
    candidateCoverage: { covered: 0, total: 0 },
  })
  assert.equal(cards.length, 4)
  assert.equal(cards[0].pct, 33)
  assert.equal(cards[1].pct, 0)
  assert.equal(cards[1].total, 0)
})

test('tool output parsing prefers meta, then JSON content, then text', () => {
  const block = {
    content: [{ type: 'text', text: '{"releaseId":"r1","items":[]}' }],
    args: { chunks: ['{"query":"wafer','"}'], sealed: true },
  }
  assert.deepEqual(parseToolOutput(block), { kind: 'object', value: { releaseId: 'r1', items: [] } })
  assert.deepEqual(parseToolArgs(block), { query: 'wafer' })
  assert.deepEqual(parseToolOutput({ meta: { ok: true }, content: [] }), { kind: 'object', value: { ok: true } })
  assert.deepEqual(parseToolOutput({ content: [{ type: 'text', text: 'plain' }] }), { kind: 'text', text: 'plain' })
  assert.deepEqual(parseToolOutput({ content: [] }), { kind: 'empty' })
  assert.deepEqual(parseToolArgs({}), {})
})

test('small formatters stay stable', () => {
  assert.equal(diffLabel('added'), '本版新增')
  assert.equal(diffLabel('unchanged'), '')
  assert.equal(modalityKey('planned'), 'planned')
  assert.equal(modalityKey(null), 'other')
})

test('artifact auto-open eligibility covers all five artifact tools, excludes preview/search, and deduplicates replay', () => {
  const definition = loadClientArtifact()
  const effects = []
  const module = definition.factory(specifier => fakeRequire(specifier, effects))
  const previousLocal = globalThis.localStorage
  const previousSession = globalThis.sessionStorage
  const localValues = new Map()
  const sessionValues = new Map()
  globalThis.localStorage = { getItem: key => localValues.get(key) ?? null, setItem: (key, value) => localValues.set(key, value) }
  globalThis.sessionStorage = { getItem: key => sessionValues.get(key) ?? null, setItem: (key, value) => sessionValues.set(key, value) }
  try {
    const { ctx, record } = fakeContext()
    module.apply(ctx)
    const cases = [
      ['render_comparison_matrix', {}, 'comparison_matrix'],
      ['render_deliverable_card', {}, 'deliverable_card'],
      ['knowledge_research', { mode: 'execute' }, 'research_result'],
      ['knowledge_research', { mode: 'preview' }, null],
      ['knowledge_diff', { counts: { total: 1 } }, 'release_diff'],
      ['knowledge_diff', { counts: { total: 0 } }, null],
      ['render_judgment_card', {}, 'judgment_card'],
      ...['knowledge_search', 'industry_knowledge', 'ik_iso_status', 'knowledge_get', 'ik_search'].map(name => [name, {}, null]),
    ]
    for (const [index, [name, value, expected]] of cases.entries()) {
      effects.length = 0
      const calls = []
      const card = record.registrations.find(row => row.options.name === 'tool.call.toolview' && row.options.key === name)
      const element = card.component({
        toolName: name, phase: 'result', callId: `auto-${index}`,
        block: { content: [{ type: 'text', text: JSON.stringify(value) }] },
        openArtifact: artifact => { calls.push(artifact); return { ok: true } }, t: text => text,
      })
      element.type(element.props)
      effects.forEach(effect => effect())
      assert.equal(calls.length, expected ? 1 : 0, `${name} auto-open eligibility`)
      if (expected) assert.equal(calls[0].kind, expected)
    }
    effects.length = 0
    const matrix = record.registrations.find(row => row.options.name === 'tool.call.toolview' && row.options.key === 'render_comparison_matrix')
    let replayOpens = 0
    const replay = () => {
      const element = matrix.component({
        toolName: 'render_comparison_matrix', phase: 'result', callId: 'replayed-call',
        block: { content: [{ type: 'text', text: '{}' }] },
        openArtifact: () => {
          replayOpens += 1
          if (replayOpens > 1) throw new Error('must not reopen a replayed call')
          return { ok: true }
        }, t: text => text,
      })
      element.type(element.props)
    }
    replay()
    effects.forEach(effect => effect())
    replay()
    effects.forEach(effect => effect())
    localValues.set('dsh-ik.artifact-auto-follow.v1', 'false')
    effects.length = 0
    const judgment = record.registrations.find(row => row.options.name === 'tool.call.toolview' && row.options.key === 'render_judgment_card')
    let judgmentOpened = false
    const judgmentElement = judgment.component({
      toolName: 'render_judgment_card', phase: 'result', callId: 'follow-off',
      block: { content: [{ type: 'text', text: '{}' }] },
      openArtifact: () => { judgmentOpened = true; return { ok: true } }, t: text => text,
    })
    judgmentElement.type(judgmentElement.props)
    effects.forEach(effect => effect())
    assert.equal(judgmentOpened, false)
  } finally {
    globalThis.localStorage = previousLocal
    globalThis.sessionStorage = previousSession
  }
})

test('every tool card receives a safe artifact opener and all artifact cards expose manual entry', () => {
  const calls = []
  const definition = loadClientArtifact()
  const module = definition.factory(fakeRequire)
  const { ctx, record } = fakeContext({ sidebarRight: { openTab: (...args) => calls.push(args) } })
  module.apply(ctx)
  const artifactTools = ['render_judgment_card', 'render_comparison_matrix', 'render_deliverable_card', 'knowledge_research', 'knowledge_diff']
  for (const key of artifactTools) {
    const injected = record.toolInjects.find(row => row.key === key)
    assert.equal(typeof injected.services.openArtifact, 'function', `${key} must receive openArtifact`)
    const result = injected.services.openArtifact({ kind: 'research_result', title: '研究结果', payload: { mode: 'execute' }, callId: key })
    assert.equal(result.ok, true)
    assert.equal(calls.at(-1)[0], 'dsh-ik-artifact')
    assert.equal(calls.at(-1)[1].params.kind, 'research_result')
  }
  const { ctx: unavailable, record: unavailableRecord } = fakeContext({ sidebarRight: null })
  module.apply(unavailable)
  const opener = unavailableRecord.toolInjects[0].services.openArtifact
  assert.deepEqual(opener({ kind: 'judgment_card' }), { ok: false })
  assert.doesNotThrow(() => opener())
})

test('rendered artifact tool cards retain a visible manual sidebar action', () => {
  const definition = loadClientArtifact()
  const module = definition.factory(fakeRequire)
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const values = {
    render_judgment_card: { conclusion: '结论', claims: [], gaps: [] },
    render_comparison_matrix: { dimensions: [], rows: [] },
    render_deliverable_card: { items: [] },
    knowledge_research: { mode: 'execute', claims: [] },
    knowledge_diff: { counts: { total: 1 }, changes: [] },
  }
  const collect = node => {
    if (!node || typeof node !== 'object') return []
    if (typeof node.type === 'function') return collect(node.type(node.props))
    const children = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]
    return [node, ...children.flatMap(collect)]
  }
  for (const [key, value] of Object.entries(values)) {
    const card = record.registrations.find(row => row.options.name === 'tool.call.toolview' && row.options.key === key)
    const tree = card.component({
      toolName: key, phase: 'result', callId: `manual-${key}`,
      block: { content: [{ type: 'text', text: JSON.stringify(value) }] },
      openArtifact: () => ({ ok: true }),
      t: text => text,
    })
    const nodes = collect(tree)
    assert.ok(nodes.some(node => node.type === 'button' && JSON.stringify(node.props.children).includes('tool.openArtifact')), `${key} must render its manual sidebar action`)
  }
})

test('artifact comparison source drill accepts string ids and renders a back-to-artifact action', () => {
  const definition = loadClientArtifact()
  const states = []
  let cursor = 0
  const react = {
    createElement: () => null,
    useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
    useEffect: () => {},
    useId: () => 'ik-test',
    useMemo: fn => fn(),
    useRef: value => ({ current: value }),
    useCallback: fn => fn,
  }
  const module = definition.factory(specifier => specifier === 'react' ? react : fakeRequire(specifier))
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const body = record.registrations.find(row => row.options.name === 'sidebar.right.pane.tab' && row.options.key === 'dsh-ik-artifact')
  const tab = {
    id: 'artifact-test-tab',
    navigation: { params: {
      kind: 'comparison_matrix', title: '对比', callId: 'matrix-call',
      payload: {
        dimensions: ['规模'], rows: [{ entity: '甲公司', cells: [{ dimension: '规模', status: 'verified', value: '第一', claims: [{ claimId: 'claim:ir.matrix', releaseId: 'release:r2' }] }] }],
      },
    } },
  }
  const props = { useTabInfo: () => ({ tab }), t: key => key, openPanel: () => {} }
  const collect = node => {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap(collect)
    if (typeof node.type === 'function') {
      if (node.type.name === 'ClaimTab') return [node]
      return collect(node.type(node.props))
    }
    const children = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]
    return [node, ...children.flatMap(collect)]
  }
  const render = () => {
    cursor = 0
    const element = body.component(props)
    return collect(element.type(element.props))
  }
  const initial = render()
  const source = initial.find(node => node.type === 'button' && JSON.stringify(node.props.children).includes('judgment.verifySource'))
  assert.ok(source, 'comparison artifact must render its source action')
  source.props.onClick()
  const drilled = render()
  const claimTab = drilled.find(node => node.type?.name === 'ClaimTab')
  assert.ok(claimTab, 'source action must drill into ClaimTab')
  assert.equal(claimTab.props.claimId, 'claim:ir.matrix')
  assert.equal(claimTab.props.releaseId, 'release:r2')
  assert.ok(drilled.some(node => node.type === 'button' && JSON.stringify(node.props.children).includes('artifactTab.back')), 'drilled view must render the back-to-artifact action')
})

test('artifact locale copy is complete for both languages', () => {
  const definition = loadClientArtifact()
  const module = definition.factory(fakeRequire)
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const locale = record.locales.find(row => row.ns === 'dsh-ik')
  for (const key of ['artifactTab.title', 'artifactTab.autoFollow', 'artifactTab.back', 'artifactTab.reviewNote', 'tool.openArtifact', 'review.approved', 'review.rejected', 'detail.claimId', 'evidence.openSource']) {
    assert.ok(locale.dicts.zh[key], `missing zh artifact copy: ${key}`)
    assert.ok(locale.dicts.en[key], `missing en artifact copy: ${key}`)
  }
  assert.equal(locale.dicts.zh['tool.supported'], '有原文依据（可直接引用）')
  assert.equal(locale.dicts.en['tool.supported'], 'Verified quote (ready to cite)')
})

test('research_result artifact pre-seeds verified claims for batch approve and exposes source link', async () => {
  const definition = loadClientArtifact()
  const states = []
  let cursor = 0
  const react = {
    createElement: () => null,
    useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
    useEffect: () => {},
    useId: () => 'ik-test',
    useMemo: fn => fn(),
    useRef: value => ({ current: value }),
    useCallback: fn => fn,
  }
  const module = definition.factory(specifier => specifier === 'react' ? react : fakeRequire(specifier))
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const body = record.registrations.find(row => row.options.name === 'sidebar.right.pane.tab' && row.options.key === 'dsh-ik-artifact')
  const tab = {
    id: 'artifact-research-tab',
    navigation: {
      params: {
        kind: 'research_result',
        title: '研究结果',
        callId: 'research-call',
        payload: {
          mode: 'execute',
          claims: [
            {
              claimId: 'claim:ir.v1',
              statement: '中大咨询坚持总部直营',
              quote: '坚持总部直营，所有项目组均由总部直接管理',
              sourceUrl: 'https://www.mpgroup.cn/about.html',
              evidenceId: 'ev:ir.v1',
              quoteVerified: true,
              lifecycleStatus: 'pending_review',
            },
          ],
        },
      },
    },
  }
  const collect = node => {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap(collect)
    if (typeof node.type === 'function') return collect(node.type(node.props))
    const children = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]
    return [node, ...children.flatMap(collect)]
  }
  const reviewCalls = []
  const tree = body.component({ useTabInfo: () => ({ tab }), t: key => key, openPanel: () => {}, onReview: async request => { reviewCalls.push(request) } })
  const nodes = collect(tree.type(tree.props))
  assert.ok(nodes.some(node => node.type === 'a' && node.props?.href === 'https://www.mpgroup.cn/about.html'), 'must render clickable source URL')
  assert.ok(nodes.some(node => node.type === 'blockquote' && node.props?.className === 'ik-quote' && JSON.stringify(node.props.children).includes('坚持总部直营，所有项目组均由总部直接管理')), 'ReviewDesk must render inline quote directly on focused card')
  assert.ok(nodes.some(node => node.type === 'a' && JSON.stringify(node.props?.children).includes('evidence.openSource')), 'ReviewDesk must render openSource link')
  const approve = nodes.find(node => node.type === 'button' && JSON.stringify(node.props.children).includes('review.approve'))
  assert.ok(approve, 'ReviewDesk must render an enabled approve action')
  approve.props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reviewCalls.length, 1)
  assert.deepEqual(reviewCalls[0].claimIds, ['claim:ir.v1'])
  assert.equal(reviewCalls[0].decision, 'approve')
  assert.match(reviewCalls[0].requestKey, /^web-review:/)
})

test('PendingTab layout prevents flex-shrink clipping, unclamps expanded text, and supports group folding', () => {
  const css = readFileSync(join(root, 'src/client/styles.css'), 'utf8')
  assert.match(css, /\.ik-scroll\s*>\s*\*\s*\{\s*flex:\s*0 0 auto;\s*\}/, 'ik-scroll children must not shrink and clip')
  assert.doesNotMatch(css, /\.ik-pending-group\s*\{[^}]*overflow:\s*hidden/, 'ik-pending-group must not clip expanded rows with overflow:hidden')
  assert.match(css, /\.ik-pending-row\.is-open\s+\.ik-pending-text\s*\{[^}]*-webkit-line-clamp:\s*unset/, 'expanded pending row must unclamp statement text')
  assert.match(css, /\.ik-pending-quote\s*\{[^}]*overflow-y:\s*auto/, 'long pending quotes must scroll inside bounded container')
  const jsx = readFileSync(join(root, 'src/client/PendingTab.jsx'), 'utf8')
  assert.match(jsx, /data-ik="pending-toggle-all"/, 'PendingTab must offer expand-all/collapse-all toggle')
  assert.match(jsx, /data-collapsed=\{String\(groupCollapsed\)\}/, 'PendingTab groups must be collapsible')
  assert.match(jsx, /evidences\.map\(/, 'PendingTab must render all bound evidences, not only evidences[0]')
})