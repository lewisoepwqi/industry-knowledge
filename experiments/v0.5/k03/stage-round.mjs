import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { bootstrapGenesis, openStore } from '../../../src/core/store.mjs'

function taskDetails(input) {
  const { workspaceId, taskId, runId, mode, basisReleaseId, previousRunId = null, request, questions,
    budget, modelConfig = {}, sourcePolicy = 'policy:public', reviewPolicy = 'policy:default',
    targetScope = {}, domains = [], versions = null } = input
  const validVersions = versions && ['ontologyVersion', 'predicateRegistryVersion', 'policyVersion'].every(key =>
    typeof versions[key] === 'string' && versions[key].trim())
  if (![workspaceId, taskId, runId, basisReleaseId, request, sourcePolicy, reviewPolicy].every(value =>
    typeof value === 'string' && value.trim()) ||
    !['continuous', 'isolated'].includes(mode) || !Array.isArray(questions) || !questions.length ||
    !questions.every(question => typeof question === 'string' && question.trim()) ||
    !['max_units', 'max_model_calls', 'max_agent_invocations'].every(key => Number.isSafeInteger(budget?.[key]) && budget[key] > 0) ||
    !modelConfig || typeof modelConfig !== 'object' || Array.isArray(modelConfig) ||
    !targetScope || typeof targetScope !== 'object' || Array.isArray(targetScope) ||
    !Array.isArray(domains) || !domains.every(domain => typeof domain === 'string' && domain.trim()) ||
    (versions !== null && !validVersions)) {
    throw new Error('K03 须明确冻结任务、基线、问题和计数预算')
  }
  if (mode === 'isolated' && (basisReleaseId !== 'release:genesis' || previousRunId)) {
    throw new Error('空库组只能从独立 genesis 开始')
  }
  if (mode === 'isolated' && !validVersions) throw new Error('空库组须明确冻结本体、谓词和政策版本')
  const hash = createHash('sha256').update(JSON.stringify([
    workspaceId, taskId, runId, mode, basisReleaseId, previousRunId, request, questions, budget, modelConfig,
    sourcePolicy, reviewPolicy, targetScope, domains, ...(versions ? [versions] : []),
  ])).digest('hex')
  const stagingContext = { k03StagingSha256: hash, previousRunId, mode }
  return { workspaceId, taskId, runId, mode, basisReleaseId, previousRunId, request, stagingContext, modelConfig, versions,
    questionsJson: JSON.stringify(questions), scopeJson: JSON.stringify(targetScope), domainsJson: JSON.stringify(domains),
    sourcePolicy, reviewPolicy, budgetJson: JSON.stringify(budget) }
}

export function stageK03Round(db, input, now = new Date().toISOString()) {
  const d = taskDetails(input)
  const { workspaceId, taskId, runId, mode, basisReleaseId, previousRunId, modelConfig } = d
  const replay = () => {
    const prior = db.prepare(`SELECT r.task_id AS taskId, r.base_release_id AS basis, t.decision_context_json AS context
      FROM runs r JOIN tasks t ON t.workspace_id=r.workspace_id AND t.task_id=r.task_id
      WHERE r.workspace_id=? AND r.run_id=?`).get(workspaceId, runId)
    if (!prior) return null
    if (prior.taskId !== taskId || prior.basis !== basisReleaseId ||
        JSON.parse(prior.context).k03StagingSha256 !== d.stagingContext.k03StagingSha256) {
      throw new Error('已登记的运行编号与新的任务输入、预算或基线冲突')
    }
    return result(true)
  }
  const result = replayed => ({ workspaceId, taskId, runId, mode, basisReleaseId, previousRunId, replayed,
    stagingSha256: d.stagingContext.k03StagingSha256 })
  const context = JSON.stringify(d.stagingContext)
  if (mode === 'isolated') {
    const existing = replay()
    if (existing) return existing
    if (db.prepare('SELECT 1 FROM workspaces LIMIT 1').get()) throw new Error('空库组须使用尚无工作区的独立 SQLite')
    const { ontologyVersion, predicateRegistryVersion, policyVersion } = d.versions
    bootstrapGenesis(db, { workspaceId, taskId, runId, now, modelConfig, ontologyVersion, predicateRegistryVersion, policyVersion, spec: {
      original_request: d.request, decision_context_json: context, questions_json: d.questionsJson,
      target_scope_json: d.scopeJson, knowledge_domains_json: d.domainsJson, budget_json: d.budgetJson,
      source_policy_id: d.sourcePolicy, review_policy_id: d.reviewPolicy,
    } })
    return result(false)
  }

  db.exec('BEGIN IMMEDIATE')
  try {
    const existing = replay()
    if (existing) {
      db.exec('COMMIT')
      return existing
    }
    if (previousRunId) {
      const prior = db.prepare('SELECT state, produced_release_id AS produced, base_release_id AS basis FROM runs WHERE workspace_id=? AND run_id=?')
        .get(workspaceId, previousRunId)
      if (!prior || prior.state !== 'completed' || (prior.produced ?? prior.basis) !== basisReleaseId) {
        throw new Error('后一轮基线须来自上一轮已完成的运行')
      }
    }
    const current = db.prepare(`SELECT c.release_id AS id, r.ontology_version AS ontologyVersion,
      r.predicate_registry_version AS predicateRegistryVersion, r.policy_version AS policyVersion
      FROM current_release c JOIN releases r USING (workspace_id, release_id) WHERE c.workspace_id=?`).get(workspaceId)
    if (current?.id !== basisReleaseId) throw new Error('当前发布已变更或不属于该工作区')
    if (d.versions && ['ontologyVersion', 'predicateRegistryVersion', 'policyVersion'].some(key => current[key] !== d.versions[key])) {
      throw new Error('冻结的本体、谓词或政策版本与现有基线不同')
    }
    db.prepare(`INSERT INTO tasks(task_id,workspace_id,original_request,decision_context_json,trigger_type,base_release_id,created_at,updated_at)
      VALUES(?,?,?,?, 'demand',?,?,?)`).run(taskId, workspaceId, d.request, context, basisReleaseId, now, now)
    db.prepare(`INSERT INTO research_specs(task_id,spec_revision,workspace_id,trigger_type,original_request,decision_context_json,
     target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,
     output_requirements_json,base_release_id,created_at) VALUES(?,1,?,'demand',?,?,?,?,?,'{}',?,?,?,'[]',?,?)`)
      .run(taskId, workspaceId, d.request, context, d.scopeJson, d.domainsJson, d.questionsJson, d.sourcePolicy, d.budgetJson,
        d.reviewPolicy, basisReleaseId, now)
    db.prepare('INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,model_config_json,started_at) VALUES(?,?,?,1,?,?,?)')
      .run(runId, workspaceId, taskId, basisReleaseId, JSON.stringify(modelConfig), now)
    db.exec('COMMIT')
    return result(false)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [database, inputPath] = process.argv.slice(2)
  if (!inputPath) throw new Error('Usage: node stage-round.mjs <SQLite> <round-input.json>')
  const store = openStore(database)
  try {
    console.log(JSON.stringify(stageK03Round(store.db, JSON.parse(readFileSync(inputPath, 'utf8'))), null, 2))
  } finally {
    store.close()
  }
}
