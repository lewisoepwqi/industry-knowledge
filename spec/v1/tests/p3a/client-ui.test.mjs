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
      useMemo: fn => fn(),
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

function fakeContext() {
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
      callback({
        effect: ctx.effect,
        slots: ctx.slots,
        sidebarRightTabs: {
          register(definition) {
            record.tabTypes.push(definition)
            return () => {}
          },
        },
      })
      return () => {}
    },
  }
  return { ctx, record }
}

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

  // P2：右栏类型 + body/title + 5 个工具卡；设置页仍留到 P3。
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
  assert.deepEqual(toolKeys, ['ik_iso_status', 'ik_search', 'industry_knowledge', 'knowledge_get', 'knowledge_search'])
  const section = record.registrations.find(row => row.options.name === 'settings.section')
  const sectionIcon = record.registrations.find(row => row.options.name === 'settings.section.icon')
  assert.equal(section.options.id, 'dsh-ik')
  assert.equal(sectionIcon.options.id, section.options.id)

  const headerChip = record.registrations.find(row => row.options.name === 'conversation.session.header.utilities')
  const detailSection = record.registrations.find(row => row.options.name === 'plugins.detail.section')
  assert.equal(headerChip.options.id, 'dsh-ik:status')
  assert.equal(detailSection.options.id, 'dsh-ik:status')
  const wrapper = detailSection.component({ subject: { kind: 'bundle', pkg: { name: 'other-package' } } })
  const rendered = wrapper && wrapper.type ? wrapper.type(wrapper.props) : wrapper
  assert.equal(rendered, null)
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