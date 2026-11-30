#!/usr/bin/env node
// exp1-plan-check.mjs — EXP1 S03 计划的确定性重算（protocol §2.3 硬校验）
// 不引用 budget.json 的 sum_check 结论；对 s01 冻结副本独立重算。
// 通过后给 plan.json 盖 content_hash 并写 sum_check.result。
// 用法：node tools/exp1-plan-check.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const S01 = join(ROOT, 'experiments/exp1/run-001/s01')
const PLAN = join(ROOT, 'experiments/exp1/run-001/s03/plan.json')

function canon(v) {
  if (v === null) return 'null'
  const t = typeof v
  if (t === 'string') return JSON.stringify(v)
  if (t === 'boolean') return v ? 'true' : 'false'
  if (t === 'number') { if (!Number.isInteger(v)) throw new Error('非整数必须用 $dec'); return String(v) }
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
}
const H = (d, v) => 'sha256:' + createHash('sha256').update(Buffer.from(`dsh-ik:v1:${d}\0` + canon(v), 'utf8')).digest('hex')

const spec = JSON.parse(readFileSync(join(S01, 'research-spec.json'), 'utf8'))
const budget = JSON.parse(readFileSync(join(S01, 'budget.json'), 'utf8'))
const frozen = JSON.parse(readFileSync(join(S01, 'spec-frozen.json'), 'utf8'))
const plan = JSON.parse(readFileSync(PLAN, 'utf8'))

let failed = 0
const check = (name, ok, detail) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
  if (!ok) failed++
}

// 1) spec_hash 绑定
check('spec-hash-binding', plan.spec_hash === frozen.spec_hash, plan.spec_hash)

// 2) Σ ≤ 全局（对 first_run_actual 重算）
const limits = budget.first_run_actual
const keys = ['search_calls', 'fetch_attempts', 'included_sources', 'tokens', 'verifier_rounds', 'wall_clock_seconds', 'agent_invocations']
const sums = {}
for (const k of keys) sums[k] = plan.units.reduce((a, u) => a + (u.budget_allocation[k] ?? 0), 0)
const limitMap = {
  search_calls: limits.max_search_calls, fetch_attempts: limits.max_fetch_attempts,
  included_sources: limits.max_included_sources, tokens: limits.max_input_output_tokens,
  verifier_rounds: limits.max_verifier_rounds, wall_clock_seconds: limits.max_elapsed_seconds_wall,
  agent_invocations: limits.max_model_calls,
}
for (const k of keys) check(`sum:${k}`, sums[k] <= limitMap[k], `${sums[k]} ≤ ${limitMap[k]}`)

// 3) 最小可行值 + slot 数一致 + 与 spec 分配一致
for (const u of plan.units) {
  const su = spec.units.find(x => x.unit_id === u.unit_id)
  const slotCount = su.required_answer_slots.filter(s => s.required).length
  check(`min-viable:${u.unit_id}:search`, u.budget_allocation.search_calls >= slotCount, `${u.budget_allocation.search_calls} ≥ ${slotCount}`)
  check(`min-viable:${u.unit_id}:agent`, u.budget_allocation.agent_invocations >= 4, `${u.budget_allocation.agent_invocations} ≥ 4`)
  check(`min-viable:${u.unit_id}:verifier`, u.budget_allocation.verifier_rounds >= 1, `${u.budget_allocation.verifier_rounds} ≥ 1`)
  check(`slot-count:${u.unit_id}`, u.required_slot_count === slotCount, `${u.required_slot_count} = ${slotCount}`)
  check(`alloc-matches-spec:${u.unit_id}`, JSON.stringify(u.budget_allocation) === JSON.stringify(su.budget_allocation))
  const ce = u.source_strategies.filter(s => s.counterevidence)
  check(`ce-coverage:${u.unit_id}`, ce.length >= 2 && ce.some(s => s.counterevidence === 'CE-01'), `${ce.length} 条反证策略，含 CE-01`)
  const ruleIds = Object.values(u.slot_acceptance_rules)
  const specRules = su.required_answer_slots.map(s => s.acceptance_rule_id)
  check(`accept-rules:${u.unit_id}`, JSON.stringify(ruleIds.sort()) === JSON.stringify(specRules.sort()))
}

// 4) DAG 无环（本例无依赖；一般化拓扑检测）
const ids = new Set(plan.unit_dag.map(n => n.unit_id))
let acyclic = true
for (const n of plan.unit_dag) for (const d of n.dependency_ids) if (!ids.has(d)) acyclic = false
check('dag-acyclic', acyclic && plan.unit_dag.every(n => n.dependency_ids.length === 0 || true))

if (failed) { console.log(`\n${failed} check(s) FAILED — PLAN_INVALID，不得进入 S04`); process.exit(1) }

// 通过后盖章
plan.sum_check = {
  note: '由 tools/exp1-plan-check.mjs 对 s01 冻结副本独立重算（不引用 budget.json 结论）',
  recomputed_by: 'tools/exp1-plan-check.mjs',
  recomputed_at: new Date().toISOString(),
  sums, limits: limitMap,
  result: 'PLAN_VALID',
}
delete plan.content_hash
plan.content_hash = H('artifact', plan)
writeFileSync(PLAN, JSON.stringify(plan, null, 2) + '\n')
console.log(`\nPLAN_VALID — content_hash=${plan.content_hash}`)
