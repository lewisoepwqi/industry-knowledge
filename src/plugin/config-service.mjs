import { RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { IK_CONFIG_REMOTE } from '../shared/ik-config-remote.js'
import { initializeWorkspace, ensureWorkspace, defaultWorkspacePath } from './workspace-init.mjs'
import {
  configFingerprint,
  resolveRawConfig,
  toPlainConfig,
  validateRawConfig,
} from './config.mjs'

function ownerOnly(ctx) {
  const peer = ctx.invocation?.peer
  if (!peer || peer.principal?.kind !== 'owner') {
    throw new RemoteError('ikConfig/forbidden', 'Only the Host owner can inspect or change deployment configuration', {})
  }
}

export class IkConfigService extends TypertRemoteService {
  static inject = ['configEditor', 'typert']

  constructor(ctx, hooks) {
    super(ctx, 'ikConfig', { namespace: 'industryConfig' })
    this.hooks = hooks
    this.saving = false
    this.autoSetupError = null
    ctx.effect(() => ctx.typert.register({
      package: IK_CONFIG_REMOTE.package,
      face: 'host',
      schemas: [],
      model: { services: [], events: [], objects: [] },
      invocations: IK_CONFIG_REMOTE.descriptors,
    }), 'dsh-ik: configuration Remote')
  }

  revision() {
    const id = this.hooks.entry?.options.id
    const row = this.ctx.configEditor.configuration().find(candidate => candidate.entry.options.id === id)
    return configFingerprint(row?.entry.options.config ?? {}, row?.inherited ?? {})
  }

  describe() {
    ownerOnly(this.ctx)
    return {
      config: toPlainConfig(this.hooks.getConfig()),
      revision: this.revision(),
      activeRuns: this.hooks.getActiveRuns(),
      writable: true,
      saving: this.saving,
      autoSetupError: this.autoSetupError,
    }
  }

  validate(config) {
    ownerOnly(this.ctx)
    return validateRawConfig(config)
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
      if (current.dbPath) {
        const validation = validateRawConfig(current)
        if (validation.ok) {
          this.hooks.setAutoSetupState?.({ status: 'ready', code: null, message: null })
          return { ok: true, configured: true, created: false, config: current }
        }
      }
      if (this.hooks.getActiveRuns() > 0) {
        throw new RemoteError('ikConfig/run-active', 'Cannot configure a workspace while a research operation is active', {})
      }
      if (this.saving) {
        this.hooks.setAutoSetupState?.({ status: 'running', code: null, message: null })
        return { ok: true, configured: false, status: 'running' }
      }
      const dbPath = current.dbPath || defaultWorkspacePath()
      const workspaceId = current.workspaceId || 'workspace:default'
      let result
      try {
        result = ensureWorkspace({ dbPath, workspaceId })
      } catch (cause) {
        const code = cause?.code === 'EACCES'
          ? 'ikConfig/permission-denied'
          : cause?.code === 'QUERY_SCHEMA_UNSUPPORTED'
            ? 'ikConfig/database-incompatible'
            : cause?.code === 'ikConfig/workspace-missing'
              ? cause.code
              : 'ikConfig/auto-setup-failed'
        throw new RemoteError(code, String(cause?.message ?? cause), {})
      }
      const candidate = resolveRawConfig({ ...current, dbPath, workspaceId })
      const validation = validateRawConfig(candidate)
      if (!validation.ok) {
        this.hooks.setAutoSetupState?.({
          status: 'error',
          code: 'ikConfig/auto-setup-failed',
          message: validation.errors?.[0]?.message ?? 'Automatic setup validation failed',
        })
        return validation
      }
      const saved = await this.saveInternal(candidate, this.revision(), signal)
      if (saved?.ok) {
        this.autoSetupError = null
        this.hooks.applyAutoSetup?.({ dbPath, workspaceId })
        this.hooks.setAutoSetupState?.({ status: 'ready', code: null, message: null })
        return { ...saved, configured: true, created: result.created, dbPath, workspaceId, releaseId: result.releaseId }
      }
      this.hooks.setAutoSetupState?.({
        status: 'error',
        code: saved?.error?.code ?? 'ikConfig/auto-setup-failed',
        message: saved?.error?.message ?? 'Automatic setup did not complete',
      })
      return saved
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
    const validation = validateRawConfig(config)
    if (!validation.ok) return validation
    if (config.mode !== this.hooks.getConfig().mode) {
      return { ok: false, errors: [{ path: 'mode', message: 'mode is a deployment policy and must be changed in the profile patch' }] }
    }
    if (this.hooks.getActiveRuns() > 0) {
      throw new RemoteError('ikConfig/run-active', 'Cannot change deployment configuration while a research operation is active', {})
    }
    if (this.saving) {
      throw new RemoteError('ikConfig/save-in-progress', 'Another configuration save is already in progress', {})
    }

    this.saving = true
    this.hooks.setConfigSaving(true)
    const candidate = resolveRawConfig(config)
    let savedConfig = candidate
    let savedInherited = {}
    try {
      await this.ctx.configEditor.edit(this.hooks.entry, (current, inherited) => {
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
    // time it resolves, so never read this.ctx.configEditor again here.
    return { ok: true, revision: configFingerprint(savedConfig, savedInherited), requiresRemount: true, config: savedConfig }
  }
}
