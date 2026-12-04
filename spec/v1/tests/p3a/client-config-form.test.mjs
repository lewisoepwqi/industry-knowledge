import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AdvancedConfigModel, ConfigFormModel, buildConfigOps, collectDirtyPaths, createHttpConfigFallback, createRemoteNamespaceFacade, describeWithRetry, jsonEqual, pathKey, safeRemoteNamespace, validateLimitText, validateNumberText,
} from '../../../../src/client/configForm.js'

function clone(value) {
  return structuredClone(value)
}

function applyOps(target, ops) {
  const next = clone(target)
  for (const op of ops) {
    let current = next
    for (const part of op.path.slice(0, -1)) {
      if (!current[part] || typeof current[part] !== 'object') current[part] = {}
      current = current[part]
    }
    if (op.op === 'unset') delete current[op.path.at(-1)]
    else current[op.path.at(-1)] = clone(op.value)
  }
  return next
}

function createScope(initial = {}) {
  let snapshot = {
    status: 'ready',
    value: { releaseId: null, search: { defaultLimit: 20 } },
    base: { releaseId: null, search: { defaultLimit: 20 } },
    user: {},
    revision: 1,
    writable: true,
    ...initial,
  }
  const listeners = new Set()
  const calls = []
  let mutateImpl = async () => true
  const emit = () => { for (const listener of listeners) listener() }
  return {
    calls,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setMutateImpl(fn) { mutateImpl = fn },
    replaceSnapshot(next) {
      snapshot = { ...snapshot, ...next }
      emit()
    },
    async mutate(ops, revision) {
      calls.push({ ops: clone(ops), revision })
      const accepted = await mutateImpl(ops, revision)
      if (accepted === true) {
        snapshot = {
          ...snapshot,
          value: applyOps(snapshot.value, ops),
          user: applyOps(snapshot.user ?? {}, ops),
          revision: snapshot.revision + 1,
        }
        emit()
      }
      return accepted
    },
  }
}

function advancedRemote(overrides = {}) {
  const calls = []
  return {
    calls,
    async describe() {
      calls.push(['describe'])
      return {
        ok: true,
        value: {
          config: { mode: 'host', dbPath: null, workspaceId: 'workspace:default', releaseId: null, search: { defaultLimit: 20 }, research: null },
          revision: 'r1',
          activeRuns: 0,
          writable: true,
        },
      }
    },
    async validate(config) {
      calls.push(['validate', clone(config)])
      return { ok: true, value: { ok: true, errors: [] } }
    },
    async save(config, revision) {
      calls.push(['save', clone(config), revision])
      return { ok: true, value: { ok: true, revision: 'r2', requiresRemount: true } }
    },
    ...overrides,
  }
}

test('configuration describe retries transient 404 transport failures', async () => {
  let calls = 0
  const remote = {
    async describe() {
      calls += 1
      if (calls < 3) throw new Error('transport failure for /api/industryConfig/describe: HTTP 404')
      return { ok: true, value: { config: { mode: 'host' }, revision: 'r1', activeRuns: 0, writable: true } }
    },
  }
  const result = await describeWithRetry(remote, { sleep: async () => {} })
  assert.equal(result.ok, true)
  assert.equal(calls, 3)

  const model = new AdvancedConfigModel(remote)
  assert.equal(await model.load(), true)
  assert.equal(model.getState().status, 'ready')
})

test('Remote namespace facade keeps identity while forwarding to the latest proxy', async () => {
  let current = { describe: async () => 'first' }
  const facade = createRemoteNamespaceFacade(() => current)
  assert.equal(await facade.describe(), 'first')
  current = { describe: async () => 'second' }
  assert.equal(await facade.describe(), 'second')
  assert.equal(facade.describe instanceof Function, true)
  assert.equal(facade.autoSetup instanceof Function, true)
})

test('optional Remote namespaces swallow Cordis inject-guard errors', () => {
  const guarded = new Proxy({}, {
    get(_target, property) {
      throw new Error(`cannot get property "remote.${String(property)}" without inject`)
    },
  })
  assert.equal(safeRemoteNamespace(guarded, 'settings'), null)
  assert.equal(safeRemoteNamespace(guarded, 'industryConfig'), null)
  assert.equal(safeRemoteNamespace(null, 'settings'), null)
  const settings = { openSettingsDocument: () => {} }
  assert.equal(safeRemoteNamespace({ settings }, 'settings'), settings)
})

test('volatile form stages ordered ops and saves with the opened revision', async () => {
  const scope = createScope()
  const model = new ConfigFormModel(scope)
  model.start()
  assert.equal(model.getState().dirty, false)
  assert.equal(model.getState().fields.defaultLimit.text, '20')

  model.setField(['releaseId'], 'release-2')
  model.setField(['search', 'defaultLimit'], '10')
  assert.equal(model.getState().dirty, true)
  assert.deepEqual(model.buildOps(), [
    { op: 'set', path: ['releaseId'], value: 'release-2' },
    { op: 'set', path: ['search', 'defaultLimit'], value: 10 },
  ])

  assert.equal(await model.save(), true)
  assert.deepEqual(scope.calls, [{
    ops: [
      { op: 'set', path: ['releaseId'], value: 'release-2' },
      { op: 'set', path: ['search', 'defaultLimit'], value: 10 },
    ],
    revision: 1,
  }])
  assert.equal(model.getState().dirty, false)
  assert.equal(model.getState().notice, 'saved')
  assert.equal(model.getState().fields.releaseId.text, 'release-2')
  assert.equal(model.getState().fields.defaultLimit.text, '10')
})

test('reset stages unset and displays the inherited value', async () => {
  const scope = createScope({
    value: { releaseId: 'user-release', search: { defaultLimit: 30 } },
    base: { releaseId: 'base-release', search: { defaultLimit: 12 } },
    user: { releaseId: 'user-release', search: { defaultLimit: 30 } },
  })
  const model = new ConfigFormModel(scope)
  model.start()
  assert.equal(model.getState().fields.releaseId.overridden, true)

  model.resetField(['releaseId'])
  model.resetField(['search', 'defaultLimit'])
  assert.equal(model.getState().fields.releaseId.text, 'base-release')
  assert.equal(model.getState().fields.defaultLimit.text, '12')
  assert.equal(model.getState().fields.releaseId.overridden, false)
  assert.deepEqual(model.buildOps(), [
    { op: 'unset', path: ['releaseId'] },
    { op: 'unset', path: ['search', 'defaultLimit'] },
  ])
  assert.equal(await model.save(), true)
  assert.equal(model.getState().dirty, false)
})

test('dirty drafts survive background snapshots and discard adopts the latest values', () => {
  const scope = createScope()
  const model = new ConfigFormModel(scope)
  model.start()
  model.setField(['search', 'defaultLimit'], '5')
  scope.replaceSnapshot({
    value: { releaseId: 'external', search: { defaultLimit: 35 } },
    user: { releaseId: 'external', search: { defaultLimit: 35 } },
    revision: 2,
  })
  assert.equal(model.getState().fields.defaultLimit.text, '5')
  assert.equal(model.getState().dirty, true)
  assert.equal(model.getState().latestRevision, 2)

  model.discard()
  assert.equal(model.getState().fields.defaultLimit.text, '35')
  assert.equal(model.getState().fields.releaseId.text, 'external')
  assert.equal(model.getState().dirty, false)
  assert.equal(model.getState().revision, 2)
})

test('boolean save failure distinguishes rejection from revision conflict and retries latest', async () => {
  const scope = createScope()
  const model = new ConfigFormModel(scope)
  model.start()
  model.setField(['search', 'defaultLimit'], '8')
  scope.setMutateImpl(async () => false)
  assert.equal(await model.save(), false)
  assert.equal(model.getState().conflict, false)
  assert.equal(model.getState().notice, 'failed')
  assert.equal(model.getState().fields.defaultLimit.text, '8')

  scope.setMutateImpl(async () => {
    scope.replaceSnapshot({ revision: 2, value: { releaseId: null, search: { defaultLimit: 40 } } })
    return false
  })
  assert.equal(await model.save(), false)
  assert.equal(model.getState().conflict, true)
  assert.equal(model.getState().fields.defaultLimit.text, '8')

  scope.setMutateImpl(async () => true)
  assert.equal(await model.retryLatest(), true)
  assert.equal(scope.calls.at(-1).revision, 2)
  assert.equal(model.getState().conflict, false)
  assert.equal(model.getState().notice, 'saved')
})

test('each form model owns an independent draft and honors unavailable/read-only state', async () => {
  const scope = createScope()
  const left = new ConfigFormModel(scope)
  const right = new ConfigFormModel(scope)
  left.start()
  right.start()
  left.setField(['releaseId'], 'left')
  right.setField(['releaseId'], 'right')
  assert.equal(left.getState().fields.releaseId.text, 'left')
  assert.equal(right.getState().fields.releaseId.text, 'right')
  left.discard()
  assert.equal(right.getState().fields.releaseId.text, 'right')

  scope.replaceSnapshot({ writable: false })
  assert.equal(right.getState().writable, false)
  assert.equal(await right.save(), false)

  const unavailable = new ConfigFormModel(null)
  unavailable.start()
  assert.equal(unavailable.getState().status, 'unavailable')
  assert.equal(await unavailable.save(), false)
})

test('limit validation and operation helpers stay pure', () => {
  assert.equal(validateLimitText('1'), null)
  assert.equal(validateLimitText('50'), null)
  assert.equal(validateLimitText('0'), 'range')
  assert.equal(validateLimitText('51'), 'range')
  assert.equal(validateLimitText('1.5'), 'range')
  assert.equal(validateLimitText(''), 'required')
  assert.equal(validateNumberText('0', 0, 1), null)
  assert.equal(validateNumberText('1', 0, 1), null)
  assert.equal(validateNumberText('2', 0, 1), 'numberRange')
  assert.equal(validateNumberText('1000', 1000, 600000), null)
  assert.equal(validateNumberText('999', 1000, 600000), 'numberRange')
  assert.equal(validateNumberText('', 1000, 600000), 'numberRequired')
  assert.equal(pathKey(['research', 'sources']), 'research.sources')
  assert.equal(jsonEqual({ a: [1, 2] }, { a: [1, 2] }), true)
  assert.equal(jsonEqual({ a: 1 }, { a: 2 }), false)
  const edits = new Map([['releaseId', { kind: 'set', path: ['releaseId'], value: null }]])
  assert.deepEqual(buildConfigOps(edits), [{ op: 'set', path: ['releaseId'], value: null }])
  assert.deepEqual(collectDirtyPaths(
    { research: { sources: ['base'], timeouts: { agentMs: 1000, planMs: 2000 } } },
    { research: { sources: [], timeouts: { agentMs: 5000, planMs: 2000 } } },
  ), [['research', 'sources'], ['research', 'timeouts', 'agentMs']])
})

test('advanced form loads, validates JSON locally, calls Host validate, and saves with revision', async () => {
  const remote = advancedRemote()
  const model = new AdvancedConfigModel(remote)
  assert.equal(await model.load(), true)
  assert.equal(model.getState().status, 'ready')
  assert.equal(model.getState().activeRuns, 0)

  model.setField(['dbPath'], '/tmp/ik.sqlite')
  model.setJsonField(['research', 'sources'], '{broken')
  assert.equal(model.getState().invalid, true)
  assert.equal(await model.save(), false)
  assert.equal(remote.calls.some(call => call[0] === 'validate'), false)

  model.setJsonField(['research', 'sources'], '[]')
  assert.equal(model.getState().invalid, false)
  assert.equal(await model.save(), true)
  assert.deepEqual(remote.calls.map(call => call[0]), ['describe', 'validate', 'save'])
  assert.equal(remote.calls[1][1].mode, 'host')
  assert.equal(remote.calls[1][1].dbPath, '/tmp/ik.sqlite')
  assert.deepEqual(remote.calls[1][1].research.sources, [])
  assert.equal(remote.calls[2][2], 'r1')
  assert.equal(model.getState().revision, 'r2')
  assert.equal(model.getState().requiresRemount, true)
  assert.equal(model.getState().dirty, false)
})

test('advanced research toggle uses null or an object and validates numeric budgets', async () => {
  const remote = advancedRemote()
  const model = new AdvancedConfigModel(remote)
  await model.load()
  assert.equal(model.getState().draft.research, null)
  model.setField(['mode'], 'researcher')
  assert.equal(model.getState().draft.mode, 'host')
  assert.equal(model.getState().dirty, false)

  model.setResearchEnabled(true)
  assert.deepEqual(model.getState().draft.research, {})
  model.setField(['research', 'maxSchemaRepairRetries'], '2')
  assert.equal(model.getState().invalid, true)
  assert.equal(model.getState().errors['research.maxSchemaRepairRetries'], 'numberRange')
  assert.equal(await model.save(), false)

  model.setField(['research', 'maxSchemaRepairRetries'], '1')
  model.setField(['research', 'timeouts', 'agentMs'], '999')
  assert.equal(model.getState().invalid, true)
  model.setField(['research', 'timeouts', 'agentMs'], '1000')
  assert.equal(model.getState().invalid, false)
  assert.equal(model.getState().draft.research.maxSchemaRepairRetries, 1)
  assert.equal(model.getState().draft.research.timeouts.agentMs, 1000)
  model.setField(['research', 'workflow'], 'factory')
  model.setField(['research', 'doclingDir'], '')
  assert.equal(model.getState().draft.research.workflow, 'factory')
  assert.equal(model.getState().draft.research.doclingDir, '')
  model.setField(['research', 'workflow'], '')
  assert.equal(Object.hasOwn(model.getState().draft.research, 'workflow'), false)

  model.setResearchEnabled(false)
  assert.equal(model.getState().draft.research, null)
  assert.equal(model.getState().jsonText['research.sources'], '')
  assert.equal(model.getState().dirty, false)
})

test('advanced save is blocked by active runs and read-only Host state', async () => {
  const busy = new AdvancedConfigModel(advancedRemote({
    async describe() {
      return { ok: true, value: { config: { mode: 'host' }, revision: 'r1', activeRuns: 2, writable: true } }
    },
  }))
  await busy.load()
  busy.setField(['dbPath'], '/tmp/busy.sqlite')
  assert.equal(await busy.save(), false)
  assert.equal(busy.getState().dirty, true)

  const readOnly = new AdvancedConfigModel(advancedRemote({
    async describe() {
      return { ok: true, value: { config: { mode: 'host' }, revision: 'r1', activeRuns: 0, writable: false } }
    },
  }))
  await readOnly.load()
  readOnly.setField(['dbPath'], '/tmp/readonly.sqlite')
  assert.equal(await readOnly.save(), false)
  assert.equal(readOnly.getState().writable, false)
})

test('advanced Host field errors survive until the affected JSON field is edited', async () => {
  let saveCalls = 0
  const remote = advancedRemote({
    async validate() {
      return { ok: true, value: { ok: false, errors: [{ path: 'research.sources.0.sourceId', message: 'required' }] } }
    },
    async save() {
      saveCalls += 1
      return { ok: true, value: { ok: true, revision: 'r2', requiresRemount: false } }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['dbPath'], '/tmp/ik.sqlite')
  assert.equal(await model.save(), false)
  assert.equal(model.getState().errors['research.sources.0.sourceId'], 'required')
  assert.equal(saveCalls, 0)

  model.setJsonField(['research', 'sources'], '[{"sourceId":"s1"}]')
  assert.equal(model.getState().errors['research.sources.0.sourceId'], undefined)
  assert.equal(model.getState().invalid, false)
})

test('advanced save adopts the Host-normalized config and JSON text', async () => {
  const remote = advancedRemote({
    async save(config) {
      return {
        ok: true,
        value: {
          ok: true,
          revision: 'r2',
          requiresRemount: true,
          config: {
            ...clone(config),
            workspaceId: 'workspace:normalized',
            research: { ...clone(config.research), sources: [{ sourceId: 'normalized' }] },
          },
        },
      }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['workspaceId'], 'workspace:user')
  model.setJsonField(['research', 'sources'], '[]')
  assert.equal(await model.save(), true)
  assert.equal(model.getState().draft.workspaceId, 'workspace:normalized')
  assert.deepEqual(model.getState().draft.research.sources, [{ sourceId: 'normalized' }])
  assert.match(model.getState().jsonText['research.sources'], /normalized/)
  assert.equal(model.getState().dirty, false)
})

test('advanced conflict keeps the draft and retry uses the newly described revision', async () => {
  let revision = 'r1'
  let conflict = true
  const remote = advancedRemote({
    async describe() {
      return { ok: true, value: { config: { mode: 'host' }, revision, activeRuns: 0, writable: true } }
    },
    async save(_config, expected) {
      if (conflict) return { ok: false, error: { code: 'ikConfig/conflict', message: 'changed' } }
      assert.equal(expected, revision)
      return { ok: true, value: { ok: true, revision: 'r3', requiresRemount: true } }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['workspaceId'], 'workspace:user')
  assert.equal(await model.save(), false)
  assert.equal(model.getState().conflict, true)
  assert.equal(model.getState().draft.workspaceId, 'workspace:user')

  revision = 'r2'
  conflict = false
  assert.equal(await model.retryLatest(), true)
  assert.equal(model.getState().revision, 'r3')
  assert.equal(model.getState().conflict, false)
})

test('advanced conflict retry merges only dirty paths and replaces JSON fields wholesale', async () => {
  const baseline = {
    mode: 'host',
    dbPath: '/base.sqlite',
    workspaceId: 'workspace:base',
    research: {
      workflow: 'reference',
      runId: 'run-base',
      sessionId: 'session-base',
      workspaceDir: '/workspace/base',
      sources: [{ sourceId: 'base' }],
      timeouts: { agentMs: 1000, planMs: 2000 },
    },
  }
  let current = clone(baseline)
  let revision = 'r1'
  let saveCalls = 0
  const candidates = []
  const remote = advancedRemote({
    async describe() {
      return { ok: true, value: { config: clone(current), revision, activeRuns: 0, writable: true } }
    },
    async save(config, expected) {
      saveCalls += 1
      candidates.push(clone(config))
      if (saveCalls === 1) return { ok: false, error: { code: 'ikConfig/conflict', message: 'changed' } }
      assert.equal(expected, 'r2')
      return { ok: true, value: { ok: true, revision: 'r3', requiresRemount: true } }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['dbPath'], '/user.sqlite')
  model.setJsonField(['research', 'sources'], '[]')
  model.setField(['research', 'timeouts', 'agentMs'], '5000')
  assert.deepEqual(model.getState().dirtyPaths, [
    ['dbPath'],
    ['research', 'sources'],
    ['research', 'timeouts', 'agentMs'],
  ])
  assert.equal(await model.save(), false)
  assert.equal(model.getState().conflict, true)

  current = {
    ...clone(baseline),
    dbPath: '/external.sqlite',
    workspaceId: 'workspace:external',
    research: {
      ...clone(baseline.research),
      runId: 'run-external',
      sources: [{ sourceId: 'external' }],
      timeouts: { agentMs: 9000, planMs: 8000 },
    },
  }
  revision = 'r2'
  assert.equal(await model.retryLatest(), true)

  const candidate = candidates[1]
  assert.equal(candidate.dbPath, '/user.sqlite')
  assert.equal(candidate.workspaceId, 'workspace:external')
  assert.equal(candidate.mode, 'host')
  assert.equal(candidate.research.runId, 'run-external')
  assert.deepEqual(candidate.research.sources, [])
  assert.equal(candidate.research.timeouts.agentMs, 5000)
  assert.equal(candidate.research.timeouts.planMs, 8000)
  assert.equal(model.getState().dirty, false)
})

test('null-to-object research edits merge field-by-field into an external research object', async () => {
  let current = { mode: 'host', research: null }
  let revision = 'r1'
  let saveCalls = 0
  const candidates = []
  const remote = advancedRemote({
    async describe() {
      return { ok: true, value: { config: clone(current), revision, activeRuns: 0, writable: true } }
    },
    async save(config, expected) {
      saveCalls += 1
      candidates.push(clone(config))
      if (saveCalls === 1) return { ok: false, error: { code: 'ikConfig/conflict', message: 'changed' } }
      assert.equal(expected, 'r2')
      return { ok: true, value: { ok: true, revision: 'r3', requiresRemount: true } }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['research', 'runId'], 'run-user')
  model.setField(['research', 'timeouts', 'agentMs'], '5000')
  assert.deepEqual(model.getState().dirtyPaths, [
    ['research', 'runId'],
    ['research', 'timeouts', 'agentMs'],
  ])
  assert.equal(await model.save(), false)

  current = {
    mode: 'host',
    research: {
      runId: 'run-external',
      sessionId: 'session-external',
      workspaceDir: '/workspace/external',
      sources: [{ sourceId: 'external' }],
      timeouts: { agentMs: 9000, planMs: 8000 },
    },
  }
  revision = 'r2'
  assert.equal(await model.retryLatest(), true)
  const candidate = candidates[1]
  assert.equal(candidate.research.runId, 'run-user')
  assert.equal(candidate.research.timeouts.agentMs, 5000)
  assert.equal(candidate.research.sessionId, 'session-external')
  assert.equal(candidate.research.workspaceDir, '/workspace/external')
  assert.deepEqual(candidate.research.sources, [{ sourceId: 'external' }])
  assert.equal(candidate.research.timeouts.planMs, 8000)
})

test('conflict merge blocks when an external delete removes a dirty path ancestor', async () => {
  const baseline = {
    mode: 'host',
    research: {
      runId: 'run-base',
      sessionId: 'session-base',
      workspaceDir: '/workspace/base',
      timeouts: { agentMs: 1000, planMs: 2000 },
    },
  }
  let current = clone(baseline)
  let revision = 'r1'
  let saveCalls = 0
  const candidates = []
  const remote = advancedRemote({
    async describe() {
      return { ok: true, value: { config: clone(current), revision, activeRuns: 0, writable: true } }
    },
    async save(config, expected) {
      saveCalls += 1
      candidates.push(clone(config))
      if (saveCalls === 1) return { ok: false, error: { code: 'ikConfig/conflict', message: 'changed' } }
      assert.equal(expected, 'r2')
      return { ok: true, value: { ok: true, revision: 'r3', requiresRemount: true } }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['research', 'timeouts', 'agentMs'], '5000')
  assert.equal(await model.save(), false)

  current = { mode: 'host', research: null }
  revision = 'r2'
  assert.equal(await model.retryLatest(), false)
  assert.equal(model.getState().conflict, true)
  assert.deepEqual(model.getState().mergeBlockedPaths, [['research', 'timeouts', 'agentMs']])
  assert.equal(model.getState().loadError, 'mergeBlocked')
  assert.equal(model.getState().draft.research.runId, 'run-base')
  assert.equal(model.getState().draft.research.timeouts.agentMs, 5000)
  assert.equal(saveCalls, 1, 'blocked merge must not issue another save')

  assert.equal(await model.restoreBlockedSections(), true)
  assert.equal(model.getState().conflict, false)
  assert.deepEqual(model.getState().mergeBlockedPaths, [])
  assert.equal(model.getState().draft.research.runId, 'run-base')
  assert.equal(await model.save(), true)
  assert.equal(candidates[1].research.runId, 'run-base')
  assert.equal(candidates[1].research.sessionId, 'session-base')
  assert.equal(candidates[1].research.workspaceDir, '/workspace/base')
  assert.equal(candidates[1].research.timeouts.agentMs, 5000)
})

test('successful save transport with a logical failure preserves the draft', async () => {
  const remote = advancedRemote({
    async save() {
      return {
        ok: true,
        value: { ok: false, errors: [{ path: 'dbPath', message: 'database disappeared after validation' }] },
      }
    },
  })
  const model = new AdvancedConfigModel(remote)
  await model.load()
  model.setField(['dbPath'], '/user.sqlite')
  assert.equal(await model.save(), false)
  assert.equal(model.getState().saving, false)
  assert.equal(model.getState().notice, 'failed')
  assert.equal(model.getState().invalid, true)
  assert.equal(model.getState().errors.dbPath, 'database disappeared after validation')
  assert.equal(model.getState().draft.dbPath, '/user.sqlite')
  assert.equal(model.getState().config.dbPath, null)
  assert.equal(model.getState().dirty, true)
})

test('disposed models ignore late save settlement', async () => {
  const scope = createScope()
  let resolveMutate
  scope.setMutateImpl(() => new Promise(resolve => { resolveMutate = resolve }))
  const model = new ConfigFormModel(scope)
  model.start()
  model.setField(['search', 'defaultLimit'], '9')
  const saving = model.save()
  model.dispose()
  resolveMutate(true)
  assert.equal(await saving, false)
  assert.equal(model.getState().notice, 'saving')
})

test('Remote namespace facade falls back to HTTP /api/ik/config/* on HTTP 404 or missing namespace', async () => {
  const calls = []
  const fallback = createHttpConfigFallback({
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init?.method ?? 'GET' })
      if (url === '/api/ik/config/describe') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            config: { mode: 'host', workspaceId: 'workspace:default', dbPath: null },
            revision: 'http-rev',
            activeRuns: 0,
            writable: false,
            transport: 'http-fallback',
          }),
        }
      }
      if (url === '/api/ik/config/validate') {
        return { ok: true, status: 200, json: async () => ({ ok: true, errors: [] }) }
      }
      return { ok: false, status: 404, json: async () => ({ error: 'NOT_FOUND', message: 'not found' }) }
    },
  })

  // Case 1: Remote throws HTTP 404 transport error
  const brokenRemote = {
    describe: async () => { throw new Error('transport failure for /api/industryConfig/describe: HTTP 404') },
    validate: async () => ({ ok: false, error: { message: 'HTTP 404 Not Found' } }),
  }
  const facade1 = createRemoteNamespaceFacade(() => brokenRemote, undefined, { fallback })
  const model = new AdvancedConfigModel(facade1)
  assert.equal(await model.load(), true)
  assert.equal(model.getState().status, 'ready')
  assert.equal(model.getState().writable, false)
  assert.equal(model.getState().revision, 'http-rev')
  assert.equal((await facade1.validate({ mode: 'host' })).ok, true)

  // Case 2: Remote namespace never mounted (null)
  const facade2 = createRemoteNamespaceFacade(() => null, undefined, { fallback })
  const desc = await facade2.describe()
  assert.equal(desc.ok, true)
  assert.equal(desc.value.transport, 'http-fallback')
  const saveRes = await facade2.save({ mode: 'host' }, 'http-rev')
  assert.equal(saveRes.ok, false)
  assert.equal(saveRes.error.code, 'ikConfig/read-only')
  assert.equal(calls.length, 3)
})
