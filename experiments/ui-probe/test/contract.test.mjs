import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const clientPath = join(here, '..', 'client.js')
const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'))

function loadClient() {
  let def = null
  globalThis.window = { __ModuleLoader__: { load: value => { def = value } } }
  // Execute the artifact the browser would execute. `document` stays undefined,
  // so the style effect takes its server path.
  new Function(readFileSync(clientPath, 'utf8'))()
  assert.ok(def, 'client artifact must call window.__ModuleLoader__.load')
  return def
}

function fakeContext() {
  const record = {
    registrations: [],
    tabTypes: [],
    locales: [],
    injectedSlots: [],
    optionalInjections: [],
  }
  const ctx = {
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    get(name) {
      if (name === 'sidebarRight') return { openTab: () => {} }
      return undefined
    },
    inject(names, callback) {
      record.optionalInjections.push([...names])
      const scope = {
        effect: ctx.effect,
        slots: ctx.slots,
        sidebarRightTabs: {
          register(definition) {
            record.tabTypes.push(definition)
            return () => {}
          },
        },
      }
      callback(scope)
    },
    slots: {
      inject(key, callback) {
        record.injectedSlots.push(key)
        callback()
        return () => {}
      },
      register(options, component) {
        record.registrations.push({ options, component })
        return () => {}
      },
    },
    locale: {
      bind: () => key => key,
      register(ns, dicts) {
        record.locales.push({ ns, dicts })
        return () => {}
      },
    },
  }
  return { ctx, record }
}

test('client artifact shape matches package name', () => {
  const def = loadClient()
  assert.equal(def.id, pkg.name)
  assert.equal(typeof def.factory, 'function')
})

test('P0 registers panellist + main with one shared id, rightbar type/body/title, tool view, settings and header entry', () => {
  const def = loadClient()
  const module = def.factory(specifier => {
    if (specifier === 'react') {
      return {
        createElement: (type, props, ...children) => ({ type, props, children }),
        useState: value => [value, () => {}],
      }
    }
    throw new Error(`unexpected require: ${specifier}`)
  })
  assert.deepEqual(module.inject, ['slots', 'locale'])

  const { ctx, record } = fakeContext()
  module.apply(ctx)

  const main = record.registrations.find(row => row.options.name === 'main')
  const panellist = record.registrations.find(row => row.options.name === 'sidebar.panellist')
  assert.ok(main, 'main must be registered')
  assert.ok(panellist, 'sidebar.panellist must be registered')
  assert.equal(main.options.key, panellist.options.id, 'main key must equal panellist id')

  const tool = record.registrations.find(row => row.options.name === 'tool.call.toolview')
  assert.equal(tool.options.key, 'ik_probe_echo')

  const body = record.registrations.find(row => row.options.name === 'sidebar.right.pane.tab')
  const title = record.registrations.find(row => row.options.name === 'sidebar.right.pane.tab.title')
  assert.equal(body.options.key, 'dsh-ik-probe-claim')
  assert.equal(title.options.key, body.options.key)
  assert.equal(record.tabTypes.length, 1)
  assert.equal(record.tabTypes[0].kind, body.options.key)

  const section = record.registrations.find(row => row.options.name === 'settings.section')
  const icon = record.registrations.find(row => row.options.name === 'settings.section.icon')
  assert.equal(section.options.id, 'dsh-ik-probe')
  assert.equal(icon.options.id, section.options.id)

  const header = record.registrations.find(row => row.options.name === 'conversation.session.header.actions')
  assert.ok(header, 'header probe entry must be registered')

  assert.ok(record.locales.some(row => row.ns === 'dsh-ik-probe'))
  assert.ok(record.optionalInjections.some(names => names.includes('sidebarRightTabs')))
  assert.ok(record.injectedSlots.includes('sidebar.right.pane.tab'))
})

test('panel and tool components render without touching document', () => {
  const def = loadClient()
  const module = def.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: value => [value, () => {}],
  }))
  const { ctx, record } = fakeContext()
  module.apply(ctx)
  const main = record.registrations.find(row => row.options.name === 'main')
  const rendered = main.component({ openClaim: () => ({ ok: true }) })
  const panel = rendered.type(rendered.props)
  assert.equal(panel.props['data-ik-probe'], 'panel')
  const tool = record.registrations.find(row => row.options.name === 'tool.call.toolview')
  const card = tool.component({ phase: 'result', block: { result: { claimId: 'x', statement: 'y' } }, openClaim: () => ({ ok: true }) })
  const body = card.type(card.props)
  assert.equal(body.props['data-ik-probe'], 'tool-card')
})
