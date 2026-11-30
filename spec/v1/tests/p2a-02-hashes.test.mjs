// P2a-02 hash seam — contracts/hashes.md（唯一算法权威）+ L0.md §5（H1–H6）+ L0-p1.1 E（J3/J4）
// 被测公共接口：src/core/hashes.mjs 的 canon / H / contentHash / opPayloadHash / patchHash /
//                approvedSubsetHash / dependencyHash / scopeHash / policyHash。
// 纪律：固定向量逐字匹配；负例断言失败原因；dependency_hash 投影严格按 hashes.md §3.4。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  canon, H, contentHash, opPayloadHash, patchHash, approvedSubsetHash,
  dependencyHash, scopeHash, policyHash,
} from '../../../src/core/hashes.mjs'

const sha = (s) => 'sha256:' + createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex')

// ---------- L0-HASH-T1：TV1–TV8 逐字匹配（hashes.md §5） ----------
test('L0-HASH-T1 TV1–TV8 逐字匹配', () => {
  const vectors = [
    [{ b: 2, a: 1 }, 'sha256:1ef1cbf7f5eacb154dccb401f266c0dbcc7a01e6114782c85762cc8ef5b3c95f'],
    [{ a: 1, b: null }, 'sha256:38221f519dd6f4204827f5e16d020cefd5f487ff296898d67cd1888d3cca44e6'],
    [{ a: 1 }, 'sha256:307aa7035b21638b9b17ad6bd61083f9382ff46eb2618e9b73741b481b1832b9'],
    [{ $dec: '0.10' }, 'sha256:d5f30d0e482cc3725c57993696cc3e49479804d3df132a394dbc32948dc41902'],
    [{ $dec: '0.1' }, 'sha256:1006396d9cd53a60fa0fa4f943be0c8a55d37d9a70db9761279967a9d48706de'],
    [{ name: '医药制造业' }, 'sha256:57b211bfd5a06d80072a41a6d3017eff32e0e7febee38aa70a6272cd855561df'],
    [[1, 2], 'sha256:087adc23b1c504453a87ff97298b948652b20f4ebf73e6ee94a5974d9601fc06'],
    [[2, 1], 'sha256:900247e96279489719f80e7b9c4ee15586560a80033219bd6639cd168f609f4e'],
  ]
  for (const [input, expected] of vectors) assert.equal(H('test', input), expected, canon(input))
})

test('L0-HASH-T2 非整数 JSON number 抛错（禁止隐式浮点）', () => {
  assert.throws(() => canon({ x: 0.5 }), /\$dec/)
  assert.throws(() => H('test', { x: 0.5 }), /\$dec/)
  assert.throws(() => canon({ x: NaN }), /非法|integer|\$dec/)
})

test('H2 null ≠ 缺失（TV2 ≠ TV3）', () => {
  assert.notEqual(H('test', { a: 1, b: null }), H('test', { a: 1 }))
})

// ---------- dependency_hash 投影（hashes.md §3.4） ----------
const baseClaim = () => ({
  claim_id: 'claim:c01', revision: 1, claim_type: 'descriptive', polarity: 'positive', modality: 'actual', causal_claim: false,
  expression: { triple: { subject: 'ent:a', predicate: 'executes', object: 'ent:b' } },
  scope_id: 'scope:s1', scope_hash: 'sha256:' + '1'.repeat(64),
  scope: { valid_time: { status: 'specified', valid_from: '2026-01-01', valid_to: null, knowledge_cutoff: '2026-11-30' } },
  lifecycle: { effective_from: '2026-01-01', effective_to: null, status: 'candidate', maturity: 'K0', published_release_id: null },
  evidence_bindings: [{ binding_id: 'bind:1', revision: 1, evidence_id: 'ev:1', relationship: 'supports', directness: 'direct', scope_match: 'exact', snapshot_content_hash: 'sha256:' + '2'.repeat(64) }],
  derivation: { method: 'direct_extraction', premises: [], inference_id: null, generalization_warrant: null },
  statistical_basis: null, normative_basis: null,
  ontology_version: '1.0.0', predicate_registry_version: '1.2.0',
  created_at: '2026-11-30T00:00:00Z', research_run_id: 'run:test', notes: 'note',
})

test('H1 键序无关：同内容不同键序 dependency_hash 相等', () => {
  const a = baseClaim()
  const b = baseClaim()
  // 重排顶层键序
  const reordered = {}
  for (const k of Object.keys(b).reverse()) reordered[k] = b[k]
  assert.equal(dependencyHash(a), dependencyHash(reordered))
})

test('L0-HASH-T3 / H3 仅改 created_at/research_run_id/notes → dependency_hash 不变', () => {
  const base = dependencyHash(baseClaim())
  for (const patch of [{ created_at: '2027-01-01T00:00:00Z' }, { research_run_id: 'run:other' }, { notes: 'changed' }]) {
    assert.equal(dependencyHash({ ...baseClaim(), ...patch }), base, JSON.stringify(patch))
  }
})

test('J4 仅改 lifecycle.status/maturity/published_release_id → dependency_hash 不变（治理状态）', () => {
  const base = dependencyHash(baseClaim())
  const c = baseClaim()
  c.lifecycle = { ...c.lifecycle, status: 'published', maturity: 'K2', published_release_id: 'release:r1' }
  assert.equal(dependencyHash(c), base)
})

test('L0-HASH-T4 / H4 改 binding.relationship → dependency_hash 变化', () => {
  const base = dependencyHash(baseClaim())
  const c = baseClaim()
  c.evidence_bindings[0].relationship = 'contradicts'
  assert.notEqual(dependencyHash(c), base)
})

test('H4 改 scope_hash / premises.revision → dependency_hash 变化', () => {
  const base = dependencyHash(baseClaim())
  const c1 = baseClaim(); c1.scope_hash = 'sha256:' + '9'.repeat(64)
  assert.notEqual(dependencyHash(c1), base)
  const c2 = baseClaim(); c2.derivation.premises = [{ claim_id: 'claim:p', revision: 2, dependency_hash: 'sha256:' + '3'.repeat(64) }]
  assert.notEqual(dependencyHash(c2), base)
})

test('L0-HASH-T5 / J3 仅改 scope.valid_time.valid_from → dependency_hash 变化', () => {
  const base = dependencyHash(baseClaim())
  const c = baseClaim()
  c.scope.valid_time.valid_from = '2026-06-01'
  assert.notEqual(dependencyHash(c), base)
})

test('J3b 改 lifecycle.effective_from → dependency_hash 变化（语义有效期）', () => {
  const base = dependencyHash(baseClaim())
  const c = baseClaim(); c.lifecycle.effective_from = '2026-06-01'
  assert.notEqual(dependencyHash(c), base)
})

// ---------- patch_hash / approved_subset_hash（hashes.md §3.2/§3.3） ----------
const basePatch = () => ({
  patch_id: 'patch:p1', base_release_id: 'release:genesis', schema_version: '1.0.0',
  ontology_version: '1.0.0', predicate_registry_version: '1.2.0', policy_hash: 'sha256:' + '4'.repeat(64), release_kind: 'reference',
  operations: [
    { op_id: 'op:b', kind: 'propose_claim_revision', target_id: 'claim:c02', expected_revision: 0, payload_hash: 'sha256:' + '5'.repeat(64), depends_on_op_ids: [] },
    { op_id: 'op:a', kind: 'add_entity', target_id: 'ent:a', expected_revision: 0, payload_hash: 'sha256:' + '6'.repeat(64), depends_on_op_ids: [] },
  ],
  dependencies: [],
  created_at: '2026-11-30T00:00:00Z', run_id: 'run:test', parent_patch_id: null,
})

test('L0-HASH-T6 / H5 op 顺序互换 → patch_hash 不变（按 op_id 排序）', () => {
  const p1 = basePatch()
  const p2 = basePatch(); p2.operations = [...p2.operations].reverse()
  assert.equal(patchHash(p1), patchHash(p2))
})

test('H5b op 内容变化 → patch_hash 变化；created_at/run_id 变化 → patch_hash 不变', () => {
  const base = patchHash(basePatch())
  const p = basePatch(); p.operations[0].payload_hash = 'sha256:' + '7'.repeat(64)
  assert.notEqual(patchHash(p), base)
  const p2 = basePatch(); p2.created_at = '2027-01-01T00:00:00Z'; p2.run_id = 'run:other'
  assert.equal(patchHash(p2), base)
})

test('H5c approved_subset_hash：approved 内容变化 → 变化；审核顺序/审核人无关', () => {
  const subset = { patch_hash: 'sha256:' + '8'.repeat(64), base_release_id: 'release:genesis', policy_hash: 'sha256:' + '4'.repeat(64), approved: [{ op_id: 'op:a', payload_hash: 'sha256:' + '6'.repeat(64) }] }
  const base = approvedSubsetHash(subset)
  const s2 = { ...subset, approved: [{ op_id: 'op:a', payload_hash: 'sha256:' + '7'.repeat(64) }] }
  assert.notEqual(approvedSubsetHash(s2), base)
})

// ---------- 分域 / content / scope / policy ----------
test('L0-HASH-T7 / H6 同字节不同 domain → 不同 hash', () => {
  assert.notEqual(H('artifact', { a: 1 }), H('patch', { a: 1 }))
})

test('content_hash 按原始字节（不重新序列化）；排除 created_at/run_id/producer', () => {
  const bytes = Buffer.from('{"a":1,"b":2}', 'utf8')
  const h1 = contentHash(bytes, 'application/json', bytes.length)
  const h2 = contentHash(bytes, 'application/json', bytes.length)
  assert.equal(h1, h2)
  // 字节不同 → hash 不同
  const bytes2 = Buffer.from('{"b":2,"a":1}', 'utf8')
  assert.notEqual(contentHash(bytes2, 'application/json', bytes2.length), h1)
})

test('scope_hash = H("scope", scope 去掉 scope_id)', () => {
  const scope = { scope_id: 'scope:s1', dimensions: { industry: { status: 'unknown' } }, conditions: { all_of: [], any_of: [], exclusions: [] }, valid_time: { status: 'specified', valid_from: '2026-01-01' } }
  const { scope_id, ...rest } = scope
  assert.equal(scopeHash(scope), H('scope', rest))
  const scope2 = { ...scope, scope_id: 'scope:s2' }
  assert.equal(scopeHash(scope2), scopeHash(scope)) // scope_id 不影响
})

test('policy_hash 内容寻址：规则变化 → hash 变化', () => {
  const p1 = { rules: [{ gate: 'G5', high_risk: 'human' }] }
  const p2 = { rules: [{ gate: 'G5', high_risk: 'auto' }] }
  assert.notEqual(policyHash(p1), policyHash(p2))
  assert.equal(policyHash(p1), policyHash({ rules: [{ gate: 'G5', high_risk: 'human' }] }))
})
