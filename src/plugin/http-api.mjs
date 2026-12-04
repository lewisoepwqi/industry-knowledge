import { existsSync } from 'node:fs'
import { openQueryStore } from '../core/store.mjs'
import { assertNoMaintenanceError } from './workspace-init.mjs'
import { createReleaseView } from '../core/release-view.mjs'
import { claimEvidence } from '../core/evidence-access.mjs'
import { buildResearchGapView } from '../core/research-slot-projection.mjs'
import { createArtifactStore } from '../core/artifact-store.mjs'
import { findFactorySnapshot } from '../core/factory-snapshot.mjs'
import { computeReleaseDiff } from '../core/release-diff.mjs'
import { verifyQuote } from '../providers/parser.mjs'
import { getDeliverable, listDeliverables } from '../core/deliverables.mjs'
import { exportDrl, listBoundaryCards, listConflicts } from '../core/methodology.mjs'
import { queryEntityGraph } from '../core/entity-graph.mjs'
import { renderDeliverableHtml } from '../core/html-renderer.mjs'
import { summarizeWorkspaceTelemetry } from '../core/telemetry.mjs'
import { checkForPluginUpdate } from '../core/update-check.mjs'

function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function safeJson(raw, fallback = null) {
  try {
    return JSON.parse(raw ?? '') ?? fallback
  } catch {
    return fallback
  }
}

function maskPath(value) {
  if (typeof value !== 'string' || value === '') return value ?? null
  const parts = value.split(/[\\/]/).filter(Boolean)
  return parts.length ? `…/${parts.at(-1)}` : value
}

export function createKnowledgeApiHandler({
  getDbPath,
  getWorkspaceId,
  getWorkspaceDir = () => null,
  getConfiguredReleaseId = () => null,
  getMode = () => 'host',
  getAutoSetupState = () => ({ status: 'idle', code: null, message: null }),
  getActiveRun = () => ({ active: false, runId: null, question: '', stage: 'idle', stages: [], updatedAt: null, error: null }),
  getRemoteStatus = () => null,
  getConfigDescribe = null,
  validateConfig = null,
  testSearchEngine = null,
}) {
  let cachedStore = null
  let cachedPath = null

  function getDb() {
    const dbPath = getDbPath?.()
    if (!dbPath) {
      throw Object.assign(new Error('插件未配置 dbPath（请在 cordis.patch.yml 中配置 dsh-ik-host.config.dbPath）'), {
        code: 'WORKSPACE_NOT_CONFIGURED',
        status: 400,
      })
    }
    if (!existsSync(dbPath)) {
      throw Object.assign(new Error(`SQLite 库不存在: ${dbPath}`), {
        code: 'NOT_FOUND',
        status: 404,
      })
    }
    assertNoMaintenanceError(dbPath)
    if (!cachedStore || cachedPath !== dbPath) {
      try { cachedStore?.close() } catch { /* ignore */ }
      cachedStore = openQueryStore(dbPath)
      cachedPath = dbPath
    }
    return cachedStore.db
  }

  function resolveActiveReleaseId(db, workspaceId, requested) {
    if (requested) return requested
    const configured = getConfiguredReleaseId?.()
    if (configured) return configured
    const row = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    return row?.release_id ?? 'release:genesis'
  }

  function readArtifactPayload(db, workspaceId, row) {
    if (!row) return null
    const workspaceDir = getWorkspaceDir?.() ?? null
    if (workspaceDir && existsSync(workspaceDir)) {
      try {
        const store = createArtifactStore({ workspaceDir, db, workspaceId })
        return safeJson(store.getArtifact(row.artifact_id)?.payload, null)
      } catch { /* fallback to artifact_json */ }
    }
    return safeJson(row.artifact_json, null)
  }

  function loadPlanSlots(db, workspaceId, runId = null) {
    const row = runId
      ? db.prepare(`SELECT artifact_id, artifact_json FROM stage_artifacts
          WHERE workspace_id=? AND run_id=? AND artifact_kind='factory_plan' ORDER BY artifact_id DESC LIMIT 1`)
          .get(workspaceId, runId)
      : db.prepare(`SELECT artifact_id, artifact_json FROM stage_artifacts
          WHERE workspace_id=? AND artifact_kind='factory_plan' ORDER BY created_at DESC, artifact_id DESC LIMIT 1`)
          .get(workspaceId)
    const plan = readArtifactPayload(db, workspaceId, row)
    return Array.isArray(plan?.slots) ? plan.slots : []
  }

  function handleActiveRun(res, url) {
    const requestKey = url.searchParams.get('requestKey')
    if (!requestKey) return sendJson(res, 200, getActiveRun())
    const sessionId = url.searchParams.get('sessionId')
    try {
      const db = getDb()
      const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
      const rows = db.prepare(`SELECT session_id, request_key, run_id, status, stage, attempt, updated_at
        FROM research_requests WHERE workspace_id=? AND request_key=? ORDER BY updated_at DESC`)
        .all(workspaceId, requestKey)
        .filter(row => !sessionId || row.session_id === sessionId)
      if (rows.length === 0) return sendJson(res, 200, { active: false, requestKey, status: 'unknown' })
      if (rows.length > 1) {
        return sendJson(res, 409, { error: 'AMBIGUOUS_REQUEST_KEY', message: '同一 requestKey 属于多个会话，请提供 sessionId' })
      }
      const row = rows[0]
      return sendJson(res, 200, {
        active: row.status === 'running',
        requestKey: row.request_key,
        runId: row.run_id,
        status: row.status,
        stage: row.stage,
        attempt: row.attempt,
        updatedAt: row.updated_at,
      })
    } catch (cause) {
      return sendJson(res, 200, { active: false, requestKey, status: 'unknown', error: cause?.code ?? 'INTERNAL_ERROR' })
    }
  }

  function autoSetupPublicState() {
    const state = getAutoSetupState()
    return { status: state?.status ?? 'idle', code: state?.code ?? null }
  }

  function statusState() {
    const setupStatus = getAutoSetupState()?.status ?? 'idle'
    if (setupStatus === 'ready') return 'ready'
    if (setupStatus === 'disabled') return 'disabled'
    if (setupStatus === 'error') return 'error'
    const dbPath = getDbPath?.()
    if (setupStatus === 'idle' && dbPath && existsSync(dbPath)) return 'ready'
    return 'initializing'
  }

  function emptyStatus(state, extra = {}) {
    const setup = getAutoSetupState()
    const remote = getRemoteStatus?.() ?? null
    return {
      configured: state === 'ready',
      state,
      exists: false,
      mode: getMode(),
      autoSetup: { status: setup?.status ?? 'idle', code: setup?.code ?? null, message: setup?.message ?? null },
      ...(remote ? { remote } : {}),
      workspaceId: getWorkspaceId?.() ?? 'workspace:default',
      dbPath: maskPath(getDbPath?.() ?? null),
      activeReleaseId: null,
      releasesCount: 0,
      claimsCount: 0,
      pendingClaimsCount: 0,
      entitiesCount: 0,
      runsCount: 0,
      snapshotsCount: 0,
      ...extra,
    }
  }

  function handleStatus(res) {
    const state = statusState()
    const dbPath = getDbPath?.() ?? null
    if (state !== 'ready' || !dbPath || !existsSync(dbPath)) {
      return sendJson(res, 200, emptyStatus(state))
    }
    try {
      const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
      const db = getDb()
      const activeReleaseId = resolveActiveReleaseId(db, workspaceId, null)
      const view = createReleaseView({ db, workspaceId }).stateAt(activeReleaseId)
      const releasesCount = db.prepare('SELECT count(*) AS n FROM releases WHERE workspace_id=?').get(workspaceId)?.n ?? 0
      const pendingClaimsCount = db.prepare(`SELECT count(*) AS n FROM claims WHERE workspace_id=? AND lifecycle_status='pending_review'`).get(workspaceId)?.n ?? 0
      const runsCount = db.prepare('SELECT count(*) AS n FROM runs WHERE workspace_id=?').get(workspaceId)?.n ?? 0
      const snapshotsCount = db.prepare('SELECT count(*) AS n FROM snapshots WHERE workspace_id=?').get(workspaceId)?.n ?? 0
      const remote = getRemoteStatus?.() ?? null
      return sendJson(res, 200, {
        configured: true,
        state: 'ready',
        exists: true,
        mode: getMode(),
        autoSetup: autoSetupPublicState(),
        ...(remote ? { remote } : {}),
        workspaceId,
        dbPath: maskPath(dbPath),
        workspaceDir: maskPath(getWorkspaceDir?.() ?? null),
        activeReleaseId,
        releasesCount,
        claimsCount: Object.keys(view.claims).length,
        pendingClaimsCount,
        entitiesCount: view.entities.filter(e => e.state === 'published').length,
        runsCount,
        snapshotsCount,
      })
    } catch (cause) {
      return sendJson(res, 200, emptyStatus('error', {
        error: { code: cause?.code ?? 'ikWorkspace/read-failed', message: String(cause?.message ?? cause) },
      }))
    }
  }

  function handleReleases(res) {
    const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
    const db = getDb()
    const activeReleaseId = resolveActiveReleaseId(db, workspaceId, null)
    const view = createReleaseView({ db, workspaceId })
    const rows = db.prepare(`SELECT release_id, parent_release_id, seq, published_at, ontology_version, predicate_registry_version
      FROM releases WHERE workspace_id=? ORDER BY seq DESC`).all(workspaceId)
    const releases = rows.map(r => {
      const state = view.stateAt(r.release_id)
      return {
        releaseId: r.release_id,
        parentReleaseId: r.parent_release_id,
        seq: r.seq,
        publishedAt: r.published_at,
        ontologyVersion: r.ontology_version,
        predicateRegistryVersion: r.predicate_registry_version,
        isActive: r.release_id === activeReleaseId,
        claimCount: Object.keys(state.claims).length,
        entityCount: state.entities.filter(e => e.state === 'published').length,
      }
    })
    return sendJson(res, 200, { workspaceId, activeReleaseId, releases })
  }

  function handleClaims(res, url) {
    const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
    const db = getDb()
    const releaseId = resolveActiveReleaseId(db, workspaceId, url.searchParams.get('releaseId'))
    const compareReleaseId = url.searchParams.get('compareReleaseId') || null
    const filterEntityId = url.searchParams.get('entityId') || null
    const filterEntity = filterEntityId
      ? db.prepare('SELECT entity_id, canonical_name FROM entities WHERE workspace_id=? AND (entity_id=? OR canonical_name=?)')
        .get(workspaceId, filterEntityId, filterEntityId)
      : null
    const filterClaimId = url.searchParams.get('claimId') || null
    const includePending = url.searchParams.get('includePending') === 'true' || url.searchParams.get('includePending') === '1'
    const q = (url.searchParams.get('q') || '').trim().toLowerCase()

    const view = createReleaseView({ db, workspaceId })
    const state = view.stateAt(releaseId)
    const compareState = compareReleaseId ? view.stateAt(compareReleaseId) : null

    const entityStmt = db.prepare('SELECT entity_id, entity_type, canonical_name FROM entities WHERE workspace_id=? AND entity_id=?')
    const entities = state.entities
      .filter(e => e.state === 'published')
      .map(e => {
        const row = entityStmt.get(workspaceId, e.id)
        return {
          entityId: e.id,
          revision: e.revision,
          entityType: row?.entity_type ?? 'Enterprise',
          canonicalName: row?.canonical_name ?? e.id,
        }
      })
    const entityNameById = new Map(entities.map(e => [e.entityId, e.canonicalName]))
    const entityByNameStmt = db.prepare('SELECT entity_id, canonical_name FROM entities WHERE workspace_id=? AND canonical_name=? LIMIT 1')
    const resolveEntityName = id => {
      if (!id) return null
      if (entityNameById.has(id)) return entityNameById.get(id)
      const row = entityStmt.get(workspaceId, id) ?? entityByNameStmt.get(workspaceId, id)
      const name = row?.canonical_name ?? id
      entityNameById.set(id, name)
      if (row?.entity_id) entityNameById.set(row.entity_id, name)
      return name
    }

    const revStmt = db.prepare(`SELECT claim_type, polarity, modality, scope_id, expression_json, derivation_json
      FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=?`)
    const claimMetaStmt = db.prepare('SELECT maturity, derivation_method, lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?')
    const scopeStmt = db.prepare('SELECT dimensions_json, valid_time_json FROM scopes WHERE workspace_id=? AND scope_id=?')

    const entries = Object.keys(state.claims).sort().map(claimId => ({
      claimId,
      revision: state.claims[claimId].revision,
      sinceRelease: state.claims[claimId].since_release,
      lifecycleStatus: state.claims[claimId].lifecycle_status,
      isPending: false,
    }))

    if (includePending || (filterClaimId && !Object.hasOwn(state.claims, filterClaimId))) {
      const pendingRows = filterClaimId
        ? db.prepare(`SELECT claim_id, revision, lifecycle_status, published_in_release_id FROM claims WHERE workspace_id=? AND claim_id=? AND lifecycle_status IN ('pending_review','published')`).all(workspaceId, filterClaimId)
        : db.prepare(`SELECT claim_id, revision, lifecycle_status, published_in_release_id FROM claims WHERE workspace_id=? AND lifecycle_status='pending_review' ORDER BY claim_id`).all(workspaceId)
      for (const row of pendingRows) {
        if (Object.hasOwn(state.claims, row.claim_id)) continue
        entries.push({
          claimId: row.claim_id,
          revision: row.revision,
          sinceRelease: row.published_in_release_id ?? null,
          lifecycleStatus: row.lifecycle_status,
          isPending: row.lifecycle_status === 'pending_review',
        })
      }
    }

    const claims = []
    for (const entry of entries) {
      const { claimId } = entry
      const rev = revStmt.get(workspaceId, claimId, entry.revision)
      const meta = claimMetaStmt.get(workspaceId, claimId)
      const expression = safeJson(rev?.expression_json, {})
      const derivation = safeJson(rev?.derivation_json, {})
      const sc = rev?.scope_id ? scopeStmt.get(workspaceId, rev.scope_id) : null
      const dims = safeJson(sc?.dimensions_json, {})?.dimensions ?? safeJson(sc?.dimensions_json, {})
      const validTime = safeJson(sc?.valid_time_json, {})
      const enterpriseId = dims?.enterprise?.values?.[0] ?? null
      const enterpriseName = enterpriseId ? resolveEntityName(enterpriseId) : (expression?.slots?.issuer ?? null)
      const reportedTime = validTime?.status === 'specified' ? (validTime.valid_from ?? null) : null
      const statement = expression?.statements?.[0] ?? expression?.text ?? JSON.stringify(expression)

      const bindings = claimEvidence(db, workspaceId, claimId, entry.revision, 'query', entry.sinceRelease).rows
      const evidences = bindings.map(b => ({
        evidenceId: b.evidence_id,
        snapshotId: b.snapshot_id,
        uri: b.uri,
        relationship: b.relationship,
        locatorKind: b.locator_kind,
        locator: safeJson(b.locator_json, {}),
        quote: b.original_text,
        quoteHash: b.quote_hash,
        retrievedAt: b.retrieved_at,
      }))

      const prevEntry = compareState?.claims?.[claimId] ?? null
      const diffStatus = entry.isPending
        ? 'pending'
        : compareState
          ? (['disputed', 'conflicted'].includes(entry.lifecycleStatus)
              ? 'disputed'
              : !prevEntry
                ? 'added'
                : prevEntry.revision !== entry.revision
                  ? 'revised'
                  : 'unchanged')
          : 'unchanged'

      if (filterEntityId && enterpriseId !== filterEntityId && enterpriseId !== filterEntity?.canonical_name) continue
      if (q) {
        const hay = `${statement} ${enterpriseName ?? ''} ${claimId} ${evidences.map(e => e.quote).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) continue
      }

      claims.push({
        claimId,
        revision: entry.revision,
        sinceRelease: entry.sinceRelease,
        lifecycleStatus: entry.lifecycleStatus,
        maturity: meta?.maturity ?? 'K0',
        derivationMethod: derivation?.method ?? meta?.derivation_method ?? 'direct_extraction',
        claimType: rev?.claim_type ?? 'descriptive',
        polarity: rev?.polarity ?? 'positive',
        modality: rev?.modality ?? 'actual',
        enterpriseId,
        enterpriseName,
        reportedTime,
        scope: { dimensions: dims, validTime },
        statement,
        expression,
        diffStatus,
        evidences,
      })
    }

    return sendJson(res, 200, {
      workspaceId,
      releaseId,
      compareReleaseId,
      entities,
      claims: filterClaimId ? claims.filter(claim => claim.claimId === filterClaimId) : claims,
    })
  }

  function handleRuns(res) {
    const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
    const db = getDb()
    const runRows = db.prepare(`SELECT r.run_id, r.task_id, r.spec_revision, r.base_release_id, r.produced_release_id,
      r.state, r.started_at, r.ended_at, s.original_request, s.questions_json, s.knowledge_domains_json, s.budget_json
      FROM runs r
      LEFT JOIN research_specs s ON s.workspace_id=r.workspace_id AND s.task_id=r.task_id AND s.spec_revision=r.spec_revision
      WHERE r.workspace_id=? ORDER BY r.started_at DESC, r.run_id DESC`).all(workspaceId)

    const artStmt = db.prepare(`SELECT artifact_id, artifact_kind, stage, artifact_json, created_at
      FROM stage_artifacts WHERE workspace_id=? AND run_id=? ORDER BY created_at ASC, artifact_id ASC`)
    const receiptStmt = db.prepare(`SELECT payload_json FROM events
      WHERE workspace_id=? AND run_id=? AND event_type='model_dispatch_receipt' ORDER BY seq ASC`)

    const runs = runRows.map(r => {
      const arts = artStmt.all(workspaceId, r.run_id)
      const slots = loadPlanSlots(db, workspaceId, r.run_id)
      const discoveryRounds = []
      let latestCompile = null
      let latestVerify = null

      for (const a of arts) {
        const payload = readArtifactPayload(db, workspaceId, a)
        if (!payload) continue
        if (a.artifact_kind === 'factory_discovery_round') {
          discoveryRounds.push({
            artifactId: a.artifact_id,
            slotId: payload.slotId ?? null,
            query: payload.query ?? null,
            hits: payload.hits ?? null,
            selected: payload.selected ?? null,
            evidenceId: payload.evidenceId ?? null,
            snapshotId: payload.snapshotId ?? null,
            disposition: payload.assessment?.disposition ?? null,
            rejection: payload.rejection ?? null,
            issuer: payload.issuer?.name ?? null,
          })
        } else if (a.artifact_kind === 'factory_compile') {
          latestCompile = payload
        } else if (a.artifact_kind === 'factory_verify') {
          latestVerify = payload
        }
      }

      const receipts = receiptStmt.all(workspaceId, r.run_id).map(row => safeJson(row.payload_json, {}))
      let totalTokens = 0
      let inputTokens = 0
      let outputTokens = 0
      for (const rc of receipts) {
        totalTokens += rc?.tokens?.totalTokens ?? 0
        inputTokens += rc?.tokens?.inputTokens ?? 0
        outputTokens += rc?.tokens?.outputTokens ?? 0
      }

      const candidates = latestCompile?.candidates ?? []
      let decisions = latestVerify?.decisions ?? []
      let verifySummary = { supported: 0, contradicted: 0, insufficient: 0 }
      for (const d of decisions) {
        if (verifySummary[d.outcome] !== undefined) verifySummary[d.outcome]++
      }

      let slotsCount = slots.length
      let candidatesCount = candidates.length
      if (arts.length === 0 && r.run_id.startsWith('run:ir.')) {
        slotsCount = safeJson(r.questions_json, []).length || 1
        const evRows = db.prepare(`
          SELECT e.evidence_id, e.snapshot_id, e.locator_json, sn.uri
            FROM evidence e
            JOIN snapshots sn ON sn.workspace_id=e.workspace_id AND sn.snapshot_id=e.snapshot_id
           WHERE e.workspace_id=? AND e.research_run_id=?
           ORDER BY e.created_at ASC, e.evidence_id ASC
        `).all(workspaceId, r.run_id)
        for (const ev of evRows) {
          const loc = safeJson(ev.locator_json, {})
          discoveryRounds.push({
            artifactId: ev.evidence_id,
            slotId: 'ir-q-1',
            query: r.original_request,
            hits: null,
            selected: { url: snUri(ev.uri), title: loc?.title ?? '' },
            evidenceId: ev.evidence_id,
            snapshotId: ev.snapshot_id,
            disposition: loc?.quoteVerified ? 'admitted' : 'unverified_quote',
            rejection: null,
            issuer: null,
          })
        }
        const revRows = db.prepare(`
          SELECT claim_id FROM claim_revisions
           WHERE workspace_id=? AND created_by_run_id=?
           ORDER BY claim_id ASC
        `).all(workspaceId, r.run_id)
        candidatesCount = revRows.length
        decisions = revRows.map(row => ({
          id: row.claim_id,
          outcome: 'insufficient',
          scopeReviewRequired: true,
          reason: '历史对话研究沉淀（未抓取原网页快照，请点击原文链接核对）',
        }))
        verifySummary = { supported: 0, contradicted: 0, insufficient: revRows.length }
      }

      return {
        runId: r.run_id,
        taskId: r.task_id,
        state: r.state,
        baseReleaseId: r.base_release_id,
        producedReleaseId: r.produced_release_id,
        startedAt: r.started_at,
        completedAt: r.ended_at,
        request: r.original_request,
        domains: safeJson(r.knowledge_domains_json, []),
        questions: safeJson(r.questions_json, []),
        budget: safeJson(r.budget_json, {}),
        slotsCount,
        slots,
        discoveryRounds,
        compileSummary: {
          candidatesCount,
          narrativeCount: candidates.filter(c => c.expression?.template_id === 'reported_operational_disclosure' && !c.id?.startsWith('table:')).length,
          tableCount: candidates.filter(c => c.id?.startsWith('table:')).length,
          deferredCount: latestCompile?.deferred?.length ?? 0,
        },
        verifySummary,
        decisions: decisions.slice(0, 60),
        usage: {
          modelCalls: receipts.length,
          totalTokens,
          inputTokens,
          outputTokens,
        },
      }
    })

    return sendJson(res, 200, { workspaceId, runs })
  }

  function snUri(uri) {
    return typeof uri === 'string' ? uri : ''
  }

  function handleGaps(res, url) {
    const workspaceId = getWorkspaceId()
    const db = getDb()
    const releaseId = resolveActiveReleaseId(db, workspaceId, url.searchParams.get('releaseId'))
    const requestedScope = url.searchParams.get('scope')
    const scope = ['latest', 'run'].includes(requestedScope) ? requestedScope : 'all'
    return sendJson(res, 200, buildResearchGapView({
      db, workspaceId, releaseId, scope, runId: url.searchParams.get('runId'),
    }))
  }

  function loadEvidenceSnapshot(evidenceId) {
    const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
    const workspaceDir = getWorkspaceDir?.() ?? null
    const db = getDb()
    const row = db.prepare(`SELECT e.evidence_id, e.snapshot_id, e.locator_kind, e.locator_json, e.original_text, e.quote_hash,
      sn.uri, sn.retrieved_at, sn.storage_ref
      FROM evidence e JOIN snapshots sn ON sn.workspace_id=e.workspace_id AND sn.snapshot_id=e.snapshot_id
      WHERE e.workspace_id=? AND e.evidence_id=?`).get(workspaceId, evidenceId)
    if (!row) {
      throw Object.assign(new Error(`证据 ${evidenceId} 不存在`), { code: 'NOT_FOUND', status: 404 })
    }
    const locator = safeJson(row.locator_json, {})
    let snap = null
    if (workspaceDir && existsSync(workspaceDir)) {
      try {
        const artifactStore = createArtifactStore({ workspaceDir, db, workspaceId })
        snap = findFactorySnapshot({ workspaceDir, db, workspaceId, artifactStore, snapshotId: row.snapshot_id, url: row.uri, includeRaw: true })
      } catch {
        snap = null
      }
    }
    return { row, locator, snap }
  }

  function handleEvidencePage(res, evidenceId) {
    const { row, locator, snap } = loadEvidenceSnapshot(evidenceId)
    let pageText = null
    let verified = false
    if (snap?.parsed) {
      if (locator?.kind === 'pdf' && locator?.page) {
        pageText = snap.parsed.pages?.find(p => p.page === locator.page)?.text ?? null
      } else {
        pageText = snap.parsed.fullText ?? null
      }
      verified = verifyQuote(snap.parsed, locator, row.original_text).matched
    } else {
      const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
      const db = getDb()
      const irRow = db.prepare(`
        SELECT artifact_json FROM stage_artifacts
         WHERE workspace_id=? AND artifact_kind='ir_snapshot_text'
           AND json_extract(artifact_json, '$.snapshotId')=?
         ORDER BY created_at DESC LIMIT 1
      `).get(workspaceId, row.snapshot_id)
      const irPayload = safeJson(irRow?.artifact_json, null)
      if (irPayload?.pageText) {
        pageText = irPayload.pageText
        verified = verifyQuote({ fullText: pageText }, { kind: 'text' }, row.original_text).matched
      }
    }
    return sendJson(res, 200, {
      evidenceId: row.evidence_id,
      snapshotId: row.snapshot_id,
      uri: row.uri,
      sourceTitle: locator?.title || '',
      fetchStatus: locator?.fetchStatus || null,
      retrievedAt: row.retrieved_at,
      locatorKind: row.locator_kind,
      locator,
      quote: row.original_text,
      quoteHash: row.quote_hash,
      verified,
      pageText,
      hasPdfBlob: Boolean(snap?.raw && locator?.kind === 'pdf'),
    })
  }

  function handleEvidencePdf(res, evidenceId) {
    const { snap, locator } = loadEvidenceSnapshot(evidenceId)
    if (!snap?.raw || locator?.kind !== 'pdf') {
      return sendJson(res, 404, { error: 'PDF_BLOB_UNAVAILABLE', message: '本地原件 PDF blob 不可用或未配置 workspaceDir' })
    }
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-disposition': 'inline',
      'cache-control': 'no-store',
    })
    res.end(snap.raw)
  }

  async function handleReviewDecide(_req, res) {
    // HTTP review writes are disabled by default: a local HTTP request cannot
    // prove that the decision came from a human owner rather than an agent.
    // Use the interactive local operator command documented in docs/INSTALL.md.
    return sendJson(res, 403, {
      error: 'HUMAN_CHANNEL_REQUIRED',
      message: '审核写入已关闭：请使用页面签字按钮完成人工审核。',
    })
  }

  async function readJsonBody(req, maxBytes = 256 * 1024) {
    if (req.body && typeof req.body === 'object') return req.body
    const chunks = []
    let total = 0
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      total += buf.length
      if (total > maxBytes) {
        throw Object.assign(new Error('请求体过大'), { code: 'PAYLOAD_TOO_LARGE', status: 413 })
      }
      chunks.push(buf)
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim()
    if (!raw) return {}
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      throw Object.assign(new Error('请求体不是合法 JSON'), { code: 'INVALID_JSON', status: 400 })
    }
  }

  async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      const pathname = url.pathname
      if (req.method === 'POST' && pathname === '/api/ik/reviews/decide') {
        return await handleReviewDecide(req, res)
      }
      if (req.method === 'POST' && pathname === '/api/ik/config/validate') {
        if (typeof validateConfig !== 'function') {
          return sendJson(res, 501, { error: 'NOT_IMPLEMENTED', message: '配置校验接口未启用' })
        }
        const body = await readJsonBody(req)
        const candidate = body?.config && typeof body.config === 'object' ? body.config : body
        return sendJson(res, 200, validateConfig(candidate))
      }
      if (req.method === 'POST' && pathname === '/api/ik/config/test-search-engine') {
        if (typeof testSearchEngine !== 'function') {
          return sendJson(res, 501, { error: 'NOT_IMPLEMENTED', message: '搜索引擎探测接口未启用' })
        }
        const body = await readJsonBody(req)
        return sendJson(res, 200, await testSearchEngine(body))
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: '只读 API 仅支持 GET/HEAD' })
      }
      if (pathname === '/api/ik/status') return handleStatus(res)
      if (pathname === '/api/ik/config/describe') {
        if (typeof getConfigDescribe !== 'function') {
          return sendJson(res, 501, { error: 'NOT_IMPLEMENTED', message: '配置描述接口未启用' })
        }
        return sendJson(res, 200, getConfigDescribe())
      }
      if (pathname === '/api/ik/releases') return handleReleases(res)
      if (pathname === '/api/ik/claims') return handleClaims(res, url)
      if (pathname === '/api/ik/diff') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const db = getDb()
        return sendJson(res, 200, computeReleaseDiff({
          db,
          workspaceId,
          releaseId: url.searchParams.get('releaseId') || null,
          compareReleaseId: url.searchParams.get('compareReleaseId') || null,
        }))
      }
      if (pathname === '/api/ik/deliverables') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        return sendJson(res, 200, { workspaceId, deliverables: listDeliverables({ db: getDb(), workspaceId }) })
      }
      if (pathname === '/api/ik/boundaries') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const status = url.searchParams.get('status') || null
        return sendJson(res, 200, { workspaceId, boundaries: listBoundaryCards({ db: getDb(), workspaceId, status }) })
      }
      if (pathname === '/api/ik/conflicts') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const status = url.searchParams.get('status') || null
        return sendJson(res, 200, { workspaceId, conflicts: listConflicts({ db: getDb(), workspaceId, status }) })
      }
      if (pathname === '/api/ik/drl') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const format = url.searchParams.get('format') === 'markdown' ? 'markdown' : 'json'
        return sendJson(res, 200, exportDrl({ db: getDb(), workspaceId, format }))
      }
      if (pathname === '/api/ik/graph') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const startEntityId = url.searchParams.get('startEntityId') || null
        const maxHops = Number(url.searchParams.get('maxHops') || 2)
        const includePending = url.searchParams.get('includePending') !== 'false'
        return sendJson(res, 200, queryEntityGraph({ db: getDb(), workspaceId, startEntityId, maxHops, includePending }))
      }
      if (pathname === '/api/ik/telemetry') {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        return sendJson(res, 200, summarizeWorkspaceTelemetry({ db: getDb(), workspaceId }))
      }
      if (pathname === '/api/ik/update-check') {
        const result = await checkForPluginUpdate()
        return sendJson(res, 200, result)
      }
      const deliverableHtmlMatch = /^\/api\/ik\/deliverables\/([^/]+)\/html$/.exec(pathname)
      if (deliverableHtmlMatch) {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const version = url.searchParams.get('version')
        const item = getDeliverable({
          db: getDb(), workspaceId, deliverableId: decodeURIComponent(deliverableHtmlMatch[1]),
          version: version ? Number(version) : null,
        })
        const html = renderDeliverableHtml({
          title: item.title,
          meta: `v${item.version} ｜ ${item.createdAt}`,
          markdown: item.markdown,
          audience: item.audience,
          staleRefs: item.staleRefs,
          preflight: item.preflight,
        })
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(html)
        return
      }
      const deliverableMatch = /^\/api\/ik\/deliverables\/([^/]+)$/.exec(pathname)
      if (deliverableMatch) {
        const workspaceId = getWorkspaceId?.() ?? 'workspace:default'
        const version = url.searchParams.get('version')
        return sendJson(res, 200, getDeliverable({
          db: getDb(), workspaceId, deliverableId: decodeURIComponent(deliverableMatch[1]),
          version: version ? Number(version) : null,
        }))
      }
      if (pathname === '/api/ik/runs/active') return handleActiveRun(res, url)
      if (pathname === '/api/ik/runs') return handleRuns(res)
      if (pathname === '/api/ik/gaps') return handleGaps(res, url)

      const evPageMatch = /^\/api\/ik\/evidence\/([^/]+)\/page$/.exec(pathname)
      if (evPageMatch) return handleEvidencePage(res, decodeURIComponent(evPageMatch[1]))

      const evPdfMatch = /^\/api\/ik\/evidence\/([^/]+)\/pdf$/.exec(pathname)
      if (evPdfMatch) return handleEvidencePdf(res, decodeURIComponent(evPdfMatch[1]))

      return sendJson(res, 404, { error: 'NOT_FOUND', message: `未知接口: ${pathname}` })
    } catch (error) {
      const status = error.status ?? (['RELEASE_NOT_FOUND', 'NOT_FOUND'].includes(error.code) ? 404 : 500)
      return sendJson(res, status, { error: error.code ?? 'INTERNAL_ERROR', message: error.message })
    }
  }

  function dispose() {
    try { cachedStore?.close() } catch { /* ignore */ }
    cachedStore = null
    cachedPath = null
  }

  return { handler, dispose }
}
