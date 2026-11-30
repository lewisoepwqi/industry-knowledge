// P2a-06 publish seam — contracts/publish-transaction.md §2（G6 事务顺序）+ release-model.md §3/§4
// 被测公共接口：src/core/publish.mjs 的 createPublisher（commit / stateAt）
// 纪律：步骤 0 幂等前置（先于 base 校验）；CAS 指针；任何失败回滚无孤儿 release；只认显式 gate pass。
// 注：releases 表无 release_kind 列（advisory 发布通道属 Q3 延期项）→ 本阶段只实现 reference 通道，已登记。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createGateRunner } from '../../../src/core/gates.mjs'
import { createClosureEngine } from '../../../src/core/closure.mjs'
import { createPublisher } from '../../../src/core/publish.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const sha = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex')

function setup({ path = ':memory:' } = {}) {
  const { db, close } = openStore(path)
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:s1', WS, '{}', '{}', '{}', sha('scope'), T0)
  for (const id of ['claim:c1', 'claim:c2']) {
    db.prepare(`INSERT INTO claims(claim_id,workspace_id,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`)
      .run(id, WS, 'descriptive', 'positive', 'actual', 'scope:s1', 'direct_extraction', T0, T0)
    db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, 1, WS, 'descriptive', '{}', 'positive', 'actual', 'scope:s1', '{}', '{}', sha(id), '1.0.0', '1.2.0', T0)
  }
  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run('patch:p1', WS, RUN, 'release:genesis', '1.0.0', '1.2.0', 'p1', T0, sha('patch:p1'), 'verified')
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  const closures = createClosureEngine({ db, workspaceId: WS, clock: () => T0 })
  const publisher = createPublisher({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, gates, closures, publisher }
}

function addPatch(db, patchId, baseReleaseId) {
  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(patchId, WS, RUN, baseReleaseId, '1.0.0', '1.2.0', 'p1', T0, sha(patchId), 'verified')
}
function passGates(gates, claimId, stage = 'S06') {
  for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
    gates.evaluateGate({ runId: RUN, stage, gateId: g, subjectKind: 'claim', subjectId: claimId, subjectRevision: 1, policyVersion: 'p1', checks: [{ check_id: 'ok', status: 'pass' }] })
  }
}
function baseCommit(over = {}) {
  return {
    patchId: 'patch:p1',
    approvedOps: [
      { opId: 'op:1', kind: 'propose_claim_revision', claimId: 'claim:c1', claimRevision: 1, expectedRevision: 1, payloadHash: sha('op1'), maturity: 'K2' },
      { opId: 'op:2', kind: 'propose_claim_revision', claimId: 'claim:c2', claimRevision: 1, expectedRevision: 1, payloadHash: sha('op2'), maturity: 'K2' },
    ],
    closure: {
      members: [
        { kind: 'claim', id: 'claim:c1', revision: 1 }, { kind: 'claim', id: 'claim:c2', revision: 1 },
        { kind: 'scope', id: 'scope:s1', revision: 0 },
      ],
      counterBindings: [], advisoryClaims: [], provisionalEntityIds: [],
    },
    policyVersion: 'p1', policyHash: sha('policy'), ontologyVersion: '1.0.0', predicateRegistryVersion: '1.2.0',
    publishedAt: T0, ...over,
  }
}

// ---------- PT-02 / L0-PUB-R1：步骤 0 幂等前置 ----------
test('PT-02 同 key 重放：返回原 receipt 且 replayed=true，不因 base 前移误报 STALE_BASE', () => {
  const { db, close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  const first = publisher.commit(baseCommit())
  assert.equal(first.replayed, false)
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 2) // genesis + 新 release
  // base 指针已前移，重放同一请求
  const second = publisher.commit(baseCommit())
  assert.equal(second.replayed, true)
  assert.equal(second.receiptId, first.receiptId)
  assert.equal(second.releaseId, first.releaseId)
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 2, '不得产生第二个 release')
  close()
})

test('PT-04 / R2 同 key 不同 payload → IDEMPOTENCY_CONFLICT', () => {
  const { close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  const first = publisher.commit(baseCommit())
  const bad = baseCommit({ approvedOps: [baseCommit().approvedOps[0]] })
  assert.throws(() => publisher.commit({ ...bad, idempotencyKey: first.idempotencyKey, payloadDigest: sha('other') }),
    (e) => e.code === 'IDEMPOTENCY_CONFLICT')
  close()
})

// ---------- PT-06 / STALE_BASE ----------
test('PT-06 期望 base 与当前指针不符 → STALE_BASE，无 release 行', () => {
  const { db, close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  publisher.commit(baseCommit())                       // 指针前移到 r2
  addPatch(db, 'patch:stale', 'release:genesis')       // 仍以 genesis 为 base 的旧 patch
  const before = db.prepare('SELECT count(*) n FROM releases').get().n
  assert.throws(
    () => publisher.commit(baseCommit({ patchId: 'patch:stale', closure: { members: [{ kind: 'claim', id: 'claim:c1', revision: 1 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] }, approvedOps: [baseCommit().approvedOps[0]] })),
    (e) => e.code === 'STALE_BASE',
  )
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, before)
  close()
})

// ---------- PT-01 / R3：并发 ----------
test('PT-01 两连接同 base 并发 → 一个成功、一个 STALE_BASE；release 行数=成功数', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-p2a06-'))
  const path = join(dir, 'k.sqlite')
  const a = setup({ path })
  passGates(a.gates, 'claim:c1'); passGates(a.gates, 'claim:c2')
  // 第二个 patch 基于同一 base（模拟两个 run 同 base 先后提交）
  a.db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run('patch:p2', WS, RUN, 'release:genesis', '1.0.0', '1.2.0', 'p1', T0, sha('patch:p2'), 'verified')
  a.publisher.commit(baseCommit()) // 连接 A 先提交，指针前移

  const db2 = new DatabaseSync(path)
  db2.exec('PRAGMA foreign_keys=ON'); db2.exec('PRAGMA busy_timeout=5000')
  const pub2 = createPublisher({ db: db2, workspaceId: WS, clock: () => T0 })
  let code = null
  try {
    pub2.commit(baseCommit({ patchId: 'patch:p2', approvedOps: [{ opId: 'op:1', kind: 'propose_claim_revision', claimId: 'claim:c1', claimRevision: 1, expectedRevision: 1, payloadHash: sha('op1-p2'), maturity: 'K2' }], closure: { members: [{ kind: 'claim', id: 'claim:c1', revision: 1 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] } }))
  } catch (e) { code = e.code }
  assert.equal(code, 'STALE_BASE', `第二个提交应 STALE_BASE，实际 ${code}`)
  assert.equal(a.db.prepare('SELECT count(*) n FROM releases').get().n, 2, 'release 行数 = genesis + 成功 1 次')
  assert.equal(a.db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id, a.db.prepare("SELECT release_id FROM releases WHERE seq=2").get().release_id)
  db2.close(); a.close()
})

// ---------- PT-03：步骤 7 中途失败回滚 ----------
test('PT-03 步骤 7 中途失败 → 回滚：无 release 行、指针未变', () => {
  const { db, close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  const beforePtr = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id
  const bad = baseCommit({ closure: { ...baseCommit().closure, counterBindings: [{ bindingId: 'binding:x', bindingRevision: 1, claimId: 'claim:c1', evidenceId: 'ev:x', relationship: 'supports' }] } })
  assert.throws(() => publisher.commit(bad), /contradicts|INVALID_COUNTER/)
  assert.equal(db.prepare('SELECT count(*) n FROM releases').get().n, 1, 'genesis 之外不得有 release')
  assert.equal(db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(WS).release_id, beforePtr)
  close()
})

// ---------- PT-12：patch 被改 ----------
test('PT-12 人工审核记录的 patch_hash 与现状不符 → PATCH_HASH_MISMATCH', () => {
  const { close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  assert.throws(
    () => publisher.commit(baseCommit({ reviewPatchHash: sha('different-patch') })),
    (e) => e.code === 'PATCH_HASH_MISMATCH',
  )
  close()
})

// ---------- PT-09：部分发布 ----------
test('PT-09 只批准子集：release_members 只含已批准 claim，其余仍 candidate', () => {
  const { db, close, gates, publisher } = setup()
  passGates(gates, 'claim:c1') // c2 未过门禁
  const r = publisher.commit(baseCommit({
    approvedOps: [baseCommit().approvedOps[0]],
    closure: { members: [{ kind: 'claim', id: 'claim:c1', revision: 1 }, { kind: 'scope', id: 'scope:s1', revision: 0 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] },
  }))
  const ids = db.prepare("SELECT member_id FROM release_members WHERE release_id=? AND member_kind='claim'").all(r.releaseId).map(x => x.member_id)
  assert.deepEqual(ids, ['claim:c1'])
  assert.equal(db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=?').get('claim:c1').lifecycle_status, 'published')
  assert.equal(db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=?').get('claim:c2').lifecycle_status, 'candidate')
  close()
})

test('PT-07 提交成功后 publish_guard 已清理；claims 只在事务内被写为 published', () => {
  const { db, close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  publisher.commit(baseCommit())
  assert.equal(db.prepare('SELECT count(*) n FROM publish_guard').get().n, 0)
  assert.throws(() => db.prepare('UPDATE claims SET lifecycle_status=? WHERE claim_id=?').run('deprecated', 'claim:c1'), /只能由发布事务写入/)
  close()
})

test('PT-08 published 需 maturity ≥ K1：K0 子集被拒绝', () => {
  const { close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  const ops = baseCommit().approvedOps.map(o => ({ ...o, maturity: 'K0' }))
  assert.throws(() => publisher.commit(baseCommit({ approvedOps: ops })), (e) => e.code === 'MATURITY_BELOW_K1' || /CHECK constraint failed|K1/.test(e.message))
  close()
})

test('PT-11 闭包不完整（缺已批准 claim）→ 拒绝', () => {
  const { close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  const closure = { members: [{ kind: 'claim', id: 'claim:c1', revision: 1 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] }
  assert.throws(() => publisher.commit(baseCommit({ closure })), (e) => e.code === 'CLOSURE_INCOMPLETE')
  close()
})

// ---------- RLM-01/02/04：stateAt 折叠 ----------
test('RLM-01/02 stateAt(R1) 不含 R2 内容；两次计算结果 byte-equal', () => {
  const { db, close, gates, publisher } = setup()
  passGates(gates, 'claim:c1'); passGates(gates, 'claim:c2')
  const r1 = publisher.commit(baseCommit({ approvedOps: [baseCommit().approvedOps[0]], closure: { members: [{ kind: 'claim', id: 'claim:c1', revision: 1 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] } }))
  addPatch(db, 'patch:p3', r1.releaseId)
  const r2 = publisher.commit(baseCommit({ patchId: 'patch:p3', approvedOps: [baseCommit().approvedOps[1]], closure: { members: [{ kind: 'claim', id: 'claim:c2', revision: 1 }], counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] } }))
  const s1 = publisher.stateAt(r1.releaseId)
  assert.deepEqual(Object.keys(s1.claims), ['claim:c1'])
  assert.deepEqual(publisher.stateAt(r1.releaseId), s1, '两次计算必须 byte-equal')
  const s2 = publisher.stateAt(r2.releaseId)
  assert.deepEqual(Object.keys(s2.claims).sort(), ['claim:c1', 'claim:c2'])
  close()
})

test('RLM-04 链断裂（无法回溯到 genesis）→ fail-closed', () => {
  const { db, close, publisher } = setup()
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('release:orphan', WS, 9, T0, 'patch:p1', '[]', '{}', '1.0.0', '1.2.0', 'p1', sha('orphan'), T0)
  assert.throws(() => publisher.stateAt('release:orphan'), (e) => e.code === 'REBUILD_MISMATCH' || e.code === 'CHAIN_BROKEN')
  close()
})