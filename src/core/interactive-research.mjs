// src/core/interactive-research.mjs — P1-1 / P1-2 对话式研究编排与待审沉淀
//
// 职责：
//   1. preview 模式：先检索已有知识（含 pending_review），生成透明的研究计划预览；
//   2. execute 模式：校验用户确认与接地证据（statement + quote + sourceUrl），在单事务内将
//      task / spec / run(awaiting_review) / source / snapshot / evidence / scope / claim(pending_review) / binding
//      持久化到 SQLite，供后续检索立即可复用；严守 ADR-0007 不自动发布。

import { createHash, randomUUID } from 'node:crypto'
import { appendEvent } from './store.mjs'
import { createRetrieval } from './retrieval.mjs'
import { requestPublicDocument } from '../providers/http-transport.mjs'
import { parseHtml, parsePdfBuffer, verifyQuote } from '../providers/parser.mjs'
import { assertResearchOwnership, completeResearchRequest, newPreviewRequestKey } from './research-requests.mjs'
import { buildResearchPlan } from './research-planner.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

const ENTITY_TYPES = {
  Enterprise: { group: 'organization', label: '企业主体' },
  Metric: { group: 'performance', label: '指标' },
  Risk: { group: 'risk', label: '风险' },
  Control: { group: 'risk', label: '控制措施' },
  PracticeCase: { group: 'practice', label: '实践案例' },
  ManagementPattern: { group: 'practice', label: '管理模式' },
  ManagementProblem: { group: 'practice', label: '管理问题' },
  Process: { group: 'process', label: '流程' },
  Function: { group: 'organization', label: '组织职能' },
  OrganizationUnit: { group: 'organization', label: '组织单元' },
  Role: { group: 'workforce', label: '角色' },
  Position: { group: 'workforce', label: '岗位' },
}
const sha256 = value => `sha256:${createHash('sha256').update(String(value)).digest('hex')}`

function trimPageText(fullText, quote) {
  const text = String(fullText ?? '').trim()
  if (!text) return null
  const limit = 32768
  if (text.length <= limit) return text
  const snippet = String(quote ?? '').trim().slice(0, 40)
  if (snippet) {
    const idx = text.indexOf(snippet)
    if (idx >= 0) {
      const start = Math.max(0, idx - 8000)
      return text.slice(start, start + limit)
    }
  }
  return text.slice(0, limit)
}

function extractFallbackHtmlText(htmlText) {
  return String(htmlText ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export async function fetchAndVerifyFindings({
  findings = [],
  transport = requestPublicDocument,
  timeoutMs = 5000,
  maxBytes = 2 * 1024 * 1024,
} = {}) {
  if (!Array.isArray(findings) || findings.length === 0) return []
  const uniqueUrls = [...new Set(
    findings.map(item => String(item?.sourceUrl ?? '').trim()).filter(u => /^https?:\/\//i.test(u)),
  )]

  const fetchedByUrl = new Map()
  await Promise.all(uniqueUrls.map(async url => {
    const controller = new AbortController()
    let timer = null
    try {
      const resp = await Promise.race([
        Promise.resolve().then(() => transport(url, { signal: controller.signal, maxBytes })),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const timeoutErr = err('DEADLINE_EXCEEDED', 'fetch timeout')
            controller.abort(timeoutErr)
            reject(timeoutErr)
          }, timeoutMs)
        }),
      ])
      if (!resp || resp.status < 200 || resp.status >= 300 || !resp.body) {
        const status = resp?.status
        const fetchStatus = status === 401 || status === 403 ? 'forbidden'
          : status === 404 ? 'not_found'
            : status === 429 ? 'rate_limited'
              : status >= 500 ? 'server_error' : 'unreachable'
        fetchedByUrl.set(url, {
          fetchStatus,
          fetchError: `HTTP ${status ?? 'unavailable'}`,
          parsed: null,
        })
        return
      }
      const mime = String(resp.mime ?? '').toLowerCase()
      const isPdf = mime.includes('application/pdf') || /\.pdf(?:$|\?)/i.test(url)
      let parsed = isPdf
        ? parsePdfBuffer(resp.body)
        : parseHtml(Buffer.isBuffer(resp.body) ? resp.body.toString('utf8') : String(resp.body))
      if (!isPdf && parsed?.ok && !parsed.fullText) {
        const fallback = extractFallbackHtmlText(Buffer.isBuffer(resp.body) ? resp.body.toString('utf8') : String(resp.body))
        if (fallback.length >= 20) {
          parsed = { ...parsed, textAvailable: true, fullText: fallback }
        }
      }
      if (!parsed?.ok || !parsed.fullText) {
        const errorText = String(parsed?.message ?? parsed?.errorCode ?? '')
        const fetchStatus = isPdf && /ENOENT|pdftotext|not found/i.test(errorText)
          ? 'pdf_parser_unavailable'
          : isPdf && parsed?.ok
            ? 'pdf_no_text_layer'
            : 'parse_failed'
        fetchedByUrl.set(url, {
          fetchStatus,
          fetchError: parsed?.errorCode ?? 'EMPTY_TEXT',
          parsed: null,
        })
        return
      }
      fetchedByUrl.set(url, { fetchStatus: 'fetched', fetchError: null, parsed })
    } catch (e) {
      fetchedByUrl.set(url, {
        fetchStatus: 'unreachable',
        fetchError: String(e?.message ?? e),
        parsed: null,
      })
    } finally {
      if (timer) clearTimeout(timer)
    }
  }))

  const suggestedAction = (status, verified) => {
    if (verified) return null
    if (status === 'forbidden') return '站点拒绝自动访问，请人工打开链接核对原文'
    if (status === 'rate_limited') return '站点限流，请稍后重试或人工打开链接'
    if (status === 'not_found') return '原文链接已失效，请换原始文件'
    if (status === 'server_error') return '原文站点暂时异常，请人工打开'
    if (status === 'pdf_parser_unavailable') return '当前环境缺少 PDF 解析器，请人工打开 PDF'
    if (status === 'pdf_no_text_layer') return 'PDF 无文本层，需要视觉核读'
    if (status === 'parse_failed') return '页面解析失败，请人工打开原文'
    if (status === 'skipped') return '来源链接不是 http(s)，请人工核对'
    return '原文暂不可达或引文未匹配，请人工核对'
  }

  return findings.map(item => {
    const url = String(item?.sourceUrl ?? '').trim()
    if (!/^https?:\/\//i.test(url)) {
      return { verified: false, fetchStatus: 'skipped', fetchError: null, pageText: null, suggestedAction: suggestedAction('skipped', false) }
    }
    const entry = fetchedByUrl.get(url)
    if (!entry || !entry.parsed) {
      const status = entry?.fetchStatus ?? 'unreachable'
      return {
        verified: false,
        fetchStatus: status,
        fetchError: entry?.fetchError ?? null,
        pageText: null,
        suggestedAction: suggestedAction(status, false),
      }
    }
    const check = verifyQuote(entry.parsed, { kind: 'text' }, item.quote)
    return {
      verified: Boolean(check.matched),
      fetchStatus: 'fetched',
      fetchError: null,
      pageText: trimPageText(entry.parsed.fullText, item.quote),
      suggestedAction: suggestedAction('fetched', Boolean(check.matched)),
    }
  })
}

export const KNOWLEDGE_RESEARCH_INPUT_SCHEMA = {
  type: 'object',
  required: ['mode', 'question'],
  additionalProperties: false,
  properties: {
    mode: {
      type: 'string',
      enum: ['preview', 'execute'],
      description: 'preview=只读生成计划预览；execute=用户确认后执行研究并沉淀为 pending_review',
    },
    question: {
      type: 'string',
      minLength: 1,
      maxLength: 500,
      description: '顾问的研究问题或待补缺口',
    },
    scopeHint: {
      type: 'string',
      description: '适用范围提示（如：行业、企业、年份）',
    },
    playbook: {
      type: 'string',
      enum: ['biotech_pre_ipo', 'manufacturing_process_governance', 'general_benchmark'],
      description: '可选：研究方法论模板，用于 preview 模式生成多视角核查问题树',
    },
    confirmed: {
      type: 'boolean',
      description: 'mode=execute 时必须为 true（表示用户已确认计划）',
    },
    requestKey: {
      type: 'string',
      description: 'mode=preview 返回的请求键；execute 时原样带回可保证重试幂等。省略时由服务端按内容派生',
    },
    findings: {
      type: 'array',
      maxItems: 50,
      description: 'mode=execute 时必填。请提炼高价值、互不重复的核心结论，每条必须包含可验证原始网页 sourceUrl 与逐字原文 quote。可选结构化字段 subject/predicate/value/unit/period 用于冲突检测与去重',
      items: {
        type: 'object',
        required: ['statement', 'quote', 'sourceUrl'],
        additionalProperties: false,
        properties: {
          statement: { type: 'string', minLength: 1 },
          quote: { type: 'string', minLength: 1 },
          sourceUrl: { type: 'string', minLength: 1 },
          sourceTitle: { type: 'string' },
          slotId: { type: 'string', description: '可选：对应研究计划中的问题槽编号，如 ir-q-1 或 ir-gap-1；省略时归入本轮主问题' },
          entityName: { type: 'string' },
          entityType: { type: 'string', description: '实体类型：Enterprise/Metric/Risk/Control/PracticeCase/ManagementPattern/ManagementProblem/Process/Function/OrganizationUnit/Role/Position' },
          entityAttributes: { type: 'object', description: '实体属性；Metric 必须包含 definition/unit/period/scope/source' },
          subject: { type: 'string' },
          predicate: { type: 'string' },
          value: { oneOf: [{ type: 'string' }, { type: 'number' }] },
          unit: { type: 'string' },
          period: { type: 'string' },
          disclosedAt: { type: 'string' },
          reportedTime: { type: 'string' },
          claimType: {
            type: 'string',
            enum: ['definition', 'descriptive', 'explanatory', 'prescriptive'],
          },
          modality: {
            type: 'string',
            enum: ['actual', 'possible', 'required', 'permitted', 'recommended'],
          },
          evidenceTier: {
            type: 'string',
            enum: ['client_fact', 'official_rule', 'method_benchmark', 'public_disclosure'],
          },
          readingDepth: {
            type: 'string',
            enum: ['full_text', 'notice_only', 'excerpt', 'index_only'],
          },
          effectiveStatus: {
            type: 'string',
            enum: ['in_force', 'superseded', 'draft', 'unknown'],
          },
          effectiveDate: { type: 'string' },
          sourceLineageId: { type: 'string' },
        },
      },
    },
    confirmConflicts: {
      type: 'boolean',
      description: '服务端返回 status=needs_confirmation 时，用户确认后再次调用并置为 true',
    },
    gaps: {
      type: 'array',
      description: '本次研究中发现的公开资料缺口或需后续访谈确认的问题',
      items: {
        type: 'object',
        required: ['question'],
        additionalProperties: false,
        properties: {
          question: { type: 'string', minLength: 1 },
          domain: { type: 'string' },
          counterQuestion: { type: 'string' },
        },
      },
    },
  },
}

function resolveBaseReleaseId(db, workspaceId, releaseId = null) {
  if (releaseId) return releaseId
  const row = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
  return row?.release_id ?? 'release:genesis'
}

export function previewInteractiveResearch({ db, workspaceId, releaseId = null, input }) {
  if (!input?.question || !String(input.question).trim()) {
    throw err('INVALID_ARGUMENT', 'question 必填')
  }
  const question = String(input.question).trim()
  const scopeSummary = String(input.scopeHint ?? '').trim() || '当前工作区默认范围'
  const retrieval = createRetrieval({ db, workspaceId })
  const existing = retrieval.search({
    query: question,
    limit: 5,
    includePending: true,
    releaseSelector: releaseId ? { kind: 'exact', value: releaseId } : { kind: 'latest' },
  })

  const requestKey = newPreviewRequestKey()
  const plan = buildResearchPlan({ question, scopeHint: scopeSummary, playbook: input.playbook ?? null })
  return {
    mode: 'preview',
    requestKey,
    question,
    scopeSummary,
    playbook: plan.playbook,
    playbookLabel: plan.playbookLabel,
    perspectives: plan.perspectives,
    suggestedBoundaryChecks: plan.suggestedBoundaryChecks,
    existingHitsCount: existing.items.length,
    existingClaims: existing.items.map(item => ({
      claimId: item.claimId,
      lifecycleStatus: item.lifecycleStatus,
      statement: item.statement,
    })),
    steps: [
      '检索公开披露与行业资料',
      '抽取可定位原文片段并校验引文',
      '生成待人工确认（pending_review）知识草稿并关联证据',
    ],
    estimatedDuration: '1-3 分钟',
    willAutoPublish: false,
    confirmPrompt: `确认按上述计划开始研究「${question}」（范围：${scopeSummary}；requestKey: ${requestKey}），完成后沉淀为待人工确认知识。`,
  }
}

export function executeInteractiveResearch({ db, workspaceId, releaseId = null, input, onStage, verifiedSnapshots = null, request = null } = {}) {
  const emitStage = (stage, detail = '') => {
    try { onStage?.(stage, detail) } catch { /* ignore */ }
  }

  if (input?.confirmed !== true) {
    throw err('CONFIRMATION_REQUIRED', '执行研究前必须先向用户预览计划并获得明确确认（confirmed=true）')
  }
  const question = String(input?.question ?? '').trim()
  if (!question) throw err('INVALID_ARGUMENT', 'question 必填')

  const findings = input?.findings
  if (!Array.isArray(findings) || findings.length === 0) {
    throw err('MISSING_FINDINGS', 'execute 模式必须提供至少一条带原文引用的 findings')
  }
  for (const [idx, item] of findings.entries()) {
    if (!item?.statement?.trim() || !item?.quote?.trim() || !item?.sourceUrl?.trim()) {
      throw err('UNGROUNDED_FINDING', `findings[${idx}] 缺少 statement、quote 或 sourceUrl`)
    }
  }
  const gaps = Array.isArray(input?.gaps) ? input.gaps.filter(g => g?.question?.trim()) : []

  const shortUid = () => randomUUID().replace(/-/g, '').slice(0, 12)
  const now = new Date().toISOString()
  const runId = request?.runId ?? `run:ir.${shortUid()}`
  const taskId = `task:ir.${shortUid()}`

  emitStage('planning', question)
  emitStage('discovering', `处理 ${findings.length} 条来源证据`)
  emitStage('compiling', `编译 ${findings.length} 条候选知识`)
  emitStage('verifying', '校验原文引用与边界')
  emitStage('persisting', '写入待人工确认知识草稿')

  const ws = db.prepare('SELECT ontology_version, predicate_registry_version FROM workspaces WHERE workspace_id=?').get(workspaceId)
  if (!ws) throw err('WORKSPACE_NOT_FOUND', `workspace ${workspaceId} 不存在`)
  const baseReleaseId = request?.baseReleaseId ?? resolveBaseReleaseId(db, workspaceId, releaseId)
  const scopeSummary = String(input.scopeHint ?? '').trim() || '对话研究沉淀'

  const persistedClaims = []
  const discoveryPayloads = []
  const snapshotTextPayloads = []
  const entityIds = new Map()

  db.exec('BEGIN IMMEDIATE')
  try {
    if (request) {
      const owned = assertResearchOwnership(db, {
        workspaceId,
        sessionId: request.sessionId,
        requestKey: request.requestKey,
        attempt: request.attempt,
        now,
      })
      if (!owned) throw err('REQUEST_LEASE_LOST', '研究请求已被其他执行者接管，本次结果不写入')
    }
    const insertStageArtifact = db.prepare(`
      INSERT INTO stage_artifacts(artifact_id,workspace_id,run_id,unit_id,stage,attempt,artifact_kind,schema_name,schema_version,artifact_json,content_hash,blob_id,parent_artifact_ids_json,json_repair_attempts,created_at,validated_at)
      VALUES(?,?,?,NULL,?,1,?,?, '1.0.0',?,?,NULL,'[]',0,?,?)
    `)
    const writeArtifact = (artifactKind, stage, schemaName, payloadObj) => {
      const artifactJson = JSON.stringify(payloadObj)
      insertStageArtifact.run(
        `art:ir.${shortUid()}`, workspaceId, runId, stage, artifactKind, schemaName,
        artifactJson, sha256(artifactJson), now, now,
      )
    }

    db.prepare(`
      INSERT INTO tasks(task_id,workspace_id,title,original_request,decision_context_json,trigger_type,trigger_ref,base_release_id,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
    `).run(taskId, workspaceId, question.slice(0, 120), question, JSON.stringify({ scopeSummary }), 'demand', null, baseReleaseId, 'active', now, now)

    const allQuestions = [question, ...gaps.map(g => g.question.trim())]
    db.prepare(`
      INSERT INTO research_specs(task_id,spec_revision,workspace_id,schema_version,trigger_type,trigger_ref,original_request,decision_context_json,target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,output_requirements_json,base_release_id,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      taskId, 1, workspaceId, '1.0.0', 'demand', null, question,
      JSON.stringify({ scopeSummary }), JSON.stringify({ summary: scopeSummary }), '[]',
      JSON.stringify(allQuestions), '{}', 'policy:public', '{}', 'policy:human_review', '{}',
      baseReleaseId, now,
    )

    db.prepare(`
      INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,state,base_release_id,produced_release_id,stop_reason,outcome,driver,attempt,model_config_json,budget_mode,started_at,ended_at,heartbeat_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      runId, workspaceId, taskId, 1, 'awaiting_review', baseReleaseId, null, null, null,
      'agent', 1, '{}', 'delegated_estimate', now, now, now,
    )

    const rightsJson = JSON.stringify({ access_level: 'public', use_scope: 'cite_only', retention: 'full_text' })
    const findEntity = db.prepare('SELECT entity_id FROM entities WHERE workspace_id=? AND entity_id=?')
    const insertEntityType = db.prepare(`INSERT OR IGNORE INTO entity_type_registry
      (type_id, registry_version, domain_group, label_zh, status, mvp_enabled, snapshot_at)
      VALUES (?, ?, ?, ?, 'active', 1, ?)`)
    const insertEntity = db.prepare(`INSERT INTO entities
      (entity_id, workspace_id, entity_type, entity_type_registry_version, canonical_name, identity_key,
       status, current_revision, published_in_release_id, provisional_reason, merged_into_entity_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, NULL, 'provisional', 1, NULL, 'interactive_research', NULL, ?, ?)`)
    const insertEntityRevision = db.prepare(`INSERT INTO entity_revisions
      (entity_id, revision, workspace_id, entity_type, canonical_name, attributes_json, aliases_json,
       valid_from, valid_to, content_hash, ontology_version, recorded_at, created_by_run_id)
      VALUES (?, 1, ?, ?, ?, ?, '[]', NULL, NULL, ?, ?, ?, ?)`)
    const ensureEntity = (name, entityType = 'Enterprise', attributes = {}) => {
      const entityName = String(name ?? '').trim()
      if (!entityName) return null
      const type = ENTITY_TYPES[entityType] ? entityType : null
      if (!type) throw err('INVALID_ARGUMENT', `不支持的实体类型: ${entityType}`)
      const attrs = attributes && typeof attributes === 'object' ? attributes : {}
      if (type === 'Metric') {
        for (const field of ['definition', 'unit', 'period', 'scope', 'source']) {
          if (!String(attrs[field] ?? '').trim()) throw err('INVALID_ARGUMENT', `Metric 缺少口径字段: ${field}`)
        }
      }
      const cacheKey = `${type}:${entityName}`
      if (entityIds.has(cacheKey)) return entityIds.get(cacheKey)
      const entityId = `ent:ir.${sha256(type === 'Enterprise' ? entityName : `${type}:${entityName}`).slice(7, 19)}`
      if (!findEntity.get(workspaceId, entityId)) {
        const meta = ENTITY_TYPES[type]
        insertEntityType.run(type, ws.ontology_version, meta.group, meta.label, now)
        insertEntity.run(entityId, workspaceId, type, ws.ontology_version, entityName, now, now)
        insertEntityRevision.run(entityId, workspaceId, type, entityName, JSON.stringify(attrs), sha256(entityName), ws.ontology_version, now, runId)
      }
      entityIds.set(cacheKey, entityId)
      return entityId
    }

    const slots = [
      { slotId: 'ir-q-1', domain: scopeSummary, question, acceptance: '', counterQuestion: '' },
      ...gaps.map((g, idx) => ({
        slotId: `ir-gap-${idx + 1}`,
        domain: String(g.domain ?? '').trim() || scopeSummary,
        question: g.question.trim(),
        acceptance: '',
        counterQuestion: String(g.counterQuestion ?? '').trim(),
      })),
    ]
    const slotIds = new Set(slots.map(slot => slot.slotId))

    for (const [idx, item] of findings.entries()) {
      if (item.slotId && !slotIds.has(item.slotId)) {
        throw err('INVALID_ARGUMENT', `findings[${idx}].slotId 不在本轮研究计划中`)
      }
      const uid = shortUid()
      const sourceId = `src:ir.${uid}`
      const snapshotId = `snap:ir.${uid}`
      const evidenceId = `ev:ir.${uid}`
      const scopeId = `scope:ir.${uid}`
      const claimId = `claim:ir.${uid}`
      const bindingId = `bind:ir.${uid}`

      const quote = item.quote.trim()
      const statement = item.statement.trim()
      const sourceUrl = item.sourceUrl.trim()
      const sourceTitle = item.sourceTitle ?? ''
      const snapInfo = Array.isArray(verifiedSnapshots) ? verifiedSnapshots[idx] : null
      const fetchStatus = snapInfo?.fetchStatus ?? 'not_fetched'
      const quoteVerified = Boolean(snapInfo?.verified)
      const quoteHash = sha256(quote)
      const contentHash = sha256(statement)
      const depHash = sha256(`${claimId}:${evidenceId}:${quoteHash}`)

      const evidenceTier = item.evidenceTier ?? 'public_disclosure'
      const effectiveStatus = item.effectiveStatus ?? 'unknown'
      const effectiveDate = item.effectiveDate ? String(item.effectiveDate).trim() : null
      const sourceLineageId = item.sourceLineageId ? String(item.sourceLineageId).trim() : null
      const readingDepth = item.readingDepth ?? 'excerpt'

      db.prepare(`
        INSERT INTO sources(source_id,workspace_id,source_family_id,publisher,origin,role,canonical_uri,rights_json,evidence_tier,effective_status,effective_date,source_lineage_id,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(sourceId, workspaceId, `sf:${uid}`, sourceTitle || null, 'public', 'primary', sourceUrl, rightsJson, evidenceTier, effectiveStatus, effectiveDate, sourceLineageId, now)

      db.prepare(`
        INSERT INTO snapshots(snapshot_id,workspace_id,source_id,uri,published_at,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json,text_available)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(snapshotId, workspaceId, sourceId, sourceUrl, item.reportedTime ?? null, now, quoteHash, 'text/plain', 'interactive_research', '1.0.0', `inline:${snapshotId}`, rightsJson, 1)

      db.prepare(`
        INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,normalized_text,extraction_method,research_run_id,requires_visual_review,reading_depth,status,admitted_at,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        evidenceId, workspaceId, snapshotId, 'text',
        JSON.stringify({ url: sourceUrl, title: sourceTitle, fetchStatus, quoteVerified }),
        quoteHash, quote, quote, 'text_extraction', runId, 0, readingDepth, 'admitted', now, now,
      )

      const entityType = item.entityType ?? 'Enterprise'
      const entityId = ensureEntity(item.subject ?? item.entityName, entityType, item.entityAttributes)
      const dims = entityId
        ? { enterprise: { status: 'specified', values: [entityId] } }
        : {}
      const validTime = item.reportedTime
        ? { status: 'specified', valid_from: item.reportedTime }
        : { status: 'unknown' }
      const scopeHash = sha256(JSON.stringify({ dims, validTime }))

      db.prepare(`
        INSERT INTO scopes(scope_id,workspace_id,schema_version,scope_kind,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at,recorded_by_run_id)
        VALUES(?,?,?,?,?,?,?,?,?,?)
      `).run(
        scopeId, workspaceId, '1.0.0', entityId && entityType === 'Enterprise' ? 'enterprise' : null,
        JSON.stringify(dims), '{}', JSON.stringify(validTime), scopeHash, now, runId,
      )

      const claimType = item.claimType ?? 'descriptive'
      const modality = item.modality ?? 'actual'
      const expr = {
        text: statement,
        statements: [statement],
        slots: {
          ...(entityId ? { issuer: entityId, issuer_type: entityType } : {}),
          ...(item.predicate ? { predicate: item.predicate } : {}),
          ...(item.value !== undefined ? { value: item.value } : {}),
          ...(item.unit ? { unit: item.unit } : {}),
          ...(item.period ? { period: item.period } : {}),
          ...(item.disclosedAt ? { disclosed_at: item.disclosedAt } : {}),
          source_url: sourceUrl,
        },
      }
      const derivation = {
        method: 'direct_extraction',
        research_run_id: runId,
        ...(item.slotId ? { slot_id: item.slotId } : {}),
      }
      const lifecycle = { status: 'pending_review', maturity: 'K1', recorded_at: now }

      db.prepare(`
        INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,scope_hash,causal_claim,derivation_method,lifecycle_status,maturity,published_in_release_id,latest_dependency_hash,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        claimId, workspaceId, 1, claimType, 'positive', modality, scopeId, scopeHash,
        0, 'direct_extraction', 'pending_review', 'K1', null, depHash, now, now,
      )

      db.prepare(`
        INSERT INTO claim_revisions(claim_id,revision,workspace_id,schema_version,claim_type,expression_json,polarity,modality,scope_id,scope_hash,causal_claim,derivation_json,lifecycle_json,content_hash,dependency_hash,ontology_version,predicate_registry_version,recorded_at,created_by_run_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        claimId, 1, workspaceId, '1.0.0', claimType, JSON.stringify(expr), 'positive', modality,
        scopeId, scopeHash, 0, JSON.stringify(derivation), JSON.stringify(lifecycle),
        contentHash, depHash, ws.ontology_version, ws.predicate_registry_version, now, runId,
      )

      db.prepare(`
        INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,assessed_by_run_id,independent_support,content_hash,recorded_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        bindingId, 1, workspaceId, claimId, 1, evidenceId, 'supports', 'direct', 'exact',
        now, runId, 1, depHash, now,
      )

      persistedClaims.push({
        claimId,
        statement,
        quote,
        lifecycleStatus: 'pending_review',
        evidenceId,
        sourceUrl,
        sourceTitle,
        quoteVerified,
        fetchStatus,
        ...(item.slotId ? { slotId: item.slotId } : {}),
      })

      discoveryPayloads.push({
        slotId: item.slotId || 'ir-q-1',
        query: question,
        selected: { url: sourceUrl, title: sourceTitle },
        evidenceId,
        snapshotId,
        issuer: { name: item.entityName ?? '' },
        assessment: { disposition: quoteVerified ? 'admitted' : 'unverified_quote' },
      })

      if (snapInfo?.pageText) {
        snapshotTextPayloads.push({
          snapshotId,
          evidenceId,
          uri: sourceUrl,
          title: sourceTitle,
          pageText: snapInfo.pageText,
        })
      }
    }

    writeArtifact('factory_plan', 'planning', 'ir_plan', { slots })
    for (const d of discoveryPayloads) {
      writeArtifact('factory_discovery_round', 'researching', 'ir_discovery_round', d)
    }
    for (const s of snapshotTextPayloads) {
      writeArtifact('ir_snapshot_text', 'researching', 'ir_snapshot_text', s)
    }
    writeArtifact('factory_compile', 'compiling', 'ir_compile', {
      candidates: persistedClaims.map(c => ({ id: c.claimId, statement: c.statement, ...(c.slotId ? { slotId: c.slotId } : {}) })),
      deferred: [],
    })
    writeArtifact('factory_verify', 'verifying', 'ir_verify', {
      decisions: persistedClaims.map(c => ({
        id: c.claimId,
        ...(c.slotId ? { slotId: c.slotId } : {}),
        outcome: c.quoteVerified ? 'supported' : 'insufficient',
        scopeReviewRequired: !c.quoteVerified,
        reason: c.quoteVerified
          ? '原文快照逐字比对通过'
          : (c.fetchStatus === 'unreachable'
              ? '原网页暂不可达，需人工打开链接核对'
              : '摘录未在抓取网页正文中逐字匹配，需人工核对'),
      })),
    })

    appendEvent(db, {
      workspaceId,
      runId,
      eventType: 'interactive_research_completed',
      actor: 'agent',
      actorType: 'agent',
      payload: { question, persistedCount: persistedClaims.length, gapsCount: gaps.length, claimIds: persistedClaims.map(c => c.claimId) },
      now,
    })

    const receipt = {
      mode: 'execute',
      runId,
      taskId,
      status: 'awaiting_review',
      willAutoPublish: false,
      persistedCount: persistedClaims.length,
      gapsCount: gaps.length,
      claimIds: persistedClaims.map(claim => claim.claimId),
    }
    if (request) {
      const completed = completeResearchRequest(db, {
        workspaceId,
        sessionId: request.sessionId,
        requestKey: request.requestKey,
        attempt: request.attempt,
        receipt,
        persistedCount: persistedClaims.length,
        now,
      })
      if (!completed) throw err('REQUEST_LEASE_LOST', '研究请求已被其他执行者接管，本次结果不写入')
    }
    db.exec('COMMIT')
    emitStage('completed', `已沉淀 ${persistedClaims.length} 条待人工确认知识`)
    return { ...receipt, claims: persistedClaims }
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    emitStage('failed', String(e?.message ?? e))
    throw e
  }
}
