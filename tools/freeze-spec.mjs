#!/usr/bin/env node
// freeze-spec.mjs — EXP1 S01 范围冻结（确定性，无模型无网络）
// 算法与 tools/verify-spec.mjs 的 hash-vectors 参考实现完全一致（contracts/hashes.md）：
//   CJ = RFC 8785 JCS profile（整数原样；非整数必须 {"$dec":"..."}；键 UTF-16 序；数组保序）
//   H(domain, value) = sha256("dsh-ik:v1:" + domain + "\0" || CJ(value))
// 用法：node tools/freeze-spec.mjs
// 输出：experiments/exp1/run-001/s01/{research-spec.json,budget.json,spec-frozen.json}
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const EXP1 = join(ROOT, 'experiments/exp1')
const S01 = join(EXP1, 'run-001/s01')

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

const spec = JSON.parse(readFileSync(join(EXP1, 'research-spec.json'), 'utf8'))
const budget = JSON.parse(readFileSync(join(EXP1, 'budget.json'), 'utf8'))
if (!Number.isInteger(spec.spec_revision) || spec.spec_revision < 1) throw new Error('spec_revision 必须 ≥ 1')

mkdirSync(S01, { recursive: true })
copyFileSync(join(EXP1, 'research-spec.json'), join(S01, 'research-spec.json'))
copyFileSync(join(EXP1, 'budget.json'), join(S01, 'budget.json'))

const specHash = H('artifact', spec)
const budgetHash = H('artifact', budget)
const now = new Date().toISOString()
const frozen = {
  artifact_id: 'artifact:exp1_001_s01_spec_frozen',
  artifact_type: 'spec_frozen',
  schema_version: '1.0.0',
  run_id: 'run:exp1_001',
  unit_id: null,
  stage: 'S01',
  attempt: 1,
  parent_artifact_ids: [],
  created_at: now,
  payload_ref: 'research-spec.json',
  spec_revision: spec.spec_revision,
  spec_hash: specHash,
  budget_hash: budgetHash,
  hash_algorithm: "H('artifact', value) = sha256('dsh-ik:v1:artifact\\0' + CJ(value))；CJ 为 RFC 8785 JCS profile（contracts/hashes.md §1/§5；非整数必须 {\"$dec\":\"...\"}）；与 tools/verify-spec.mjs hash-vectors 参考实现一致",
  content_hash_projection: 'content_hash = H("artifact", {spec_hash, budget_hash, spec_revision, run_id, stage, attempt})',
  freeze_status: 'draft_pending_H1',
  h1_check: {
    status: 'pending',
    required_confirmations: [
      'archetype 候选（archetype:osat_service_candidate）可接受，未当作已注册原型',
      '排除项完整（Foundry/Fabless、设备材料制造、财务资本市场、工艺参数）',
      'unknown 维度未被当作 any（industry/archetype/enterprise）',
      'jurisdiction=CN 与 as_of=2026-11-30 正确',
    ],
    note: 'H1 未确认前不得进入 S04；本文件为草案冻结，确认后 freeze_status 改为 frozen 并记录 reviewer_id（人工，不得模型自报）',
  },
}
frozen.content_hash = H('artifact', {
  spec_hash: frozen.spec_hash, budget_hash: frozen.budget_hash,
  spec_revision: frozen.spec_revision, run_id: frozen.run_id,
  stage: frozen.stage, attempt: frozen.attempt,
})
writeFileSync(join(S01, 'spec-frozen.json'), JSON.stringify(frozen, null, 2) + '\n')
console.log('spec_hash  =', specHash)
console.log('budget_hash=', budgetHash)
console.log('frozen     =', join(S01, 'spec-frozen.json'), '(draft_pending_H1)')
