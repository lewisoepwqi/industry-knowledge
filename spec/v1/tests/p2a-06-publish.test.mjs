// P2a-06 publish seam — contracts/publish-transaction.md §2（G6 事务顺序）
// P2a.1 后：commit() 只接受 patchId + approvedOpIds；门禁/审核/闭包从 DB 事实读取。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createGateRunner } from '../../../src/core/gates.mjs'
import { createPublisher } from '../../../src/core/publish.mjs'
import {
  T0, WS, RUN, sha, addScope, addClaim, addPatch, recordBoundGates, addEvidenceBundle, addBinding,
} from './p2a1/fixture.mjs'

const TASK = 'task:test'

function setup({ path = ':memory:' } = {}) {
  const { db, close } = openStore(path)
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  addScope(db)
  const c1 = addClaim(db, 'claim:c1')
  const c2 = addClaim(db, 'claim:c2')
  const p = addPatch(db, {
    patchId: 'patch:p1',
    ops: [
      { opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1') },
      { opId: 'op:2', targetId: 'claim:c2', expectedRevision: 1, payloadHash: sha('op2') },
    ],
  })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, c1, c2, p, gates, publisher }
}

function gateAll(gates, p, claims, base = 'release:genesis') {
  for (const op of p.ops) {
    recordBoundGates(gates, {
      claimId: op.targetId, revision: op.expectedRevision,
      payloadHash: op.payloadHash, dependencyHash: claims[op.targetId],
      policyHash: p.policyHash, baseReleaseId: base,
    })
  }
}
function commit(publisher, p, ids = ['op:1', 'op:2'], over = {}) {
  return publisher.commit({ patchId: p.patchId, approvedOpIds: ids, ...over })
}

// ---------- PT-02 / L0-PUB-R1：步骤 0 幂等前置 ----------
test('PT-02 同 key 重放：返回原 receipt 且 replayed=true，不因 base 前移误报 STALE_BASE', () => {
  const { db, close, c1, c2, p, gates, publisher } = setup()
  gateAll(gates, p, { 'claim:c1': c1.dependencyHash, 'claim:c2': c2.dependencyHash })
  const first = commit(publisher, p)
  assert.equal(first.replayed, false)
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 2)
  const second = commit(publisher, p)
  assert.equal(second.replayed, true)
  assert.equal(second.receiptId, first.receiptId)
  assert.equal(second.releaseId, first.releaseId)
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 2)
  close()
})

test('PT-04 同 key 不同 op 子集 → IDEMPOTENCY_CONFLICT', () => {
  const { close, c1, c2, p, gates, publisher } = setup()
  gateAll(gates, p, { 'claim:c1': c1.dependencyHash, 'claim:c2': c2.dependencyHash })
  const first = commit(publisher, p)
  assert.throws(() => commit(publisher, p, ['op:1'], { idempotencyKey: first.idempotencyKey }),
    (e) => e.code === 'IDEMPOTENCY_CONFLICT')
  close()
})

// ---------- PT-06 / STALE_BASE ----------
test('PT-06 期望 base 与当前指针不符 → STALE_BASE，无 release 行', () => {
  const { db, close, c1, c2, p, gates, publisher } = setup()
  gateAll(gates, p, { 'claim:c1': c1.dependencyHash, 'claim:c2': c2.dependencyHash })
  commit(publisher, p)
  const stale = addPatch(db, {
    patchId: 'patch:stale', baseReleaseId: 'release:genesis',
    ops: [{ opId: 'op:s', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op-s') }],
  })
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: stale.ops[0].payloadHash,
    dependencyHash: c1.dependencyHash, policyHash: stale.policyHash, baseReleaseId: 'release:genesis',
  })
  const before = db.prepare('SELECT count(*) n FROM releases').get().n
  assert.throws(() => publisher.commit({ patchId: 'patch:stale', approvedOpIds: ['op:s'] }), (e) => e.code === 'STALE_BASE')
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, before)
  close()
})

// ---------- PT-01：并发 ----------
test('PT-01 两连接同 base 并发 → 一个成功、一个 STALE_BASE', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-p2a06-'))
  const path = join(dir, 'k.sqlite')
  const a = setup({ path })
  gateAll(a.gates, a.p, { 'claim:c1': a.c1.dependencyHash, 'claim:c2': a.c2.dependencyHash })
  const p2 = addPatch(a.db, {
    patchId: 'patch:p2',
    ops: [{ opId: 'op:p2', targetId: 'claim:c1', expectedRevision: 1, payloadHash: sha('op1-p2') }],
  })
  recordBoundGates(a.gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p2.ops[0].payloadHash,
    dependencyHash: a.c1.dependencyHash, policyHash: p2.policyHash, baseReleaseId: 'release:genesis',
  })
  commit(a.publisher, a.p)
  const db2 = new DatabaseSync(path)
  db2.exec('PRAGMA foreign_keys=ON'); db2.exec('PRAGMA busy_timeout=5000')
  const pub2 = createPublisher({ db: db2, workspaceId: WS, clock: () => T0 })
  let code = null
  try { pub2.commit({ patchId: 'patch:p2', approvedOpIds: ['op:p2'] }) } catch (e) { code = e.code }
  assert.equal(code, 'STALE_BASE')
  assert.equal(a.db.prepare('SELECT count(*) n FROM releases').get().n, 2)
  db2.close(); a.close()
})

// ---------- PT-03：闭包不可用 → 回滚 ----------
test('PT-03 闭包成员不可用 → 回滚：无 release 行、指针未变', () => {
  const { db, close, c1, p, gates, publisher } = setup()
  // 给 c1 一条真实存在但 status=rejected 的 supports 绑定 → 闭包不可用
  const e = addEvidenceBundle(db, { suffix: 'x', status: 'rejected' })
  db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,recorded_at,independent_support) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('binding:rej', 1, WS, 'claim:c1', 1, e.evidenceId, 'supports', 'direct', 'exact', T0, T0, 1)
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c1.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  const beforePtr = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id
  assert.throws(() => publisher.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] }),
    (e2) => e2.code === 'CLOSURE_SEED_UNAVAILABLE' || e2.code === 'CLOSURE_MEMBER_NOT_FOUND')
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 1)
  assert.equal(db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id, beforePtr)
  close()
})

// ---------- PT-12：patch 被篡改 ----------
test('PT-12 patch content_hash 被篡改 → PATCH_HASH_MISMATCH', () => {
  const { db, close, c1, p, gates, publisher } = setup()
  db.prepare('UPDATE patches SET content_hash=? WHERE patch_id=?').run(sha('tampered'), p.patchId)
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c1.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  assert.throws(() => publisher.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] }), (e) => e.code === 'PATCH_HASH_MISMATCH')
  close()
})

// ---------- PT-09：部分发布 ----------
test('PT-09 只批准子集：release_members 只含已批准 claim，其余保持 verified', () => {
  const { db, close, c1, p, gates, publisher } = setup()
  recordBoundGates(gates, {
    claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash,
    dependencyHash: c1.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis',
  })
  const r = publisher.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] })
  const ids = db.prepare("SELECT member_id FROM release_members WHERE release_id=? AND member_kind='claim'").all(r.releaseId).map(x => x.member_id)
  assert.deepEqual(ids, ['claim:c1'])
  assert.equal(db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=?').get('claim:c1').lifecycle_status, 'published')
  assert.equal(db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=?').get('claim:c2').lifecycle_status, 'verified')
  close()
})

test('PT-07 提交成功后 publish_guard 已清理；claims 只在事务内被写为 published', () => {
  const { db, close, c1, c2, p, gates, publisher } = setup()
  gateAll(gates, p, { 'claim:c1': c1.dependencyHash, 'claim:c2': c2.dependencyHash })
  commit(publisher, p)
  assert.equal(db.prepare('SELECT count(*) n FROM publish_guard').get().n, 0)
  assert.throws(() => db.prepare('UPDATE claims SET lifecycle_status=? WHERE claim_id=?').run('deprecated', 'claim:c1'), /只能由发布事务写入/)
  close()
})

test('PT-08 published 需 maturity ≥ K1：K0 子集被拒绝', () => {
  const { db, close } = setup()
  const c = addClaim(db, 'claim:k0', { maturity: 'K0' })
  const p = addPatch(db, { patchId: 'patch:k0', ops: [{ opId: 'op:k0', targetId: 'claim:k0', expectedRevision: 1, payloadHash: sha('op-k0') }] })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  recordBoundGates(gates, { claimId: 'claim:k0', revision: 1, payloadHash: p.ops[0].payloadHash, dependencyHash: c.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  assert.throws(() => publisher.commit({ patchId: 'patch:k0', approvedOpIds: ['op:k0'] }), (e) => e.code === 'MATURITY_BELOW_K1')
  close()
})

test('PT-11 闭包不完整（前提未发布）→ CLOSURE_SEED_UNAVAILABLE', () => {
  const { db, close, p, gates, publisher } = setup()
  // c1 依赖一个未发布的前提 claim:p
  addClaim(db, 'claim:p', { lifecycle: 'verified' })
  db.prepare('UPDATE claim_revisions SET derivation_json=? WHERE claim_id=? AND revision=1')
    .run(JSON.stringify({ method: 'synthesis', premises: [{ claim_id: 'claim:p', revision: 1 }] }), 'claim:c1')
  const c1 = { dependencyHash: sha('dep:claim:c1:1') }
  recordBoundGates(gates, { claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash, dependencyHash: c1.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  assert.throws(() => publisher.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] }),
    (e) => e.code === 'CLOSURE_SEED_UNAVAILABLE')
  close()
})

// ---------- RLM-01/02：stateAt 折叠 ----------
test('RLM-01/02 stateAt(R1) 不含 R2 内容；两次计算结果 byte-equal', () => {
  const { db, close, c1, c2, p, gates, publisher } = setup()
  recordBoundGates(gates, { claimId: 'claim:c1', revision: 1, payloadHash: p.ops[0].payloadHash, dependencyHash: c1.dependencyHash, policyHash: p.policyHash, baseReleaseId: 'release:genesis' })
  const r1 = publisher.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] })
  const p3 = addPatch(db, { patchId: 'patch:p3', baseReleaseId: r1.releaseId, ops: [{ opId: 'op:3', targetId: 'claim:c2', expectedRevision: 1, payloadHash: sha('op3') }] })
  recordBoundGates(gates, { claimId: 'claim:c2', revision: 1, payloadHash: p3.ops[0].payloadHash, dependencyHash: c2.dependencyHash, policyHash: p3.policyHash, baseReleaseId: r1.releaseId })
  const r2 = publisher.commit({ patchId: 'patch:p3', approvedOpIds: ['op:3'] })
  const s1 = publisher.stateAt(r1.releaseId)
  assert.deepEqual(Object.keys(s1.claims), ['claim:c1'])
  assert.deepEqual(publisher.stateAt(r1.releaseId), s1)
  const s2 = publisher.stateAt(r2.releaseId)
  assert.deepEqual(Object.keys(s2.claims).sort(), ['claim:c1', 'claim:c2'])
  close()
})

test('RLM-04 链断裂（无法回溯到 genesis）→ fail-closed', () => {
  const { db, close, p, publisher } = setup()
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('release:orphan', WS, 9, T0, p.patchId, '[]', '{}', '1.0.0', '1.2.0', 'p1', sha('orphan'), T0)
  assert.throws(() => publisher.stateAt('release:orphan'), (e) => e.code === 'CHAIN_BROKEN' || e.code === 'REBUILD_MISMATCH')
  close()
})

test('K03 同范围冲突反例保留旧发布，G3 待解时提交被拒', async () => {
  const { createReleaseView } = await import('../../../src/core/release-view.mjs')
  const { db, close, c1, p, gates, publisher } = setup()
  try {
    gateAll(gates, p, { 'claim:c1': c1.dependencyHash, 'claim:c2': sha('unused') })
    const first = commit(publisher, p, ['op:1'])
    const before = createReleaseView({ db, workspaceId: WS }).stateAt(first.releaseId)
    const prior = db.prepare('SELECT expression_json,scope_id,polarity FROM claim_revisions WHERE claim_id=? AND revision=1').get('claim:c1')
    assert.equal(prior.polarity, 'positive')
    const conflict = addClaim(db, 'claim:opposite', {
      scopeId: prior.scope_id, expression: JSON.parse(prior.expression_json), polarity: 'negative',
    })
    const proposal = addPatch(db, { patchId: 'patch:opposite', baseReleaseId: first.releaseId,
      ops: [{ opId: 'op:opposite', targetId: conflict.claimId, expectedRevision: 1, payloadHash: sha('opposite') }] })
    const info = { runId: RUN, stage: 'S06', subjectKind: 'claim', subjectId: conflict.claimId, subjectRevision: 1,
      policyVersion: 'p1', policyHash: proposal.policyHash, payloadHash: proposal.ops[0].payloadHash,
      dependencyHash: conflict.dependencyHash, baseReleaseId: first.releaseId }
    for (const gateId of ['G0', 'G1', 'G2', 'G4']) gates.evaluateGate({
      ...info, gateId, checks: [{ check_id: 'control', status: 'pass' }],
    })
    const blocked = gates.evaluateGate({ ...info, gateId: 'G3', primaryReasonCode: 'unresolved_conflict',
      checks: [{ check_id: 'same_scope_opposite_polarity', status: 'fail' }] })
    assert.equal(blocked.verdict, 'disputed')
    assert.throws(() => publisher.commit({ patchId: proposal.patchId, approvedOpIds: ['op:opposite'] }),
      error => error.code === 'PUBLISHABLE_REQUIRED' && /G3/.test(error.message))
    assert.equal(db.prepare('SELECT release_id AS id FROM current_release WHERE workspace_id=?').get(WS).id, first.releaseId)
    assert.deepEqual(createReleaseView({ db, workspaceId: WS }).stateAt(first.releaseId), before)
    assert.equal(db.prepare('SELECT count(*) AS n FROM releases WHERE workspace_id=?').get(WS).n, 2)
  } finally {
    close()
  }
})
