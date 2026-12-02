import { createArtifactStore } from './artifact-store.mjs'
import { H } from './hashes.mjs'
import { createRetrieval } from './retrieval.mjs'
import { createReuse } from './reuse.mjs'

export const knowledgeDomains = [
  '行业环境与经营逻辑', '价值链与业务能力', '流程体系', '组织与管控', '岗位与职责',
  '人才与能力', '绩效与经营指标', '风险与合规', '标杆案例与实践',
]

// ResearchSpec's registered domain codes split value chain and capability,
// and group role and competency under workforce.
const schemaDomains = [['industry_context'], ['value_chain', 'capability'], ['process'], ['organization'],
  ['workforce'], ['workforce'], ['performance'], ['risk'], ['practice']]
const registeredDomains = slots => [...new Set(slots.flatMap(slot => schemaDomains[knowledgeDomains.indexOf(slot.domain)]))]

const fields = ['question', 'query', 'sourceStrategy', 'acceptance', 'counterQuestion']
const validText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 500
const schema = {
  type: 'object', required: ['units'], additionalProperties: false,
  properties: { units: { type: 'array', items: {
    type: 'object', required: ['domain', ...fields], additionalProperties: false,
    properties: { domain: { type: 'string', enum: knowledgeDomains },
      ...Object.fromEntries(fields.map(key => [key, { type: 'string' }])) },
  } } },
}

function validPlan(plan, maxUnits = 24) {
  if (!Array.isArray(plan?.units) || plan.units.length < 1 || plan.units.length > maxUnits) return false
  const questions = new Set()
  for (const unit of plan.units) {
    if (!knowledgeDomains.includes(unit?.domain) || !fields.every(key => validText(unit[key]))) return false
    questions.add(unit.question.trim())
  }
  return questions.size === plan.units.length
}

// Planning uses the approved run's request, scope and budget. Only an empty
// question set may be filled. Existing reference runs cannot be repurposed.
export async function planFactoryRun({ db, workspaceId, workspaceDir, runId, executor, parent, signal, timeoutMs = 90000, maxUnits = 24 }) {
  const load = () => db.prepare(`SELECT s.*, r.base_release_id AS run_base FROM research_specs s JOIN runs r
    ON r.workspace_id=s.workspace_id AND r.task_id=s.task_id AND r.spec_revision=s.spec_revision
    WHERE r.workspace_id=? AND r.run_id=?`).get(workspaceId, runId)
  const spec = load()
  if (!spec || spec.run_base !== spec.base_release_id) throw new Error('缺少有效的研究任务与基线版本')
  const store = createArtifactStore({ db, workspaceId, workspaceDir, runId })
  const id = 'art:factory-plan:' + runId
  const budget = JSON.parse(spec.budget_json)
  const inputs = { topic: spec.original_request, scope: JSON.parse(spec.target_scope_json), budget,
    baseReleaseId: spec.run_base, taskId: spec.task_id, revision: spec.spec_revision,
    eligibility: JSON.parse(spec.eligibility_json), sourcePolicy: spec.source_policy_id,
    reviewPolicy: spec.review_policy_id }
  const digest = H('factory_plan_input', inputs)
  if (db.prepare('SELECT 1 FROM stage_artifacts WHERE workspace_id=? AND run_id=? AND artifact_id=?').get(workspaceId, runId, id)) {
    const plan = JSON.parse(store.getArtifact(id).payload)
    const expectedQuestions = plan.slots.map(slot => slot.question)
    const expectedDomains = registeredDomains(plan.slots)
    if (plan.inputHash !== digest || H('factory_plan', plan) !== spec.spec_hash ||
        !spec.frozen_at || spec.questions_json !== JSON.stringify(expectedQuestions) ||
        spec.knowledge_domains_json !== JSON.stringify(expectedDomains)) throw new Error('研究计划输入或冻结版本发生变化')
    return plan
  }
  if (spec.spec_hash || spec.frozen_at || JSON.parse(spec.questions_json).length ||
      !inputs.topic.trim() || !['max_agent_invocations','max_model_calls','max_units'].every(
        key => Number.isSafeInteger(budget[key]) && budget[key] > 0)) throw new Error('规划需要空白问题集、主题和明确预算')
  const unitCap = Math.min(24, maxUnits)
  const output = await executor.invoke({
    role: 'researcher', presetId: 'ik-researcher', callKey: 'factory-plan:' + runId,
    parent, signal, timeoutMs, outputSchema: schema, schemaValidate: value => validPlan(value, unitCap) && value.units.length <= unitCap,
    prompt: '为输入主题分解行业管理知识研究任务。每项给出可查证问题、首轮检索式、来源筛选策略、答足条件和反证问题。首轮检索式用3至6个简短关键词，适合搜索中文公开披露文件。' +
      '系统性研究覆盖前六个域，保留其他域缺口；具体主题选择相关域。每项只选一个登记域。' +
      JSON.stringify({ ...inputs, maxUnits: unitCap, domains: knowledgeDomains }),
  })
  const slots = output.structured.units.map((unit, i) => ({ ...unit, slotId: 'S-' + (i + 1), scope: inputs.scope, required: true }))
  const gaps = createReuse({ retrieval: createRetrieval({ db, workspaceId }) })
    .gapReport({ spec: { slots }, basisReleaseId: spec.run_base })
  const domains = [...new Set(slots.map(slot => slot.domain))]
  const plan = { inputHash: digest, ...inputs, slots, gaps, unplannedDomains: knowledgeDomains.filter(d => !domains.includes(d)) }
  db.exec('BEGIN IMMEDIATE')
  try {
    if (H('factory_spec_before', load()) !== H('factory_spec_before', spec)) throw new Error('规划期间研究规格发生变化')
    db.prepare(`UPDATE research_specs SET questions_json=?,knowledge_domains_json=?,spec_hash=?,frozen_at=?
      WHERE workspace_id=? AND task_id=? AND spec_revision=?`).run(JSON.stringify(slots.map(s => s.question)),
      JSON.stringify(registeredDomains(slots)), H('factory_plan', plan), new Date().toISOString(), workspaceId, spec.task_id, spec.spec_revision)
    store.putArtifact({ artifactId: id, artifactType: 'factory_plan', stage: 'planning',
      payload: JSON.stringify(plan), producer: { role: 'researcher' } })
    db.exec('COMMIT')
    return plan
  } catch (error) { db.exec('ROLLBACK'); throw error }
}
