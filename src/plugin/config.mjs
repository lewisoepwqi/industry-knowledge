import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { openQueryStore } from '../core/store.mjs'
import { ENGINE_ENV_KEYS, enginesMissingKeys } from '../providers/engines/index.mjs'
import { inspectStore } from './workspace-init.mjs'
import { permitsEvidence, permitsLocalCopy } from '../core/evidence-access.mjs'

const Id = z.string().min(1)
const PositiveInt = (min, max) => z.number().step(1).min(min).max(max)

const Rights = z.object({
  access_level: z.string(),
  use_scope: z.string(),
  retention: z.string(),
  expires_at: z.string(),
})

const Source = z.object({
  sourceId: Id.required(),
  sourceFamilyId: Id.required(),
  relativePath: Id.required(),
  rights: Rights.required(),
  origin: z.string().default('project_internal'),
  role: z.string().default('primary'),
  canonicalUri: z.string(),
  publishedAt: z.string(),
})

const Discovery = z.object({
  domains: z.array(Id).required(),
  rights: Rights.required(),
  coverage: z.string(),
  strategy: z.string(),
  maxResults: PositiveInt(1, 50).default(10),
}).default(null)

const engineCommon = () => ({
  enabled: z.boolean().default(false),
  apiKey: z.string().default(''),
  baseUrl: z.string().default(''),
  count: PositiveInt(1, 50).default(10),
  timeoutMs: PositiveInt(1000, 60_000).default(8_000),
})

const SearchEngines = z.object({
  metaso: z.object({ ...engineCommon() }).default({}),
  tavily: z.object({
    ...engineCommon(),
    searchDepth: z.union(['basic', 'advanced', 'fast', 'ultra-fast']).default('basic'),
    topic: z.union(['general', 'news', 'finance']).default('general'),
  }).default({}),
}).default({})

const Timeouts = z.object({
  agentMs: PositiveInt(1000, 600_000).default(30_000),
  planMs: PositiveInt(1000, 600_000).default(90_000),
  compileMs: PositiveInt(1000, 600_000).default(100_000),
  verifyMs: PositiveInt(1000, 600_000).default(240_000),
  screenMs: PositiveInt(1000, 600_000).default(75_000),
}).default({})

export const Config = z.object({
  mode: z.union(['host', 'consulting', 'verifier', 'compiler', 'researcher']).default('host'),
  autoSetup: z.boolean().default(true),
  dbPath: z.union([z.string(), z.const(null)]).default(null),
  workspaceId: z.string().default('workspace:default'),
  releaseId: z.union([z.string(), z.const(null)]).default(null).volatile(),

  search: z.object({
    defaultLimit: PositiveInt(1, 50).default(20).volatile(),
    autoSelectProvider: z.boolean().default(true),
    engines: SearchEngines,
  }).default({}),

  research: z.object({
    workflow: z.union(['reference', 'factory']),
    autoPersist: z.boolean().default(true),
    runId: Id,
    sessionId: Id,
    workspaceDir: z.string(),
    sources: z.array(Source),
    visualModel: z.object({
      provider: Id,
      model: Id,
    }).default(null),
    doclingDir: z.string(),
    compileScope: z.dict(z.any()).default(null),
    groundedNarratives: z.boolean().default(false),
    segmentedExtraction: z.boolean().default(false),
    skipLegacyFreeExtraction: z.boolean().default(false),
    useDocumentProfile: z.boolean().default(false),
    diagramRelations: z.boolean().default(false),
    maxSchemaRepairRetries: PositiveInt(0, 1).default(1),
    timeouts: Timeouts,
    discovery: Discovery,
  }).default(null),
})

export function toPlainConfig(value) {
  if (value && typeof value.get === 'function') return toPlainConfig(value.get())
  if (Array.isArray(value)) return value.map(toPlainConfig)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .map(([key, child]) => [key, toPlainConfig(child)])
      .filter(([, child]) => child !== undefined))
  }
  return value
}

export function resolveRawConfig(raw = {}) {
  return toPlainConfig(Config(raw))
}

export function configFingerprint(current, inherited) {
  return JSON.stringify([current ?? {}, inherited ?? {}])
}

/** Resolve the target the Host actually uses; a blank dbPath means the per-profile default. */
export function resolveEffectiveConfig(raw = {}, { defaultPath = null } = {}) {
  const candidate = resolveRawConfig(raw)
  const dbPath = candidate.dbPath || defaultPath || null
  return {
    ...candidate,
    dbPath,
    workspaceId: candidate.workspaceId || 'workspace:default',
    configured: Boolean(dbPath),
  }
}

function error(path, message) {
  return { path, message }
}

function checkPath(candidate, path, errors, { directory = false } = {}) {
  const value = candidate[path]
  if (value === undefined || value === null || value === '') return
  if (typeof value !== 'string' || !isAbsolute(value)) {
    errors.push(error(path, '必须是绝对路径'))
    return
  }
  if (!existsSync(value)) {
    errors.push(error(path, '路径不存在'))
    return
  }
  try {
    const stat = statSync(value)
    if (directory && !stat.isDirectory()) errors.push(error(path, '必须是目录'))
    if (!directory && !stat.isFile()) errors.push(error(path, '必须是文件'))
    accessSync(value, constants.R_OK)
  } catch {
    errors.push(error(path, '路径不可读'))
  }
}

function checkDatabase(candidate, errors) {
  if (!candidate.dbPath || errors.some(row => row.path === 'dbPath')) return
  let store
  try {
    store = openQueryStore(candidate.dbPath)
    const workspace = store.db.prepare('SELECT workspace_id FROM workspaces WHERE workspace_id=?').get(candidate.workspaceId)
    if (!workspace) errors.push(error('workspaceId', '数据库中不存在该工作区'))
    if (candidate.releaseId) {
      const release = store.db.prepare('SELECT release_id FROM releases WHERE workspace_id=? AND release_id=?')
        .get(candidate.workspaceId, candidate.releaseId)
      if (!release) errors.push(error('releaseId', '发布版本不属于该工作区'))
    }
  } catch (cause) {
    errors.push(error('dbPath', `无法打开 SQLite 数据库：${String(cause?.message ?? cause)}`))
  } finally {
    try { store?.close() } catch { /* ignore */ }
  }
}

function checkResearch(candidate, errors) {
  const research = candidate.research
  if (!research) return
  if (!candidate.dbPath) errors.push(error('dbPath', '启用研究配置前需要先配置 dbPath'))
  for (const field of ['runId', 'sessionId', 'workspaceDir']) {
    if (!research[field]) errors.push(error(`research.${field}`, '启用研究配置时必填'))
  }
  if (research.visualModel && (!research.visualModel.provider || !research.visualModel.model)) {
    errors.push(error('research.visualModel', '视觉模型需要 provider 和 model'))
  }
  checkPath(research, 'workspaceDir', errors, { directory: true })
  checkPath(research, 'doclingDir', errors, { directory: true })
  if (research.workflow === 'factory') {
    if (!research.discovery) errors.push(error('research.discovery', 'Factory 工作流需要 discovery 配置'))
    else {
      if (!research.discovery.domains?.length) errors.push(error('research.discovery.domains', '至少允许一个来源域'))
      const rights = research.discovery.rights ?? {}
      if (!permitsEvidence(rights)) errors.push(error('research.discovery.rights', 'Factory 取证需要有效且允许引用的 public 权限'))
      if (!permitsLocalCopy(rights)) errors.push(error('research.discovery.rights', 'Factory 取证需要允许保存全文原件'))
    }
  }
  for (const [index, source] of (research.sources ?? []).entries()) {
    if (!source.sourceId) errors.push(error(`research.sources.${index}.sourceId`, '来源 id 必填'))
    if (!source.sourceFamilyId) errors.push(error(`research.sources.${index}.sourceFamilyId`, '来源族 id 必填'))
    if (!source.relativePath) errors.push(error(`research.sources.${index}.relativePath`, '来源相对路径必填'))
    if (source.origin === 'public' && !permitsEvidence(source.rights)) {
      errors.push(error(`research.sources.${index}.rights`, 'public 来源需要允许引用'))
    }
    if (!permitsLocalCopy(source.rights)) {
      errors.push(error(`research.sources.${index}.rights`, '来源需要允许保存全文原件'))
    }
  }
}

function checkSearchEngines(candidate, errors) {
  const search = candidate.search ?? {}
  for (const id of enginesMissingKeys(search, process.env)) {
    errors.push(error(`search.engines.${id}.apiKey`, `启用 ${id} 时需要 API Key，或在环境中设置 ${ENGINE_ENV_KEYS[id]}`))
  }
  for (const id of Object.keys(ENGINE_ENV_KEYS)) {
    const baseUrl = search.engines?.[id]?.baseUrl
    if (typeof baseUrl !== 'string' || baseUrl.trim() === '') continue
    let parsed = null
    try { parsed = new URL(baseUrl) } catch { parsed = null }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      errors.push(error(`search.engines.${id}.baseUrl`, '搜索地址必须是 http(s) URL'))
    }
  }
}

export function validateRawConfig(raw = {}, { effective = null } = {}) {
  let candidate
  try {
    candidate = resolveRawConfig(raw)
  } catch (cause) {
    return { ok: false, errors: [error('$', String(cause?.message ?? cause))] }
  }
  const errors = []
  const target = effective
    ? { ...candidate, dbPath: candidate.dbPath || effective.dbPath, workspaceId: candidate.workspaceId || effective.workspaceId }
    : candidate
  if (typeof candidate.workspaceId !== 'string' || candidate.workspaceId.trim() === '') {
    errors.push(error('workspaceId', '工作区 id 不能为空'))
  }
  if (candidate.releaseId && !target.dbPath) errors.push(error('releaseId', '固定发布版本需要先配置 dbPath'))
  const derivedDefault = !candidate.dbPath && Boolean(effective?.dbPath)
  if (!derivedDefault) checkPath(target, 'dbPath', errors)
  if (!derivedDefault || (target.dbPath && existsSync(target.dbPath))) checkDatabase(target, errors)
  checkResearch(target, errors)
  checkSearchEngines(target, errors)
  return errors.length ? { ok: false, errors } : { ok: true, value: candidate }
}

export function countActiveRuns(dbPath, workspaceId) {
  if (!dbPath || !existsSync(dbPath)) return 0
  const info = inspectStore(dbPath)
  if (info.state !== 'ok') {
    throw Object.assign(new Error(`无法检查知识库活动任务：${info.state}`), { code: 'ikWorkspace/inspect-failed', detail: info })
  }
  const running = info.activeRuns.filter(row => row.workspace_id === workspaceId).length
  return running + (info.researchRunning > 0 ? 1 : 0)
}

function maskPath(value) {
  if (typeof value !== 'string' || value === '') return value ?? null
  const parts = value.split(/[\\/]/).filter(Boolean)
  return parts.length ? `…/${parts.at(-1)}` : value
}

function maskId(value) {
  if (typeof value !== 'string' || value === '') return value ?? null
  return value.length <= 8 ? '…' : `${value.slice(0, 4)}…${value.slice(-4)}`
}

export function summarizeConfig(config) {
  const plain = toPlainConfig(config)
  const research = plain.research
  const visual = research?.visualModel
  const timeouts = research?.timeouts
  const rights = research?.discovery?.rights
  return {
    mode: plain.mode,
    dbPath: maskPath(plain.dbPath),
    workspaceId: plain.workspaceId,
    releaseId: plain.releaseId,
    search: { defaultLimit: plain.search?.defaultLimit },
    research: research ? {
      workflow: research.workflow ?? null,
      autoPersist: research.autoPersist !== false,
      runId: research.runId ?? null,
      sessionId: maskId(research.sessionId),
      workspaceDir: maskPath(research.workspaceDir),
      sources: (research.sources ?? []).map(source => source.sourceId),
      sourceCount: (research.sources ?? []).length,
      visualModel: visual ? { provider: visual.provider, model: visual.model } : null,
      doclingDir: maskPath(research.doclingDir),
      compileScopeConfigured: Boolean(research.compileScope),
      groundedNarratives: research.groundedNarratives === true,
      segmentedExtraction: research.segmentedExtraction === true,
      skipLegacyFreeExtraction: research.skipLegacyFreeExtraction === true,
      useDocumentProfile: research.useDocumentProfile === true,
      diagramRelations: research.diagramRelations === true,
      maxSchemaRepairRetries: research.maxSchemaRepairRetries,
      timeouts: timeouts ? {
        agentMs: timeouts.agentMs,
        planMs: timeouts.planMs,
        compileMs: timeouts.compileMs,
        verifyMs: timeouts.verifyMs,
        screenMs: timeouts.screenMs,
      } : null,
      discovery: research.discovery ? {
        domains: research.discovery.domains,
        coverage: research.discovery.coverage ?? null,
        strategy: research.discovery.strategy ?? null,
        maxResults: research.discovery.maxResults,
        rights: rights ? {
          access_level: rights.access_level,
          use_scope: rights.use_scope,
          retention: rights.retention,
          ...(rights.expires_at !== undefined ? { expires_at: rights.expires_at } : {}),
        } : null,
      } : null,
    } : null,
  }
}
