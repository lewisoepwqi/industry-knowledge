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

function fakeRequire(specifier) {
  if (specifier === 'react') {
    return {
      createElement: () => null,
      useState: value => [value, () => {}],
      useEffect: () => {},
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

function fakeContext({ configForms, remote } = {}) {
  const record = { registrations: [], injected: [], locales: [], effects: 0, tabTypes: [] }
  const slots = {
    register(options, component) {
      record.registrations.push({ options, component })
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
      if (name === 'sidebarRight') return { openTab: () => {} }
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

  // P2：右栏类型 + body/title + 5 个工具卡；P3：设置状态页仍无条件注册。
  assert.equal(record.tabTypes.length, 1)
  assert.equal(record.tabTypes[0].id, 'dsh-ik-claim')
  assert.equal(record.tabTypes[0].kind, 'dsh-ik-claim')
  assert.equal(record.tabTypes[0].multiple, true)
  assert.equal(record.tabTypes[0].guide.length, 1)

  const body = record.registrations.find(row => row.options.name === 'sidebar.right.pane.tab')
  const title = record.registrations.find(row => row.options.name === 'sidebar.right.pane.tab.title')
  assert.equal(body.options.key, 'dsh-ik-claim')
  assert.equal(title.options.key, body.options.key)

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
  const activation = record.registrations.find(row => row.options.name === 'plugins.bundle.activation')
  const bundleConfig = record.registrations.find(row => row.options.name === 'plugins.bundle.config')
  assert.equal(activation.options.key, 'dsh-industry-knowledge')
  assert.equal(bundleConfig.options.key, 'dsh-industry-knowledge')
  assert.ok(record.injected.includes('plugins.bundle.activation'))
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
  const page = row.component({ view: 'page', form })
  const body = page.type(page.props)
  assert.equal(body.type.name, 'PluginRowConfigPageBody')

  const section = record.registrations.find(entry => entry.options.name === 'settings.section')
  assert.equal(section.options.id, 'dsh-ik')
  assert.ok(record.injected.includes('remote,remote.settings,configForms'))

  const artifact = readFileSync(artifactPath, 'utf8')
  assert.equal(artifact.includes('@deepseek-ai/dsh-client-ui-primitives'), false)
  assert.equal(artifact.includes('/api/ik/config'), false)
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