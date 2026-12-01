// tools/p2a1-probes.mjs — P2a.1 定向审查探针（不是验收测试）
//
// 目的：用可执行代码证明 v0.3 指令 §2 列出的发布/检索/门禁缺陷**当前确实存在**，
//       而不是只写「代码看起来有问题」。每个探针独立建库、独立运行、互不污染。
//
// 判定语义（与绿测试相反，请注意）：
//   vulnerable=true  表示「缺陷已复现」——这是本文件的预期结果。
//   vulnerable=false 表示该探针没复现出问题（可能已被修复，或探针构造不成立）。
//
// 运行：node tools/p2a1-probes.mjs [--json]
// 事实源：src/core/*.mjs（当前 HEAD）+ spec/v1/contracts/*.md。
// 本文件不修改任何实现；P2a.1 的修复在下一轮按 core-correctness-backlog.md 进行。

import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../src/core/store.mjs'
import { createPublisher } from '../src/core/publish.mjs'
import { createGateRunner, isExpansion, policyRequiresReview } from '../src/core/gates.mjs'
import { createRetrieval } from '../src/core/retrieval.mjs'

const WS = 'workspace:p2a1'
const T0 = '2026-12-01T00:00:00Z'
const sha = (s) => 'sha256:' + createHash('sha256').update(String(s)).digest('hex')
const closure = () => []
const results = []

function db0() {
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId: WS, taskId: 'task:p2a1', runId: 'run:1', now: T0, spec: { budget_json: '{}' } })
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:s', WS, JSON.stringify({ dimensions: { industry: { status: 'specified', values: ['ind:x'] } } }), '{}', '{}', sha('s'), T0)
  return { db, close }
}

function seedClaim(db, id, { revision = 1, lifecycle = 'candidate', claimType = 'descriptive', expression = '{}' } = {}) {
  const basis = claimType === 'normative' ? JSON.stringify({ basis: 'probe' }) : null
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, revision, claimType, 'positive', 'actual', 'scope:s', 'direct_extraction', T0, T0, lifecycle, 'K0')
  for (let r = 1; r <= revision; r++) {
    db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,normative_basis_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, r, WS, claimType, expression, 'positive', 'actual', 'scope:s', '{}', '{}', basis, sha(`${id}:${r}`), '1.0.0', '1.2.0', T0)
  }
}

function seedPatch(db, id, base = 'release:genesis', hash = null) {
  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, 'run:1', base, '1.0.0', '1.2.0', 'p1', T0, hash ?? sha(id), 'verified')
}

function seedGates(db, claimId, { revision = 1, policyHash = sha('policy:old'), gateVerdict = 'pass' } = {}) {
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
    gates.evaluateGate({
      runId: 'run:1', stage: 'S06', gateId: g, subjectKind: 'claim', subjectId: claimId,
      subjectRevision: revision, policyVersion: 'p1', policyHash,
      checks: [{ check_id: 'ok', status: gateVerdict === 'pass' ? 'pass' : 'fail' }],
      primaryReasonCode: gateVerdict === 'pass' ? null : 'unsupported_claim',
    })
  }
}

function pub(db) { return createPublisher({ db, workspaceId: WS, clock: () => T0 }) }
function ret(db) { return createRetrieval({ db, workspaceId: WS, closure }) }

function op(claimId, extra = {}) {
  return { opId: `op:${claimId}`, kind: 'propose_claim_revision', claimId, claimRevision: 1, expectedRevision: 1, payloadHash: sha('payload:' + claimId), maturity: 'K2', ...extra }
}

function commit(db, patchId, approvedOps, extra = {}) {
  return pub(db).commit({
    patchId, approvedOps,
    closure: { members: approvedOps.map(o => ({ kind: 'claim', id: o.claimId, revision: o.claimRevision ?? 0 })), counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] },
    policyVersion: 'p1', policyHash: sha('policy:new'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
    ...extra,
  })
}

function record(id, title, fn) {
  const r = { id, title, vulnerable: false, observed: null, error: null }
  try { r.observed = fn() }
  catch (e) { r.error = { code: e.code ?? null, message: String(e.message ?? e).slice(0, 300) } }
  r.vulnerable = r.error === null && r.observed?.vulnerable === true
  results.push(r)
  const mark = r.vulnerable ? 'VULNERABLE' : 'not-reproduced'
  console.log(`[${mark}] ${id} ${title}`)
  if (r.error) console.log(`           threw ${r.error.code ?? ''}: ${r.error.message}`)
  else console.log(`           ${JSON.stringify(r.observed)}`)
}

// ---------------------------------------------------------------------------
// P1 调用方自述门禁覆盖 DB 门禁
// ---------------------------------------------------------------------------
record('P1-gate-injection', 'gateVerdicts 由调用方传入即可伪造全门禁通过（DB 中无任何 gate_results）', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a')
  seedPatch(db, 'patch:a')
  const verdicts = { G0: 'pass', G1: 'pass', G2: 'pass', G3: 'pass', G4: 'pass' }
  const rel = commit(db, 'patch:a', [op('claim:a')], { gateVerdicts: { 'op:claim:a': verdicts } })
  const gateRows = db.prepare('SELECT count(*) n FROM gate_results').get().n
  const published = db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:a'").get().lifecycle_status
  close()
  return { vulnerable: gateRows === 0 && published === 'published', releaseId: rel.releaseId, gateRows, published }
})

record('P1b-payload-hash-vacuous', 'opPayloadHash 校验可被省略 frozenPayloadHash 绕过（默认取同一值）', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedGates(db, 'claim:a'); seedPatch(db, 'patch:a', 'release:genesis', sha('frozen-patch'))
  // patch.content_hash 与 op.payload_hash 无任何关系；调用方也未给 frozenPayloadHash
  const rel = commit(db, 'patch:a', [op('claim:a', { payloadHash: sha('caller-chosen') })])
  close()
  return { vulnerable: !!rel.releaseId, releaseId: rel.releaseId }
})

// ---------------------------------------------------------------------------
// P2 latestGate 未绑定 revision / hash / policy / base
// ---------------------------------------------------------------------------
record('P2-gate-not-bound', 'latestGate 只按 subject_id+gate_id 取最新行：旧 revision / 旧 policy 的门禁可复用', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a', { revision: 1 })
  seedGates(db, 'claim:a', { revision: 1, policyHash: sha('policy:old') })
  // 主张升到 revision 2，且没有任何针对 rev2 的门禁；本次提交使用新的 policy hash
  db.prepare("UPDATE claims SET revision=2 WHERE claim_id='claim:a'").run()
  seedPatch(db, 'patch:a')
  const rel = commit(db, 'patch:a', [op('claim:a', { claimRevision: 2, expectedRevision: 2 })])
  const used = db.prepare("SELECT subject_revision, policy_hash FROM gate_results WHERE subject_id='claim:a' ORDER BY rowid LIMIT 1").get()
  close()
  return { vulnerable: !!rel.releaseId, releaseId: rel.releaseId, gateRowUsed: used, committedRevision: 2 }
})

// ---------------------------------------------------------------------------
// P3 版本/闭包校验退化
// ---------------------------------------------------------------------------
record('P3-undefined-revisions', 'claimRevision/reviewedClaimRevision 恒为 undefined + closureAvailable 恒 true → 版本校验与闭包校验形同虚设', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a', { revision: 2 })
  seedGates(db, 'claim:a', { revision: 2 })
  seedPatch(db, 'patch:a')
  // 故意不传 claimRevision/expectedRevision：closure 用 @0 匹配，发布后 claims 行是 revision 2
  const rel = pub(db).commit({
    patchId: 'patch:a',
    approvedOps: [{ opId: 'op:a', kind: 'propose_claim_revision', claimId: 'claim:a', payloadHash: sha('p'), maturity: 'K2' }],
    closure: { members: [{ kind: 'claim', id: 'claim:a', revision: 0 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] },
    policyVersion: 'p1', policyHash: sha('policy:new'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
  })
  const row = db.prepare("SELECT claim_revision_refs_json FROM releases WHERE release_id=?").get(rel.releaseId)
  const claim = db.prepare("SELECT revision, lifecycle_status FROM claims WHERE claim_id='claim:a'").get()
  close()
  return {
    vulnerable: JSON.parse(row.claim_revision_refs_json)[0].revision !== claim.revision,
    refs: JSON.parse(row.claim_revision_refs_json), claimsRow: claim,
  }
})

record('P3b-closure-empty', '闭包只核对「调用方给的成员里有这条 claim」，不核对真实依赖闭包', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedGates(db, 'claim:a'); seedPatch(db, 'patch:a')
  db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
    .run('src:1', WS, 'fam:1', 'public', 'primary', '{}', T0)
  db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('snap:1', WS, 'src:1', T0, sha('body'), 'text/plain', 'probe', '1.0.0', 'snapshots/snap:1')
  db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,extraction_method,research_run_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run('ev:1', WS, 'snap:1', 'text', '{}', sha('q'), 'quote', 'manual', 'run:1', 'admitted', T0)
  db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,recorded_at,independent_support) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('bind:1', 1, WS, 'claim:a', 1, 'ev:1', 'supports', 'direct', 'exact', T0, T0, 1)
  // 闭包里没有 binding / evidence 节点（真实有效性闭包应包含它们）
  const rel = commit(db, 'patch:a', [op('claim:a')])
  const members = db.prepare('SELECT member_kind, count(*) n FROM release_members WHERE release_id=? GROUP BY member_kind').all(rel.releaseId)
  close()
  return { vulnerable: !members.some(m => m.member_kind === 'binding'), releaseId: rel.releaseId, members }
})

record('P3c-closure-members-unchecked', '闭包成员不做存在性校验：claim@99 也可通过', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedGates(db, 'claim:a'); seedPatch(db, 'patch:a')
  const rel = pub(db).commit({
    patchId: 'patch:a',
    approvedOps: [{ opId: 'op:a', kind: 'propose_claim_revision', claimId: 'claim:a', claimRevision: 99, payloadHash: sha('p'), maturity: 'K2' }],
    closure: { members: [{ kind: 'claim', id: 'claim:a', revision: 99 }, { kind: 'evidence', id: 'ev:does-not-exist', revision: 0 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] },
    policyVersion: 'p1', policyHash: sha('policy:new'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
  })
  const refs = JSON.parse(db.prepare('SELECT claim_revision_refs_json FROM releases WHERE release_id=?').get(rel.releaseId).claim_revision_refs_json)
  close()
  return { vulnerable: refs[0].revision === 99, refs }
})

// ---------------------------------------------------------------------------
// P4 人工审核 / 高风险 fail-closed
// ---------------------------------------------------------------------------
record('P4-human-review-not-read', '人工审核完全由调用方布尔值决定；human_reviews 表从未被发布事务读取', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedGates(db, 'claim:a'); seedPatch(db, 'patch:a'); seedPatch(db, 'patch:other')
  // 库里有一条针对**别的 patch**的批准，发布事务既不查它，也不要求绑定
  db.prepare(`INSERT INTO human_reviews(review_id,workspace_id,patch_id,patch_hash,base_release_id,decision,reviewer_id,channel,policy_version,approved_op_ids_json,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run('rev:1', WS, 'patch:other', sha('patch:other'), 'release:genesis', 'approve', 'human:1', 'cli_command', 'p1', '["op:a"]', T0)
  const rel = commit(db, 'patch:a', [op('claim:a', { effectiveReview: true, hasValidHumanReview: true })])
  const reviewRefs = db.prepare('SELECT review_refs_json FROM releases WHERE release_id=?').get(rel.releaseId).review_refs_json
  close()
  return { vulnerable: reviewRefs === '[]', releaseId: rel.releaseId, reviewRefs }
})

record('P4b-normative-auto-publish', 'normative 主张（policyRequiresReview=true）可在无人工审核时自动发布', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:n', { claimType: 'normative' }); seedGates(db, 'claim:n'); seedPatch(db, 'patch:n')
  const policy = policyRequiresReview({ claimType: 'normative' })
  const rel = commit(db, 'patch:n', [op('claim:n', { effectiveReview: false })])
  const published = db.prepare("SELECT lifecycle_status FROM claims WHERE claim_id='claim:n'").get().lifecycle_status
  close()
  return { vulnerable: policy.required === true && published === 'published', policyRequired: policy.required, published }
})

record('P4c-advisory-member-published', 'advisory claim 可被写成 release_members.published，rebuild 视图泄漏', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedClaim(db, 'claim:adv'); seedGates(db, 'claim:a'); seedPatch(db, 'patch:a')
  const rel = pub(db).commit({
    patchId: 'patch:a',
    approvedOps: [op('claim:a')],
    closure: {
      members: [{ kind: 'claim', id: 'claim:a', revision: 1 }, { kind: 'claim', id: 'claim:adv', revision: 1 }],
      counterBindings: [], advisoryClaims: [{ claimId: 'claim:adv', revision: 1 }], provisionalEntityIds: [],
    },
    policyVersion: 'p1', policyHash: sha('policy:new'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
  })
  const m = db.prepare("SELECT member_state FROM release_members WHERE release_id=? AND member_id='claim:adv'").get(rel.releaseId)
  const advRow = db.prepare("SELECT revision FROM release_advisory_claims WHERE release_id=? AND claim_id='claim:adv'").get(rel.releaseId)
  close()
  return { vulnerable: m?.member_state === 'published', memberState: m?.member_state, advisoryRow: advRow }
})

// ---------------------------------------------------------------------------
// P5 检索忽略 query
// ---------------------------------------------------------------------------
record('P5-query-ignored', 'knowledge_search 完全不使用 query：不同查询返回同一批主张', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a', { expression: JSON.stringify({ text: '生产计划以周为单位滚动' }) })
  seedClaim(db, 'claim:b', { expression: JSON.stringify({ text: '晶圆按批次投产' }) })
  seedGates(db, 'claim:a'); seedGates(db, 'claim:b'); seedPatch(db, 'patch:a')
  commit(db, 'patch:a', [op('claim:a'), op('claim:b', { opId: 'op:b' })])
  const r = ret(db)
  const q1 = r.search({ query: '生产计划' }).items.map(i => i.claimId)
  const q2 = r.search({ query: '量子计算完全无关' }).items.map(i => i.claimId)
  const q3 = r.search({ query: 'zzzz-no-match' }).items.map(i => i.claimId)
  close()
  return { vulnerable: JSON.stringify(q1) === JSON.stringify(q3), q1, q2, q3 }
})

// ---------------------------------------------------------------------------
// P6 release 成员 + 当前状态
// ---------------------------------------------------------------------------
record('P6-incremental-loss', '检索只读 latest release 自己的成员：R2 之后 R1 的主张消失（stateAt 未参与）', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedClaim(db, 'claim:b')
  seedGates(db, 'claim:a'); seedGates(db, 'claim:b')
  seedPatch(db, 'patch:r1')
  const r1 = commit(db, 'patch:r1', [op('claim:a')])
  seedPatch(db, 'patch:r2', r1.releaseId)
  commit(db, 'patch:r2', [op('claim:b', { opId: 'op:b' })])
  const items = ret(db).search({ query: 'x' }).items.map(i => i.claimId)
  close()
  return { vulnerable: !items.includes('claim:a'), items }
})

record('P6b-history-pollution', '查旧 release 时读取 claims 当前 revision：历史视图被后续 revision 污染', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a', { revision: 1 })
  seedGates(db, 'claim:a'); seedPatch(db, 'patch:r1')
  const r1 = commit(db, 'patch:r1', [op('claim:a')])
  // R1 之后主张升到 revision 2（新候选），R1 视图应仍是 revision 1
  db.prepare("UPDATE claims SET revision=2 WHERE claim_id='claim:a'").run()
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('claim:a', 2, WS, 'descriptive', '{}', 'positive', 'actual', 'scope:s', '{}', '{}', sha('claim:a:2'), '1.0.0', '1.2.0', T0)
  const item = ret(db).search({ query: 'x', releaseSelector: { kind: 'exact', value: r1.releaseId } }).items.find(i => i.claimId === 'claim:a')
  close()
  return { vulnerable: item?.revision === 2, returnedRevision: item?.revision }
})

record('P7-stateAt-no-lifecycle', 'stateAt 只折叠 claim 最大 revision，不折叠生命周期/实体/绑定；且检索未使用它', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a'); seedGates(db, 'claim:a'); seedPatch(db, 'patch:r1')
  const r1 = commit(db, 'patch:r1', [op('claim:a')])
  const st = pub(db).stateAt(r1.releaseId)
  close()
  return { vulnerable: !('lifecycle' in st) && !('entities' in st), keys: Object.keys(st), claims: st.claims }
})

// ---------------------------------------------------------------------------
// P8 范围扩张子集语义
// ---------------------------------------------------------------------------
record('P8-valueSubset-direction', 'gates.valueSubset 把「父类 ⊂ 子类」判为真（与 scope-match 语义相反）', () => {
  const anc = (v) => ({ 'ind:child': ['ind:parent'], 'ind:parent': [] }[v] ?? [])
  const dim = (v) => ({ industry: { status: 'specified', values: [v] } })
  const C = { dimensions: dim('ind:parent') } // 结论：父行业
  const P = [{ dimensions: dim('ind:child') }] // 前提：子行业
  const gateSays = isExpansion(C, P, anc).expansion // 期望 true（父比子宽）
  return { vulnerable: gateSays === false, gateExpansion: gateSays, expected: true }
})

record('P8b-conditions-validtime-ignored', 'isExpansion 不比较 conditions / valid_time：条件与时效收窄不触发扩张', () => {
  const dim = (v) => ({ industry: { status: 'specified', values: [v] } })
  const C = { dimensions: dim('ind:x'), conditions: [{ field: 'company_size', op: 'eq', value: 'large' }], valid_time: { status: 'specified', valid_from: '2020-01-01' } }
  const P = [{ dimensions: dim('ind:x'), conditions: [], valid_time: {} }]
  return { vulnerable: isExpansion(C, P, closure).expansion === false, expansion: isExpansion(C, P, closure) }
})

// ---------------------------------------------------------------------------
// P9 outcomeForRun 跨 Run
// ---------------------------------------------------------------------------
record('P9-outcome-cross-run', 'outcomeForRun 查询任意 no_change receipt：别的 Run 的 receipt 让本 Run 误判 reuse_only', () => {
  const { db, close } = db0()
  db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,?,?,?)`)
    .run('run:2', WS, 'task:p2a1', 1, 'release:genesis', T0)
  ret(db).noChangeReceipt({ runId: 'run:1', patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: 'k1', payloadDigest: sha('nc') })
  const outcome2 = ret(db).outcomeForRun('run:2')
  const receiptCols = db.prepare('PRAGMA table_info(receipts)').all().map(c => c.name)
  close()
  return { vulnerable: outcome2 === 'reuse_only', outcome2, receiptsHasRunId: receiptCols.includes('run_id') }
})

// ---------------------------------------------------------------------------
// P11 闭包/审核之外：G6 事务内 claims 更新不校验 expected_revision
// ---------------------------------------------------------------------------
record('P11-lifecycle-update-unbound', '步骤 9 按 claim_id 更新 lifecycle，不校验 version：并发升版后可覆盖更新的 revision', () => {
  const { db, close } = db0()
  seedClaim(db, 'claim:a', { revision: 2 })
  seedGates(db, 'claim:a', { revision: 2 })
  seedPatch(db, 'patch:a')
  // approvedOps 声明的是 revision 1（旧审核结论），expectedRevision 也写 1，但库中已是 2：
  // 步骤 3 会拦截（revision 2 ≠ expected 1）——因此攻击面在「完全省略 expectedRevision」。
  const rel = pub(db).commit({
    patchId: 'patch:a',
    approvedOps: [{ opId: 'op:a', kind: 'propose_claim_revision', claimId: 'claim:a', claimRevision: 1, payloadHash: sha('p'), maturity: 'K2' }],
    closure: { members: [{ kind: 'claim', id: 'claim:a', revision: 1 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] },
    policyVersion: 'p1', policyHash: sha('policy:new'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0', publishedAt: T0,
  })
  const claim = db.prepare("SELECT revision, lifecycle_status FROM claims WHERE claim_id='claim:a'").get()
  const refs = JSON.parse(db.prepare('SELECT claim_revision_refs_json FROM releases WHERE release_id=?').get(rel.releaseId).claim_revision_refs_json)
  close()
  return { vulnerable: claim.revision === 2 && refs[0].revision === 1, claim, refs }
})

// ---------------------------------------------------------------------------
// 汇总
// ---------------------------------------------------------------------------
const vulnerable = results.filter(r => r.vulnerable)
const summary = {
  date: '2026-12-01',
  head: 'ee6d4bf',
  total: results.length,
  vulnerable: vulnerable.length,
  ids: vulnerable.map(r => r.id),
  results,
}
console.log(`\n${vulnerable.length}/${results.length} probes reproduced a defect.`)
if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2))