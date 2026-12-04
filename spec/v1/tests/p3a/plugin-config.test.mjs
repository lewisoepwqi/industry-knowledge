import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import {
  Config,
  configFingerprint,
  countActiveRuns,
  resolveRawConfig,
  summarizeConfig,
  validateRawConfig,
} from '../../../../src/plugin/config.mjs'
import { IkConfigService } from '../../../../src/plugin/config-service.mjs'
import { registerIkRemote } from '../../../../src/plugin/ik-remote-registration.mjs'
import { openStore, bootstrapGenesis, openQueryStore } from '../../../../src/core/store.mjs'
import { initializeWorkspace, ensureWorkspace, defaultWorkspacePath } from '../../../../src/plugin/workspace-init.mjs'
import { readEffectiveConfig } from '../../../../src/plugin/effective-config.mjs'
import { IK_CONFIG_REMOTE } from '../../../../src/shared/ik-config-remote.js'

const suiteHome = mkdtempSync(join(tmpdir(), 'ik-config-suite-'))
const previousSuiteHome = process.env.DSH_HOME
const previousSuiteProfile = process.env.DSH_PROFILE
process.env.DSH_HOME = suiteHome
process.env.DSH_PROFILE = 'ik-config-suite'
after(() => {
  if (previousSuiteHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousSuiteHome
  if (previousSuiteProfile === undefined) delete process.env.DSH_PROFILE
  else process.env.DSH_PROFILE = previousSuiteProfile
  rmSync(suiteHome, { recursive: true, force: true })
})

function ownerContext(overrides = {}) {
  return {
    invocation: { peer: { principal: { kind: 'owner' } } },
    configEditor: {
      configuration: () => [],
      edit: async (_entry, change) => { change({}, {}) },
    },
    ...overrides,
  }
}

function serviceFor(ctx, hooks) {
  const service = Object.create(IkConfigService.prototype)
  service.ctx = ctx
  service.hooks = hooks
  return service
}

test('Config keeps research absent by default and validates volatile fields', () => {
  const empty = resolveRawConfig({})
  assert.equal(empty.mode, 'host')
  assert.equal(empty.autoSetup, true)
  assert.equal(empty.workspaceId, 'workspace:default')
  assert.equal(empty.search.defaultLimit, 20)
  assert.equal(Boolean(empty.research), false)

  const explicitNull = resolveRawConfig({ research: null })
  assert.equal(Boolean(explicitNull.research), false)

  const explicitObject = resolveRawConfig({ research: {} })
  assert.equal(Boolean(explicitObject.research), true)
  assert.equal(Boolean(explicitObject.research.visualModel), false)
  assert.equal(Boolean(explicitObject.research.compileScope), false)
  assert.equal(Boolean(explicitObject.research.discovery), false)
  assert.equal(explicitObject.research.maxSchemaRepairRetries, 1)
  assert.equal(explicitObject.research.timeouts.planMs, 90_000)

  assert.throws(() => Config({ mode: 'unknown' }), /mode/)
  assert.throws(() => Config({ search: { defaultLimit: 0 } }), /defaultLimit/)
  assert.throws(() => Config({ search: { defaultLimit: 1.5 } }), /defaultLimit/)
})

test('config summary masks host paths and session identity', () => {
  const summary = summarizeConfig(resolveRawConfig({
    dbPath: '/home/alice/private/ik.sqlite',
    workspaceId: 'workspace:demo',
    research: {
      runId: 'run:1',
      sessionId: 'session:very-secret',
      workspaceDir: '/home/alice/private/workspace',
      workflow: 'factory',
      discovery: { domains: ['example.com'], rights: { access_level: 'public', use_scope: 'cite_only', retention: 'short_excerpt' } },
    },
  }))
  assert.equal(summary.dbPath, '…/ik.sqlite')
  assert.equal(summary.research.workspaceDir, '…/workspace')
  assert.equal(summary.research.sessionId, 'sess…cret')
  assert.equal(summary.research.sourceCount, 0)
  assert.deepEqual(summary.research.discovery.domains, ['example.com'])
})

test('resource validation rejects relative and missing paths', () => {
  const relative = validateRawConfig({ dbPath: 'relative.sqlite' })
  assert.equal(relative.ok, false)
  assert.ok(relative.errors.some(row => row.path === 'dbPath'))

  const dir = mkdtempSync(join(tmpdir(), 'ik-config-'))
  try {
    const missing = validateRawConfig({ dbPath: join(dir, 'missing.sqlite') })
    assert.equal(missing.ok, false)
    assert.ok(missing.errors.some(row => row.path === 'dbPath'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikConfig Remote is owner-only and exposes the expected methods', () => {
  assert.deepEqual(IK_CONFIG_REMOTE.descriptors.map(row => row.method), ['describe', 'validate', 'testSearchEngine', 'initializeWorkspace', 'autoSetup', 'save'])
  const service = serviceFor(ownerContext({ invocation: { peer: { principal: { kind: 'viewer' } } } }), {})
  assert.throws(() => service.describe(), /Only the Host owner/)
})

test('ikConfig testSearchEngine reports missing engines without touching the network', async () => {
  const saved = process.env.METASO_API_KEY
  delete process.env.METASO_API_KEY
  try {
    const service = serviceFor(ownerContext(), {})
    const result = await service.testSearchEngine({ search: { engines: { metaso: { enabled: true, apiKey: '' } } } })
    assert.equal(result.ok, false)
    assert.equal(result.error.code, 'NO_ENGINE')
    assert.deepEqual(result.engines, [])
  } finally {
    if (saved !== undefined) process.env.METASO_API_KEY = saved
  }
})

test('workspace initialization creates a queryable genesis database and never overwrites', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-workspace-init-'))
  const dbPath = join(dir, 'new.sqlite')
  try {
    assert.throws(() => initializeWorkspace({ dbPath: 'relative.sqlite', workspaceId: 'workspace:test' }), /绝对路径/)
    const result = initializeWorkspace({ dbPath, workspaceId: 'workspace:test' })
    assert.equal(result.ok, true)
    assert.equal(result.releaseId, 'release:genesis')
    const query = openQueryStore(dbPath)
    assert.equal(query.db.prepare('SELECT workspace_id FROM workspaces').get().workspace_id, 'workspace:test')
    assert.equal(query.db.prepare("SELECT count(*) AS n FROM releases WHERE release_id='release:genesis'").get().n, 1)
    query.close()

    writeFileSync(dbPath, 'do-not-overwrite')
    assert.throws(() => initializeWorkspace({ dbPath, workspaceId: 'workspace:other' }), /EEXIST|already exists/i)
    assert.equal(readFileSync(dbPath, 'utf8'), 'do-not-overwrite')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikConfig workspace initialization is owner-only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-workspace-owner-'))
  try {
    const viewer = serviceFor(ownerContext({ invocation: { peer: { principal: { kind: 'viewer' } } } }), {})
    assert.throws(() => viewer.initializeWorkspace({ dbPath: join(dir, 'viewer.sqlite'), workspaceId: 'workspace:test' }), /Only the Host owner/)
    assert.equal(existsSync(join(dir, 'viewer.sqlite')), false)
    const owner = serviceFor(ownerContext(), {})
    const result = owner.initializeWorkspace({ dbPath: join(dir, 'owner.sqlite'), workspaceId: 'workspace:test' })
    assert.equal(result.ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('default workspace path is stable per profile and ensureWorkspace reuses a valid database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-workspace-default-'))
  const previousHome = process.env.DSH_HOME
  const previousProfile = process.env.DSH_PROFILE
  try {
    process.env.DSH_HOME = dir
    process.env.DSH_PROFILE = 'ik-test'
    const dbPath = defaultWorkspacePath()
    assert.equal(dbPath, join(dir, 'data', 'industry-knowledge', 'ik-test', 'knowledge.sqlite'))
    const first = ensureWorkspace({ dbPath, workspaceId: 'workspace:test' })
    assert.equal(first.created, true)
    const second = ensureWorkspace({ dbPath, workspaceId: 'workspace:test' })
    assert.equal(second.created, false)
    assert.equal(second.releaseId, 'release:genesis')
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    if (previousProfile === undefined) delete process.env.DSH_PROFILE
    else process.env.DSH_PROFILE = previousProfile
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikConfig autoSetup creates the default workspace without writing profile config', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-auto-setup-'))
  const previousHome = process.env.DSH_HOME
  const previousProfile = process.env.DSH_PROFILE
  try {
    process.env.DSH_HOME = dir
    process.env.DSH_PROFILE = 'ik-auto-test'
    const entry = { options: { id: 'dsh-ik-host', config: { mode: 'host' } } }
    let edits = 0
    let applied
    const states = []
    const ctx = ownerContext({
      configEditor: {
        configuration: () => [{ entry, inherited: {}, override: {} }],
        edit: async (_entry, change) => { edits += 1; return change(entry.options.config, {}) },
      },
    })
    const service = serviceFor(ctx, {
      entry,
      getConfig: () => Config({ mode: 'host' }),
      getActiveRuns: () => 0,
      setConfigSaving: () => {},
      setAutoSetupState: value => states.push(value),
      applyAutoSetup: value => { applied = value },
    })
    const result = await service.autoSetupInternal()
    assert.equal(result.ok, true)
    assert.equal(result.created, true)
    assert.equal(result.configured, true)
    assert.deepEqual(states.map(state => state.status), ['running', 'ready'])
    assert.equal(edits, 0, 'auto setup must not write the profile config')
    const expectedPath = join(dir, 'data', 'industry-knowledge', 'ik-auto-test', 'knowledge.sqlite')
    assert.equal(applied.dbPath, expectedPath)
    assert.equal(applied.workspaceId, 'workspace:default')
    const effective = readEffectiveConfig()
    assert.equal(effective.state, 'ready')
    assert.equal(effective.dbPath, expectedPath)
    const query = openQueryStore(expectedPath)
    assert.equal(query.db.prepare("SELECT count(*) AS n FROM releases WHERE release_id='release:genesis'").get().n, 1)
    query.close()
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    if (previousProfile === undefined) delete process.env.DSH_PROFILE
    else process.env.DSH_PROFILE = previousProfile
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ikConfig autoSetup Remote remains owner-only', async () => {
  const viewer = serviceFor(ownerContext({ invocation: { peer: { principal: { kind: 'viewer' } } } }), {})
  await assert.rejects(() => viewer.autoSetup(), /Only the Host owner/)
})

test('active run count includes non-terminal database runs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-active-runs-'))
  const dbPath = join(dir, 'ik.sqlite')
  try {
    const store = openStore(dbPath)
    bootstrapGenesis(store.db, {
      workspaceId: 'workspace:test', taskId: 'task:test', runId: 'run:test', now: '2026-12-03T00:00:00.000Z',
      spec: { budget_json: '{}' },
    })
    store.db.prepare("UPDATE runs SET state='researching' WHERE run_id='run:test'").run()
    assert.equal(countActiveRuns(dbPath, 'workspace:test'), 1, 'a started genesis-baseline run is a real active run')
    store.db.prepare("UPDATE runs SET state='completed' WHERE run_id='run:test'").run()
    assert.equal(countActiveRuns(dbPath, 'workspace:test'), 0)
    store.db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,state,base_release_id,started_at)
      VALUES('run:real','workspace:test','task:test',1,'planning','release:genesis',?)`).run('2026-12-03T00:00:00.000Z')
    assert.equal(countActiveRuns(dbPath, 'workspace:test'), 1)
    store.db.prepare("UPDATE runs SET state='completed' WHERE run_id='run:real'").run()
    assert.equal(countActiveRuns(dbPath, 'workspace:test'), 0)
    store.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('countActiveRuns 在无法检查时抛错而不是当作 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-active-corrupt-'))
  const dbPath = join(dir, 'bad.sqlite')
  try {
    writeFileSync(dbPath, 'not a database')
    assert.throws(() => countActiveRuns(dbPath, 'workspace:test'), /无法检查|inspect/i)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Factory validation rejects rights that cannot save full source copies', () => {
  const result = validateRawConfig({
    dbPath: null,
    research: {
      runId: 'run:test', sessionId: 'session:test', workspaceDir: '/tmp', workflow: 'factory',
      discovery: {
        domains: ['example.com'],
        rights: { access_level: 'public', use_scope: 'cite_only', retention: 'short_excerpt' },
      },
    },
  })
  assert.equal(result.ok, false)
  assert.ok(result.errors.some(row => row.path === 'research.discovery.rights'))
})

test('IkConfigService binds the Host Gateway and registers the industryConfig namespace', async () => {
  class FakeService extends Service {}
  const ctx = new Context()
  const configEditor = new FakeService(ctx, 'configEditor')
  configEditor.configuration = () => []
  configEditor.edit = async () => {}
  const typert = new FakeService(ctx, 'typert')
  let contribution
  typert.register = value => { contribution = value; return () => {} }
  const service = new IkConfigService(ctx, {
    entry: { options: { id: 'dsh-ik-host', config: { mode: 'host' } } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  assert.equal(service.typertRemote.serviceKey, 'ikConfig')
  assert.equal(service.typertRemote.namespace, 'industryConfig')
  registerIkRemote(ctx)
  assert.equal(contribution.face, 'host')
  assert.deepEqual(contribution.invocations.map(row => `${row.namespace}/${row.method}`), [
    'industryConfig/describe',
    'industryConfig/validate',
    'industryConfig/testSearchEngine',
    'industryConfig/initializeWorkspace',
    'industryConfig/autoSetup',
    'industryConfig/save',
    'industryReview/decide',
  ])
})

test('ikConfig describe returns a revision and active run count', () => {
  const service = serviceFor(ownerContext(), {
    entry: { options: { id: 'dsh-ik-host', config: { mode: 'host' } } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 2,
  })
  const view = service.describe()
  assert.equal(view.config.mode, 'host')
  assert.equal(typeof view.revision, 'string')
  assert.equal(view.activeRuns, 2)
  assert.equal(view.writable, true)
})

test('ikConfig describe succeeds in read-only mode when configEditor is absent (DSH Desktop)', async () => {
  const ctx = {
    ...ownerContext(),
    configEditor: undefined,
    get: () => undefined,
  }
  const service = serviceFor(ctx, {
    entry: { options: { id: 'dsh-ik-host', config: { mode: 'host' } } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
  })
  const view = service.describe()
  assert.equal(view.config.mode, 'host')
  assert.equal(typeof view.revision, 'string')
  assert.equal(view.writable, false)
  await assert.rejects(
    () => service.save({ mode: 'host', autoSetup: true, workspaceId: 'workspace:default' }, view.revision),
    err => err.code === 'ikConfig/read-only',
  )
})

test('ikConfig save refuses active runs and stale revisions', async () => {
  const active = serviceFor(ownerContext(), {
    entry: { options: { id: 'dsh-ik-host' } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 1,
    setConfigSaving: () => {},
  })
  await assert.rejects(
    () => active.save({ mode: 'host' }, 'revision', new AbortController().signal),
    cause => cause.code === 'ikConfig/run-active',
  )

  const stale = serviceFor(ownerContext({
    configEditor: {
      configuration: () => [],
      edit: async (_entry, change) => change({ mode: 'consulting' }, {}),
    },
  }), {
    entry: { options: { id: 'dsh-ik-host' } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  await assert.rejects(
    () => stale.save({ mode: 'host' }, 'stale', new AbortController().signal),
    cause => cause.code === 'ikConfig/conflict',
  )
})

test('ikConfig save keeps mode read-only to avoid removing its own Remote and API', async () => {
  const service = serviceFor(ownerContext({
    configEditor: {
      configuration: () => [],
      edit: async () => { throw new Error('must not edit') },
    },
  }), {
    entry: { options: { id: 'dsh-ik-host' } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  const result = await service.save({ mode: 'consulting' }, configFingerprint({ mode: 'host' }, {}), new AbortController().signal)
  assert.equal(result.ok, false)
  assert.equal(result.errors[0].path, 'mode')
})

test('ikConfig save persists a validated candidate through configEditor', async () => {
  let saved
  const service = serviceFor(ownerContext({
    configEditor: {
      configuration: () => [],
      edit: async (_entry, change) => { saved = change({ mode: 'host' }, {}) },
    },
  }), {
    entry: { options: { id: 'dsh-ik-host' } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  const result = await service.save(
    { mode: 'host', search: { defaultLimit: 5 } },
    configFingerprint({ mode: 'host' }, {}),
    new AbortController().signal,
  )
  assert.equal(result.ok, true)
  assert.equal(result.requiresRemount, true)
  assert.equal(saved.mode, 'host')
  assert.equal(saved.search.defaultLimit, 5)
})

test('ikConfig revision uses the same entry config that configEditor.edit receives', async () => {
  const entry = { options: { id: 'dsh-ik-host', config: { mode: 'host' } } }
  const inherited = { mode: 'host' }
  let saved
  const service = serviceFor(ownerContext({
    configEditor: {
      configuration: () => [{ entry, inherited, override: {} }],
      edit: async (_entry, change) => { saved = change(entry.options.config, inherited) },
    },
  }), {
    entry,
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  const view = service.describe()
  assert.equal(view.revision, configFingerprint({ mode: 'host' }, { mode: 'host' }))
  const result = await service.save({ mode: 'host', search: { defaultLimit: 7 } }, view.revision, new AbortController().signal)
  assert.equal(result.ok, true)
  assert.equal(saved.search.defaultLimit, 7)
})

test('ikConfig save returns success after edit remounts and retires its context', async () => {
  const entry = { options: { id: 'dsh-ik-host', config: { mode: 'host' } } }
  const inherited = { mode: 'host' }
  const ctx = ownerContext()
  const editor = ctx.configEditor
  let inactive = false
  let saved
  Object.defineProperty(ctx, 'configEditor', {
    get() {
      if (inactive) throw new Error('cannot get required service "configEditor" in inactive context')
      return editor
    },
  })
  editor.configuration = () => [{ entry, inherited, override: {} }]
  editor.edit = async (_entry, change) => {
    saved = change(entry.options.config, inherited)
    inactive = true
  }
  const service = serviceFor(ctx, {
    entry,
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  const revision = service.revision()
  const result = await service.save(
    { mode: 'host', search: { defaultLimit: 9 } },
    revision,
    new AbortController().signal,
  )
  assert.equal(result.ok, true)
  assert.equal(saved.search.defaultLimit, 9)
  assert.equal(result.revision, configFingerprint(saved, inherited))
})

test('config summary is a strict allowlist and never echoes unknown secret keys', () => {
  const summary = summarizeConfig(resolveRawConfig({
    search: { defaultLimit: 20, debugToken: 'search-secret' },
    research: {
      runId: 'run:1',
      sessionId: 'session:very-secret',
      workspaceDir: '/home/alice/private/workspace',
      visualModel: { provider: 'p', model: 'm', apiKey: 'model-secret' },
      timeouts: { agentMs: 1000, internalToken: 'timeout-secret' },
      discovery: {
        domains: ['example.com'],
        rights: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text', apiKey: 'rights-secret' },
      },
    },
  }))
  const encoded = JSON.stringify(summary)
  for (const secret of ['search-secret', 'model-secret', 'timeout-secret', 'rights-secret']) {
    assert.equal(encoded.includes(secret), false)
  }
  assert.deepEqual(summary.search, { defaultLimit: 20 })
  assert.deepEqual(summary.research.visualModel, { provider: 'p', model: 'm' })
  assert.deepEqual(summary.research.timeouts, {
    agentMs: 1000, planMs: 90_000, compileMs: 100_000, verifyMs: 240_000, screenMs: 75_000,
  })
  assert.deepEqual(summary.research.discovery.rights, {
    access_level: 'public', use_scope: 'local_copy', retention: 'full_text',
  })
})

test('first engine save can claim ik-multi as the default web search provider', async () => {
  const service = serviceFor(ownerContext(), {})
  const writes = []
  const editor = {
    configuration: () => [{ entry: { options: { id: 'web', config: {} } }, inherited: {} }],
    edit: async (_entry, change) => { writes.push(change({}, {})) },
  }
  const claimed = await service.claimDefaultSearchProvider({
    editor,
    logger: null,
    searchConfig: { engines: { metaso: { enabled: true, apiKey: 'mk' } } },
  })
  assert.equal(claimed, true)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].searchProvider, 'ik-multi')

  const preserved = []
  const explicit = {
    configuration: () => [{ entry: { options: { id: 'web', config: { searchProvider: 'deepseek-search-api' } } }, inherited: {} }],
    edit: async (_entry, change) => { preserved.push(change({}, {})) },
  }
  const second = await service.claimDefaultSearchProvider({
    editor: explicit,
    logger: null,
    searchConfig: { engines: { metaso: { enabled: true, apiKey: 'mk' } } },
  })
  assert.equal(second, false)
  assert.equal(preserved.length, 0)
})

test('HTTP fallback endpoints expose status.remote diagnostics and read-only /api/ik/config/*', async () => {
  const { createKnowledgeApiHandler } = await import('../../../../src/plugin/http-api.mjs')
  const api = createKnowledgeApiHandler({
    getDbPath: () => null,
    getWorkspaceId: () => 'workspace:default',
    getAutoSetupState: () => ({ status: 'disabled', code: null, message: null }),
    getRemoteStatus: () => ({
      typertInjected: false,
      configEditorPresent: false,
      ikConfigMounted: false,
      ikReviewMounted: false,
      error: null,
    }),
    getConfigDescribe: () => ({
      config: { mode: 'host', workspaceId: 'workspace:default', dbPath: null },
      revision: 'rev-1',
      activeRuns: 0,
      writable: false,
      saving: false,
      autoSetupError: null,
      transport: 'http-fallback',
    }),
    validateConfig: candidate => ({ ok: candidate?.mode === 'host', errors: [] }),
  })

  const invoke = async (method, url, body = null) => {
    let statusCode = 0
    let raw = ''
    const req = {
      method,
      url,
      async *[Symbol.asyncIterator]() {
        if (body !== null) yield Buffer.from(JSON.stringify(body))
      },
    }
    const res = {
      writeHead(code) { statusCode = code },
      end(chunk = '') { raw += String(chunk) },
    }
    await api.handler(req, res)
    return { statusCode, json: JSON.parse(raw) }
  }

  const statusRes = await invoke('GET', '/api/ik/status')
  assert.equal(statusRes.statusCode, 200)
  assert.equal(statusRes.json.remote.typertInjected, false)
  assert.equal(statusRes.json.remote.ikConfigMounted, false)

  const descRes = await invoke('GET', '/api/ik/config/describe')
  assert.equal(descRes.statusCode, 200)
  assert.equal(descRes.json.transport, 'http-fallback')
  assert.equal(descRes.json.writable, false)
  assert.equal(descRes.json.config.mode, 'host')

  const valRes = await invoke('POST', '/api/ik/config/validate', { config: { mode: 'host' } })
  assert.equal(valRes.statusCode, 200)
  assert.equal(valRes.json.ok, true)
})

test('IkConfigService and IkReviewService mount when ctx.root is guarded by Cordis inject check', async () => {
  const { IkReviewService } = await import('../../../../src/plugin/review-service.mjs')
  const provided = new Map()
  const editor = {
    configuration: () => [],
    edit: async () => {},
  }
  const restrictedCtx = {
    reflect: {
      provide(name, value) { provided.set(name, value) },
    },
    get(name) {
      if (name === 'configEditor') return editor
      return undefined
    },
    invocation: { peer: { principal: { kind: 'owner' } } },
    get root() {
      throw new Error('cannot get property "root" without inject')
    },
    get configEditor() {
      throw new Error('cannot get property "configEditor" without inject')
    },
    get logger() {
      throw new Error('cannot get property "logger" without inject')
    },
  }

  const configSvc = new IkConfigService(restrictedCtx, {
    entry: { options: { id: 'dsh-ik-host', config: { mode: 'host' } } },
    getConfig: () => Config({ mode: 'host' }),
    getActiveRuns: () => 0,
    setConfigSaving: () => {},
  })
  const reviewSvc = new IkReviewService(restrictedCtx, {
    getDbPath: () => null,
    getWorkspaceId: () => 'workspace:default',
  })

  assert.equal(provided.get('ikConfig'), configSvc)
  assert.equal(provided.get('ikReview'), reviewSvc)
  assert.equal(configSvc.typertRemote.namespace, 'industryConfig')
  assert.equal(reviewSvc.typertRemote.namespace, 'industryReview')
  const desc = configSvc.describe()
  assert.equal(desc.writable, true)
  assert.equal(desc.config.mode, 'host')
})
