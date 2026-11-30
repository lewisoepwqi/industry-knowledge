// P2a-05 closure seam — contracts/closure.md（V/H 分离、最小不动点、拒绝传播、环、rebuild）
// 被测公共接口：src/core/closure.mjs 的 NODE_KINDS / createClosureEngine（computeValidityClosure /
//                detectClaimCycles / recordReleaseClosure / rebuildView）
// 纪律：contradicts 不进有效性闭包 V，但必须进 release_counter_bindings（H）；反证不得丢失 (III.4)。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import {
  NODE_KINDS, createClosureEngine,
} from '../../../src/core/closure.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const H = (c) => 'sha256:' + c.repeat(64)

function setup() {
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0 })
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run('scope:s1', WS, '{}', '{}', '{}', H('0'), T0)
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('release:r1', WS, 2, T0, 'patch:genesis', '[]', '{}', '1.0.0', '1.2.0', 'p1', H('1'), T0)
  const closures = createClosureEngine({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, closures }
}

// claim 对象构造器：只含闭包算子需要的字段
function claim(id, opts = {}) {
  return {
    claim_id: id,
    revision: opts.revision ?? 1,
    scope_id: 'scope:s1',
    derivation: { premises: opts.premises ?? [], inference_id: opts.inferenceId ?? null },
    expression: { triple: { subject: 'ent:e1', predicate: 'executes', object: 'ent:e2' } },
    evidence_bindings: opts.bindings ?? [],
  }
}
const b = (id, relationship = 'supports', snapshot = 'snap:1') => ({
  binding_id: 'binding:' + id, revision: 1, evidence_id: 'ev:' + id, relationship,
  directness: 'direct', scope_match: 'exact', snapshot_id: snapshot,
})

// ---------- 节点与边 ----------
test('CL-01 NODE_KINDS 恰为契约 9 类；release_members CHECK 拒绝旧写法', () => {
  assert.deepEqual([...NODE_KINDS].sort(), ['binding', 'claim', 'entity', 'evidence', 'inference', 'predicate', 'scope', 'snapshot', 'taxonomy_concept'])
  const { db, close } = setup()
  assert.throws(() => db.prepare(`INSERT INTO release_members(release_id,member_kind,member_id,workspace_id,added_at) VALUES(?,?,?,?,?)`)
    .run('release:r1', 'evidence_binding', 'x', WS, T0), /CHECK constraint failed/)
  close()
})

test('有效性闭包只走 supports/qualifies/contextualizes；contradicts 不成为依赖边', () => {
  const { close, closures } = setup()
  const claims = {
    'claim:a': claim('claim:a', { bindings: [b('b1', 'supports'), b('b2', 'contradicts')] }),
  }
  const avail = () => true
  const r = closures.computeValidityClosure({ seeds: [{ claimId: 'claim:a', revision: 1 }], getClaim: (id) => claims[id], availability: avail })
  const bindingIds = r.members.filter(m => m.kind === 'binding').map(m => m.id)
  assert.ok(bindingIds.includes('binding:b1'))
  assert.ok(!bindingIds.includes('binding:b2'), 'contradicts 不得进入有效性闭包')
  close()
})

// ---------- CL-02 环 ----------
test('CL-02 前提环 → CYCLE_IN_CLOSURE，整个 patch 拒绝', () => {
  const { close, closures } = setup()
  const claims = {
    'claim:x': claim('claim:x', { premises: [{ claim_id: 'claim:y', revision: 1 }] }),
    'claim:y': claim('claim:y', { premises: [{ claim_id: 'claim:x', revision: 1 }] }),
  }
  const cyc = closures.detectClaimCycles({ claimIds: ['claim:x', 'claim:y'], getClaim: (id) => claims[id] })
  assert.equal(cyc, 'CYCLE_IN_CLOSURE')
  assert.throws(
    () => closures.computeValidityClosure({ seeds: [{ claimId: 'claim:x', revision: 1 }], getClaim: (id) => claims[id], availability: () => true }),
    (e) => e.code === 'CYCLE_IN_CLOSURE',
  )
  close()
})

// ---------- 拒绝传播 ----------
test('拒绝传播：前提不可用 → 依赖它的 claim 被移除（WF08）', () => {
  const { close, closures } = setup()
  const claims = {
    'claim:derived': claim('claim:derived', { premises: [{ claim_id: 'claim:base', revision: 1 }] }),
    'claim:base': claim('claim:base'),
  }
  const avail = (n) => !(n.kind === 'claim' && n.id === 'claim:base')
  const r = closures.computeValidityClosure({ seeds: [{ claimId: 'claim:derived', revision: 1 }], getClaim: (id) => claims[id], availability: avail })
  const ids = r.members.map(m => m.id)
  assert.ok(!ids.includes('claim:derived'), '依赖被拒前提的 claim 必须被移除')
  assert.ok(r.removed.some(x => x.id === 'claim:derived'))
  close()
})

test('CL-05 provisional 实体成员标 member_state=provisional，不进 published 部分', () => {
  const { db, close, closures } = setup()
  closures.recordReleaseClosure({
    releaseId: 'release:r1',
    closure: { members: [{ kind: 'entity', id: 'ent:provisional_x', revision: 1, state: 'provisional' }] },
    counterBindings: [], advisoryClaims: [], provisionalEntityIds: ['ent:provisional_x'],
  })
  const row = db.prepare("SELECT member_state FROM release_members WHERE member_kind='entity' AND member_id=?").get('ent:provisional_x')
  assert.equal(row.member_state, 'provisional')
  close()
})

// ---------- CL-03 / CLOS-C1..C3：V/H 分离 ----------
test('CLOS-C1 带 contradicts 的 claim 可发布；反证写入 release_counter_bindings 且不阻断', () => {
  const { db, close, closures } = setup()
  const cl = claim('claim:c', { bindings: [b('bs', 'supports'), b('bc', 'contradicts')] })
  const r = closures.computeValidityClosure({ seeds: [{ claimId: 'claim:c', revision: 1 }], getClaim: () => cl, availability: () => true })
  assert.ok(r.members.some(m => m.kind === 'claim' && m.id === 'claim:c'), '反证不得阻断发布')
  closures.recordReleaseClosure({
    releaseId: 'release:r1',
    closure: r,
    counterBindings: [{ bindingId: 'binding:bc', bindingRevision: 1, claimId: 'claim:c', evidenceId: 'ev:bc', relationship: 'contradicts', snapshotId: 'snap:1' }],
    advisoryClaims: [], provisionalEntityIds: [],
  })
  const n = db.prepare('SELECT count(*) n FROM release_counter_bindings WHERE release_id=?').get('release:r1').n
  assert.equal(n, 1)
  close()
})

test('CLOS-C2 rebuildView 能列出该反证（CQ14），且只读 release 域数据', () => {
  const { close, closures } = setup()
  const cl = claim('claim:c', { bindings: [b('bs', 'supports'), b('bc', 'contradicts')] })
  const r = closures.computeValidityClosure({ seeds: [{ claimId: 'claim:c', revision: 1 }], getClaim: () => cl, availability: () => true })
  closures.recordReleaseClosure({
    releaseId: 'release:r1', closure: r,
    counterBindings: [{ bindingId: 'binding:bc', bindingRevision: 1, claimId: 'claim:c', evidenceId: 'ev:bc', relationship: 'contradicts', snapshotId: 'snap:1' }],
    advisoryClaims: [], provisionalEntityIds: [],
  })
  const view = closures.rebuildView('release:r1')
  assert.equal(view.counterBindings.length, 1)
  assert.equal(view.counterBindings[0].bindingId, 'binding:bc')
  close()
})

test('CLOS-C3 advisory claim 不进 published 成员，只进 release_advisory_claims', () => {
  const { db, close, closures } = setup()
  closures.recordReleaseClosure({
    releaseId: 'release:r1',
    closure: { members: [{ kind: 'claim', id: 'claim:pub', revision: 1 }] },
    counterBindings: [],
    advisoryClaims: [{ claimId: 'claim:adv', revision: 1 }],
    provisionalEntityIds: [],
  })
  const members = db.prepare("SELECT member_id FROM release_members WHERE release_id=? AND member_kind='claim'").all('release:r1').map(r => r.member_id)
  assert.deepEqual(members, ['claim:pub'])
  const adv = db.prepare('SELECT claim_id FROM release_advisory_claims WHERE release_id=?').all('release:r1').map(r => r.claim_id)
  assert.deepEqual(adv, ['claim:adv'])
  close()
})

// ---------- CL-06 与 rebuild ----------
test('CL-06 closure_refs 键集与 release.schema.json 权威一致（恰 7 键），成员可按 kind 导出', () => {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
  const schema = JSON.parse(readFileSync(join(ROOT, 'spec/v1/schemas/release.schema.json'), 'utf8'))
  const authoritative = Object.keys(schema.$defs.closure_refs.properties).sort()

  const { close, closures } = setup()
  const members = [
    { kind: 'claim', id: 'claim:a', revision: 2 },
    { kind: 'scope', id: 'scope:s1', revision: 0 },
    { kind: 'binding', id: 'binding:b1', revision: 1 },
    { kind: 'snapshot', id: 'snap:1', revision: 0 },
  ]
  const rec = closures.recordReleaseClosure({
    releaseId: 'release:r1', closure: { members },
    counterBindings: [{ bindingId: 'binding:cx', bindingRevision: 1, claimId: 'claim:a', evidenceId: 'ev:cx', relationship: 'contradicts' }],
    advisoryClaims: [], provisionalEntityIds: [],
  })
  assert.deepEqual(Object.keys(rec.closureRefs).sort(), authoritative, 'closure_refs 键集必须与 schema 一致')
  assert.deepEqual(rec.closureRefs.scope_ids, ['scope:s1@0'])
  assert.deepEqual(rec.closureRefs.evidence_binding_ids, ['binding:b1@1'])
  assert.deepEqual(rec.closureRefs.counter_binding_ids, ['binding:cx@1'])
  const view = closures.rebuildView('release:r1')
  const kinds = [...new Set(view.members.map(m => m.kind))].sort()
  assert.deepEqual(kinds, ['binding', 'claim', 'scope', 'snapshot'])
  close()
})

test('CL-04 rebuild_view(R1) 不含 R2 成员；同 release 两次重建 byte-equal', () => {
  const { db, close, closures } = setup()
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('release:r2', WS, 3, T0, 'patch:genesis', '[]', '{}', '1.0.0', '1.2.0', 'p1', H('2'), T0)
  closures.recordReleaseClosure({ releaseId: 'release:r1', closure: { members: [{ kind: 'claim', id: 'claim:r1only', revision: 1 }] }, counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] })
  closures.recordReleaseClosure({ releaseId: 'release:r2', closure: { members: [{ kind: 'claim', id: 'claim:r2only', revision: 1 }] }, counterBindings: [], advisoryClaims: [], provisionalEntityIds: [] })
  const v1 = closures.rebuildView('release:r1')
  assert.deepEqual(v1.members.map(m => m.id), ['claim:r1only'])
  assert.deepEqual(closures.rebuildView('release:r1'), v1, '两次重建必须 byte-equal')
  close()
})