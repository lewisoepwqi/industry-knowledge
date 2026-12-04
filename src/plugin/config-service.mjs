import { Service } from '@deepseek-ai/cordis'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { initializeWorkspace, ensureWorkspace, defaultWorkspacePath } from './workspace-init.mjs'
import { writeEffectiveConfig } from './effective-config.mjs'
import { createEngine, resolveEngineSpecs } from '../providers/engines/index.mjs'
import { IK_SEARCH_PROVIDER_ID, shouldClaimDefaultSearchProvider } from './search-provider.mjs'
import {
  configFingerprint,
  resolveEffectiveConfig,
  resolveRawConfig,
  toPlainConfig,
  validateRawConfig,
} from './config.mjs'

function ownerOnly(ctx) {
  let peer
  try {
    peer = ctx.invocation?.peer
  } catch {
    peer = undefined
  }
  if (!peer || peer.principal?.kind !== 'owner') {
    throw new RemoteError('ikConfig/forbidden', 'Only the Host owner can inspect or change deployment configuration', {})
  }
}

function bindRemoteMetadata(service, serviceKey, namespace) {
  try {
    const root = service.ctx?.root
    if (root?.reflect?.props && !Object.hasOwn(root.reflect.props, 'invocation')) {
      root.accessor?.('invocation', { get: () => void 0 })
    }
  } catch {
    // DSH Desktop restricts ctx.root access on third-party plugin contexts;
    // the Host Gateway already provides the invocation accessor on its root.
  }
  return Object.freeze({ service, serviceKey, namespace })
}

export async function probeSearchEngines(request = {}, signal) {
  const search = request?.search && typeof request.search === 'object' ? request.search : {}
  const query = typeof request?.query === 'string' && request.query.trim() !== ''
    ? request.query.trim().slice(0, 200)
    : '2024 年 行业研究报告'
  const specs = resolveEngineSpecs(search, process.env)
  if (specs.length === 0) {
    return { ok: false, query, engines: [], error: { code: 'NO_ENGINE', message: '没有已启用且配置了 Key 的引擎' } }
  }
  const engines = await Promise.all(specs.map(async spec => {
    const startedAt = Date.now()
    try {
      const engine = createEngine({
        ...spec,
        count: Math.min(Number(spec.count) || 3, 5),
        timeoutMs: Math.min(Number(spec.timeoutMs) || 8_000, 20_000),
      })
      const result = await engine.search({ query, maxResults: 3, signal })
      return {
        engine: spec.id,
        ok: true,
        count: result.sources.length,
        ms: Date.now() - startedAt,
        samples: result.sources.slice(0, 3).map(({ url, title }) => ({ url, title: title ?? null })),
      }
    } catch (error) {
      return {
        engine: spec.id,
        ok: false,
        count: 0,
        ms: Date.now() - startedAt,
        error: { code: String(error?.code ?? 'ENGINE_UNAVAILABLE'), message: String(error?.message ?? error).slice(0, 300) },
      }
    }
  }))
  return { ok: engines.some(row => row.ok), query, engines }
}

export class IkConfigService extends Service {
  static inject = ['typert']

  constructor(ctx, hooks) {
    super(ctx, 'ikConfig')
    this.typertRemote = bindRemoteMetadata(this, this.name, 'industryConfig')
    this.hooks = hooks
    this.saving = false
    this.autoSetupError = null
  }

  getEditor() {
    if (typeof this.ctx.get === 'function') {
      const editor = this.ctx.get('configEditor')
      if (editor) return editor
    }
    try {
      return this.ctx.configEditor ?? null
    } catch {
      return null
    }
  }

  revision() {
    const editor = this.getEditor()
    if (!editor || typeof editor.configuration !== 'function') {
      return configFingerprint(toPlainConfig(this.hooks.getConfig()), {})
    }
    const id = this.hooks.entry?.options.id
    const row = editor.configuration().find(candidate => candidate.entry.options.id === id)
    return configFingerprint(row?.entry.options.config ?? {}, row?.inherited ?? {})
  }

  describe() {
    ownerOnly(this.ctx)
    let activeRuns = null
    try {
      activeRuns = this.hooks.getActiveRuns()
    } catch { /* diagnostics must remain available even when the database is unreadable */ }
    return {
      config: toPlainConfig(this.hooks.getConfig()),
      revision: this.revision(),
      activeRuns,
      writable: Boolean(this.getEditor()),
      saving: this.saving,
      autoSetupError: this.autoSetupError,
    }
  }

  validate(config) {
    ownerOnly(this.ctx)
    const effective = resolveEffectiveConfig(config, { defaultPath: defaultWorkspacePath() })
    return validateRawConfig(config, { effective })
  }

  /**
   * Live connectivity probe for the engine block currently in the settings draft.
   * Never persists anything; one small request per enabled engine.
   */
  async testSearchEngine(request = {}, signal) {
    ownerOnly(this.ctx)
    return probeSearchEngines(request, signal)
  }

  initializeWorkspace(request, signal) {
    ownerOnly(this.ctx)
    signal?.throwIfAborted()
    try {
      return initializeWorkspace(request)
    } catch (cause) {
      throw new RemoteError('ikConfig/initialize-failed', String(cause?.message ?? cause), {})
    }
  }

  async autoSetup(signal) {
    ownerOnly(this.ctx)
    return this.autoSetupInternal(signal)
  }

  async autoSetupInternal(signal) {
    signal?.throwIfAborted()
    this.hooks.setAutoSetupState?.({ status: 'running', code: null, message: null })
    try {
      const current = toPlainConfig(this.hooks.getConfig())
      if (!current.dbPath && current.autoSetup === false) {
        this.hooks.setAutoSetupState?.({ status: 'disabled', code: null, message: null })
        return { ok: true, configured: false, status: 'disabled', config: current }
      }
      if (this.saving) {
        this.hooks.setAutoSetupState?.({ status: 'running', code: null, message: null })
        return { ok: true, configured: false, status: 'running' }
      }
      const effective = resolveEffectiveConfig(current, { defaultPath: defaultWorkspacePath() })
      const dbPath = effective.dbPath
      const workspaceId = effective.workspaceId
      if (this.hooks.getActiveRuns() > 0) {
        throw new RemoteError('ikConfig/run-active', 'Cannot configure a workspace while a research operation is active', {})
      }
      let result
      try {
        result = ensureWorkspace({ dbPath, workspaceId })
      } catch (cause) {
        const code = cause?.code === 'EACCES'
          ? 'ikConfig/permission-denied'
          : cause?.code ?? 'ikConfig/auto-setup-failed'
        throw new RemoteError(code, String(cause?.message ?? cause), {})
      }
      const validation = validateRawConfig(current, { effective })
      if (!validation.ok) {
        this.hooks.setAutoSetupState?.({
          status: 'error',
          code: 'ikConfig/auto-setup-failed',
          message: validation.errors?.[0]?.message ?? 'Automatic setup validation failed',
        })
        return validation
      }
      this.autoSetupError = null
      writeEffectiveConfig({
        dbPath,
        workspaceId,
        releaseSelector: current.releaseId ?? 'latest',
        state: 'ready',
      })
      this.hooks.applyAutoSetup?.({ dbPath, workspaceId })
      this.hooks.setAutoSetupState?.({ status: 'ready', code: null, message: null })
      return { ok: true, configured: true, created: result.created, dbPath, workspaceId, releaseId: result.releaseId, config: current, requiresRemount: false }
    } catch (cause) {
      this.autoSetupError = String(cause?.message ?? cause)
      this.hooks.setAutoSetupState?.({
        status: 'error',
        code: cause?.code ?? 'ikConfig/auto-setup-failed',
        message: this.autoSetupError,
      })
      throw cause
    }
  }

  async save(config, revision, signal) {
    ownerOnly(this.ctx)
    return this.saveInternal(config, revision, signal)
  }

  async saveInternal(config, revision, signal) {
    signal?.throwIfAborted()
    const effective = resolveEffectiveConfig(config, { defaultPath: defaultWorkspacePath() })
    const validation = validateRawConfig(config, { effective })
    if (!validation.ok) return validation
    if (config.mode !== this.hooks.getConfig().mode) {
      return { ok: false, errors: [{ path: 'mode', message: 'mode is a deployment policy and must be changed in the profile patch' }] }
    }
    let activeRuns = 0
    try {
      activeRuns = this.hooks.getActiveRuns()
    } catch { /* allow fixing an unreadable path from the settings form */ }
    if (activeRuns > 0) {
      throw new RemoteError('ikConfig/run-active', 'Cannot change deployment configuration while a research operation is active', {})
    }
    if (this.saving) {
      throw new RemoteError('ikConfig/save-in-progress', 'Another configuration save is already in progress', {})
    }

    const editor = this.getEditor()
    if (!editor || typeof editor.edit !== 'function') {
      throw new RemoteError('ikConfig/read-only', '当前 DSH 宿主环境未提供 configEditor，部署配置为只读，请通过 profile 配置文件修改', {})
    }
    this.saving = true
    this.hooks.setConfigSaving(true)
    const candidate = resolveRawConfig(config)
    let logger = null
    try { logger = this.ctx.get?.('logger') ?? this.ctx.logger ?? null } catch { logger = null }
    let savedConfig = candidate
    let savedInherited = {}
    try {
      await editor.edit(this.hooks.entry, (current, inherited) => {
        if (configFingerprint(current, inherited) !== revision) {
          throw new RemoteError('ikConfig/conflict', 'Configuration changed after it was opened; reload before saving', {})
        }
        savedConfig = candidate
        savedInherited = inherited
        return candidate
      })
    } finally {
      this.saving = false
      this.hooks.setConfigSaving(false)
    }
    // edit() remounts the plugin on success. The old context is retired by the
    // time it resolves, so only the captured global editor is used below.
    await this.claimDefaultSearchProvider({ editor, logger, searchConfig: savedConfig.search })
    return { ok: true, revision: configFingerprint(savedConfig, savedInherited), requiresRemount: true, config: savedConfig }
  }

  /**
   * First successful engine save claims the global search provider when the
   * deployment left it on Automatic. An explicit provider choice is preserved,
   * and a failed claim never fails the configuration save itself.
   */
  async claimDefaultSearchProvider({ editor, logger, searchConfig }) {
    if (!editor || typeof editor.configuration !== 'function' || typeof editor.edit !== 'function') return false
    let rows = null
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        rows = editor.configuration()
        break
      } catch {
        await new Promise(resolve => setTimeout(resolve, 150))
      }
    }
    if (!Array.isArray(rows)) return false
    const row = rows.find(candidate => candidate.entry.options.id === 'web')
    if (!row) return false
    const current = row.entry.options.config?.searchProvider ?? row.inherited?.searchProvider
    if (!shouldClaimDefaultSearchProvider({ searchConfig, currentProvider: current })) return false
    try {
      await editor.edit(row.entry, config => ({ ...config, searchProvider: IK_SEARCH_PROVIDER_ID }))
      return true
    } catch (error) {
      logger?.warn?.(`industry-knowledge: could not set default web search provider: ${String(error?.message ?? error)}`)
      return false
    }
  }
}
