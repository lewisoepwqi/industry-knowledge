// The single-unit reference pilot uses the existing Run and Unit state machines.
import { createArtifactStore } from './artifact-store.mjs'
import { createRunExecutor, createUnitExecutor } from './state-machine.mjs'
import { createGateRunner } from './gates.mjs'
import { createRetrieval } from './retrieval.mjs'
import { createReuse } from './reuse.mjs'
import { buildCoverageReport } from './coverage.mjs'
import { createBudgetLedger } from './budget.mjs'
import { H, scopeHash } from './hashes.mjs'

const error = (code, message) => Object.assign(new Error(message), { code })
const digestPattern = /^sha256:[0-9a-f]{64}$/

export function createReferenceWorkflow({ db, workspaceId, runId, workspaceDir, clock = () => new Date().toISOString() }) {
  const runExecutor = createRunExecutor(db, { workspaceId, clock })
  const unitExecutor = createUnitExecutor(db, { clock })
  const store = createArtifactStore({ db, workspaceId, runId, workspaceDir, clock })
  const unitId = `unit:reference-plan:${runId}`
  const artifactId = step => `art:reference-workflow:${workspaceId}:${runId}:${step}`
  const draftId = `art:research-draft:${workspaceId}:${runId}:result`
  const getRun = () => {
    const row = db.prepare('SELECT * FROM runs WHERE workspace_id=? AND run_id=?').get(workspaceId, runId)
    if (!row) throw error('RUN_NOT_FOUND', 'Reference run not found')
    return row
  }
  const state = () => getRun().state
  const transition = (id, guards) => runExecutor.apply(runId, id, guards)
  const unitState = () => db.prepare('SELECT status FROM units WHERE workspace_id=? AND run_id=? AND unit_id=?')
    .get(workspaceId, runId, unitId)?.status
  const artifact = id => db.prepare('SELECT 1 FROM stage_artifacts WHERE artifact_id=? AND workspace_id=? AND run_id=?')
    .get(id, workspaceId, runId) ? JSON.parse(store.getArtifact(id).payload) : null

  function save(step, stage, payload) {
    const id = artifactId(step)
    const previous = artifact(id)
    if (previous) {
      if (H('reference_checkpoint', previous) !== H('reference_checkpoint', payload)) {
        throw error('REFERENCE_CHECKPOINT_CHANGED', `Reference checkpoint changed: ${step}`)
      }
      return previous
    }
    store.putArtifact({
      artifactId: id, artifactType: 'reference_workflow_' + step, stage,
      payload: JSON.stringify(payload), producer: { role: 'orchestrator' },
    })
    return payload
  }

  function begin({ digest, slots, evidence }) {
    const run = getRun()
    const spec = db.prepare('SELECT budget_json, spec_hash FROM research_specs WHERE workspace_id=? AND task_id=? AND spec_revision=?')
      .get(workspaceId, run.task_id, run.spec_revision)
    const budget = JSON.parse(spec.budget_json)
    if (!digestPattern.test(digest) || !slots.length || slots.some(slot => !slot.slotId || !slot.question) ||
        new Set(slots.map(slot => slot.slotId)).size !== slots.length || !evidence.length ||
        ['max_model_calls', 'max_agent_invocations'].some(key => !Number.isSafeInteger(budget[key]) || budget[key] < 1) ||
        (budget.max_units != null && budget.max_units !== 1)) {
      throw error('REFERENCE_PLAN_INVALID', 'Reference workflow requires eligible evidence, one unit, fixed slots and counted budgets')
    }
    if (spec.spec_hash && spec.spec_hash !== digest) throw error('RESEARCH_INPUTS_CHANGED', 'Frozen reference inputs changed')
    if (state() === 'created') transition('R01', { requestAccepted: true, specDraftConstructible: true })
    if (state() === 'scoping') {
      db.prepare('UPDATE research_specs SET spec_hash=?,frozen_at=COALESCE(frozen_at,?) WHERE workspace_id=? AND task_id=? AND spec_revision=?')
        .run(digest, clock(), workspaceId, run.task_id, run.spec_revision)
      const g0 = createGateRunner({ db, workspaceId, clock }).evaluateGate({
        runId, stage: 'S01', gateId: 'G0', subjectKind: 'run', subjectId: runId,
        policyVersion: 'policy:reference-v04-disclosure', checks: [{ check_id: 'eligible_sources_in_frozen_input', status: 'pass' }],
      })
      transition('R02', { specFrozen: true, g0Pass: g0.passed })
    }
    if (state() === 'checking_existing') {
      const reuse = createReuse({ retrieval: createRetrieval({ db, workspaceId }) })
      const report = reuse.gapReport({ spec: { slots }, basisReleaseId: run.base_release_id })
      save('gaps', 'checking_existing', report)
      transition('R03', { gapReportProduced: !!report, hasOpenSlots: !report.reuseSufficient })
    }
    if (state() === 'planning') {
      const scope = {
        scope_id: `scope:reference-plan:${runId}`, schema_version: '1.0.0',
        dimensions: { industry: { status: 'unknown' }, archetype: { status: 'unknown' }, jurisdiction: { status: 'unknown' } },
        conditions: { all_of: [], any_of: [], exclusions: [] }, valid_time: { status: 'unknown' },
      }
      // There is exactly one unit and it has no dependencies or separate allowance.
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(`INSERT OR IGNORE INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at,recorded_by_run_id)
          VALUES(?,?,?,?,?,?,?,?)`).run(scope.scope_id, workspaceId, JSON.stringify(scope.dimensions),
          JSON.stringify(scope.conditions), JSON.stringify(scope.valid_time), scopeHash(scope), clock(), runId)
        db.prepare(`INSERT OR IGNORE INTO units(unit_id,run_id,workspace_id,spec_revision,question,scope_id,expected_claim_types_json,stop_policy_json)
          VALUES(?,?,?,?,?,?,'["descriptive"]',?)`).run(unitId, runId, workspaceId, run.spec_revision, slots.map(slot => slot.question).join('\n'),
          scope.scope_id, JSON.stringify({ agent_invocations: budget.max_agent_invocations, model_calls: budget.max_model_calls }))
        const insertSlot = db.prepare(`INSERT OR IGNORE INTO answer_slots(unit_id,slot_id,workspace_id,description,required,acceptance_rule_id,
          allowed_claim_types_json,scope_requirement,counterevidence_strategy)
          VALUES(?,?,?,?,1,'rule:verified-disclosure','["descriptive"]','any_inside_unit','exempt_simple_fact')`)
        for (const slot of slots) insertSlot.run(unitId, slot.slotId, workspaceId, slot.question)
        save('plan', 'planning', { digest, unitId, slots: slots.map(slot => slot.slotId), budget })
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
      if (unitState() === 'pending') unitExecutor.apply(unitId, 'U01', { dependenciesSatisfied: true })
      const g1 = createGateRunner({ db, workspaceId, clock }).evaluateGate({
        runId, stage: 'S03', gateId: 'G1', subjectKind: 'run', subjectId: runId,
        policyVersion: 'policy:reference-v04-disclosure',
        checks: [{ check_id: 'single_unit_required_slots_and_counted_budget', status: 'pass' }],
      })
      transition('R05', { dagAcyclic: true, unitsHaveSlots: true, budgetWithinGlobal: true, g1Pass: g1.passed })
    }
  }

  function startUnit() {
    if (unitState() === 'ready') unitExecutor.apply(unitId, 'U05', { budgetReserved: true })
  }

  function finishResearch() {
    if (state() !== 'researching') return
    const draft = artifact(draftId)
    if (!draft) throw error('REFERENCE_CHECKPOINT_MISSING', 'Candidate draft has not been persisted')
    if (unitState() === 'running') unitExecutor.apply(unitId, 'U06', { unitReportSubmitted: true, slotsAssessed: true })
    if (draft.value.findings.length === 0) return
    transition('R06', { allUnitsTerminated: unitState() === 'completed', hasCandidateBundle: true })
  }

  function freezeCandidate(digest, replaces = null) {
    if (!digestPattern.test(digest) || !['compiling', 'verifying'].includes(state())) {
      throw error('REFERENCE_WORKFLOW_STATE', 'Candidate freeze requires the compiling reference run')
    }
    if (replaces) {
      const original = artifact(artifactId('candidate'))
      const previous = artifact(`art:reference-verification:${runId}:${replaces}`)
      if (original?.digest !== replaces || digest === replaces || previous?.inputDigest !== replaces ||
          !previous.decisions.some(decision => decision.semantic === 'blocked' || decision.scope === 'blocked')) {
        throw error('REFERENCE_REPAIR_UNAUTHORIZED', 'Candidate repair requires a bound blocked verification')
      }
      if (state() === 'verifying' && !artifact(artifactId('candidate-repair'))) {
        const run = getRun()
        const budget = JSON.parse(db.prepare('SELECT budget_json FROM research_specs WHERE workspace_id=? AND task_id=? AND spec_revision=?')
          .get(workspaceId, run.task_id, run.spec_revision).budget_json)
        const totals = new Map(db.prepare(`SELECT subject, SUM(MAX(reserved_amount,COALESCE(settled_amount,0))) AS total
          FROM budget_ledger_v2 WHERE workspace_id=? AND run_id=? GROUP BY subject`).all(workspaceId, runId)
          .map(row => [row.subject, row.total]))
        const available = (totals.get('agent_invocation') ?? 0) < budget.max_agent_invocations &&
          (totals.get('llm_call') ?? 0) < budget.max_model_calls
        transition('R09', { hasCompileRepairableIssue: true, budgetAvailable: available })
      }
      save('candidate-repair', 'compiling', { digest, replaces })
    } else {
      save('candidate', 'compiling', { digest })
    }
    if (state() === 'compiling') transition('R07', { patchFrozen: true, g1Pass: true, g3PrecheckPass: true })
  }

  function checkCandidate(digest) {
    const frozen = artifact(artifactId('candidate-repair')) ?? artifact(artifactId('candidate'))
    if (!['verifying', 'committing', 'assessing', 'completed'].includes(state()) || frozen?.digest !== digest) {
      throw error('REFERENCE_CHECKPOINT_MISSING', 'Exact candidate must be frozen before use')
    }
  }

  function prepareCommit({ digest, patchId, approvedOpIds, publisher }) {
    checkCandidate(digest)
    const approval = { digest, patchId, approvedOpIds: [...approvedOpIds].sort() }
    if (state() === 'verifying') {
      const proof = publisher.preview({ patchId, approvedOpIds })
      if (proof.humanReviewNeeded || !proof.publishable) {
        throw error('PUBLISHABLE_REQUIRED', 'Reference scope requires bound low-risk approval at every gate')
      }
      save('commit', 'verifying', approval)
      transition('R11', { noHumanReviewNeeded: !proof.humanReviewNeeded, hasPublishableSubset: proof.publishable })
    } else if (H('reference_commit', artifact(artifactId('commit'))) !== H('reference_commit', approval)) {
      throw error('REFERENCE_CHECKPOINT_CHANGED', 'Publication differs from the frozen approval')
    }
  }

  function recordPublication({ patchId, releaseId, receiptId, slotClaims }) {
    const approval = artifact(artifactId('commit'))
    const receipt = db.prepare(`
      SELECT r.receipt_id FROM receipts r JOIN releases l ON l.release_id=r.produced_release_id
      JOIN patches p ON p.patch_id=l.patch_id
      WHERE r.workspace_id=? AND p.workspace_id=? AND p.run_id=? AND p.patch_id=?
        AND l.release_id=? AND r.receipt_id=? AND r.kind='release' AND p.status='committed'
    `).get(workspaceId, workspaceId, runId, patchId, releaseId, receiptId)
    if (!receipt || approval?.patchId !== patchId) throw error('REFERENCE_RECEIPT_REQUIRED', 'Publication receipt is missing or unrelated')
    const current = getRun()
    if (current.produced_release_id && current.produced_release_id !== releaseId) {
      throw error('REFERENCE_CHECKPOINT_CHANGED', 'Run is already bound to a different release')
    }
    if (state() === 'committing') {
      db.prepare("UPDATE runs SET produced_release_id=? WHERE workspace_id=? AND run_id=? AND state='committing'")
        .run(releaseId, workspaceId, runId)
      transition('R19', { publishTransactionCommitted: true })
    }
    if (!['assessing', 'completed'].includes(state())) throw error('REFERENCE_WORKFLOW_STATE', 'Publication is not in assessment')
    let report = db.prepare('SELECT coverage_report_id, stop_reason, outcome FROM coverage_reports WHERE run_id=? AND produced_release_id=? ORDER BY rowid LIMIT 1')
      .get(runId, releaseId)
    if (!report) {
      const candidates = new Map(slotClaims.map(candidate => [candidate.slotId, candidate]))
      const slots = db.prepare('SELECT slot_id, description FROM answer_slots WHERE unit_id=? ORDER BY slot_id').all(unitId)
        .map(row => ({
          slotId: row.slot_id, question: row.description, required: true, unitId,
          scope: candidates.get(row.slot_id)?.scope ?? null, allowedClaimTypes: ['descriptive'],
        }))
      const reuse = createReuse({
        retrieval: createRetrieval({ db, workspaceId }),
        semanticVerifier: ({ slot, candidates: refs }) => ({
          covered: refs.some(ref => ref.claimId === candidates.get(slot.slotId)?.claimId && ref.revision === 1),
        }),
      })
      const coverage = reuse.gapReport({ spec: { slots }, basisReleaseId: releaseId })
      const assessed = coverage.slots.map(row => ({ ...row, unitId, status: row.sufficient ? 'covered' : row.relevant ? 'partial' : 'missing' }))
      const full = coverage.reuseSufficient
      const outcome = full ? 'full' : 'partial'
      const stopReason = full ? 'coverage_sufficient' : 'dependency_blocked'
      const built = buildCoverageReport(db, { workspaceId, runId, specRevision: current.spec_revision,
        basisReleaseId: current.base_release_id, producedReleaseId: releaseId, slots: assessed, stopReason, outcome,
        metrics: createBudgetLedger({ db, workspaceId }).usage({ runId }), now: clock(),
        unresolvedQuestions: assessed.filter(row => !row.sufficient).map(row => row.question), reuseExisting: true })
      report = { coverage_report_id: built.coverageReportId, stop_reason: stopReason, outcome }
    }
    save('assessment', 'assessing', { releaseId, receiptId, coverageReportId: report.coverage_report_id, outcome: report.outcome })
    if (state() === 'assessing') {
      db.prepare("UPDATE runs SET outcome=?,stop_reason=?,ended_at=COALESCE(ended_at,?) WHERE workspace_id=? AND run_id=? AND state='assessing'")
        .run(report.outcome, report.stop_reason, clock(), workspaceId, runId)
      transition('R22', { coverageAndSummaryWritten: true, outcomeDecided: !!report.outcome })
    }
    return { state: state(), coverageReportId: report.coverage_report_id, outcome: report.outcome }
  }

  return { state, unitId, begin, startUnit, finishResearch, freezeCandidate, checkCandidate, prepareCommit, recordPublication }
}
