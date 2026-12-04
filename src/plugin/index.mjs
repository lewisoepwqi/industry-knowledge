import { randomUUID } from 'node:crypto'
// src/plugin/index.mjs — DSH 行业管理知识引擎正式插件入口
//
// 权威：docs/adr/0001-plugin-form-and-layering.md + docs/adr/0003-role-isolation-via-spawn-and-preset.md
// 纪律：
//   * host 默认只读，显式配置的试点会话可运行按需草案；发布不通过工具开放。
//   * 角色模式（researcher/compiler/verifier/consulting）强制 restrict + allowlist guard（fail-closed）；
//   * 所有 SQLite 连接通过 ctx.on('dispose') 自动关闭。

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore, openReadyStore } from '../core/store.mjs'
import { createKnowledgeApiHandler } from './http-api.mjs'
import { defaultWorkspacePath, ensureWorkspace, assertNoMaintenanceError } from './workspace-init.mjs'
import { markEffectiveUnavailable, readEffectiveConfig, writeEffectiveConfig } from './effective-config.mjs'
import { resolveEffectiveConfig } from './config.mjs'
import { createArtifactStore } from '../core/artifact-store.mjs'
import { createImporter } from '../providers/importer.mjs'
import { createBudgetLedger } from '../core/budget.mjs'
import { runFactoryCompiler } from '../core/factory-compile-entry.mjs'
import { screenFactoryPassages } from '../core/factory-screen.mjs'
import { discoverFactoryEvidence } from '../core/factory-discovery.mjs'
import { planFactoryRun } from '../core/factory-plan.mjs'
import { createResearchEntry } from '../core/research-entry.mjs'
import { createModelBudget } from '../providers/model-budget.mjs'
import { createAgentExecutor } from '../providers/agent-executor.mjs'
import { createRetrieval } from '../core/retrieval.mjs'
import { buildJudgmentCard, JUDGMENT_CARD_INPUT_SCHEMA } from '../core/judgment-card.mjs'
import { buildComparisonMatrix, COMPARISON_MATRIX_INPUT_SCHEMA } from '../core/comparison-matrix.mjs'
import { computeReleaseDiff, KNOWLEDGE_DIFF_INPUT_SCHEMA } from '../core/release-diff.mjs'
import { buildDeliverableCard, DELIVERABLE_CARD_INPUT_SCHEMA } from '../core/deliverable-card.mjs'
import {
  executeInteractiveResearch,
  fetchAndVerifyFindings,
  KNOWLEDGE_RESEARCH_INPUT_SCHEMA,
  previewInteractiveResearch,
} from '../core/interactive-research.mjs'
import { createConsultingAgent } from '../agents/consulting-agent.mjs'
import {
  acquireResearchRequest,
  deriveRequestKey,
  failResearchRequest,
  getResearchRequest,
  researchContentHash,
  updateResearchStage,
} from '../core/research-requests.mjs'
import { classifyFindings, describeDecision } from '../core/research-sediment.mjs'
import { appendEvidenceToClaim } from '../core/evidence-append.mjs'
import { saveDeliverable } from '../core/deliverables.mjs'
import { runCriticReview } from '../core/critic-review.mjs'
import { exportDrl, recordConflict, saveBoundaryCard } from '../core/methodology.mjs'
import { addEntityRelation, queryEntityGraph } from '../core/entity-graph.mjs'
import { composeDeliverableFromTemplate } from '../core/deliverable-templates.mjs'
import { summarizeWorkspaceTelemetry } from '../core/telemetry.mjs'
import { Config, configFingerprint, countActiveRuns, toPlainConfig, validateRawConfig } from './config.mjs'
import { IkConfigService, probeSearchEngines } from './config-service.mjs'
import { IkReviewService } from './review-service.mjs'
import { registerIkRemote } from './ik-remote-registration.mjs'
import { createIkMultiSearchProvider } from './search-provider.mjs'
import { createMultiSearchFromConfig } from '../providers/engines/index.mjs'
import {
  DANGEROUS_TOOLS,
  ALLOWED_BY_MODE,
  createRoleGuard,
  enumerateVisibleTools,
} from './role-guard.mjs'

export const name = 'dsh-industry-knowledge'
export const inject = ['tools', 'subagents', 'agents']
export { Config }

const err = (code, message) => Object.assign(new Error(message), { code })

const RESEARCH_GUARDRAIL = '业务问题只使用 knowledge_* 工具和外部网页；不要读取插件仓库的 spec/experiments、不要直接打开 SQLite。回答只讲业务结论；releaseId、workspaceId、dbPath、pending_review 等内部字段只放在卡片的可展开详情，不写进正文。'
const guard = text => `${RESEARCH_GUARDRAIL}\n${text}`

const FALLBACK_CANDIDATES = [
  ...DANGEROUS_TOOLS,
  'read', 'read_image', 'glob', 'grep',
  'ik_read_asset', 'ik_write_asset', 'ik_iso_status', 'ik_search', 'ik_fetch',
  'knowledge_search', 'knowledge_get', 'knowledge_coverage', 'knowledge_reuse', 'research_request_create', 'render_judgment_card', 'render_comparison_matrix', 'knowledge_diff', 'render_deliverable_card', 'knowledge_research',
  'deliverable_save', 'boundary_card_save', 'conflict_record', 'knowledge_drl_export', 'critic_review_findings', 'entity_relation_add', 'knowledge_graph_query', 'deliverable_compose_template', 'knowledge_telemetry_summary',
]

export function apply(ctx, rawConfig = {}) {
  const config = rawConfig && typeof rawConfig.releaseId?.get === 'function' ? rawConfig : Config(rawConfig)
  const mode = config.mode
  let dbPath = config.dbPath
  let workspaceId = config.workspaceId
  let activeRuns = 0
  let configSaving = 0
  let activeRunProgress = {
    active: false,
    runId: null,
    question: '',
    stage: 'idle',
    stages: [],
    updatedAt: null,
    error: null,
  }
  let autoSetupState = {
    status: dbPath && existsSync(dbPath) ? 'ready' : config.autoSetup ? 'idle' : 'disabled',
    code: null,
    message: null,
  }
  const setAutoSetupState = value => { autoSetupState = { ...autoSetupState, ...value } }

  const hostDefaultPath = () => defaultWorkspacePath()
  const publishEffective = (state, target = {}) => {
    try {
      writeEffectiveConfig({
        dbPath: target.dbPath ?? dbPath ?? join(hostDefaultPath(), '..', 'knowledge.sqlite'),
        workspaceId: target.workspaceId ?? workspaceId,
        releaseSelector: config.releaseId.get() ?? 'latest',
        state,
      })
    } catch { /* pointer publication must not crash the host */ }
  }

  const modelBudget = mode === 'host' && config.research ? createModelBudget() : null
  if (modelBudget) ctx.on('llm/stream', modelBudget.stream)
  let discoveryWeb = null
  let attachments = null
  let disposeSearchProvider = null
  const plainConfig = toPlainConfig(config)
  const multiSearch = mode === 'host' ? createMultiSearchFromConfig(plainConfig.search) : null
  if (mode === 'host') {
    ctx.inject(['web'], scoped => {
      discoveryWeb = scoped.web
      if (multiSearch && typeof scoped.web?.registerSearchProvider === 'function') {
        try {
          disposeSearchProvider = scoped.web.registerSearchProvider(createIkMultiSearchProvider({
            searchConfig: plainConfig.search,
          }))
          ctx.logger?.info?.(`industry-knowledge: search provider ik-multi registered (engines: ${multiSearch.specs.map(spec => spec.id).join(', ')})`)
        } catch { /* a duplicate registration must not break the host */ }
      }
      scoped.on('dispose', () => {
        discoveryWeb = null
        try { disposeSearchProvider?.() } finally { disposeSearchProvider = null }
      })
    })
  }
  if (mode === 'host' && config.research?.workflow === 'factory') {
    ctx.inject(['attachments'], scoped => {
      attachments = scoped.attachments
      scoped.on('dispose', () => { attachments = null })
    })
  }

  const remoteStatus = {
    typertInjected: false,
    configEditorPresent: false,
    ikConfigMounted: false,
    ikReviewMounted: false,
    error: null,
  }

  if (mode === 'host') {
    let hostService = null
    let reviewService = null
    ctx.inject(['typert'], scoped => {
      remoteStatus.typertInjected = true
      remoteStatus.configEditorPresent = Boolean(scoped.get?.('configEditor') ?? scoped.configEditor)
      remoteStatus.error = null
      try {
        hostService = new IkConfigService(scoped, {
          entry: ctx.fiber?.entry,
          getConfig: () => config,
          getActiveRuns: () => Math.max(activeRuns, countActiveRuns(dbPath, workspaceId)),
          setConfigSaving: value => { configSaving = Math.max(0, configSaving + (value ? 1 : -1)) },
          setAutoSetupState,
          applyAutoSetup: value => {
            dbPath = value.dbPath
            workspaceId = value.workspaceId
          },
        })
        remoteStatus.ikConfigMounted = true
        reviewService = new IkReviewService(scoped, {
          getDbPath: () => dbPath,
          getWorkspaceId: () => workspaceId,
        })
        remoteStatus.ikReviewMounted = true
        registerIkRemote(scoped)
      } catch (cause) {
        remoteStatus.error = String(cause?.message ?? cause)
        try { (ctx.get?.('logger') ?? ctx.logger)?.warn?.(`industry-knowledge: remote service mount failed: ${remoteStatus.error}`) } catch { /* ignore */ }
      }
      scoped.on('dispose', () => {
        remoteStatus.typertInjected = false
        remoteStatus.configEditorPresent = false
        remoteStatus.ikConfigMounted = false
        remoteStatus.ikReviewMounted = false
        if (hostService) hostService = null
        if (reviewService) reviewService = null
      })
    })

    // Startup initialization does not depend on configEditor/typert. It retries a
    // few times with backoff so a transient permission problem can recover.
    let attempts = 0
    const timers = []
    const runStartupInit = () => {
      if (!config.autoSetup && !dbPath) {
        setAutoSetupState({ status: 'disabled', code: null, message: null })
        markEffectiveUnavailable('disabled')
        return
      }
      const effective = resolveEffectiveConfig(toPlainConfig(config), { defaultPath: hostDefaultPath() })
      try {
        const result = ensureWorkspace({ dbPath: effective.dbPath, workspaceId: effective.workspaceId })
        dbPath = effective.dbPath
        workspaceId = effective.workspaceId
        publishEffective('ready', { dbPath, workspaceId })
        setAutoSetupState({ status: 'ready', code: null, message: null })
        attempts = 0
        return result
      } catch (cause) {
        const code = cause?.code ?? 'ikConfig/auto-setup-failed'
        setAutoSetupState({ status: 'error', code, message: String(cause?.message ?? cause) })
        try { markEffectiveUnavailable(code === 'ikConfig/auto-setup-failed' ? 'error' : 'error') } catch { /* ignore */ }
        attempts += 1
        if (attempts < 3) {
          const timer = setTimeout(() => { try { runStartupInit() } catch { /* recorded above */ } }, 500 * 2 ** attempts)
          timers.push(timer)
        }
        throw cause
      }
    }
    const timer = setTimeout(() => { try { runStartupInit() } catch { /* recorded in state */ } }, 0)
    timers.push(timer)
    ctx.on?.('dispose', () => { for (const handle of timers) clearTimeout(handle) })
  }

  let openedStore = null
  let effectiveHash = null
  let effectiveReleaseSelector = null
  const syncRoleTarget = () => {
    if (mode === 'host' || config.dbPath) return
    const pointer = readEffectiveConfig()
    if (!pointer || pointer.corrupt) {
      throw err('ikConfig/effective-unknown', '只读角色尚未收到 Host 的有效知识库位置，请确认 Host 已启用并完成初始化')
    }
    if (pointer.state !== 'ready') {
      throw err('ikConfig/effective-unknown', `Host 的知识库状态为 ${pointer.state}，暂不可查询`)
    }
    if (pointer.contentHash !== effectiveHash) {
      try { openedStore?.close() } catch { /* ignore */ }
      openedStore = null
      dbPath = pointer.dbPath
      workspaceId = pointer.workspaceId
      effectiveReleaseSelector = pointer.releaseSelector === 'latest' ? null : pointer.releaseSelector
      effectiveHash = pointer.contentHash
    }
  }

  const getDb = () => {
    syncRoleTarget()
    if (!dbPath) throw err('WORKSPACE_NOT_CONFIGURED', '插件尚未完成自动初始化，请稍后重试')
    if (!existsSync(dbPath)) throw err('NOT_FOUND', `SQLite 库不存在: ${dbPath}`)
    assertNoMaintenanceError(dbPath)
    if (!openedStore) {
      openedStore = openQueryStore(dbPath)
      ctx.on?.('dispose', () => {
        try { openedStore?.close() } catch { /* ignore */ }
        openedStore = null
      })
    }
    return openedStore.db
  }

  const openWriteStore = () => {
    if (!dbPath) throw err('WORKSPACE_NOT_CONFIGURED', '插件尚未完成自动初始化，请稍后重试')
    assertNoMaintenanceError(dbPath)
    const store = openReadyStore(dbPath)
    const version = store.db.prepare('PRAGMA user_version').get()?.user_version
    const workspace = store.db.prepare('SELECT workspace_id FROM workspaces WHERE workspace_id=?').get(workspaceId)
    if (workspace?.workspace_id !== workspaceId) {
      store.close()
      throw err('ikConfig/workspace-id-mismatch', `知识库中不存在工作区 ${workspaceId}`)
    }
    return { ...store, version }
  }

  const resolveActiveReleaseId = (db) => {
    const configuredReleaseId = config.releaseId.get() || effectiveReleaseSelector
    if (configuredReleaseId) return configuredReleaseId
    const row = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (!row) throw err('NO_CURRENT_RELEASE', `workspace ${workspaceId} 无 current_release`)
    return row.release_id
  }

  const registerDisposer = (disposer) => {
    if (typeof disposer === 'function') {
      ctx.on?.('dispose', () => { try { disposer() } catch { /* ignore */ } })
    }
  }

  const registerIsoStatus = () => registerDisposer(ctx.tools.register({
    name: 'ik_iso_status',
    description: 'Report tools visible in this agent scope and any unexpected host tools present.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        required: ['mode', 'tools', 'hostToolsPresent', 'enumerated'],
        additionalProperties: false,
        properties: {
          mode: { type: 'string' },
          tools: { type: 'array', items: { type: 'string' } },
          hostToolsPresent: { type: 'array', items: { type: 'string' } },
          enumerated: { type: 'boolean' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(_a, exec) {
      const { tools, enumerated } = enumerateVisibleTools(ctx, exec?.agent, FALLBACK_CANDIDATES)
      const allowed = ALLOWED_BY_MODE[mode] ?? []
      const hostToolsPresent = mode === 'host' ? [] : tools.filter(n => !allowed.includes(n))
      return { mode, tools, hostToolsPresent, enumerated }
    },
  }))

  const registerKnowledgeSearch = (lockedRelease) => registerDisposer(ctx.tools.register({
    name: 'knowledge_search',
    description: lockedRelease
      ? guard('Search published industry knowledge claims in the active release (pass includePending=true to include pending_review drafts).')
      : guard('Search industry knowledge first before answering domain questions (includes published claims and pending_review drafts by default; pass includePending=false for published only). Trust the returned results directly instead of scanning local files.'),
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        queries: { type: 'array', items: { type: 'string', minLength: 1 }, maxItems: 10 },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        includePending: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        required: ['releaseId', 'items'],
        properties: {
          releaseId: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          items: { type: 'array' },
          groups: { type: 'array' },
          queryCount: { type: 'integer' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args) {
      const db = getDb()
      const releaseId = config.releaseId.get()
      const defaultLimit = config.search.defaultLimit.get()
      const queries = (Array.isArray(args.queries) ? args.queries : [args.query])
        .map(query => String(query ?? '').trim()).filter(Boolean)
      if (queries.length === 0) throw err('INVALID_ARGUMENT', 'query 或 queries 至少提供一个')
      if (lockedRelease) {
        const agent = createConsultingAgent({ db, workspaceId, releaseId: resolveActiveReleaseId(db), allowPending: !(config.releaseId.get() || effectiveReleaseSelector) })
        const groups = queries.map(query => agent.knowledge_search({ ...args, query, includePending: Boolean(args.includePending), limit: args.limit ?? defaultLimit }))
        return {
          releaseId: groups[0]?.releaseId ?? resolveActiveReleaseId(db),
          items: groups.flatMap((group, index) => group.items.map(item => ({ ...item, matchedQuery: queries[index] }))),
          groups: groups.map((group, index) => ({ query: queries[index], releaseId: group.releaseId, count: group.items.length })),
          queryCount: queries.length,
        }
      }
      const includePending = !config.releaseId.get() && (args.includePending ?? true)
      const retrieval = createRetrieval({ db, workspaceId })
      const groups = queries.map(query => retrieval.search({
        query,
        limit: args.limit ?? defaultLimit,
        includePending,
        releaseSelector: releaseId ? { kind: 'exact', value: releaseId } : { kind: 'latest' },
      }))
      return {
        releaseId: groups[0]?.releaseId ?? resolveActiveReleaseId(db),
        items: groups.flatMap((group, index) => group.items.map(item => ({ ...item, matchedQuery: queries[index] }))),
        groups: groups.map((group, index) => ({ query: queries[index], releaseId: group.releaseId, count: group.items.length })),
        queryCount: queries.length,
      }
    },
  }))

  const registerRenderJudgmentCard = (lockedRelease) => registerDisposer(ctx.tools.register({
    name: 'render_judgment_card',
    description: 'Present grounded domain answers as a Judgment Card citing real claimIds (or status="gap" with suggestedPrompt when evidence is missing). Never assert pending_review or inference_only claims as verified facts. The complete structured Judgment Card is automatically presented in the right knowledge copilot sidebar; in the conversation body, give only a 2–3 sentence core introduction and next-step suggestion, without repeating the full card or its complete entries.',
    parameters: JUDGMENT_CARD_INPUT_SCHEMA,
    output: {
      schema: {
        type: 'object',
        required: ['cardVersion', 'question', 'conclusion', 'status', 'scope', 'evidenceSummary', 'claims', 'gaps', 'nextAction'],
        properties: {
          cardVersion: { type: 'string' },
          question: { type: 'string' },
          conclusion: { type: 'string' },
          status: { type: 'string' },
          statusDowngradedFrom: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          scope: { type: 'object' },
          evidenceSummary: { type: 'object' },
          claims: { type: 'array' },
          limitations: { type: 'array' },
          gaps: { type: 'array' },
          nextAction: { type: 'string' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args) {
      const db = getDb()
      const releaseId = lockedRelease ? resolveActiveReleaseId(db) : (config.releaseId.get() || null)
      return buildJudgmentCard({ db, workspaceId, releaseId, input: args })
    },
  }))

  const registerRenderComparisonMatrix = (lockedRelease) => registerDisposer(ctx.tools.register({
    name: 'render_comparison_matrix',
    description: 'Validate cited claims across multiple entities/dimensions and render a grounded Comparison Matrix table. The complete structured table is automatically presented in the right knowledge copilot sidebar; in the conversation body, give only a 2–3 sentence core introduction and next-step suggestion, without repeating the full table or its complete entries.',
    parameters: COMPARISON_MATRIX_INPUT_SCHEMA,
    output: {
      schema: {
        type: 'object',
        required: ['matrixVersion', 'title', 'dimensions', 'rows', 'markdown'],
        properties: {
          matrixVersion: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          dimensions: { type: 'array' },
          rows: { type: 'array' },
          markdown: { type: 'string' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args) {
      const db = getDb()
      const releaseId = lockedRelease ? resolveActiveReleaseId(db) : (config.releaseId.get() || null)
      return buildComparisonMatrix({ db, workspaceId, releaseId, input: args })
    },
  }))

  const registerKnowledgeDiff = (lockedRelease) => registerDisposer(ctx.tools.register({
    name: 'knowledge_diff',
    description: 'Compute release differences (disputed / retracted / revised / added), a 30-second impact summary, release timestamps, recentReleases history, and pendingClaimsCount. Trust the returned JSON directly instead of probing local SQLite files. The complete structured release diff is automatically presented in the right knowledge copilot sidebar; in the conversation body, give only a 2–3 sentence core introduction and next-step suggestion, without repeating the full diff or its complete entries.',
    parameters: KNOWLEDGE_DIFF_INPUT_SCHEMA,
    output: {
      schema: {
        type: 'object',
        required: ['targetReleaseId', 'baseReleaseId', 'counts', 'impactSummary', 'changes'],
        properties: {
          targetReleaseId: { type: 'string' },
          baseReleaseId: { type: 'string' },
          targetPublishedAt: { type: 'string' },
          basePublishedAt: { type: 'string' },
          pendingClaimsCount: { type: 'integer' },
          recentReleases: { type: 'array' },
          counts: { type: 'object' },
          impactSummary: { type: 'string' },
          groups: { type: 'object' },
          changes: { type: 'array' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args) {
      const db = getDb()
      const defaultTarget = lockedRelease ? resolveActiveReleaseId(db) : (config.releaseId.get() || null)
      return computeReleaseDiff({
        db,
        workspaceId,
        releaseId: args?.releaseId || defaultTarget,
        compareReleaseId: args?.compareReleaseId || null,
      })
    },
  }))

  const registerRenderDeliverableCard = (lockedRelease) => registerDisposer(ctx.tools.register({
    name: 'render_deliverable_card',
    description: 'Build a client-ready deliverable brief with explicit [知识] / [推理] / [缺口] source tags, interview questions for gaps, and Markdown export. The complete structured brief is automatically presented in the right knowledge copilot sidebar; in the conversation body, give only a 2–3 sentence core introduction and next-step suggestion, without repeating the full brief or its complete entries.',
    parameters: DELIVERABLE_CARD_INPUT_SCHEMA,
    output: {
      schema: {
        type: 'object',
        required: ['deliverableVersion', 'title', 'counts', 'items', 'markdown'],
        properties: {
          deliverableVersion: { type: 'string' },
          title: { type: 'string' },
          clientContext: { type: 'string' },
          counts: { type: 'object' },
          items: { type: 'array' },
          markdown: { type: 'string' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args) {
      const db = getDb()
      const releaseId = lockedRelease ? resolveActiveReleaseId(db) : (config.releaseId.get() || null)
      return buildDeliverableCard({ db, workspaceId, releaseId, input: args })
    },
  }))

  const registerIndustryKnowledge = () => registerDisposer(ctx.tools.register({
    name: 'industry_knowledge',
    description: guard('Search published industry knowledge, trace a claim, inspect gaps, import an approved source, plan and discover evidence for a factory run, or execute an approved research draft.'),
    parameters: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['search', 'trace', 'gaps', 'import', 'research', 'plan', 'discover', 'compile'] },
        query: { type: 'string' },
        queries: { type: 'array', items: { type: 'string', minLength: 1 }, maxItems: 10 },
        claimId: { type: 'string' },
        sourceId: { type: 'string' },
        spec: { type: 'object' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      if (['research', 'import', 'plan', 'discover', 'compile'].includes(args.action)) {
        const pilot = config.research
        const parent = exec?.agent
        if (!pilot?.runId || !pilot.workspaceDir || !pilot.sessionId ||
            !parent || parent.id !== pilot.sessionId || ctx.agents?.get(parent.id) !== parent) {
          throw err('UNAUTHORIZED', '试点写入只开放给配置中授权的活动会话')
        }
        if (configSaving > 0) throw err('CONFIG_SAVING', '配置正在保存，请稍后重试研究操作')
        activeRuns += 1
        let store = null
        try {
          getDb() // Verify the existing database before acquiring a writing connection.
          store = openWriteStore()
          const { db } = store
          const workspace = { db, workspaceId, workspaceDir: pilot.workspaceDir, runId: pilot.runId }
          if (args.action === 'import') {
            const source = pilot.sources?.find(row => row.sourceId === args.sourceId)
            if (!source) throw err('UNAUTHORIZED', '资料不在试点导入清单中')
            const artifactStore = createArtifactStore(workspace)
            const importer = createImporter({ ...workspace, artifactStore })
            return importer.importEvidence(source)
          }
          const budget = createBudgetLedger({ db, workspaceId })
          const executor = createAgentExecutor({ subagents: ctx.subagents, db, workspaceId, runId: pilot.runId, budget, modelBudget,
            maxSchemaRepairRetries: pilot.maxSchemaRepairRetries ?? 1, defaultTimeoutMs: pilot.timeouts?.agentMs ?? 30000 })
          if (args.action === 'compile') {
            if (pilot.workflow !== 'factory') throw err('UNAUTHORIZED', '编译仅开放给知识工厂运行')
            const model = pilot.visualModel
            if (model && !attachments) throw err('PROVIDER_UNAVAILABLE', '视觉附件服务尚未就绪')
            const visualParent = model && await ctx.agents.create({
              sessionId: parent.id + '-ik-visual-' + randomUUID(), agentOptions: model,
            })
            try {
              const doclingDir = pilot.doclingDir ?? null
              const doclingLoader = doclingDir
                ? (snapshot, locator) => {
                  if (locator?.kind !== 'pdf') return null
                  const safeId = snapshot.snapshotId.replace(/[^a-zA-Z0-9_-]/g, '_')
                  const filePath = join(doclingDir, `${safeId}-p${locator.page}.json`)
                  return existsSync(filePath) ? JSON.parse(readFileSync(filePath, 'utf8')) : null
                }
                : null
              return await runFactoryCompiler({ workspace, executor, parent, signal: exec.signal, targetScope: pilot.compileScope,
                groundedNarratives: pilot.groundedNarratives === true,
                segmentedExtraction: pilot.segmentedExtraction === true,
                skipLegacyFreeExtraction: pilot.skipLegacyFreeExtraction === true,
                useDocumentProfile: pilot.useDocumentProfile === true,
                timeoutMs: pilot.timeouts?.compileMs ?? 100000,
                verifyTimeoutMs: pilot.timeouts?.verifyMs ?? 240000,
                doclingLoader,
                visual: visualParent && { model, diagramRelations: pilot.diagramRelations === true, parent: visualParent.agent, saveImage: options => attachments.saveImage(options) } })
            } finally {
              await visualParent?.dispose()
            }
          }
          if (args.action === 'plan' || args.action === 'discover') {
            if (pilot.workflow !== 'factory') throw err('UNAUTHORIZED', '规划仅开放给知识工厂运行')
            const plan = await planFactoryRun({ ...workspace, executor, parent, signal: exec.signal,
              timeoutMs: pilot.timeouts?.planMs ?? 90000 })
            if (args.action === 'plan') return plan
            return await discoverFactoryEvidence({ workspace, plan, policy: pilot.discovery, budget, signal: exec.signal,
              searchProviderName: multiSearch ? 'ik-multi' : 'controlled',
              screen: options => screenFactoryPassages({ ...options, executor, parent, signal: exec.signal,
                timeoutMs: pilot.timeouts?.screenMs ?? 75000 }),
              searchTransport: async ({ query }) => {
                const maxResults = pilot.discovery?.maxResults ?? 10
                if (multiSearch) {
                  const result = await multiSearch.search({ query, maxResults, signal: exec.signal })
                  if (result.sources.length === 0) {
                    const failed = result.engineStatus.find(status => status.ok === false)
                    if (failed) throw err(failed.error?.code ?? 'PROVIDER_UNAVAILABLE', failed.error?.message ?? '搜索失败')
                  }
                  return {
                    candidates: result.sources.map(({ url, title }) => ({ url, title })),
                    usage: {
                      known: false,
                      engines: result.engineStatus.map(status => ({
                        engine: status.engine,
                        ok: status.ok,
                        count: status.count,
                        ms: status.ms ?? null,
                        errorCode: status.error?.code ?? null,
                      })),
                    },
                  }
                }
                if (!discoveryWeb) throw err('PROVIDER_UNAVAILABLE', '研究搜索服务尚未就绪')
                const result = await discoveryWeb.search({ query, maxResults }, exec.signal)
                return result.sources.map(({ url, title }) => ({ url, title }))
              },
            })
          }
          const research = createResearchEntry({ ...workspace, executor, referenceWorkflow: pilot.workflow === 'reference' })
          return await research.execute({ parent, signal: exec.signal })
        } finally {
          activeRuns -= 1
          try { store?.close() } catch { /* ignore */ }
        }
      }
      const db = getDb()
      const fixedRelease = Boolean(config.releaseId.get() || effectiveReleaseSelector)
      const agent = createConsultingAgent({ db, workspaceId, releaseId: resolveActiveReleaseId(db), allowPending: !fixedRelease })
      switch (args.action) {
        case 'search': {
          const queries = (Array.isArray(args.queries) ? args.queries : [args.query])
            .map(query => String(query ?? '').trim()).filter(Boolean)
          if (queries.length === 0) throw err('INVALID_ARGUMENT', 'query 或 queries 至少提供一个')
          const groups = queries.map(query => agent.knowledge_search({ query, limit: config.search.defaultLimit.get(), includePending: !fixedRelease }))
          return {
            releaseId: groups[0]?.releaseId ?? null,
            items: groups.flatMap((group, index) => group.items.map(item => ({ ...item, matchedQuery: queries[index] }))),
            groups: groups.map((group, index) => ({ query: queries[index], releaseId: group.releaseId, count: group.items.length })),
            queryCount: queries.length,
          }
        }
        case 'trace': return agent.knowledge_get({ claimId: args.claimId, includePending: !fixedRelease })
        case 'gaps': {
          const spec = args.spec && (Array.isArray(args.spec.questions) || Array.isArray(args.spec.slots))
            ? args.spec
            : (typeof args.query === 'string' && args.query.trim()
                ? { questions: [args.query.trim()] }
                : null)
          if (!spec) {
            throw err('INVALID_ARGUMENT', 'gaps 需要 spec（含 questions 或 slots）或一个 query；示例：{"action":"gaps","query":"插单审批权"}')
          }
          return agent.knowledge_reuse({ spec })
        }
        default: throw err('INVALID_ARGUMENT', '未知 industry_knowledge action')
      }
    },
  }))

  const jsonOutput = (schema = { type: 'object' }) => ({
    schema,
    render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
  })

  const registerMethodologyTools = () => {
    registerDisposer(ctx.tools.register({
      name: 'boundary_card_save',
      description: 'Host-only: save a boundary/anti-misuse knowledge card (should_understand_as vs must_not_understand_as).',
      parameters: {
        type: 'object',
        required: ['concept', 'shouldUnderstandAs', 'mustNotUnderstandAs'],
        properties: {
          cardId: { type: 'string' },
          concept: { type: 'string', minLength: 1 },
          shouldUnderstandAs: { type: 'string', minLength: 1 },
          mustNotUnderstandAs: { type: 'string', minLength: 1 },
          applicableCondition: { type: 'string' },
          requiredSignoffRole: { type: 'string' },
          linkedClaimIds: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['cardId', 'concept', 'lifecycleStatus'],
        properties: {
          cardId: { type: 'string' },
          concept: { type: 'string' },
          lifecycleStatus: { type: 'string' },
        },
      }),
      async execute(args) {
        if (configSaving > 0) throw err('CONFIG_SAVING', '配置正在保存，请稍后重试')
        const store = openWriteStore()
        try {
          return saveBoundaryCard({ db: store.db, workspaceId, ...args })
        } finally {
          store.close()
        }
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'conflict_record',
      description: 'Host-only: record an evidence or definition conflict into the workspace conflict ledger.',
      parameters: {
        type: 'object',
        required: ['topic', 'sideASummary', 'sideBSummary'],
        properties: {
          topic: { type: 'string', minLength: 1 },
          entityName: { type: 'string' },
          dimension: { type: 'string' },
          sideAClaimId: { type: 'string' },
          sideASummary: { type: 'string', minLength: 1 },
          sideBClaimId: { type: 'string' },
          sideBSummary: { type: 'string', minLength: 1 },
          requiredArtifacts: { type: 'array', items: { type: 'string' } },
          ownerRole: { type: 'string' },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['conflictId', 'topic', 'status'],
        properties: {
          conflictId: { type: 'string' },
          topic: { type: 'string' },
          status: { type: 'string' },
        },
      }),
      async execute(args) {
        if (configSaving > 0) throw err('CONFIG_SAVING', '配置正在保存，请稍后重试')
        const store = openWriteStore()
        try {
          return recordConflict({ db: store.db, workspaceId, ...args })
        } finally {
          store.close()
        }
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'knowledge_drl_export',
      description: 'Read-only: export open conflicts and research gaps as a structured Data Request List (DRL).',
      parameters: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['json', 'markdown'] },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['workspaceId', 'count', 'items'],
        properties: {
          workspaceId: { type: 'string' },
          count: { type: 'integer' },
          conflictCount: { type: 'integer' },
          gapCount: { type: 'integer' },
          items: { type: 'array' },
          markdown: { type: 'string' },
        },
      }),
      async execute(args = {}) {
        return exportDrl({ db: getDb(), workspaceId, format: args.format ?? 'markdown' })
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'critic_review_findings',
      description: 'Read-only: run adversarial critic checks (evidence discipline, concept misuse, overgeneralization, conflicts) on candidate findings.',
      parameters: {
        type: 'object',
        required: ['findings'],
        properties: {
          findings: { type: 'array', items: { type: 'object' } },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['ok', 'verdict', 'criticNotes'],
        properties: {
          ok: { type: 'boolean' },
          verdict: { type: 'string' },
          independentSourceCount: { type: 'integer' },
          findingsReport: { type: 'array' },
          criticNotes: { type: 'array' },
          detectedConflicts: { type: 'array' },
        },
      }),
      async execute(args) {
        return runCriticReview({ db: getDb(), workspaceId, findings: args.findings ?? [] })
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'entity_relation_add',
      description: 'Host-only: add a directed entity relation edge with optional evidence/claim provenance.',
      parameters: {
        type: 'object',
        required: ['subjectEntityId', 'predicate', 'objectEntityId'],
        properties: {
          subjectEntityId: { type: 'string', minLength: 1 },
          predicate: { type: 'string', minLength: 1 },
          objectEntityId: { type: 'string', minLength: 1 },
          evidenceId: { type: 'string' },
          claimId: { type: 'string' },
          notes: { type: 'string' },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['relationId', 'subjectEntityId', 'predicate', 'objectEntityId'],
        properties: {
          relationId: { type: 'string' },
          subjectEntityId: { type: 'string' },
          predicate: { type: 'string' },
          objectEntityId: { type: 'string' },
          lifecycleStatus: { type: 'string' },
        },
      }),
      async execute(args) {
        if (configSaving > 0) throw err('CONFIG_SAVING', '配置正在保存，请稍后重试')
        const store = openWriteStore()
        try {
          return addEntityRelation({ db: store.db, workspaceId, ...args })
        } finally {
          store.close()
        }
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'knowledge_graph_query',
      description: 'Read-only: query 1-3 hop entity relations and export a Mermaid diagram.',
      parameters: {
        type: 'object',
        properties: {
          startEntityId: { type: 'string' },
          maxHops: { type: 'integer', minimum: 1, maximum: 3 },
          predicates: { type: 'array', items: { type: 'string' } },
          includePending: { type: 'boolean' },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['workspaceId', 'nodes', 'edges', 'mermaid'],
        properties: {
          workspaceId: { type: 'string' },
          startEntityId: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          maxHops: { type: 'integer' },
          nodes: { type: 'array' },
          edges: { type: 'array' },
          mermaid: { type: 'string' },
        },
      }),
      async execute(args = {}) {
        return queryEntityGraph({ db: getDb(), workspaceId, ...args })
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'deliverable_compose_template',
      description: 'Read-only: compose a structured consulting deliverable draft from workspace claims, boundary cards, conflicts, and entity graph.',
      parameters: {
        type: 'object',
        required: ['templateId'],
        properties: {
          templateId: { type: 'string', enum: ['knowledge_handbook', 'diagnostic_analysis', 'interview_drl_pack'] },
          title: { type: 'string' },
          subtitle: { type: 'string' },
          claimIds: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
      output: jsonOutput({
        type: 'object',
        required: ['templateId', 'title', 'markdown', 'claimIds'],
        properties: {
          templateId: { type: 'string' },
          title: { type: 'string' },
          markdown: { type: 'string' },
          claimIds: { type: 'array', items: { type: 'string' } },
          counts: { type: 'object' },
        },
      }),
      async execute(args) {
        return composeDeliverableFromTemplate({ db: getDb(), workspaceId, ...args })
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'knowledge_telemetry_summary',
      description: 'Read-only: return workspace research telemetry (tokens, calls, publish rate, reuse rate; unknown metrics stay null).',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: jsonOutput({
        type: 'object',
        required: ['workspaceId', 'requests', 'tokens', 'operations', 'quality'],
        properties: {
          workspaceId: { type: 'string' },
          requests: { type: 'object' },
          tokens: { type: 'object' },
          operations: { type: 'object' },
          quality: { type: 'object' },
        },
      }),
      async execute() {
        return summarizeWorkspaceTelemetry({ db: getDb(), workspaceId })
      },
    }))
  }

  const registerDeliverableSave = () => registerDisposer(ctx.tools.register({
    name: 'deliverable_save',
    description: 'Host-only: register a markdown deliverable in the knowledge base with its cited claim revisions. Keep render_deliverable_card read-only.',
    parameters: {
      type: 'object',
      required: ['title', 'markdown'],
      properties: {
        deliverableId: { type: 'string' },
        title: { type: 'string', minLength: 1 },
        markdown: { type: 'string', minLength: 1 },
        status: { type: 'string', enum: ['draft', 'final', 'superseded'] },
        audience: { type: 'string', enum: ['internal_draft', 'client_ready'] },
        claimIds: { type: 'array', items: { type: 'string' } },
        releaseId: { type: 'string' },
        sourcePath: { type: 'string' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        required: ['deliverableId', 'version'],
        properties: {
          deliverableId: { type: 'string' },
          version: { type: 'integer' },
          contentHash: { type: 'string' },
          audience: { type: 'string' },
          preflight: { type: 'object' },
          claimCount: { type: 'integer' },
          replayed: { type: 'boolean' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args) {
      if (configSaving > 0) throw err('CONFIG_SAVING', '配置正在保存，请稍后重试')
      const store = openWriteStore()
      try {
        return saveDeliverable({
          db: store.db,
          workspaceId,
          deliverableId: args.deliverableId ?? null,
          title: args.title,
          markdown: args.markdown,
          status: args.status ?? 'final',
          audience: args.audience ?? 'internal_draft',
          claimIds: args.claimIds ?? [],
          releaseId: args.releaseId ?? (config.releaseId.get() || null),
          sourcePath: args.sourcePath ?? null,
        })
      } finally {
        store.close()
      }
    },
  }))

  const registerKnowledgeResearch = () => registerDisposer(ctx.tools.register({
    name: 'knowledge_research',
    description: guard('Research a topic and persist pending_review claims. Default: call mode="execute" with high-value findings (each with verifiable sourceUrl and verbatim quote; record unanswered questions in gaps), no preview needed. If the result status is "needs_confirmation", explain the listed contradictions or quota to the user, then call again with confirmConflicts=true. Use mode="preview" only when the user explicitly asks for a plan first.'),
    parameters: KNOWLEDGE_RESEARCH_INPUT_SCHEMA,
    output: {
      schema: {
        type: 'object',
        required: ['mode'],
        properties: {
          mode: { type: 'string' },
          runId: { type: 'string' },
          status: { type: 'string' },
          persistedCount: { type: 'integer' },
          claims: { type: 'array' },
        },
      },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
    },
    async execute(args, exec) {
      if (args.mode === 'preview') {
        const db = getDb()
        return previewInteractiveResearch({
          db,
          workspaceId,
          releaseId: config.releaseId.get() || null,
          input: args,
        })
      }
      const autoPersist = config.research?.autoPersist !== false
      const confirmed = args.confirmed === true || autoPersist
      if (!confirmed) throw err('CONFIRMATION_REQUIRED', '执行研究前必须先向用户预览计划并获得明确确认（confirmed=true）')
      if (configSaving > 0) throw err('CONFIG_SAVING', '配置正在保存，请稍后重试研究操作')
      const sessionId = exec?.agent?.id
      if (!sessionId) throw err('UNAUTHORIZED', '研究执行需要活动会话身份')
      const db = getDb()
      const findings = Array.isArray(args.findings) ? args.findings : []
      const classification = classifyFindings({ db, workspaceId, findings })
      const effectiveFindings = findings.filter((_, index) => classification.items[index].kind !== 'duplicate')
      const contradictions = classification.items.filter(item => item.kind === 'contradiction')
      const releaseSelector = config.releaseId.get() || 'latest'
      const lookupKey = args.requestKey || deriveRequestKey({
        sessionId,
        question: String(args.question ?? ''),
        scopeHint: String(args.scopeHint ?? ''),
        gaps: args.gaps ?? [],
        releaseSelector,
        findings,
      })
      const contentHash = researchContentHash({
        question: String(args.question ?? ''),
        scopeHint: String(args.scopeHint ?? ''),
        gaps: args.gaps ?? [],
        releaseSelector,
        findings: args.requestKey ? null : findings,
      })
      const existingRequest = getResearchRequest(db, { workspaceId, sessionId, requestKey: lookupKey })
      if (existingRequest?.content_hash === contentHash) {
        if (existingRequest.status === 'completed') {
          return { ...JSON.parse(existingRequest.receipt_json || '{}'), requestKey: lookupKey, replayed: true }
        }
        if (existingRequest.status === 'running' && existingRequest.lease_expires_at > new Date().toISOString()) {
          return {
            mode: 'execute',
            status: 'in_progress',
            runId: existingRequest.run_id,
            requestKey: lookupKey,
            attempt: existingRequest.attempt,
            message: '同一研究请求正在执行，请通过 requestKey 查询进度或等待结果',
          }
        }
      }
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()
      const recent = db.prepare(`SELECT coalesce(sum(persisted_count),0) AS n FROM research_requests
        WHERE workspace_id=? AND session_id=? AND created_at>=?`).get(workspaceId, sessionId, tenMinutesAgo)
      const overQuota = Number(recent?.n ?? 0) + effectiveFindings.length > 20
      if ((contradictions.length > 0 || effectiveFindings.length > 20 || overQuota) && args.confirmConflicts !== true) {
        const requestKey = args.requestKey || deriveRequestKey({
          sessionId,
          question: String(args.question ?? ''),
          scopeHint: String(args.scopeHint ?? ''),
          gaps: args.gaps ?? [],
          releaseSelector: config.releaseId.get() || 'latest',
          findings,
        })
        return {
          mode: 'execute',
          status: 'needs_confirmation',
          requestKey,
          summary: classification.summary,
          contradictionCount: contradictions.length,
          recentPersistedCount: Number(recent?.n ?? 0),
          overQuota,
          confirmations: contradictions.map(describeDecision),
          message: '存在明确矛盾或超过沉淀阈值；向用户说明后，带 confirmConflicts=true 重新调用',
        }
      }
      const appendDuplicates = (writeDb, fallbackRunId = null) => {
        let appendedEvidence = 0
        let skippedPublishedDuplicates = 0
        const appendErrors = []
        for (const item of classification.items) {
          if (item.kind !== 'duplicate') continue
          const pendingMatch = item.matches.find(match => match.claimId && match.lifecycleStatus === 'pending_review')
          if (!pendingMatch) {
            if (item.matches.some(match => match.lifecycleStatus === 'published')) skippedPublishedDuplicates += 1
            continue
          }
          const runId = fallbackRunId
            ?? writeDb.prepare('SELECT created_by_run_id FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=(SELECT revision FROM claims WHERE workspace_id=? AND claim_id=?)')
              .get(workspaceId, pendingMatch.claimId, workspaceId, pendingMatch.claimId)?.created_by_run_id
            ?? 'run:duplicate-supplement'
          try {
            const appended = appendEvidenceToClaim({
              db: writeDb,
              workspaceId,
              claimId: pendingMatch.claimId,
              finding: item.finding,
              runId,
            })
            if (appended.appended) appendedEvidence += 1
          } catch (cause) {
            appendErrors.push({ claimId: pendingMatch.claimId, message: String(cause?.message ?? cause) })
          }
        }
        return { appendedEvidence, skippedPublishedDuplicates, appendErrors }
      }
      if (effectiveFindings.length === 0) {
        const pendingDuplicates = classification.items.some(item => item.kind === 'duplicate' &&
          item.matches.some(match => match.claimId && match.lifecycleStatus === 'pending_review'))
        let appended = { appendedEvidence: 0, skippedPublishedDuplicates: 0, appendErrors: [] }
        if (pendingDuplicates) {
          const writeStore = openWriteStore()
          try { appended = appendDuplicates(writeStore.db) } finally { writeStore.close() }
        }
        return {
          mode: 'execute',
          status: 'duplicate',
          requestKey: args.requestKey ?? null,
          summary: classification.summary,
          ...appended,
          message: '所有条目都与已有知识重复，未写入新主张',
        }
      }
      const store = openWriteStore()
      let request = null
      let result = null
      activeRuns += 1
      activeRunProgress = {
        active: true,
        runId: null,
        requestKey: null,
        question: String(args.question ?? ''),
        stage: 'planning',
        stages: [{ stage: 'planning', detail: '', at: new Date().toISOString() }],
        updatedAt: new Date().toISOString(),
        error: null,
      }
      const requestKey = lookupKey
      try {
        const acquired = acquireResearchRequest(store.db, {
          workspaceId,
          sessionId,
          requestKey,
          contentHash,
          baseReleaseId: resolveActiveReleaseId(store.db),
          reservation: effectiveFindings.length,
          quotaLimit: 20,
          quotaConfirmed: args.confirmConflicts === true,
        })
        if (acquired.quotaExceeded) {
          activeRunProgress = { ...activeRunProgress, active: false, stage: 'failed', error: 'quota exceeded', updatedAt: new Date().toISOString() }
          return {
            mode: 'execute',
            status: 'needs_confirmation',
            requestKey,
            summary: classification.summary,
            contradictionCount: contradictions.length,
            recentPersistedCount: acquired.recent,
            overQuota: true,
            confirmations: [],
            message: '并发请求触发了沉淀额度上限；向用户说明后，带 confirmConflicts=true 重新调用',
          }
        }
        if (acquired.completed) {
          activeRunProgress = { ...activeRunProgress, active: false, runId: acquired.runId, stage: 'completed', updatedAt: new Date().toISOString() }
          return { ...acquired.receipt, requestKey, replayed: true }
        }
        if (acquired.inProgress) {
          activeRunProgress = { ...activeRunProgress, active: false, runId: acquired.runId, stage: 'planning', updatedAt: new Date().toISOString() }
          return {
            mode: 'execute',
            status: 'in_progress',
            runId: acquired.runId,
            requestKey,
            attempt: acquired.attempt,
            message: '同一研究请求正在执行，请通过 requestKey 查询进度或等待结果',
          }
        }
        request = { sessionId, requestKey, attempt: acquired.attempt, runId: acquired.runId, baseReleaseId: acquired.baseReleaseId }
        activeRunProgress = {
          ...activeRunProgress,
          runId: request.runId,
          requestKey,
          stage: 'verifying',
          stages: [...activeRunProgress.stages, { stage: 'verifying', detail: '抓取来源网页并核验原文', at: new Date().toISOString() }],
          updatedAt: new Date().toISOString(),
        }
        updateResearchStage(store.db, { workspaceId, ...request, stage: 'verifying' })
        const verifiedSnapshots = await fetchAndVerifyFindings({ findings: effectiveFindings })
        const verificationGaps = verifiedSnapshots.flatMap((snapshot, index) => {
          if (snapshot?.verified) return []
          const finding = effectiveFindings[index] ?? {}
          return [{
            question: `需人工核对原文：${finding.sourceTitle || finding.sourceUrl || '来源'}`,
            domain: 'evidence',
            counterQuestion: snapshot?.suggestedAction ?? '请人工打开原文核对',
          }]
        })
        const input = {
          ...args,
          confirmed: true,
          findings: effectiveFindings,
          gaps: [...(args.gaps ?? []), ...verificationGaps],
        }
        result = executeInteractiveResearch({
          db: store.db,
          workspaceId,
          releaseId: request.baseReleaseId,
          input,
          verifiedSnapshots,
          request,
          onStage(stage, detail) {
            const at = new Date().toISOString()
            activeRunProgress = {
              ...activeRunProgress,
              active: stage !== 'completed' && stage !== 'failed',
              stage,
              stages: [...activeRunProgress.stages.filter(s => s.stage !== stage), { stage, detail, at }],
              updatedAt: at,
              error: stage === 'failed' ? detail : null,
            }
            try {
              updateResearchStage(store.db, { workspaceId, ...request, stage })
            } catch { /* progress is best effort */ }
          },
        })
        const appended = appendDuplicates(store.db, result.runId)
        activeRunProgress = { ...activeRunProgress, active: false, runId: result.runId, stage: 'completed', updatedAt: new Date().toISOString() }
        return {
          ...result,
          requestKey,
          skippedDuplicates: classification.summary.duplicate,
          ...appended,
          classification: classification.summary,
        }
      } catch (e) {
        if (request) failResearchRequest(store.db, { workspaceId, ...request })
        activeRunProgress = {
          ...activeRunProgress,
          active: false,
          stage: 'failed',
          error: String(e?.message ?? e),
          updatedAt: new Date().toISOString(),
        }
        throw e
      } finally {
        activeRuns -= 1
        try { store.close() } catch { /* ignore */ }
      }
    },
  }))

  if (mode === 'host') {
    registerIsoStatus()
    registerKnowledgeSearch(false)
    registerRenderJudgmentCard(false)
    registerRenderComparisonMatrix(false)
    registerKnowledgeDiff(false)
    registerRenderDeliverableCard(false)
    registerDeliverableSave()
    registerMethodologyTools()
    registerKnowledgeResearch()
    registerIndustryKnowledge()

    ctx.inject?.(['webServer'], scoped => {
      const api = createKnowledgeApiHandler({
        getDbPath: () => dbPath,
        getWorkspaceId: () => workspaceId,
        getWorkspaceDir: () => config.research?.workspaceDir ?? null,
        getConfiguredReleaseId: () => config.releaseId.get(),
        getMode: () => mode,
        getAutoSetupState: () => autoSetupState,
        getActiveRun: () => activeRunProgress,
        getRemoteStatus: () => ({ ...remoteStatus }),
        getConfigDescribe: () => {
          const current = toPlainConfig(config)
          let runs = null
          try { runs = Math.max(activeRuns, countActiveRuns(dbPath, workspaceId)) } catch { /* ignore */ }
          return {
            config: current,
            revision: configFingerprint(current, {}),
            activeRuns: runs,
            writable: false,
            saving: configSaving > 0,
            autoSetupError: autoSetupState.status === 'error' ? autoSetupState.message : null,
            transport: 'http-fallback',
          }
        },
        validateConfig: candidate => {
          const effective = resolveEffectiveConfig(candidate ?? {}, { defaultPath: hostDefaultPath() })
          return validateRawConfig(candidate ?? {}, { effective })
        },
        testSearchEngine: (request, signal) => probeSearchEngines(request, signal),
      })
      const unregisterApi = scoped.webServer.register({ kind: 'prefix', path: '/api/ik', handler: api.handler })
      scoped.on('dispose', () => {
        try { unregisterApi?.() } catch { /* ignore */ }
        api.dispose()
      })
    })
    return
  }

  if (!ALLOWED_BY_MODE[mode]) {
    throw err('INVALID_ARGUMENT', `未知插件 mode: ${mode}`)
  }

  // 角色模式：第 3 层 restrict + 执行层 allowlist guard（fail-closed）
  const allowed = ALLOWED_BY_MODE[mode]
  const derivedDeny = DANGEROUS_TOOLS.filter(n => !allowed.includes(n))
  try {
    const evidenceOnly = mode === 'researcher' || mode === 'verifier'
    registerDisposer(ctx.tools.restrict?.(evidenceOnly ? { allow: [] } : { deny: derivedDeny }))
  } catch (e) {
    const m = /known global tools: ([\s\S]+)$/.exec(String(e?.message ?? ''))
    if (m) {
      const known = m[1].split(',').map(x => x.trim()).filter(Boolean)
      const deny = derivedDeny.filter(n => known.includes(n))
      if (deny.length > 0) {
        try { registerDisposer(ctx.tools.restrict?.({ deny })) } catch { /* fallback to guard */ }
      }
    }
  }

  const { guardFn } = createRoleGuard({ mode, allowed })
  try {
    registerDisposer(ctx.tools.guard(execution => {
      if (execution?.name === 'structured_output' && execution.agent &&
          (mode === 'researcher' || mode === 'verifier') &&
          !ctx.tools.get('structured_output') &&
          ctx.tools.get('structured_output', execution.agent)) return undefined
      return guardFn(execution)
    }))
  } catch (e) {
    throw Object.assign(new Error(`角色隔离不可用：guard 注册失败（${String(e?.message ?? e)}）`), {
      code: 'ISOLATION_UNAVAILABLE',
    })
  }

  registerIsoStatus()

  if (mode === 'consulting') {
    registerKnowledgeSearch(true)
    registerRenderJudgmentCard(true)
    registerRenderComparisonMatrix(true)
    registerKnowledgeDiff(true)
    registerRenderDeliverableCard(true)

    registerDisposer(ctx.tools.register({
      name: 'knowledge_get',
      description: guard('Get a claim and its evidence bindings. Pending drafts are included only when includePending=true and no fixed historical release is configured.'),
      parameters: {
        type: 'object',
        required: ['claimId'],
        properties: { claimId: { type: 'string' }, includePending: { type: 'boolean' } },
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', required: ['claimId', 'releaseId', 'revision', 'lifecycleStatus'], properties: {
          claimId: { type: 'string' }, releaseId: { oneOf: [{ type: 'string' }, { type: 'null' }] }, revision: { type: 'integer' }, lifecycleStatus: { type: 'string' },
        } },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        const db = getDb()
        const agent = createConsultingAgent({ db, workspaceId, releaseId: resolveActiveReleaseId(db), allowPending: !(config.releaseId.get() || effectiveReleaseSelector) })
        return agent.knowledge_get(args)
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'knowledge_coverage',
      description: guard('Compute four diagnostic coverage metrics for the active release.'),
      parameters: {
        type: 'object',
        properties: {
          slots: { type: 'array' },
          scope: { type: 'object' },
        },
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', required: ['publishedCoverage'], properties: {
          publishedCoverage: { type: 'object' },
        } },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        const db = getDb()
        const agent = createConsultingAgent({ db, workspaceId, releaseId: resolveActiveReleaseId(db), allowPending: false })
        return agent.knowledge_coverage(args)
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'knowledge_reuse',
      description: guard('Generate a read-only gap report for a ResearchSpec against the active release.'),
      parameters: {
        type: 'object',
        required: ['spec'],
        properties: { spec: { type: 'object' } },
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', required: ['basisReleaseId', 'slots'], properties: {
          basisReleaseId: { type: 'string' }, slots: { type: 'array' },
        } },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        const db = getDb()
        const agent = createConsultingAgent({ db, workspaceId, releaseId: resolveActiveReleaseId(db), allowPending: false })
        return agent.knowledge_reuse(args)
      },
    }))

    registerDisposer(ctx.tools.register({
      name: 'research_request_create',
      description: 'Create an unpersisted ResearchSpec draft from knowledge gaps.',
      parameters: {
        type: 'object',
        required: ['title', 'questions'],
        properties: {
          title: { type: 'string' },
          questions: { type: 'array', items: { type: 'string' } },
          targetScope: { type: 'object' },
          gapSlotIds: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', required: ['draft', 'persisted', 'questions'], properties: {
          draft: { type: 'boolean' }, persisted: { type: 'boolean' }, questions: { type: 'array', items: { type: 'string' } },
        } },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        const db = getDb()
        const agent = createConsultingAgent({ db, workspaceId, releaseId: resolveActiveReleaseId(db), allowPending: false })
        return agent.research_request_create(args)
      },
    }))
  }
}
