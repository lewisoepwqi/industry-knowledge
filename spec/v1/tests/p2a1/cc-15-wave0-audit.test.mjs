import test from 'node:test'
import assert from 'node:assert/strict'
import {
  setup, T0, WS, RUN, sha, addScope, addClaim, addEntity, addEvidenceBundle, addBinding, addPatch, gateAll,
} from './fixture.mjs'
import { createGateRunner, isExpansion } from '../../../../src/core/gates.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'

function prepareVerifiedClaim(db, gates, {
  claimId = 'claim:c1', suffix = '1', entityId = null, scopeId = 'scope:s1',
  expression = { text: '半导体封测 生产计划 排产' }, releaseKind = 'reference',
  derivationMethod = 'direct_extraction', derivation = {}, claimType = 'descriptive',
  patchId = 'patch:1', opId = 'op:1', baseReleaseId = 'release:genesis',
} = {}) {
  const c = addClaim(db, claimId, {
    scopeId, expression, derivationMethod, derivation, claimType,
  })
  if (releaseKind !== 'reference') {
    db.prepare('UPDATE claims SET release_kind=? WHERE claim_id=? AND workspace_id=?').run(releaseKind, claimId, WS)
  }
  const ev = addEvidenceBundle(db, { suffix })
  addBinding(db, { bindingId: `bind:${suffix}`, claimId, evidenceId: ev.evidenceId })
  const p = addPatch(db, {
    patchId, baseReleaseId,
    ops: [{ opId, targetId: claimId, expectedRevision: 1 }],
  })
  gateAll(gates, p, { [claimId]: c })
  return { c, ev, p }
}

test('A1: advisory claim 不得进入 reference release', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    const { p } = prepareVerifiedClaim(db, gates, { releaseKind: 'advisory' })
    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    assert.throws(
      () => pub.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] }),
      (e) => e.code === 'ADVISORY_NOT_ALLOWED_IN_REFERENCE',
    )
    const relCount = db.prepare("SELECT count(*) n FROM releases WHERE release_id<>'release:genesis'").get().n
    assert.equal(relCount, 0)
    const lc = db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=?').get('claim:c1').lifecycle_status
    assert.equal(lc, 'verified')
  } finally { close() }
})

test('A2: verification_decisions 绑定 patch_id/patch_hash 且采信真实 verdict', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    const { c, p } = prepareVerifiedClaim(db, gates)

    // 1) 同 patch_id + patch_hash 存在 verdict='reject' -> 即使 G0-G4 pass 也必须拒绝
    db.prepare(`INSERT INTO verifications(report_id,workspace_id,patch_id,patch_hash,base_release_id,policy_version,policy_hash,verifier_run_id,model_id,checked_at,report_json)
                VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run('rep:1', WS, p.patchId, p.patchHash, 'release:genesis', 'p1', p.policyHash, RUN, 'm1', T0, '{}')
    db.prepare(`INSERT INTO verification_decisions(decision_id,report_id,op_id,target_id,claim_id,revision,verdict,checks_json,dependency_hash,human_review_required)
                VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .run('dec:1', 'rep:1', 'op:1', 'claim:c1', 'claim:c1', 1, 'reject', '[]', c.dependencyHash, 0)

    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    assert.throws(
      () => pub.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] }),
      (e) => e.code === 'PUBLISHABLE_REQUIRED',
    )

    // 2) 旧 patch_hash 的 human_review_required=1 不得污染新 patch_hash 的 pass 报告
    db.prepare(`UPDATE verification_decisions SET verdict='pass', human_review_required=1 WHERE decision_id='dec:1'`).run()
    db.prepare(`UPDATE verifications SET patch_hash=? WHERE report_id='rep:1'`).run(sha('old-patch-hash'))

    db.prepare(`INSERT INTO verifications(report_id,workspace_id,patch_id,patch_hash,base_release_id,policy_version,policy_hash,verifier_run_id,model_id,checked_at,report_json)
                VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run('rep:2', WS, p.patchId, p.patchHash, 'release:genesis', 'p1', p.policyHash, RUN, 'm1', '2026-12-01T00:01:00Z', '{}')
    db.prepare(`INSERT INTO verification_decisions(decision_id,report_id,op_id,target_id,claim_id,revision,verdict,checks_json,dependency_hash,human_review_required)
                VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .run('dec:2', 'rep:2', 'op:1', 'claim:c1', 'claim:c1', 1, 'pass', '[]', c.dependencyHash, 0)

    const res = pub.commit({ patchId: p.patchId, approvedOpIds: ['op:1'] })
    assert.ok(res.releaseId)
  } finally { close() }
})

test('A3: createPublisher 传入词表闭包后，正常范围收窄不误判为扩张', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:parent', { industry: { status: 'specified', values: ['制造业'] } })
    addScope(db, 'scope:child', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })

    // 发布前提 claim（制造业）
    const pPrem = prepareVerifiedClaim(db, gates, {
      claimId: 'claim:prem', suffix: 'p', scopeId: 'scope:parent',
      patchId: 'patch:prem', opId: 'op:prem',
    })
    const closure = (v) => (v === '半导体封装测试' ? ['制造业'] : [])
    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0, closure })
    const r1 = pub.commit({ patchId: pPrem.p.patchId, approvedOpIds: ['op:prem'] })

    // 派生 claim（半导体封装测试 ⊂ 制造业），无人工审核 -> 应判为收窄而非扩张，低风险自动发布
    const cChild = addClaim(db, 'claim:child', {
      scopeId: 'scope:child',
      derivationMethod: 'synthesis',
      derivation: { method: 'synthesis', premises: [{ claim_id: 'claim:prem', revision: 1 }] },
    })
    const evC = addEvidenceBundle(db, { suffix: 'c' })
    addBinding(db, { bindingId: 'bind:c', claimId: 'claim:child', evidenceId: evC.evidenceId })
    const pChild = addPatch(db, {
      patchId: 'patch:child', baseReleaseId: r1.releaseId,
      ops: [{ opId: 'op:child', targetId: 'claim:child', expectedRevision: 1 }],
    })
    // gateAll 默认 baseReleaseId='release:genesis'，此处需绑定 r1.releaseId
    for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
      gates.evaluateGate({
        runId: RUN, stage: 'S06', gateId: g, subjectKind: 'claim', subjectId: 'claim:child',
        subjectRevision: 1, policyVersion: 'p1', policyHash: pChild.policyHash,
        payloadHash: pChild.ops[0].payloadHash, dependencyHash: cChild.dependencyHash,
        baseReleaseId: r1.releaseId, checks: [{ check_id: 'bound', status: 'pass' }],
      })
    }
    const r2 = pub.commit({ patchId: pChild.patchId, approvedOpIds: ['op:child'] })
    assert.ok(r2.releaseId)
  } finally { close() }
})

test('A4: 支持 add_entity 晋升 provisional 实体与 propose_deprecation 弃用已发布主张', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    addEntity(db, 'ent:juxin', { status: 'provisional', entityType: 'Company', canonicalName: '钜芯科技' })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })

    const c1 = addClaim(db, 'claim:c1', {
      scopeId: 'scope:s1',
      expression: { text: '钜芯科技在资材部下设计划科', subject: { entity_id: 'ent:juxin' } },
    })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: ev1.evidenceId })

    const p1 = addPatch(db, {
      patchId: 'patch:1', baseReleaseId: 'release:genesis',
      ops: [
        { opId: 'op:ent1', kind: 'add_entity', targetId: 'ent:juxin', expectedRevision: 1 },
        { opId: 'op:c1', kind: 'propose_claim_revision', targetId: 'claim:c1', expectedRevision: 1 },
      ],
    })
    gateAll(gates, p1, { 'claim:c1': c1 })

    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    const r1 = pub.commit({ patchId: p1.patchId, approvedOpIds: ['op:ent1', 'op:c1'] })
    assert.ok(r1.releaseId)

    const entRow = db.prepare('SELECT status, published_in_release_id FROM entities WHERE entity_id=?').get('ent:juxin')
    assert.equal(entRow.status, 'published')
    assert.equal(entRow.published_in_release_id, r1.releaseId)

    // R2: propose_deprecation 弃用 claim:c1
    const p2 = addPatch(db, {
      patchId: 'patch:2', baseReleaseId: r1.releaseId,
      ops: [{ opId: 'op:dep1', kind: 'propose_deprecation', targetId: 'claim:c1', expectedRevision: 1 }],
    })
    const r2 = pub.commit({ patchId: p2.patchId, approvedOpIds: ['op:dep1'] })
    assert.ok(r2.releaseId)
    assert.equal(db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=?').get('claim:c1').lifecycle_status, 'deprecated')
    assert.equal(pub.stateAt(r1.releaseId).claims['claim:c1'].lifecycle_status, 'published')
    assert.equal(pub.stateAt(r2.releaseId).claims['claim:c1'].lifecycle_status, 'deprecated')
  } finally { close() }
})

test('B1: 历史 release 视图检索不受后续活表 entities/claims 变更污染', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    addEntity(db, 'ent:e1', { status: 'published', entityType: 'Company', canonicalName: '气派科技' })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })

    const cPrem = addClaim(db, 'claim:prem', {
      scopeId: 'scope:s1', expression: { text: '气派科技独立计划部 营销中心' },
    })
    const evP = addEvidenceBundle(db, { suffix: 'p' })
    addBinding(db, { bindingId: 'bind:p', claimId: 'claim:prem', evidenceId: evP.evidenceId })

    const cChild = addClaim(db, 'claim:child', {
      scopeId: 'scope:s1',
      expression: { text: '封测生产排产', subject: { entity_id: 'ent:e1' } },
      derivationMethod: 'synthesis',
      derivation: { method: 'synthesis', premises: [{ claim_id: 'claim:prem', revision: 1 }] },
    })
    const evC = addEvidenceBundle(db, { suffix: 'c' })
    addBinding(db, { bindingId: 'bind:c', claimId: 'claim:child', evidenceId: evC.evidenceId })

    const p1 = addPatch(db, {
      patchId: 'patch:1', baseReleaseId: 'release:genesis',
      ops: [
        { opId: 'op:p', targetId: 'claim:prem', expectedRevision: 1 },
        { opId: 'op:c', targetId: 'claim:child', expectedRevision: 1 },
      ],
    })
    gateAll(gates, p1, { 'claim:prem': cPrem, 'claim:child': cChild })
    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    const r1 = pub.commit({ patchId: p1.patchId, approvedOpIds: ['op:p', 'op:c'] })

    // 模拟后续变更活表：把 ent:e1 改回 provisional，把 claim:prem 改为 superseded
    db.prepare('INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,?,?,?)').run(r1.releaseId, p1.patchId, T0)
    db.prepare("UPDATE entities SET status='provisional', published_in_release_id=NULL WHERE entity_id='ent:e1'").run()
    db.prepare("UPDATE claims SET lifecycle_status='superseded' WHERE claim_id='claim:prem'").run()
    db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()

    const ret = createRetrieval({ db, workspaceId: WS })
    // 通过前提文本「营销中心」检索 R1 下的 claim:child，必须仍能命中
    const res = ret.search({ query: '营销中心', releaseSelector: { kind: 'exact', value: r1.releaseId } })
    assert.ok(res.items.some(i => i.claimId === 'claim:child'), '历史 release 视图不应受活表变更污染')
  } finally { close() }
})

test('B2: entity_revisions.aliases_json 参与检索且返回 matchedEntities', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    addEntity(db, 'ent:osat', { status: 'published', entityType: 'Company', canonicalName: '长电科技' })
    db.prepare(`INSERT INTO entity_revisions(entity_id,revision,workspace_id,entity_type,canonical_name,aliases_json,ontology_version,recorded_at)
                VALUES(?,?,?,?,?,?,?,?)`)
      .run('ent:osat', 1, WS, 'Company', '长电科技', JSON.stringify(['OSAT龙头', 'JCET']), '1.0.0', T0)

    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    const c1 = addClaim(db, 'claim:c1', {
      scopeId: 'scope:s1',
      expression: { text: '设有生产企划部', subject: { entity_id: 'ent:osat' } },
    })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:c1', evidenceId: ev1.evidenceId })
    const p1 = addPatch(db, {
      patchId: 'patch:1', baseReleaseId: 'release:genesis',
      ops: [{ opId: 'op:1', targetId: 'claim:c1', expectedRevision: 1 }],
    })
    gateAll(gates, p1, { 'claim:c1': c1 })
    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    pub.commit({ patchId: p1.patchId, approvedOpIds: ['op:1'] })

    const ret = createRetrieval({ db, workspaceId: WS })
    const res = ret.search({ query: 'JCET' })
    assert.equal(res.items.length, 1)
    assert.equal(res.items[0].claimId, 'claim:c1')
    assert.deepEqual(res.items[0].matchedEntities, [{ entityId: 'ent:osat', canonicalName: '长电科技' }])
  } finally { close() }
})

test('B4: isExpansion 结论省略前提已指定维度时判扩张', () => {
  const P = { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] }, region: { status: 'specified', values: ['CN'] } } }
  const C = { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] } } }
  const res = isExpansion(C, [P])
  assert.equal(res.expansion, true)
  assert.ok(res.hits.some(h => h.dimension === 'region' && h.kind === 'dimension_omitted'))
})
