#!/usr/bin/env node
/**
 * verify-spec.mjs — P1 确定性验收脚本（无模型、无网络、无第三方依赖）
 * 用法: node tools/verify-spec.mjs
 * 退出码: 0 全部通过; 1 有失败
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

let pass = 0, fail = 0
const failures = []
function check(id, fn) {
  try {
    const detail = fn()
    pass++
    console.log(`  ok   ${id}${detail ? ' — ' + detail : ''}`)
  } catch (e) {
    fail++
    failures.push([id, e.message])
    console.log(`  FAIL ${id} — ${e.message}`)
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }
const j = (p) => JSON.parse(readFileSync(p, 'utf8'))

// ---------- 1. JSON 解析 ----------
const jsonFiles = [
  ...readdirSync('spec/v1/schemas').map(f => 'spec/v1/schemas/' + f),
  ...readdirSync('spec/v1/ontology').map(f => 'spec/v1/ontology/' + f),
  ...readdirSync('spec/v1/contracts').map(f => 'spec/v1/contracts/' + f),
  ...['sources','scopes','claims','expected'].map(f => `spec/v1/fixtures/synthetic-manufacturing/${f}.json`),
  'experiments/exp1/research-spec.json', 'experiments/exp1/budget.json',
].filter(p => p.endsWith('.json'))
check('json-parse', () => { for (const f of jsonFiles) j(f); return `${jsonFiles.length} files` })

// ---------- 2. schema 结构完整性 ----------
const schemaDir = 'spec/v1/schemas'
const schemas = Object.fromEntries(readdirSync(schemaDir).map(f => [f, j(schemaDir + '/' + f)]))
check('schema-ids', () => {
  for (const [f, s] of Object.entries(schemas)) {
    assert(s.$schema?.includes('2020-12'), `${f}: 缺 2020-12 $schema`)
    assert(typeof s.$id === 'string' && s.$id.startsWith('https://'), `${f}: 缺 $id`)
  }
  return `${Object.keys(schemas).length} schemas`
})
check('schema-required-arrays', () => {
  for (const [f, s] of Object.entries(schemas)) {
    const req = s.required
    if (req) assert(Array.isArray(req), `${f}: required 非数组`)
  }
  return 'ok'
})

// ---------- 3. 枚举单一来源（common.$defs 为权威） ----------
const common = schemas['common.schema.json']
const authoritativeEnums = new Map()
for (const [k, v] of Object.entries(common.$defs)) if (Array.isArray(v?.enum)) authoritativeEnums.set(k, new Set(v.enum))
check('enum-single-source', () => {
  const allowed = new Set(['claim_status', 'maturity', 'dimension_status']) // 允许子集写法所在处
  const dupes = []
  for (const [f, s] of Object.entries(schemas)) {
    if (f === 'common.schema.json') continue
    JSON.stringify(s, (key, val) => {
      if (key === 'enum' && Array.isArray(val)) {
        for (const [name, set] of authoritativeEnums) {
          const eq = val.length === set.size && val.every(x => set.has(x))
          if (eq) dupes.push(`${f}: 重复定义 ${name}`)
        }
      }
      return val
    })
  }
  assert(dupes.length === 0, dupes.slice(0, 5).join('; '))
  return `${authoritativeEnums.size} 权威枚举`
})

// ---------- 4. 谓词 registry 闭合 ----------
const preds = j('spec/v1/ontology/predicates.json')
const types = j('spec/v1/ontology/entity-types.json')
check('pred-inverse-closure', () => {
  const by = new Map(preds.predicates.map(p => [p.id, p]))
  for (const p of preds.predicates) {
    const inv = by.get(p.inverse)
    assert(inv, `${p.id}: inverse ${p.inverse} 未注册`)
    assert(inv.inverse === p.id, `${p.id} <-> ${p.inverse} 不对称`)
  }
  return `${preds.predicates.length} 谓词`
})
check('pred-no-wildcard-domain', () => {
  const typeIds = new Set(types.types.map(t => t.id))
  for (const p of preds.predicates) {
    for (const d of p.domain) assert(d !== 'Entity' && typeIds.has(d), `${p.id}: domain 非法 ${d}`)
    if (p.range_kind !== 'literal') for (const r of p.range) assert(typeIds.has(r), `${p.id}: range 非法 ${r}`)
  }
  return 'domain/range 全部指向已注册类型'
})
check('pred-statistical-available', () => {
  const ok = preds.predicates.some(p => p.status === 'active' && p.allowed_claim_types?.includes('statistical'))
  assert(ok, '没有任何 active 谓词允许 statistical（G-2 未关闭）')
  return 'has_statistical_value active'
})
check('pred-inverse-status-rule', () => {
  // 逆谓词若 proposed，其正谓词也应是 proposed（避免 active 指向未启用逆）
  const by = new Map(preds.predicates.map(p => [p.id, p]))
  for (const p of preds.predicates) {
    const inv = by.get(p.inverse)
    if (p.status === 'active' && inv.status === 'proposed') return `${p.id}(active) 的逆 ${inv.id} 是 proposed（记录，不失败）`
  }
  return 'ok'
})

// ---------- 5. 30 类 CQ 完整性 ----------
const cq = j('spec/v1/ontology/cq-registry.json')
check('cq-integrity', () => {
  assert(cq.cqs.length === 20, `CQ 数量 ${cq.cqs.length} ≠ 20`)
  for (const q of cq.cqs) {
    assert(['ready','partial','deferred'].includes(q.status), `${q.cq_id}: 非法 status ${q.status}`)
    assert(typeof q.question === 'string' && q.question.length > 0, `${q.cq_id}: 缺 question`)
    assert(Array.isArray(q.tests) && q.tests.length >= 1, `${q.cq_id}: 缺测试引用`)
    for (const p of q.predicates) assert(preds.predicates.some(x => x.id === p), `${q.cq_id}: 未注册谓词 ${p}`)
    // F-01（ADR-0010）：ready CQ 引用的谓词必须 active，否则 ready 名不副实
    if (q.status === 'ready') for (const p of q.predicates) {
      const pd = preds.predicates.find(x => x.id === p)
      assert(pd.status === 'active', `${q.cq_id}: ready CQ 引用非 active 谓词 ${p}（status=${pd.status}）`)
    }
    for (const t of q.types) assert(types.types.some(x => x.id === t), `${q.cq_id}: 未注册类型 ${t}`)
    for (const t of q.ir_objects ?? []) assert(cq.ir_object_kinds.includes(t), `${q.cq_id}: 未知 IR 对象 ${t}`)
  }
  const c = {}; for (const q of cq.cqs) c[q.status] = (c[q.status] || 0) + 1
  return JSON.stringify(c)
})

// ---------- 6. 模板 registry（G-1） ----------
check('template-registry', () => {
  const tr = j('spec/v1/ontology/template-registry.json')
  assert(tr.templates.length >= 1, '无模板')
  for (const t of tr.templates) {
    assert(t.template_id && t.version, '模板缺 id/version')
    const required = Object.entries(t.slots).filter(([, v]) => v.required).map(([k]) => k)
    assert(required.length >= 5, `${t.template_id}: 必填槽过少`)
  }
  return `${tr.templates.length} templates`
})

// ---------- 7. migration 可执行 + 版本 ----------
check('migration-exec', () => {
  const db = new DatabaseSync(':memory:')
  const migFiles = [
    '001_init.sql',
    '002_p1_1_revisions.sql',
    '003_run_resume_target.sql',
    '004_budget_ledger_v2_gates.sql',
    '005_gate_verdict.sql',
    '006_gate_bindings.sql',
    '007_receipt_run_lifecycle.sql',
    '008_research_requests.sql',
    '009_research_request_quota.sql',
    '010_research_request_reservation.sql',
    '011_deliverables.sql',
    '012_review_requests.sql',
    '013_evidence_discipline.sql',
    '014_methodology_and_conflicts.sql',
    '015_relations_and_telemetry.sql',
  ]
  const versions = []
  for (const f of migFiles) {
    db.exec(readFileSync(`spec/v1/migrations/${f}`, 'utf8'))
    versions.push(db.prepare('PRAGMA user_version').get().user_version)
  }
  assert(versions.every((v, i) => v === i + 1), `user_version 序列异常: ${versions.join('->')}`)
  const fk = db.prepare('PRAGMA foreign_key_check').all()
  assert(fk.length === 0, `foreign_key_check 非空: ${JSON.stringify(fk)}`)
  const tables = db.prepare("select count(*) c from sqlite_master where type='table'").get().c
  db.prepare(`insert into workspaces(workspace_id,name,schema_version,ontology_version,predicate_registry_version,policy_version,settings_json,created_at) values (?,?,?,?,?,?,?,?)`)
    .run('ws1','W','1.0.0','1','1.1.0','p1','{}','2026-11-30T00:00:00Z')
  db.prepare(`insert into events(event_id,workspace_id,seq,event_type,actor,actor_type,payload_json,recorded_at) values (?,?,?,?,?,?,?,?)`)
    .run('ev1','ws1',1,'run_started','core','system','{}','2026-11-30T00:00:00Z')
  let blocked = false
  try { db.prepare('update events set event_type=? where event_id=?').run('x','ev1') } catch { blocked = true }
  assert(blocked, 'events UPDATE 未被拒绝')
  const colNames = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name)
  assert(colNames('claims').includes('release_kind'), 'claims 缺 release_kind')
  for (const c of ['payload_hash', 'dependency_hash', 'base_release_id']) {
    assert(colNames('gate_results').includes(c), `gate_results 缺 ${c}`)
  }
  assert(colNames('patches').includes('policy_hash'), 'patches 缺 policy_hash')
  assert(colNames('receipts').includes('run_id'), 'receipts 缺 run_id')
  for (const c of ['evidence_tier', 'effective_status', 'source_lineage_id']) {
    assert(colNames('sources').includes(c), `sources 缺 ${c}`)
  }
  assert(colNames('evidence').includes('reading_depth'), 'evidence 缺 reading_depth')
  for (const c of ['audience', 'preflight_report_json']) {
    assert(colNames('deliverable_versions').includes(c), `deliverable_versions 缺 ${c}`)
  }
  assert(db.prepare("select 1 from sqlite_master where type='table' and name='boundary_cards'").get(), '缺 boundary_cards 表')
  assert(db.prepare("select 1 from sqlite_master where type='table' and name='conflict_ledger'").get(), '缺 conflict_ledger 表')
  assert(db.prepare("select 1 from sqlite_master where type='table' and name='entity_relations'").get(), '缺 entity_relations 表')
  for (const c of ['provider', 'model', 'input_tokens', 'wall_clock_ms']) {
    assert(colNames('research_requests').includes(c), `research_requests 缺 ${c}`)
  }
  assert(db.prepare("select 1 from sqlite_master where type='table' and name='release_lifecycle_changes'").get(), '缺 release_lifecycle_changes 表')
  return `${tables} tables, v15`
})

// ---------- 8. fixture sha256 复算 ----------
check('fixture-hashes', () => {
  const src = j('spec/v1/fixtures/synthetic-manufacturing/sources.json')
  const list = src.sources ?? src
  let n = 0
  for (const s of list) {
    const hex = createHash('sha256').update(Buffer.from(s.body_text ?? '', 'utf8')).digest('hex')
    const declared = (s.snapshot?.content_hash ?? '').replace(/^sha256:/, '')
    assert(hex === declared, `${s.source_id}: hash 不匹配`)
    assert(['independent','same_group','unknown'].includes(s.independence_status), `${s.source_id}: 缺 independence_status`)
    n++
  }
  return `${n} sources`
})

// ---------- 9. JCS 测试向量 ----------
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
check('hash-vectors', () => {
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
  for (const [input, expected] of vectors) assert(H('test', input) === expected, `向量不匹配: ${canon(input)}`)
  let threw = false
  try { canon({ x: 0.5 }) } catch { threw = true }
  assert(threw, '非整数未抛错')
  return `${vectors.length} vectors`
})

// ---------- 10. Scope 匹配（S1–S7） ----------
// 词表祖先闭包（GB/T 4754 的简化子集，仅用于测试；实现必须使用真实词表）
const ANCESTORS = {
  '医药制造业': ['制造业'],
  '汽车整车制造': ['汽车制造业', '制造业'],
  '半导体分立器件制造': ['计算机、通信和其他电子设备制造业', '制造业'],
  '制造业': [],
}
const expand = (v) => new Set([v, ...(ANCESTORS[v] ?? [])])
// isWithin(a,b): a 落在 b 之内（a == b 或 a 是 b 的后代）
const isWithin = (a, b) => expand(a).has(b)
// A ⊆ B：A 中每个取值都落在 B 的某个取值之内
const subset = (A, B) => A.every(a => B.some(b => isWithin(a, b)))
function matchDim(C, Q) {
  if (Q.status === 'unknown' || Q.status === 'any') return 'unknown'
  if (C.status === 'unknown') return 'unknown'
  if (C.status === 'not_applicable' && Q.status === 'not_applicable') return 'exact'
  if (C.status === 'not_applicable' || Q.status === 'not_applicable') return 'incompatible'
  if (C.status === 'any') return 'compatible'
  if (subset(C.values, Q.values) && subset(Q.values, C.values)) return 'exact'
  if (subset(Q.values, C.values)) return 'compatible'
  if (subset(C.values, Q.values)) return 'partial'
  if (C.values.every(c => Q.values.every(q => !isWithin(c, q) && !isWithin(q, c)))) return 'incompatible'
  return 'partial'
}
check('scope-match-S1..S7', () => {
  const sp = (vals) => ({ status: 'specified', values: vals })
  const cases = [
    [sp(['医药制造业']), sp(['医药制造业']), 'exact'],
    [sp(['医药制造业']), sp(['制造业']), 'partial'],
    [{ status: 'any', values: [] }, sp(['医药制造业']), 'compatible'],
    [{ status: 'unknown', values: [] }, sp(['医药制造业']), 'unknown'],
    [sp(['煤炭开采']), sp(['医药制造业']), 'incompatible'],
    [{ status: 'unknown', values: [] }, { status: 'unknown', values: [] }, 'unknown'],
  ]
  for (const [C, Q, want] of cases) assert(matchDim(C, Q) === want, `期望 ${want}，实际 ${matchDim(C, Q)}`)
  return `${cases.length} cases`
})

// ---------- 11. 依赖闭包无环（fixture premises） ----------
check('closure-acyclic', () => {
  const data = j('spec/v1/fixtures/synthetic-manufacturing/claims.json')
  const recs = data.claims ?? data
  const edges = new Map()
  for (const r of recs) {
    const c = r.claim ?? r
    edges.set(c.claim_id, (c.derivation?.premises ?? []).map(p => p.claim_id))
  }
  const state = new Map()
  const dfs = (n) => {
    if (state.get(n) === 1) throw new Error(`环: ${n}`)
    if (state.get(n) === 2) return
    state.set(n, 1)
    for (const m of edges.get(n) ?? []) if (edges.has(m)) dfs(m)
    state.set(n, 2)
  }
  for (const n of edges.keys()) dfs(n)
  return `${edges.size} claims`
})

// ---------- 12. EXP1 预算分配 Σ ≤ 全局 ----------
check('exp1-budget-sum', () => {
  const spec = j('experiments/exp1/research-spec.json')
  const budget = spec.budget
  const sums = { search_calls: 0, fetch_attempts: 0, agent_invocations: 0, tokens: 0 }
  for (const u of spec.units) for (const k of Object.keys(sums)) sums[k] += u.budget_allocation[k] ?? 0
  assert(sums.search_calls <= budget.max_search_calls, `search ${sums.search_calls} > ${budget.max_search_calls}`)
  assert(sums.fetch_attempts <= budget.max_fetch_attempts, `fetch 超限`)
  assert(sums.agent_invocations <= budget.max_model_calls, `invocations 超限`)
  assert(sums.tokens <= budget.max_input_output_tokens, `tokens 超限`)
  return JSON.stringify(sums)
})

// ---------- 13. schema ↔ migration 枚举一致性（关键列） ----------
check('enum-vs-db', () => {
  const sql = ['001_init.sql', '002_p1_1_revisions.sql', '003_run_resume_target.sql', '004_budget_ledger_v2_gates.sql', '005_gate_verdict.sql', '006_gate_bindings.sql', '007_receipt_run_lifecycle.sql', '008_research_requests.sql', '009_research_request_quota.sql', '010_research_request_reservation.sql', '011_deliverables.sql']
    .map(f => readFileSync(`spec/v1/migrations/${f}`, 'utf8')).join('\n')
  const pairs = [
    ['claim_type', 'definition\',\'descriptive', 'claims.claim_type'],
    ['maturity', 'K0', 'claims.maturity'],
    ['scope_match', 'exact', 'evidence_bindings.scope_match'],
  ]
  for (const [name, needle, where] of pairs) {
    const set = authoritativeEnums.get(name)
    if (!set) continue
    for (const v of set) assert(sql.includes(`'${v}'`) || sql.includes(`"${v}"`), `${where}: 枚举值 ${v} 未出现在 SQL`)
  }
  return 'checked'
})

// ---------- 14. claim 类型专属必填（fixture 正反例） ----------
check('claim-type-specific', () => {
  const data = j('spec/v1/fixtures/synthetic-manufacturing/claims.json')
  const recs = data.claims ?? data
  for (const r of recs) {
    const c = r.claim ?? r
    if (c.claim_type === 'statistical') assert(c.statistical_basis, `${c.claim_id}: statistical 缺 basis`)
    if (c.claim_type === 'normative') assert(c.normative_basis, `${c.claim_id}: normative 缺 basis`)
    if (c.lifecycle?.status === 'published') {
      assert(['K1','K2','K3','K4'].includes(c.lifecycle.maturity), `${c.claim_id}: published 但 K0`)
      assert(c.lifecycle.published_release_id, `${c.claim_id}: published 缺 release`)
    }
    if (c.release_kind === 'advisory') assert(!['published','superseded','deprecated'].includes(c.lifecycle.status), `${c.claim_id}: advisory 不可 published`)
  }
  return `${recs.length} claims`
})

// ---------- 汇总 ----------
console.log(`\n${pass} passed, ${fail} failed`)
if (fail) { for (const [id, m] of failures) console.log(` - ${id}: ${m}`); process.exit(1) }
