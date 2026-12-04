// Pure, framework-free models for the two configuration surfaces.
//
// The volatile form is backed by DSH's ConfigForm mirror. The advanced form is
// backed by the owner-only industryConfig Remote (ikConfig service). Neither model persists drafts: a
// model instance belongs to one mounted surface and is discarded on unmount.

export const CONFIG_NAMESPACE = 'dsh-ik-host'
export const CONFIG_ROW_KEY = 'dsh-industry-knowledge#dsh-ik-host'
export const RELEASE_PATH = ['releaseId']
export const LIMIT_PATH = ['search', 'defaultLimit']

export const CONFIG_FIELDS = [
  { path: RELEASE_PATH, key: 'releaseId', defaultText: '' },
  { path: LIMIT_PATH, key: 'defaultLimit', defaultText: '20' },
]

export const ADVANCED_FIELDS = [
  { path: ['mode'], key: 'mode', kind: 'readonly' },
  { path: ['autoSetup'], key: 'autoSetup', kind: 'boolean' },
  { path: ['dbPath'], key: 'dbPath', kind: 'text', nullable: true },
  { path: ['workspaceId'], key: 'workspaceId', kind: 'text' },
  { path: ['research', 'workflow'], key: 'workflow', kind: 'select', options: ['reference', 'factory'], omitWhenEmpty: true },
  { path: ['research', 'runId'], key: 'runId', kind: 'text' },
  { path: ['research', 'sessionId'], key: 'sessionId', kind: 'text' },
  { path: ['research', 'workspaceDir'], key: 'workspaceDir', kind: 'text' },
  { path: ['research', 'sources'], key: 'sources', kind: 'json', emptyValue: [], shape: 'array' },
  { path: ['research', 'visualModel'], key: 'visualModel', kind: 'json', emptyValue: null, shape: 'object' },
  { path: ['research', 'doclingDir'], key: 'doclingDir', kind: 'text' },
  { path: ['research', 'compileScope'], key: 'compileScope', kind: 'json', emptyValue: null, shape: 'object' },
  { path: ['research', 'discovery'], key: 'discovery', kind: 'json', emptyValue: null, shape: 'object' },
  { path: ['research', 'groundedNarratives'], key: 'groundedNarratives', kind: 'boolean' },
  { path: ['research', 'segmentedExtraction'], key: 'segmentedExtraction', kind: 'boolean' },
  { path: ['research', 'skipLegacyFreeExtraction'], key: 'skipLegacyFreeExtraction', kind: 'boolean' },
  { path: ['research', 'useDocumentProfile'], key: 'useDocumentProfile', kind: 'boolean' },
  { path: ['research', 'diagramRelations'], key: 'diagramRelations', kind: 'boolean' },
  { path: ['research', 'maxSchemaRepairRetries'], key: 'maxSchemaRepairRetries', kind: 'number', min: 0, max: 1 },
  { path: ['research', 'timeouts', 'agentMs'], key: 'agentMs', kind: 'number', min: 1000, max: 600000 },
  { path: ['research', 'timeouts', 'planMs'], key: 'planMs', kind: 'number', min: 1000, max: 600000 },
  { path: ['research', 'timeouts', 'compileMs'], key: 'compileMs', kind: 'number', min: 1000, max: 600000 },
  { path: ['research', 'timeouts', 'verifyMs'], key: 'verifyMs', kind: 'number', min: 1000, max: 600000 },
  { path: ['research', 'timeouts', 'screenMs'], key: 'screenMs', kind: 'number', min: 1000, max: 600000 },
  { path: ['search', 'autoSelectProvider'], key: 'autoSelectProvider', kind: 'boolean' },
  { path: ['search', 'engines', 'metaso', 'enabled'], key: 'metasoEnabled', kind: 'boolean' },
  { path: ['search', 'engines', 'metaso', 'apiKey'], key: 'metasoApiKey', kind: 'password' },
  { path: ['search', 'engines', 'metaso', 'baseUrl'], key: 'metasoBaseUrl', kind: 'text' },
  { path: ['search', 'engines', 'metaso', 'count'], key: 'metasoCount', kind: 'number', min: 1, max: 50 },
  { path: ['search', 'engines', 'metaso', 'timeoutMs'], key: 'metasoTimeoutMs', kind: 'number', min: 1000, max: 60000 },
  { path: ['search', 'engines', 'tavily', 'enabled'], key: 'tavilyEnabled', kind: 'boolean' },
  { path: ['search', 'engines', 'tavily', 'apiKey'], key: 'tavilyApiKey', kind: 'password' },
  { path: ['search', 'engines', 'tavily', 'baseUrl'], key: 'tavilyBaseUrl', kind: 'text' },
  { path: ['search', 'engines', 'tavily', 'count'], key: 'tavilyCount', kind: 'number', min: 1, max: 50 },
  { path: ['search', 'engines', 'tavily', 'searchDepth'], key: 'tavilySearchDepth', kind: 'select', options: ['basic', 'advanced', 'fast', 'ultra-fast'] },
  { path: ['search', 'engines', 'tavily', 'topic'], key: 'tavilyTopic', kind: 'select', options: ['general', 'news', 'finance'] },
  { path: ['search', 'engines', 'tavily', 'timeoutMs'], key: 'tavilyTimeoutMs', kind: 'number', min: 1000, max: 60000 },
]

export const JSON_FIELDS = ADVANCED_FIELDS.filter(field => field.kind === 'json')

// Cordis Reflect guards namespace properties by the caller's inject list and
// throws instead of returning undefined. Optional UI contributions must treat
// that throw as "namespace unavailable", never let it crash a slot render.
export function safeRemoteNamespace(remote, name) {
  try {
    return remote?.[name] ?? null
  } catch {
    return null
  }
}

export function createHttpConfigFallback({ fetchImpl = (...args) => globalThis.fetch?.(...args) } = {}) {
  const fetchJson = async (url, init) => {
    try {
      const res = await fetchImpl(url, init)
      if (!res) {
        return { ok: false, error: { code: 'ikConfig/unavailable', message: 'HTTP fetch unavailable' } }
      }
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        return {
          ok: false,
          error: {
            code: data?.error ?? `HTTP_${res.status}`,
            message: data?.message ?? `HTTP ${res.status}`,
          },
        }
      }
      return { ok: true, value: data }
    } catch (error) {
      return { ok: false, error: { code: 'ikConfig/transport', message: errorMessage(error, 'HTTP fallback failed') } }
    }
  }
  return {
    describe: () => fetchJson('/api/ik/config/describe', { headers: { accept: 'application/json' } }),
    validate: config => fetchJson('/api/ik/config/validate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ config }),
    }),
    testSearchEngine: request => fetchJson('/api/ik/config/test-search-engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(request ?? {}),
    }),
    save: async () => ({
      ok: false,
      error: {
        code: 'ikConfig/read-only',
        message: '当前 DSH 宿主未挂载 typert 配置写入通道，部署配置为只读，请通过 profile 配置文件修改',
      },
    }),
  }
}

// Cordis may hand out a fresh namespace proxy on each injection callback. Keep
// one stable facade so form models are not recreated (and drafts lost) when the
// underlying proxy identity changes.
export function createRemoteNamespaceFacade(
  getNamespace,
  methods = ['describe', 'validate', 'testSearchEngine', 'initializeWorkspace', 'autoSetup', 'save'],
  { fallback = null } = {},
) {
  const facade = {}
  for (const method of methods) {
    facade[method] = async (...args) => {
      const namespace = getNamespace()
      if (namespace && typeof namespace[method] === 'function') {
        try {
          const result = await namespace[method](...args)
          if (result?.ok === false && fallback && typeof fallback[method] === 'function' && isTransientRemoteError(result.error)) {
            return await fallback[method](...args)
          }
          return result
        } catch (error) {
          if (fallback && typeof fallback[method] === 'function' && isTransientRemoteError(error)) {
            return await fallback[method](...args)
          }
          throw error
        }
      }
      if (fallback && typeof fallback[method] === 'function') {
        return await fallback[method](...args)
      }
      throw new Error(`Remote namespace method unavailable: ${method}`)
    }
  }
  return facade
}

export function pathKey(path) {
  return Array.isArray(path) ? path.join('.') : String(path)
}

export function getPath(value, path) {
  let current = value
  for (const part of path) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined
    current = current[part]
  }
  return current
}

export function hasPath(value, path) {
  let current = value
  for (const part of path) {
    if (current === null || current === undefined || typeof current !== 'object' || !Object.hasOwn(current, part)) return false
    current = current[part]
  }
  return true
}

export function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([, child]) => child !== undefined)
      .map(([key, child]) => [key, cloneValue(child)]))
  }
  return value
}

export function jsonEqual(left, right) {
  if (Object.is(left, right)) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  if (Array.isArray(left)) {
    return left.length === right.length && left.every((child, index) => jsonEqual(child, right[index]))
  }
  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key, index) => key === rightKeys[index] && jsonEqual(left[key], right[key]))
}

function textOf(value, fallback = '') {
  return value === null || value === undefined ? fallback : String(value)
}

export function validateLimitText(text) {
  const value = textOf(text).trim()
  if (!value) return 'required'
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 50) return 'range'
  return null
}

export function validateNumberText(text, min, max) {
  const value = textOf(text).trim()
  if (!value) return 'numberRequired'
  const number = Number(value)
  if (!Number.isInteger(number) || number < min || number > max) return 'numberRange'
  return null
}

export function buildConfigOps(edits) {
  const ops = []
  for (const field of CONFIG_FIELDS) {
    const edit = edits.get(pathKey(field.path))
    if (!edit) continue
    if (edit.kind === 'unset') ops.push({ op: 'unset', path: [...field.path] })
    else ops.push({ op: 'set', path: [...field.path], value: cloneValue(edit.value) })
  }
  return ops
}

function emptySnapshot() {
  return { status: 'unavailable', value: undefined, base: undefined, user: undefined, revision: undefined, writable: false }
}

function readSnapshot(scope) {
  if (!scope || typeof scope.getSnapshot !== 'function') return emptySnapshot()
  try {
    return scope.getSnapshot() ?? emptySnapshot()
  } catch {
    return emptySnapshot()
  }
}

function inheritedValue(snapshot, path, fallback) {
  const base = getPath(snapshot?.base, path)
  return base === undefined ? fallback : base
}

function errorMessage(error, fallback) {
  if (typeof error === 'string' && error) return error
  if (error && typeof error.message === 'string' && error.message) return error.message
  return fallback
}

function remoteFailure(result, fallback) {
  if (result?.ok === false) return errorMessage(result.error, fallback)
  return fallback
}

export function isTransientRemoteError(error) {
  return /404|transport failure|not found|unavailable/i.test(errorMessage(error, ''))
}

export async function describeWithRetry(remote, { attempts = 3, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  let lastError
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await remote.describe()
    } catch (error) {
      lastError = error
      if (!isTransientRemoteError(error) || attempt === attempts - 1) throw error
      await sleep(200 * (attempt + 1))
    }
  }
  throw lastError
}

function errorsByPath(errors) {
  const mapped = {}
  for (const error of Array.isArray(errors) ? errors : []) {
    const path = pathKey(error?.path ?? '$')
    if (!mapped[path]) mapped[path] = errorMessage(error, String(path))
  }
  return mapped
}

export class ConfigFormModel {
  constructor(scope) {
    this.scope = scope
    this.snapshot = readSnapshot(scope)
    this.baselineRevision = this.snapshot.revision
    this.edits = new Map()
    this.saving = false
    this.conflict = false
    this.saveError = null
    this.notice = null
    this.listeners = new Set()
    this.disposed = false
    this.unsubscribe = null
    this.draft = this.draftFromSnapshot(this.snapshot)
    this.state = this.buildState()
  }

  getState() {
    return this.state
  }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  start() {
    this.disposed = false
    if (!this.unsubscribe && typeof this.scope?.subscribe === 'function') {
      this.unsubscribe = this.scope.subscribe(() => this.onSnapshot())
    }
    this.onSnapshot()
  }

  dispose() {
    this.disposed = true
    this.unsubscribe?.()
    this.unsubscribe = null
  }

  onSnapshot() {
    if (this.disposed) return
    this.snapshot = readSnapshot(this.scope)
    if (this.edits.size === 0) this.adoptSnapshot()
    this.publish()
  }

  draftFromSnapshot(snapshot) {
    return {
      releaseId: textOf(getPath(snapshot.value, RELEASE_PATH)),
      search: { defaultLimit: textOf(getPath(snapshot.value, LIMIT_PATH), '20') },
    }
  }

  adoptSnapshot() {
    this.baselineRevision = this.snapshot.revision
    this.edits.clear()
    this.draft = this.draftFromSnapshot(this.snapshot)
    this.conflict = false
    this.saveError = null
    this.notice = null
  }

  setField(path, text) {
    if (this.saving) return
    const key = pathKey(path)
    const value = textOf(text)
    if (key === 'releaseId') {
      this.draft.releaseId = value
      this.edits.set(key, { kind: 'set', path: [...path], value: value === '' ? null : value })
    } else if (key === 'search.defaultLimit') {
      this.draft.search.defaultLimit = value
      const parsed = value.trim() === '' ? null : Number(value)
      this.edits.set(key, { kind: 'set', path: [...path], value: parsed })
    }
    this.saveError = null
    if (this.notice !== 'conflict') this.notice = null
    this.publish()
  }

  resetField(path) {
    if (this.saving) return
    const key = pathKey(path)
    if (key === 'releaseId') {
      this.draft.releaseId = textOf(inheritedValue(this.snapshot, path, null))
      this.edits.set(key, { kind: 'unset', path: [...path] })
    } else if (key === 'search.defaultLimit') {
      this.draft.search.defaultLimit = textOf(inheritedValue(this.snapshot, path, 20), '20')
      this.edits.set(key, { kind: 'unset', path: [...path] })
    }
    this.saveError = null
    if (this.notice !== 'conflict') this.notice = null
    this.publish()
  }

  discard() {
    if (this.saving) return
    this.adoptSnapshot()
    this.publish()
  }

  buildOps() {
    const ops = buildConfigOps(this.edits)
    return ops.length ? ops : null
  }

  async save() {
    const current = this.state
    if (this.saving || current.status !== 'ready' || !current.writable || !current.dirty || current.invalid || current.conflict) return false
    const ops = this.buildOps()
    if (!ops) return false
    this.saving = true
    this.saveError = null
    this.notice = 'saving'
    this.publish()
    let accepted = false
    let cause = null
    try {
      accepted = await this.scope.mutate(ops, this.baselineRevision) === true
    } catch (error) {
      cause = error
    }
    if (this.disposed) return false
    this.saving = false
    this.snapshot = readSnapshot(this.scope)
    if (accepted) {
      this.adoptSnapshot()
      this.notice = 'saved'
    } else if (this.snapshot.revision !== this.baselineRevision && this.snapshot.revision !== undefined) {
      this.conflict = true
      this.notice = 'conflict'
    } else {
      this.saveError = errorMessage(cause, 'rejected')
      this.notice = 'failed'
    }
    this.publish()
    return accepted
  }

  async retryLatest() {
    if (!this.conflict || this.snapshot.revision === undefined) return false
    this.baselineRevision = this.snapshot.revision
    this.conflict = false
    this.saveError = null
    this.publish()
    return this.save()
  }

  fieldState(field) {
    const key = field.key
    const text = key === 'releaseId' ? this.draft.releaseId : this.draft.search.defaultLimit
    const edit = this.edits.get(pathKey(field.path))
    const overridden = edit ? edit.kind === 'set' : hasPath(this.snapshot.user, field.path)
    const error = key === 'defaultLimit' ? validateLimitText(text) : null
    return {
      key,
      path: [...field.path],
      text,
      savedText: key === 'releaseId'
        ? textOf(getPath(this.snapshot.value, field.path))
        : textOf(getPath(this.snapshot.value, field.path), '20'),
      inheritedText: key === 'releaseId'
        ? textOf(inheritedValue(this.snapshot, field.path, null))
        : textOf(inheritedValue(this.snapshot, field.path, 20), '20'),
      overridden,
      dirty: Boolean(edit),
      error,
    }
  }

  buildState() {
    const fields = Object.fromEntries(CONFIG_FIELDS.map(field => [field.key, this.fieldState(field)]))
    const invalid = CONFIG_FIELDS.some(field => fields[field.key].error)
    return {
      status: this.snapshot.status ?? 'unavailable',
      writable: this.snapshot.writable === true,
      revision: this.baselineRevision,
      latestRevision: this.snapshot.revision,
      dirty: this.edits.size > 0,
      invalid,
      saving: this.saving,
      conflict: this.conflict,
      saveError: this.saveError,
      notice: this.notice,
      fields,
    }
  }

  publish() {
    this.state = this.buildState()
    for (const listener of this.listeners) listener()
  }
}

function setPath(target, path, value) {
  let current = target
  for (let index = 0; index < path.length - 1; index += 1) {
    const part = path[index]
    if (!current[part] || typeof current[part] !== 'object' || Array.isArray(current[part])) current[part] = {}
    current = current[part]
  }
  current[path.at(-1)] = value
}

function deletePath(target, path) {
  let current = target
  for (let index = 0; index < path.length - 1; index += 1) {
    const part = path[index]
    if (!current[part] || typeof current[part] !== 'object' || Array.isArray(current[part])) return
    current = current[part]
  }
  if (current && typeof current === 'object') delete current[path.at(-1)]
}

// Paths are field-level: JSON arrays/objects are replaced as a whole, while
// scalar siblings (for example individual timeout values) merge independently.
export function collectDirtyPaths(baseline, draft) {
  if (!baseline || !draft || typeof baseline !== 'object' || typeof draft !== 'object') return []
  const baselineResearch = getPath(baseline, ['research'])
  const draftResearch = getPath(draft, ['research'])
  // Disabling research is a deliberate whole-section delete. Enabling or
  // editing it is field-granular so an external latest object keeps siblings.
  if (draftResearch === null && baselineResearch !== null && baselineResearch !== undefined) {
    return [['research']]
  }
  const paths = []
  for (const field of ADVANCED_FIELDS) {
    if (field.kind === 'readonly') continue
    if (!jsonEqual(getPath(baseline, field.path), getPath(draft, field.path))) paths.push([...field.path])
  }
  return paths
}

export function mergeDraftPaths(latest, baseline, draft, { forceWholeSections = false } = {}) {
  const merged = cloneValue(latest)
  const blockedPaths = []
  const restoredSections = new Set()
  for (const path of collectDirtyPaths(baseline, draft)) {
    let blocked = false
    for (let length = 1; length < path.length; length += 1) {
      const ancestor = getPath(latest, path.slice(0, length))
      if (ancestor === null || ancestor === undefined) {
        blocked = true
        break
      }
    }
    if (blocked && !forceWholeSections) {
      blockedPaths.push([...path])
      continue
    }
    if (blocked && forceWholeSections) {
      const section = path[0]
      if (!restoredSections.has(section)) {
        if (hasPath(draft, [section])) setPath(merged, [section], cloneValue(getPath(draft, [section])))
        else deletePath(merged, [section])
        restoredSections.add(section)
      }
      continue
    }
    if (hasPath(draft, path)) setPath(merged, path, cloneValue(getPath(draft, path)))
    else deletePath(merged, path)
  }
  return { config: merged, blockedPaths }
}

function parseJsonText(field, text) {
  const source = textOf(text).trim()
  if (!source) return { ok: true, value: cloneValue(field.emptyValue) }
  let value
  try {
    value = JSON.parse(source)
  } catch (error) {
    return { ok: false, code: 'invalidJson', message: errorMessage(error, 'Invalid JSON') }
  }
  if (field.shape === 'array' && !Array.isArray(value)) return { ok: false, code: 'expectedArray', message: 'Expected a JSON array' }
  if (field.shape === 'object' && value !== null && (typeof value !== 'object' || Array.isArray(value))) {
    return { ok: false, code: 'expectedObject', message: 'Expected a JSON object or null' }
  }
  return { ok: true, value }
}

function jsonTextFor(value) {
  if (value === undefined || value === null) return ''
  return JSON.stringify(value, null, 2)
}

export class AdvancedConfigModel {
  constructor(remote) {
    this.remote = remote
    this.listeners = new Set()
    this.disposed = false
    this.started = false
    this.generation = 0
    this.state = {
      status: remote ? 'loading' : 'unavailable',
      config: null,
      draft: null,
      revision: null,
      activeRuns: 0,
      writable: false,
      dirty: false,
      dirtyPaths: [],
      invalid: false,
      loading: Boolean(remote),
      saving: false,
      errors: {},
      jsonText: {},
      conflict: false,
      mergeBlockedPaths: [],
      saveError: null,
      loadError: null,
      notice: null,
      requiresRemount: false,
    }
  }

  getState() {
    return this.state
  }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  start() {
    this.disposed = false
    if (this.started) return
    this.started = true
    void this.load()
  }

  dispose() {
    this.disposed = true
    this.started = false
    this.generation += 1
  }

  publish(patch = {}) {
    const next = { ...this.state, ...patch, errors: { ...(patch.errors ?? this.state.errors) } }
    next.dirtyPaths = collectDirtyPaths(next.config, next.draft)
    next.dirty = next.dirtyPaths.length > 0
    this.state = next
    for (const listener of this.listeners) listener()
  }

  async load({ preserveDraft = true, forceWholeSections = false } = {}) {
    if (this.state.saving) return false
    if (!this.remote || typeof this.remote.describe !== 'function') {
      this.publish({ status: 'unavailable', loading: false, loadError: null })
      return false
    }
    const generation = ++this.generation
    this.publish({ loading: true, loadError: null })
    let result
    try {
      result = await describeWithRetry(this.remote)
    } catch (error) {
      if (this.disposed || generation !== this.generation) return false
      this.publish({ status: this.state.config ? 'ready' : 'error', loading: false, loadError: errorMessage(error, 'describe failed') })
      return false
    }
    if (this.disposed || generation !== this.generation) return false
    if (!result?.ok) {
      this.publish({
        status: this.state.config ? 'ready' : 'error',
        loading: false,
        loadError: remoteFailure(result, 'describe failed'),
      })
      return false
    }
    const value = result.value ?? {}
    const config = cloneValue(value.config && typeof value.config === 'object' ? value.config : {})
    const revision = typeof value.revision === 'string' ? value.revision : null
    const baseline = this.state.config
    const working = this.state.draft
    const keepDraft = Boolean(preserveDraft && this.state.dirty && working)
    const merge = keepDraft
      ? mergeDraftPaths(config, baseline, working, { forceWholeSections })
      : { config: cloneValue(config), blockedPaths: [] }
    if (merge.blockedPaths.length) {
      this.publish({
        status: 'ready',
        revision,
        activeRuns: Number.isFinite(value.activeRuns) ? value.activeRuns : 0,
        writable: value.writable === true,
        conflict: true,
        mergeBlockedPaths: merge.blockedPaths,
        loading: false,
        loadError: 'mergeBlocked',
        saveError: null,
        notice: 'conflict',
      })
      return true
    }
    const draft = merge.config
    const localErrorCodes = new Set(['invalidJson', 'expectedArray', 'expectedObject', 'numberRequired', 'numberRange'])
    const errors = keepDraft
      ? Object.fromEntries(Object.entries(this.state.errors).filter(([, code]) => localErrorCodes.has(code)))
      : {}
    const jsonText = Object.fromEntries(JSON_FIELDS.map(field => {
      const key = pathKey(field.path)
      if (keepDraft && localErrorCodes.has(errors[key])) return [key, this.state.jsonText[key] ?? '']
      return [key, jsonTextFor(getPath(draft, field.path))]
    }))
    this.publish({
      status: 'ready',
      config,
      draft,
      jsonText,
      revision,
      activeRuns: Number.isFinite(value.activeRuns) ? value.activeRuns : 0,
      writable: value.writable === true,
      invalid: Object.keys(errors).length > 0,
      errors,
      conflict: false,
      mergeBlockedPaths: [],
      loading: false,
      loadError: null,
      saveError: null,
      notice: null,
      requiresRemount: false,
    })
    return true
  }

  setField(path, value) {
    if (this.state.saving || this.state.loading || this.state.status !== 'ready') return
    const draft = cloneValue(this.state.draft ?? {})
    const key = pathKey(path)
    const definition = ADVANCED_FIELDS.find(field => pathKey(field.path) === key)
    if (definition?.kind === 'readonly') return
    const numberError = definition?.kind === 'number' ? validateNumberText(value, definition.min, definition.max) : null
    const errors = { ...this.state.errors }
    for (const errorPath of Object.keys(errors)) {
      if (errorPath === '$' || errorPath === key || errorPath.startsWith(`${key}.`)) delete errors[errorPath]
    }
    if (numberError) errors[key] = numberError
    const nextValue = definition?.kind === 'number'
      ? (numberError ? (textOf(value).trim() === '' ? null : textOf(value)) : Number(value))
      : cloneValue(value)
    if (definition?.omitWhenEmpty && (value === null || value === '')) deletePath(draft, path)
    else setPath(draft, path, nextValue)
    this.publish({
      draft,
      errors,
      dirty: !jsonEqual(draft, this.state.config),
      invalid: Object.keys(errors).length > 0,
      saveError: null,
      ...(this.state.conflict ? {} : { notice: null }),
    })
  }

  setResearchEnabled(enabled) {
    if (this.state.saving || this.state.loading || this.state.status !== 'ready') return
    const draft = cloneValue(this.state.draft ?? {})
    draft.research = enabled ? {} : null
    const errors = { ...this.state.errors }
    for (const errorPath of Object.keys(errors)) {
      if (errorPath === '$' || errorPath === 'research' || errorPath.startsWith('research.')) delete errors[errorPath]
    }
    const jsonText = { ...this.state.jsonText }
    if (!enabled) {
      for (const field of JSON_FIELDS) {
        if (field.path[0] === 'research') jsonText[pathKey(field.path)] = ''
      }
    }
    this.publish({
      draft,
      jsonText,
      errors,
      dirty: !jsonEqual(draft, this.state.config),
      invalid: Object.keys(errors).length > 0,
      saveError: null,
      ...(this.state.conflict ? {} : { notice: null }),
    })
  }

  setJsonField(path, text) {
    if (this.state.saving || this.state.loading || this.state.status !== 'ready') return
    const field = JSON_FIELDS.find(candidate => pathKey(candidate.path) === pathKey(path))
    if (!field) return
    const key = pathKey(path)
    const jsonText = { ...this.state.jsonText, [key]: textOf(text) }
    const parsed = parseJsonText(field, text)
    if (!parsed.ok) {
      this.publish({ jsonText, errors: { ...this.state.errors, [key]: parsed.code }, invalid: true, saveError: null })
      return
    }
    const draft = cloneValue(this.state.draft ?? {})
    setPath(draft, path, cloneValue(parsed.value))
    const errors = { ...this.state.errors }
    for (const errorPath of Object.keys(errors)) {
      if (errorPath === '$' || errorPath === key || errorPath.startsWith(`${key}.`)) delete errors[errorPath]
    }
    this.publish({
      jsonText,
      draft,
      errors,
      dirty: !jsonEqual(draft, this.state.config),
      invalid: Object.keys(errors).length > 0,
      saveError: null,
      ...(this.state.conflict ? {} : { notice: null }),
    })
  }

  discard() {
    if (this.state.saving || !this.state.config) return
    if (this.state.mergeBlockedPaths.length) return this.reloadLatest()
    const config = cloneValue(this.state.config)
    this.publish({
      draft: config,
      jsonText: Object.fromEntries(JSON_FIELDS.map(field => [pathKey(field.path), jsonTextFor(getPath(config, field.path))])),
      dirty: false,
      invalid: false,
      errors: {},
      conflict: false,
      mergeBlockedPaths: [],
      saveError: null,
      notice: null,
      requiresRemount: false,
    })
  }

  async reloadLatest() {
    return this.load({ preserveDraft: false })
  }

  async restoreBlockedSections() {
    if (!this.state.mergeBlockedPaths.length) return false
    return this.load({ preserveDraft: true, forceWholeSections: true })
  }

  async retryLatest() {
    if (!this.state.conflict) return false
    const loaded = await this.load({ preserveDraft: true })
    if (!loaded || this.disposed || this.state.mergeBlockedPaths.length) return false
    this.publish({ conflict: false, saveError: null })
    return this.save()
  }

  async save() {
    const current = this.state
    if (this.state.saving || current.status !== 'ready' || !current.writable || current.activeRuns > 0 || current.conflict) return false
    if (!current.dirty) return false
    if (current.invalid && Object.keys(current.errors).length) {
      this.publish({ notice: 'failed' })
      return false
    }
    const localErrors = {}
    for (const field of JSON_FIELDS) {
      const parsed = parseJsonText(field, current.jsonText[pathKey(field.path)])
      if (!parsed.ok) localErrors[pathKey(field.path)] = parsed.code
    }
    if (Object.keys(localErrors).length) {
      this.publish({ errors: localErrors, invalid: true, notice: 'failed' })
      return false
    }
    const candidate = cloneValue(current.draft)
    this.publish({ saving: true, saveError: null, notice: 'saving', errors: {} })
    let result
    try {
      result = await this.remote.validate(candidate)
    } catch (error) {
      if (this.disposed) return false
      this.publish({ saving: false, saveError: errorMessage(error, 'validate failed'), notice: 'failed' })
      return false
    }
    if (this.disposed) return false
    if (!result?.ok) {
      this.publish({ saving: false, saveError: remoteFailure(result, 'validate failed'), notice: 'failed' })
      return false
    }
    if (result.value?.ok === false || (Array.isArray(result.value?.errors) && result.value.errors.length)) {
      this.publish({ saving: false, errors: errorsByPath(result.value.errors), invalid: true, notice: 'failed' })
      return false
    }
    try {
      result = await this.remote.save(candidate, current.revision)
    } catch (error) {
      if (this.disposed) return false
      this.publish({ saving: false, saveError: errorMessage(error, 'save failed'), notice: 'failed' })
      return false
    }
    if (this.disposed) return false
    if (!result?.ok) {
      const message = remoteFailure(result, 'save failed')
      const conflict = String(result.error?.code ?? '').includes('conflict')
      this.publish({ saving: false, saveError: message, conflict, notice: conflict ? 'conflict' : 'failed' })
      return false
    }
    if (result.value?.ok === false || (Array.isArray(result.value?.errors) && result.value.errors.length)) {
      const errors = errorsByPath(result.value.errors)
      this.publish({
        saving: false,
        errors,
        invalid: true,
        saveError: Object.keys(errors).length ? null : 'save failed',
        notice: 'failed',
      })
      return false
    }
    const savedConfig = result.value?.config && typeof result.value.config === 'object' && !Array.isArray(result.value.config)
      ? cloneValue(result.value.config)
      : cloneValue(candidate)
    this.publish({
      saving: false,
      config: cloneValue(savedConfig),
      draft: cloneValue(savedConfig),
      jsonText: Object.fromEntries(JSON_FIELDS.map(field => [pathKey(field.path), jsonTextFor(getPath(savedConfig, field.path))])),
      revision: typeof result.value?.revision === 'string' ? result.value.revision : current.revision,
      dirty: false,
      invalid: false,
      errors: {},
      conflict: false,
      mergeBlockedPaths: [],
      saveError: null,
      notice: 'saved',
      requiresRemount: result.value?.requiresRemount === true,
    })
    return true
  }
}
