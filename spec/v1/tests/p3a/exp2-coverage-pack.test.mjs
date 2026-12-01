import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, T0, WS, addScope, addClaim, addEvidenceBundle, addBinding, addPatch, gateAll } from '../p2a1/fixture.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { computeFourCoverages } from '../../../../src/core/coverage-v3.mjs'
import { exportKnowledgePack } from '../../../../src/core/knowledge-pack.mjs'

test('EXP2: 四套覆盖率独立递增、互不混用，高风险 pending_review 不计入 publishedCoverage', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:osat-product', {
      industry: { status: 'specified', values: ['半导体封装测试'] },
      business_model: { status: 'specified', values: ['自营产品'] },
    })
    addScope(db, 'scope:osat-foundry', {
      industry: { status: 'specified', values: ['半导体封装测试'] },
      business_model: { status: 'specified', values: ['代工服务'] },
    })

    const slots = [
      { slotId: 'S-01', required: true },
      { slotId: 'S-05', question: '气派科技设有计划部', required: true },
      { slotId: 'S-06', required: true },
      { slotId: 'S-07', required: false }, // optional 不计入分母
    ]

    // 1) S-01 只有 candidate + admitted evidence，尚未过门禁
    addClaim(db, 'claim:s01', {
      scopeId: 'scope:osat-product',
      lifecycle: 'candidate',
      expression: { text: '华润微产品板块由综合计划部统筹', slot_id: 'S-01' },
    })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:s01', evidenceId: ev1.evidenceId })

    const cov1 = computeFourCoverages({ db, workspaceId: WS, slots })
    assert.equal(cov1.evidenceCoverage.covered, 1)
    assert.equal(cov1.candidateCoverage.covered, 1)
    assert.equal(cov1.verifiedCoverage.covered, 0)
    assert.equal(cov1.publishedCoverage.covered, 0)

    // 2) S-05（低风险 descriptive）过门禁并发布；S-06（高风险 normative）过 G1-G4 但无人工审核停在 pending_review
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    const c5 = addClaim(db, 'claim:s05', {
      scopeId: 'scope:osat-product',
      lifecycle: 'verified',
      expression: { text: '气派科技设有独立计划部', slot_id: 'S-05' },
    })
    const ev5 = addEvidenceBundle(db, { suffix: '5' })
    addBinding(db, { bindingId: 'bind:5', claimId: 'claim:s05', evidenceId: ev5.evidenceId })

    const c6 = addClaim(db, 'claim:s06', {
      scopeId: 'scope:osat-foundry',
      lifecycle: 'pending_review',
      claimType: 'normative',
      expression: { text: '代工板块应由运营中心统一排产', slot_id: 'S-06' },
    })
    const ev6 = addEvidenceBundle(db, { suffix: '6' })
    addBinding(db, { bindingId: 'bind:6', claimId: 'claim:s06', evidenceId: ev6.evidenceId })

    const p = addPatch(db, {
      patchId: 'patch:exp2',
      ops: [
        { opId: 'op:5', targetId: 'claim:s05', expectedRevision: 1 },
        { opId: 'op:6', targetId: 'claim:s06', expectedRevision: 1 },
      ],
    })
    gateAll(gates, p, { 'claim:s05': c5, 'claim:s06': c6 })

    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    // 高风险 op:6 无人工审核被拒；仅发布低风险 op:5
    assert.throws(
      () => pub.commit({ patchId: p.patchId, approvedOpIds: ['op:5', 'op:6'] }),
      (e) => e.code === 'PUBLISHABLE_REQUIRED',
    )
    const r1 = pub.commit({ patchId: p.patchId, approvedOpIds: ['op:5'] })

    const semanticVerifier = ({ candidates }) => ({ covered: candidates.some(c => c.claimId === 'claim:s05') })
    const scope = { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] }, business_model: { status: 'specified', values: ['自营产品'] } } }
    const uncovered = computeFourCoverages({ db, workspaceId: WS, releaseId: r1.releaseId, slots, scope })
    assert.equal(uncovered.publishedCoverage.covered, 0)
    const cov2 = computeFourCoverages({ db, workspaceId: WS, releaseId: r1.releaseId, slots, scope, semanticVerifier })
    assert.equal(cov2.evidenceCoverage.covered, 3)
    assert.equal(cov2.candidateCoverage.covered, 3)
    assert.equal(cov2.verifiedCoverage.covered, 2) // S-05, S-06
    assert.equal(cov2.publishedCoverage.covered, 1) // 仅 S-05

    // 板块边界检查：按代工服务 scope 查询时，S-05（自营产品）不计入代工服务 publishedCoverage
    const covFoundry = computeFourCoverages({
      db, workspaceId: WS, releaseId: r1.releaseId, slots, semanticVerifier,
      scope: { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] }, business_model: { status: 'specified', values: ['代工服务'] } } },
    })
    assert.equal(covFoundry.publishedCoverage.covered, 0)

    // A binding created after the release must not become evidence in its historical view.
    const later = addEvidenceBundle(db, { suffix: 'later' })
    addBinding(db, { bindingId: 'bind:later', claimId: 'claim:s05', evidenceId: later.evidenceId })

    // Knowledge Pack 确定性导出（两次 byte-equal）
    const packA = exportKnowledgePack({ db, workspaceId: WS, releaseId: r1.releaseId, slots, scope, semanticVerifier })
    const packB = exportKnowledgePack({ db, workspaceId: WS, releaseId: r1.releaseId, slots, scope, semanticVerifier })
    assert.equal(JSON.stringify(packA), JSON.stringify(packB))
    assert.equal(packA.markdown, packB.markdown)
    assert.equal(packA.claims.length, 1)
    assert.equal(packA.evidenceIndex.length, 1)
    assert.equal(packA.gaps.length, 2) // S-01, S-06

    // Revoking a source also withdraws its derived query and export content.
    db.prepare('UPDATE sources SET rights_json=? WHERE source_id=?')
      .run(JSON.stringify({ access_level: 'restricted', use_scope: 'local_copy', retention: 'full_text' }), ev5.sourceId)
    const afterRevocation = exportKnowledgePack({ db, workspaceId: WS, releaseId: r1.releaseId, slots, scope, semanticVerifier })
    assert.equal(afterRevocation.claims.length, 0)
    assert.equal(afterRevocation.evidenceIndex.length, 0)
    assert.equal(afterRevocation.coverages.publishedCoverage.covered, 0)
  } finally { close() }
})
