import { pathToFileURL } from 'node:url'
import { createBudgetLedger } from '../../../src/core/budget.mjs'
import { openQueryStore } from '../../../src/core/store.mjs'
import { auditAccumulation } from './audit-release.mjs'

export function auditAccumulationRun({ db, workspaceId, runId }) {
  const run = db.prepare(`SELECT r.base_release_id AS basis, r.produced_release_id AS produced,
    r.state, r.outcome, r.started_at AS startedAt, r.ended_at AS endedAt,
    r.stop_reason AS stopReason, r.budget_mode AS budgetMode, r.model_config_json AS modelConfig,
    s.spec_hash AS specHash, s.frozen_at AS frozenAt, s.trigger_type AS triggerType, s.trigger_ref AS triggerRef,
    s.source_policy_id AS sourcePolicy, s.review_policy_id AS reviewPolicy, s.budget_json AS budget,
    s.original_request AS originalRequest, s.target_scope_json AS targetScope, s.knowledge_domains_json AS domains,
    s.questions_json AS questions, b.ontology_version AS ontologyVersion,
    b.predicate_registry_version AS predicateRegistryVersion, b.policy_version AS policyVersion
    FROM runs r JOIN research_specs s USING (workspace_id, task_id, spec_revision)
    JOIN releases b ON b.workspace_id=r.workspace_id AND b.release_id=r.base_release_id
    WHERE r.workspace_id=? AND r.run_id=?`).get(workspaceId, runId)
  if (!run) throw new Error('找不到该工作区的研究运行')
  const coverage = db.prepare(`SELECT coverage_report_id AS reportId, basis_release_id AS basis,
    produced_release_id AS produced, covered_required AS covered, applicable_required AS applicable,
    not_applicable AS notApplicable, denominator_hash AS denominatorHash, unresolved_questions_json AS unresolved,
    reuse_evidence_json AS reuseEvidence
    FROM coverage_reports WHERE workspace_id=? AND run_id=?
    ORDER BY produced_at DESC, rowid DESC LIMIT 1`).get(workspaceId, runId)
  if (coverage && (coverage.basis !== run.basis || coverage.produced !== run.produced)) {
    throw new Error('覆盖报告和研究运行指向不同发布版本')
  }
  const trace = db.prepare(`SELECT seq, payload_json FROM events
    WHERE workspace_id=? AND run_id=? AND event_type='model_dispatch_receipt' ORDER BY seq`).all(workspaceId, runId)
  const modelDispatches = trace.map(row => {
    const payload = JSON.parse(row.payload_json)
    return { seq: row.seq, model: payload.model ?? null, finishKind: payload.finishKind ?? null,
      knownTokens: payload.usageKnown && Number.isInteger(payload.tokens?.totalTokens) ? payload.tokens.totalTokens : null }
  })
  const delta = auditAccumulation({ db, workspaceId, fromReleaseId: run.basis, toReleaseId: run.produced ?? run.basis })
  const releaseOwner = db.prepare(`SELECT p.run_id AS runId FROM releases l
    JOIN patches p ON p.workspace_id=l.workspace_id AND p.patch_id=l.patch_id
    WHERE l.workspace_id=? AND l.release_id=?`)
  if (delta.steppedReleases.some(id => releaseOwner.get(workspaceId, id)?.runId !== runId)) {
    throw new Error('运行的发布差量含其他运行产生的版本')
  }
  return {
    workspaceId, runId, ...run, modelConfig: JSON.parse(run.modelConfig), budget: JSON.parse(run.budget),
    targetScope: JSON.parse(run.targetScope), domains: JSON.parse(run.domains), questions: JSON.parse(run.questions),
    coverage: coverage ? { ...coverage, unresolved: JSON.parse(coverage.unresolved), reuseEvidence: JSON.parse(coverage.reuseEvidence) } : null,
    usage: createBudgetLedger({ db, workspaceId }).usage({ runId }),
    modelDispatches, knownTokenTotal: modelDispatches.reduce((total, event) => total + (event.knownTokens ?? 0), 0),
    unknownTokenDispatches: modelDispatches.filter(event => event.knownTokens === null).length, delta,
  }
}

export function auditContinuousSequence({ db, workspaceId, baseline, runIds }) {
  if (!Array.isArray(runIds) || !runIds.length || new Set(runIds).size !== runIds.length) {
    throw new Error('连续组须给出按序排列且互不重复的运行编号')
  }
  const rounds = []
  let expected = baseline
  for (const runId of runIds) {
    const round = auditAccumulationRun({ db, workspaceId, runId })
    if (round.basis !== expected || round.state !== 'completed') {
      throw new Error('连续组运行未完成或没有使用上一轮发布版本 ' + runId)
    }
    rounds.push(round)
    expected = round.produced ?? round.basis
  }
  return { workspaceId, baseline, finalRelease: expected, rounds }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [database, workspaceId, baseline, ...runIds] = process.argv.slice(2)
  if (!baseline || !runIds.length) {
    throw new Error('Usage: node audit-run.mjs <database> <workspace> <baseline release> <completed run ...>')
  }
  const store = openQueryStore(database)
  try {
    console.log(JSON.stringify(auditContinuousSequence({ db: store.db, workspaceId, baseline, runIds }), null, 2))
  } finally {
    store.close()
  }
}
