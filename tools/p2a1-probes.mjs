// tools/p2a1-probes.mjs — P2a.1 红队探针（post-fix 版本）
//
// 历史：pre-fix 版本在 commit 5ce5a76，曾 17/17 复现缺陷（证据：
// experiments/p2a1-probe-report-2026-12-01.json 的 pre_fix 段）。
// 现在本文件对**修复后**代码运行：vulnerable=true 表示缺陷再次出现，期望 0。
//
// 运行：node tools/p2a1-probes.mjs [--json]

import { createPublisher } from '../src/core/publish.mjs'
import { createGateRunner, isExpansion } from '../src/core/gates.mjs'
import { createRetrieval } from '../src/core/retrieval.mjs'
import {
  setup, addScope, addClaim, addPatch, addReview, addEvidenceBundle, addBinding,
  recordBoundGates, T0, WS, RUN, sha,
} from '../spec/v1/tests/p2a1/fixture.mjs'

const results = []
function run(id, title, fn) {
  const r = { id, title, vulnerable: false, observed: null, error: null }
  try { r.observed = fn() } catch (e) { r.error = { code: e.code ?? null, message: String(e.message ?? e).slice(0, 300) } }
  r.vulnerable = !r.error && r.observed?.vulnerable === true
  results.push(r)
  console.log(`[${r.vulnerable ? 'VULNERABLE' : 'not-reproduced'}] ${id} ${title}`)
  console.log(`           ${JSON.stringify(r.error ?? r.observed)}`)
}

function baseCtx({ claimOpts = {}, ops = null, policyHash = sha('policy') } = {}) {
  const { db, close } = setup()
  addScope(db)
  const c = addClaim(db, 'claim:c1', claimOpts)
  const opList = ops ?? [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') }]
  const p = addPatch(db, { patchId: 'patch:p1', policyHash, ops: opList })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = (opts = {}) => createPublisher({ db, workspaceId: WS, clock: () => T0, ...opts })
  return { db, close, c, p, gates, publisher }
}
function gate(ctx, over = {}) {
  recordBoundGates(ctx.gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: ctx.p.ops[0].payloadHash,
    dependencyHash: ctx.c.dependencyHash, policyHash: ctx.p.policyHash, baseReleaseId: 'release:genesis', ...over,
  })
}
function expectCode(fn, code) {
  try { fn() } catch (e) { return { code: e.code, ok: e.code === code } }
  return { code: null, ok: false }
}

// ---------- 发布信任边界 ----------
run('P1-gate-injection', '无 DB 门禁时调用方不能自述通过', () => {
  const ctx = baseCtx()
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'PUBLISHABLE_REQUIRED')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

run('P1b-self-asserted-fields', 'gateVerdicts/closure/审核布尔值等入口一律拒绝', () => {
  const ctx = baseCtx()
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'], gateVerdicts: {} }), 'INVALID_ARGUMENT')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

run('P2-gate-not-bound', '旧 revision/policy 的门禁不得复用', () => {
  const ctx = baseCtx({ claimOpts: { revision: 2 }, ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 2, payloadHash: sha('op1') }] })
  gate(ctx, { revision: 1, payloadHash: sha('old'), dependencyHash: sha('old'), policyHash: sha('old') })
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'PUBLISHABLE_REQUIRED')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

run('P3-undefined-revision', 'op 缺 expected_revision → 拒绝', () => {
  const ctx = baseCtx({ ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: null, payloadHash: sha('op1') }] })
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'INVALID_ARGUMENT')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

run('P3b-closure-empty', '闭包自动包含 supports 的 binding/evidence/snapshot', () => {
  const ctx = baseCtx()
  const e = addEvidenceBundle(ctx.db, { suffix: '1' })
  addBinding(ctx.db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: e.evidenceId })
  gate(ctx)
  const rel = ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const kinds = ctx.db.prepare('SELECT member_kind FROM release_members WHERE release_id=?').all(rel.releaseId).map(x => x.member_kind)
  ctx.close()
  return { vulnerable: !['binding', 'evidence', 'snapshot'].every(k => kinds.includes(k)), kinds }
})

run('P3c-closure-members-unchecked', '闭包成员不可用（rejected evidence）→ 拒绝', () => {
  const ctx = baseCtx()
  const e = addEvidenceBundle(ctx.db, { suffix: 'x', status: 'rejected' })
  addBinding(ctx.db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: e.evidenceId })
  gate(ctx)
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'CLOSURE_SEED_UNAVAILABLE')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

run('P4-human-review-not-read', '高风险审核按五元组读取；未受信 channel 不生效', () => {
  const ctx = baseCtx({ claimOpts: { claimType: 'normative', lifecycle: 'pending_review' } })
  gate(ctx)
  addReview(ctx.db, { reviewId: 'review:1', patchId: 'patch:p1', patchHash: ctx.p.patchHash, opIds: ['op:1'], policyHash: ctx.p.policyHash, dependencyHash: ctx.c.dependencyHash })
  const blocked = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'PUBLISHABLE_REQUIRED')
  const rel = ctx.publisher({ trustedReviewChannels: ['cli_command'] }).commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const refs = JSON.parse(ctx.db.prepare('SELECT review_refs_json FROM releases WHERE release_id=?').get(rel.releaseId).review_refs_json)
  ctx.close()
  return { vulnerable: !blocked.ok || refs[0] !== 'review:1', blocked, refs }
})

run('P4b-normative-auto-publish', 'normative 无审核不得自动发布', () => {
  const ctx = baseCtx({ claimOpts: { claimType: 'normative', lifecycle: 'pending_review' } })
  gate(ctx)
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'PUBLISHABLE_REQUIRED')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

run('P4c-advisory-member-published', 'advisory 不得写成 release_members.published', () => {
  const ctx = baseCtx()
  gate(ctx)
  const rel = ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] })
  const adv = ctx.db.prepare('SELECT count(*) n FROM release_advisory_claims WHERE release_id=?').get(rel.releaseId).n
  const advMembers = ctx.db.prepare("SELECT count(*) n FROM release_members WHERE release_id=? AND member_id LIKE '%adv%'").get(rel.releaseId).n
  ctx.close()
  return { vulnerable: adv !== 0 || advMembers !== 0, adv, advMembers }
})

// ---------- 检索与版本视图 ----------
run('P5-query-ignored', 'query 决定结果，无关查询返回空', () => {
  const { db, close } = setup()
  addScope(db)
  addClaim(db, 'claim:a', { expression: { text: '生产计划以周为单位' } })
  addClaim(db, 'claim:b', { expression: { text: '晶圆按批次投产' } })
  const ops = ['claim:a', 'claim:b'].map(id => ({ opId: `op:${id}`, targetId: id, expectedRevision: 1, payloadHash: sha(id) }))
  const p = addPatch(db, { patchId: 'patch:p5', ops })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  for (const op of ops) {
    const row = db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(op.targetId)
    recordBoundGates(gates, { claimId: op.targetId, revision: 1, payloadHash: op.payloadHash, dependencyHash: row.dependency_hash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  }
  createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({ patchId: 'patch:p5', approvedOpIds: ops.map(o => o.opId) })
  const ret = createRetrieval({ db, workspaceId: WS })
  const q1 = ret.search({ query: '生产计划' }).items.map(i => i.claimId)
  const q2 = ret.search({ query: '量子计算' }).items
  close()
  return { vulnerable: JSON.stringify(q1) !== '["claim:a"]' || q2.length !== 0, q1, q2 }
})

run('P6-incremental-loss', 'latest 视图包含 R1+R2 的增量', () => {
  const { db, close } = setup()
  addScope(db); addClaim(db, 'claim:a'); addClaim(db, 'claim:b')
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const pub = (patchId, base, id) => {
    const p = addPatch(db, { patchId, baseReleaseId: base, ops: [{ opId: `op:${patchId}`, targetId: id, expectedRevision: 1, payloadHash: sha(patchId) }] })
    recordBoundGates(gates, { claimId: id, revision: 1, payloadHash: p.ops[0].payloadHash, dependencyHash: db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get(id).dependency_hash, policyHash: p.policyHash, baseReleaseId: base })
    return publisher.commit({ patchId, approvedOpIds: [`op:${patchId}`] })
  }
  const r1 = pub('patch:r1', 'release:genesis', 'claim:a')
  pub('patch:r2', r1.releaseId, 'claim:b')
  const ids = createRetrieval({ db, workspaceId: WS }).search({ query: '生产计划' }).items.map(i => i.claimId)
  close()
  return { vulnerable: !(ids.includes('claim:a') && ids.includes('claim:b')), ids }
})

run('P6b-history-pollution', '旧 release 返回当时 revision', () => {
  const { db, close } = setup()
  addScope(db); addClaim(db, 'claim:a')
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const p = addPatch(db, { patchId: 'patch:r1', ops: [{ opId: 'op:r1', targetId: 'claim:a', expectedRevision: 1, payloadHash: sha('r1') }] })
  recordBoundGates(gates, { claimId: 'claim:a', revision: 1, payloadHash: p.ops[0].payloadHash, dependencyHash: db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get('claim:a').dependency_hash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  const r1 = publisher.commit({ patchId: 'patch:r1', approvedOpIds: ['op:r1'] })
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,dependency_hash,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('claim:a', 2, WS, 'descriptive', '{"text":"生产计划 v2"}', 'positive', 'actual', 'scope:s1', '{}', '{}', sha('a2'), '1.0.0', '1.2.0', sha('dep2'), T0)
  db.prepare('UPDATE claims SET revision=2 WHERE claim_id=?').run('claim:a')
  const item = createRetrieval({ db, workspaceId: WS }).search({ query: '生产计划', releaseSelector: { kind: 'exact', value: r1.releaseId } }).items.find(i => i.claimId === 'claim:a')
  close()
  return { vulnerable: item?.revision !== 1, revision: item?.revision }
})

run('P7-stateAt-no-lifecycle', 'stateAt 返回生命周期与实体/绑定视图', () => {
  const { db, close } = setup()
  addScope(db); addClaim(db, 'claim:a')
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const p = addPatch(db, { patchId: 'patch:r1', ops: [{ opId: 'op:r1', targetId: 'claim:a', expectedRevision: 1, payloadHash: sha('r1') }] })
  recordBoundGates(gates, { claimId: 'claim:a', revision: 1, payloadHash: p.ops[0].payloadHash, dependencyHash: db.prepare('SELECT dependency_hash FROM claim_revisions WHERE claim_id=? AND revision=1').get('claim:a').dependency_hash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  const r1 = publisher.commit({ patchId: 'patch:r1', approvedOpIds: ['op:r1'] })
  const st = publisher.stateAt(r1.releaseId)
  close()
  return { vulnerable: st.claims['claim:a']?.lifecycle_status !== 'published' || !Array.isArray(st.bindings), keys: Object.keys(st) }
})

// ---------- 范围语义 ----------
run('P8-valueSubset-direction', '父类结论不得被单子类前提覆盖', () => {
  const anc = (v) => ({ 'ind:child': ['ind:parent'], 'ind:parent': [] }[v] ?? [])
  const C = { dimensions: { industry: { status: 'specified', values: ['ind:parent'] } } }
  const P = [{ dimensions: { industry: { status: 'specified', values: ['ind:child'] } } }]
  const exp = isExpansion(C, P, anc).expansion
  return { vulnerable: exp !== true, expansion: exp }
})

run('P8b-conditions-validtime-ignored', '条件/时效放宽判扩张', () => {
  const base = { dimensions: { industry: { status: 'specified', values: ['ind:x'] } } }
  const P = [{ ...base, conditions: [{ field: 'size', op: 'eq', value: 'large' }] }]
  const exp = isExpansion({ ...base, conditions: [] }, P, () => []).expansion
  return { vulnerable: exp !== true, expansion: exp }
})

// ---------- 复用判定 ----------
run('P9-outcome-cross-run', '别的 Run 的 receipt 不得让本 Run 误判 reuse_only', () => {
  const { db, close } = setup()
  db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,?,?,?)`)
    .run('run:other', WS, 'task:p2a1', 1, 'release:genesis', T0)
  const ret = createRetrieval({ db, workspaceId: WS })
  ret.noChangeReceipt({ runId: 'run:other', patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: 'k:other', payloadDigest: sha('nc') })
  const outcome = ret.outcomeForRun(RUN)
  close()
  return { vulnerable: outcome === 'reuse_only', outcome }
})

// ---------- 生命周期写入 ----------
run('P11-lifecycle-update-unbound', 'op 声明 revision 与库中不符 → CONFLICT', () => {
  const ctx = baseCtx({ claimOpts: { revision: 2 }, ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') }] })
  gate(ctx, { revision: 2 })
  const r = expectCode(() => ctx.publisher().commit({ patchId: 'patch:p1', approvedOpIds: ['op:1'] }), 'CONFLICT')
  ctx.close()
  return { vulnerable: !r.ok, ...r }
})

const vulnerable = results.filter(r => r.vulnerable)
console.log(`\n${vulnerable.length}/${results.length} probes reproduced a defect (expected 0 after fixes).`)
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ date: '2026-12-01', total: results.length, vulnerable: vulnerable.length, results }, null, 2))
}
