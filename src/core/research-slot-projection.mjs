// Run-scoped projection of interactive research plans, evidence and claims.
// Historical findings have no slot id, so they belong to the run's primary
// question. New findings may carry an explicit slotId in their derivation.

import { claimEvidence, permitsEvidence } from './evidence-access.mjs'
import { createReleaseView } from './release-view.mjs'

const json = (value, fallback = null) => {
  try { return JSON.parse(value ?? '') ?? fallback } catch { return fallback }
}

export function normalizeResearchQuestion(value) {
  return String(value ?? '')
    .replace(/^需人工核对原文[:：]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function classifyResearchQuestion(question, request) {
  const text = String(question ?? '').trim()
  if (text.startsWith('需人工核对原文')) return 'verify'
  if (text && text === String(request ?? '').trim()) return 'research'
  return 'gap'
}

function loadRunSlots(db, workspaceId) {
  const runs = db.prepare(`SELECT r.run_id, r.task_id, r.spec_revision, r.started_at, s.original_request
    FROM runs r LEFT JOIN research_specs s
      ON s.workspace_id=r.workspace_id AND s.task_id=r.task_id AND s.spec_revision=r.spec_revision
    WHERE r.workspace_id=? ORDER BY r.started_at, r.run_id`).all(workspaceId)
  const planRows = db.prepare(`SELECT run_id, artifact_json FROM stage_artifacts
    WHERE workspace_id=? AND artifact_kind='factory_plan' ORDER BY created_at, artifact_id`).all(workspaceId)
  const plans = new Map()
  for (const row of planRows) {
    const plan = json(row.artifact_json, {})
    if (Array.isArray(plan?.slots)) plans.set(row.run_id, plan.slots)
  }

  const slots = []
  for (const run of runs) {
    let planSlots = plans.get(run.run_id)
    if (!planSlots) {
      const spec = db.prepare(`SELECT questions_json FROM research_specs
        WHERE workspace_id=? AND task_id=? AND spec_revision=?`).get(workspaceId, run.task_id, run.spec_revision)
      const questions = json(spec?.questions_json, [])
      planSlots = Array.isArray(questions) ? questions.map((question, index) => ({
        slotId: `${run.task_id}:q${index + 1}`,
        question,
        domain: '',
      })) : []
    }
    for (const [index, slot] of planSlots.entries()) {
      const question = String(slot?.question ?? '').trim()
      if (!question) continue
      const kind = classifyResearchQuestion(question, run.original_request)
      const originalSlotId = String(slot?.slotId ?? index + 1)
      slots.push({
        key: `${kind}:${normalizeResearchQuestion(question)}`,
        slotId: `${run.run_id}:${originalSlotId}`,
        originalSlotId,
        runId: run.run_id,
        taskId: run.task_id,
        request: String(run.original_request ?? ''),
        question,
        domain: kind === 'verify' ? 'evidence' : String(slot?.domain ?? ''),
        kind,
        required: slot?.required !== false,
        latest: false,
        evidenceIds: new Set(),
        claimIds: new Set(),
      })
    }
  }

  const latestRunId = [...runs].reverse().find(run => slots.some(slot => slot.runId === run.run_id))?.run_id ?? null
  for (const slot of slots) slot.latest = slot.runId === latestRunId
  return { slots, latestRunId }
}

function attachClaimsAndEvidence(db, workspaceId, slots) {
  const evidenceRows = db.prepare(`SELECT e.evidence_id, e.research_run_id, e.status,
      sn.rights_snapshot_json, s.rights_json
    FROM evidence e
    JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
    JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
    WHERE e.workspace_id=?`).all(workspaceId)
  const claimRows = db.prepare(`SELECT claim_id, revision, created_by_run_id, expression_json, derivation_json
    FROM claim_revisions WHERE workspace_id=?`).all(workspaceId)
  const bindingRows = db.prepare(`SELECT claim_id, claim_revision, evidence_id
    FROM evidence_bindings WHERE workspace_id=?`).all(workspaceId)

  const evidenceById = new Map(evidenceRows.map(row => [row.evidence_id, row]))
  const bindingsByClaim = new Map()
  for (const row of bindingRows) {
    const key = `${row.claim_id}:${row.claim_revision}`
    if (!bindingsByClaim.has(key)) bindingsByClaim.set(key, [])
    bindingsByClaim.get(key).push(row.evidence_id)
  }
  const claimsByRun = new Map()
  for (const row of claimRows) {
    if (!claimsByRun.has(row.created_by_run_id)) claimsByRun.set(row.created_by_run_id, [])
    claimsByRun.get(row.created_by_run_id).push(row)
  }
  const slotsByRun = new Map()
  for (const slot of slots) {
    if (!slotsByRun.has(slot.runId)) slotsByRun.set(slot.runId, [])
    slotsByRun.get(slot.runId).push(slot)
  }

  for (const [runId, runSlots] of slotsByRun) {
    const primary = runSlots.find(slot => slot.kind === 'research') ?? runSlots[0]
    const byOriginalId = new Map(runSlots.map(slot => [slot.originalSlotId, slot]))
    const claimedEvidence = new Set()
    for (const claim of claimsByRun.get(runId) ?? []) {
      const derivation = json(claim.derivation_json, {})
      const expression = json(claim.expression_json, {})
      const explicitSlotId = derivation?.slot_id ?? expression?.slot_id ?? null
      const target = (explicitSlotId && byOriginalId.get(String(explicitSlotId))) || primary
      if (!target) continue
      target.claimIds.add(claim.claim_id)
      for (const evidenceId of bindingsByClaim.get(`${claim.claim_id}:${claim.revision}`) ?? []) {
        target.evidenceIds.add(evidenceId)
        claimedEvidence.add(evidenceId)
      }
    }
    for (const evidence of evidenceRows) {
      if (evidence.research_run_id !== runId || claimedEvidence.has(evidence.evidence_id)) continue
      primary?.evidenceIds.add(evidence.evidence_id)
    }
  }

  return evidenceById
}

function aggregateSlots(slots) {
  const questions = new Map()
  for (const slot of slots) {
    let item = questions.get(slot.key)
    if (!item) {
      item = {
        key: slot.key,
        question: slot.question,
        acceptance: String(slot.acceptance ?? ''),
        counterQuestion: String(slot.counterQuestion ?? ''),
        domain: slot.domain,
        kind: slot.kind,
        required: slot.required,
        latest: slot.latest,
        runIds: new Set(),
        evidenceIds: new Set(),
        claimIds: new Set(),
      }
      questions.set(slot.key, item)
    }
    item.runIds.add(slot.runId)
    item.latest ||= slot.latest
    item.required = item.required && slot.required
    if (!item.domain && slot.domain) item.domain = slot.domain
    for (const evidenceId of slot.evidenceIds) item.evidenceIds.add(evidenceId)
    for (const claimId of slot.claimIds) item.claimIds.add(claimId)
  }
  return [...questions.values()]
}

function latestGatePass(db, workspaceId, claimId, revision) {
  const rows = db.prepare(`SELECT gate_id, gate_verdict FROM gate_results
    WHERE workspace_id=? AND subject_kind='claim' AND subject_id=? AND subject_revision=?
      AND gate_id IN ('G1','G2','G3','G4')
    ORDER BY decided_at DESC, rowid DESC`).all(workspaceId, claimId, revision)
  const latest = new Map()
  for (const row of rows) if (!latest.has(row.gate_id)) latest.set(row.gate_id, row.gate_verdict)
  return ['G1', 'G2', 'G3', 'G4'].every(gate => latest.get(gate) === 'pass')
}

function computeCoverage({ db, workspaceId, releaseId, questions, evidenceById, operation = 'query' }) {
  const releaseState = releaseId ? createReleaseView({ db, workspaceId }).stateAt(releaseId) : null
  let evidenceCovered = 0, candidateCovered = 0, verifiedCovered = 0, publishedCovered = 0
  const details = []

  for (const question of questions) {
    let hasEvidence = false, hasCandidate = false, hasVerified = false, hasPublished = false
    for (const evidenceId of question.evidenceIds) {
      const evidence = evidenceById.get(evidenceId)
      if (!evidence || evidence.status !== 'admitted') continue
      if (permitsEvidence(json(evidence.rights_snapshot_json, {}), operation) &&
          permitsEvidence(json(evidence.rights_json, {}), operation)) hasEvidence = true
    }
    for (const claimId of question.claimIds) {
      const claim = db.prepare(`SELECT revision FROM claims WHERE workspace_id=? AND claim_id=?`).get(workspaceId, claimId)
      if (!claim) continue
      const evidence = claimEvidence(db, workspaceId, claimId, claim.revision, operation)
      if (evidence.hasCandidateEvidence) hasCandidate = true
      if (evidence.hasAdmittedSupport && latestGatePass(db, workspaceId, claimId, claim.revision)) hasVerified = true
      const published = releaseState?.claims?.[claimId]
      if (published?.lifecycle_status === 'published') hasPublished = true
    }
    if (hasEvidence) evidenceCovered++
    if (hasCandidate) candidateCovered++
    if (hasVerified) verifiedCovered++
    if (hasPublished) publishedCovered++
    details.push({
      slotId: question.key,
      kind: question.kind,
      evidence: hasEvidence,
      candidate: hasCandidate,
      verified: hasVerified,
      published: hasPublished,
      evidenceCount: question.evidenceIds.size,
      claimCount: question.claimIds.size,
    })
  }

  const total = questions.length
  const ratio = covered => total === 0 ? null : covered / total
  return {
    evidenceCoverage: { covered: evidenceCovered, total, ratio: ratio(evidenceCovered) },
    candidateCoverage: { covered: candidateCovered, total, ratio: ratio(candidateCovered) },
    verifiedCoverage: { covered: verifiedCovered, total, ratio: ratio(verifiedCovered) },
    publishedCoverage: { covered: publishedCovered, total, ratio: ratio(publishedCovered) },
    details,
  }
}

export function buildResearchGapView({ db, workspaceId, releaseId = null, scope = 'all', runId = null, operation = 'query' }) {
  const selectedScope = ['latest', 'run'].includes(scope) ? scope : 'all'
  const pointer = releaseId ?? db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)?.release_id ?? null
  const { slots, latestRunId } = loadRunSlots(db, workspaceId)
  const evidenceById = attachClaimsAndEvidence(db, workspaceId, slots)
  const selected = selectedScope === 'latest'
    ? slots.filter(slot => slot.latest)
    : selectedScope === 'run'
      ? slots.filter(slot => slot.runId === runId)
      : slots
  const questions = aggregateSlots(selected)
  const requiredQuestions = questions.filter(question => question.required)
  const coverages = computeCoverage({ db, workspaceId, releaseId: pointer, questions: requiredQuestions, evidenceById, operation })
  const detailByKey = new Map(coverages.details.map(row => [row.slotId, row]))
  const releaseState = pointer ? createReleaseView({ db, workspaceId }).stateAt(pointer) : null

  const rows = questions.map(question => {
    const detail = detailByKey.get(question.key)
    const status = question.kind === 'verify'
      ? 'needs_source_check'
      : detail?.published
        ? 'answered'
        : detail?.evidence || detail?.candidate
          ? 'partial'
          : 'missing'
    return {
      slotId: question.key,
      question: question.question,
      acceptance: question.acceptance,
      counterQuestion: question.counterQuestion,
      evidenceIds: [...question.evidenceIds].sort(),
      domain: question.domain,
      kind: question.kind,
      status,
      evidenceCount: question.evidenceIds.size,
      claimCount: question.claimIds.size,
      runCount: question.runIds.size,
      latest: question.latest,
      required: question.required,
    }
  })

  const summary = {
    total: rows.length,
    gap: rows.filter(row => row.kind === 'gap').length,
    verify: rows.filter(row => row.kind === 'verify').length,
    research: rows.filter(row => row.kind === 'research').length,
    missing: rows.filter(row => row.status === 'missing').length,
    partial: rows.filter(row => row.status === 'partial').length,
    answered: rows.filter(row => row.status === 'answered').length,
  }

  return {
    workspaceId,
    releaseId: pointer,
    scope: selectedScope,
    runId: selectedScope === 'run' ? runId : null,
    latestRunId,
    slots: rows,
    coverages,
    summary,
    publishedCount: Object.keys(releaseState?.claims ?? {}).length,
    admittedEvidenceCount: evidenceRowsCount(db, workspaceId),
  }
}

function evidenceRowsCount(db, workspaceId) {
  return Number(db.prepare("SELECT count(*) AS n FROM evidence WHERE workspace_id=? AND status IN ('candidate','admitted')").get(workspaceId)?.n ?? 0)
}
