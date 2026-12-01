import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, T0, WS, sha, addScope, addClaim, addEntity, addEvidenceBundle, addBinding, addPatch, gateAll } from '../p2a1/fixture.mjs'
import { createGateRunner } from '../../../../src/core/gates.mjs'
import { createPublisher } from '../../../../src/core/publish.mjs'
import { createReleaseView } from '../../../../src/core/release-view.mjs'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { createReuse } from '../../../../src/core/reuse.mjs'
import { createConsultingAgent, validateConsultingOutput } from '../../../../src/agents/consulting-agent.mjs'
import { computeReuseMetrics } from '../../../../src/core/eval-metrics.mjs'

test('EXP3-A1..A6: ConsultingAgent 只读拒写、标签与引用校验、缺口转草案不发布', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    addEntity(db, 'ent:qipai', { status: 'published', entityType: 'Company', canonicalName: '气派科技' })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })

    const c1 = addClaim(db, 'claim:pub1', {
      scopeId: 'scope:s1',
      expression: { text: '气派科技设有独立计划部负责生产排产', subject: { entity_id: 'ent:qipai' }, slot_id: 'S-05' },
    })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:pub1', evidenceId: ev1.evidenceId })

    addClaim(db, 'claim:cand1', { lifecycle: 'candidate', scopeId: 'scope:s1', expression: { text: '未发布候选' } })

    const p1 = addPatch(db, { patchId: 'patch:1', ops: [{ opId: 'op:1', targetId: 'claim:pub1', expectedRevision: 1 }] })
    gateAll(gates, p1, { 'claim:pub1': c1 })
    const pub = createPublisher({ db, workspaceId: WS, clock: () => T0 })
    const r1 = pub.commit({ patchId: p1.patchId, approvedOpIds: ['op:1'] })

    // R2 弃用 claim:pub1，随后用 ConsultingAgent 锁定 R2 验证过期引用拦截
    const p2 = addPatch(db, {
      patchId: 'patch:2', baseReleaseId: r1.releaseId,
      ops: [{ opId: 'op:dep', kind: 'propose_deprecation', targetId: 'claim:pub1', expectedRevision: 1 }],
    })
    const r2 = pub.commit({ patchId: p2.patchId, approvedOpIds: ['op:dep'] })

    const agentR1 = createConsultingAgent({ db, workspaceId: WS, releaseId: r1.releaseId })
    // 只读拒写
    for (const fn of ['commit', 'publish', 'web_search', 'web_fetch']) {
      assert.throws(() => agentR1[fn](), (e) => e.code === 'UNAUTHORIZED')
    }
    // candidate 不可见
    assert.throws(() => agentR1.knowledge_get({ claimId: 'claim:cand1' }), (e) => e.code === 'NOT_FOUND')
    const got = agentR1.knowledge_get({ claimId: 'claim:pub1' })
    assert.equal(got.claimId, 'claim:pub1')

    // 缺口转 ResearchSpec 草案，不写库、不发布
    const draft = agentR1.research_request_create({
      title: '补充代工板块汇报关系',
      questions: ['代工板块计划部向谁汇报？'],
      gapSlotIds: ['S-05'],
    })
    assert.equal(draft.draft, true)
    assert.equal(draft.persisted, false)

    // 输出标签与引用校验
    const stateR1 = createReleaseView({ db, workspaceId: WS }).stateAt(r1.releaseId)
    const okOut = validateConsultingOutput([
      { tag: '[K]', claimId: 'claim:pub1', text: '气派科技设独立计划部' },
      { tag: '[I]', premiseClaimIds: ['claim:pub1'], text: '中型自营封测厂可设独立计划部' },
      { tag: '[G]', text: '缺少代工板块汇报关系证据' },
    ], { stateAtRelease: stateR1 })
    assert.equal(okOut.ok, true)

    // 假引用 / 无标签 / 过期引用（在 R2 中已 deprecated）必须拦截
    const badOut = validateConsultingOutput([
      { tag: '[K]', claimId: 'claim:fake', text: '不存在' },
      { text: '缺标签' },
    ], { stateAtRelease: stateR1 })
    assert.equal(badOut.ok, false)
    assert.equal(badOut.errors.length, 2)

    const stateR2 = createReleaseView({ db, workspaceId: WS }).stateAt(r2.releaseId)
    const staleOut = validateConsultingOutput([
      { tag: '[K]', claimId: 'claim:pub1', text: '引用已弃用主张' },
    ], { stateAtRelease: stateR2 })
    assert.equal(staleOut.ok, false)
    assert.equal(staleOut.errors[0].reason, 'NON_PUBLISHED_CLAIM_REF')
  } finally { close() }
})

test('EXP3/B3: 两段式 reuse.mjs 防止 CJK 二元组词面重合误判 reuse_only', () => {
  const { db, close } = setup()
  try {
    addScope(db, 'scope:s1', { industry: { status: 'specified', values: ['半导体封装测试'] } })
    const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
    const c1 = addClaim(db, 'claim:plan', {
      scopeId: 'scope:s1',
      expression: { text: '半导体封测企业的生产计划由计划科负责周排产' },
    })
    const ev1 = addEvidenceBundle(db, { suffix: '1' })
    addBinding(db, { bindingId: 'bind:1', claimId: 'claim:plan', evidenceId: ev1.evidenceId })
    const p1 = addPatch(db, { patchId: 'patch:1', ops: [{ opId: 'op:1', targetId: 'claim:plan', expectedRevision: 1 }] })
    gateAll(gates, p1, { 'claim:plan': c1 })
    const r1 = createPublisher({ db, workspaceId: WS, clock: () => T0 }).commit({ patchId: p1.patchId, approvedOpIds: ['op:1'] })

    const retrieval = createRetrieval({ db, workspaceId: WS })
    // 接入 semanticVerifier：识别到问题问的是 ERP 选型成本而非部门归属，拒绝判 covered
    const reuse = createReuse({
      retrieval,
      semanticVerifier: ({ slot }) => ({
        covered: !slot.question.includes('ERP'),
        missingAspects: ['ERP选型成本不在已发布主张内'],
      }),
    })
    const res = reuse.decideReuse({
      spec: { questions: ['半导体封测生产计划的ERP选型成本是多少？'], target_scope: { dimensions: { industry: { status: 'specified', values: ['半导体封装测试'] } } } },
      basisReleaseId: r1.releaseId,
      runId: 'run:erp',
    })
    assert.equal(res.outcome, 'research')
    assert.equal(res.gapReport.slots[0].status, 'partial')
  } finally { close() }
})

test('EXP3-A4/A5: computeReuseMetrics 未知成本不按 0 计，提速降质判 not_supported', () => {
  const supported = computeReuseMetrics({
    baseline: { searchCalls: 20, fetchCalls: 10, factualAccuracy: 0.85, costKnown: false },
    treatment: { searchCalls: 4, fetchCalls: 2, factualAccuracy: 0.88, attemptedKClaims: 10, adoptedKClaims: 9, falseReusedKClaims: 0, costKnown: false },
  })
  assert.equal(supported.h04Verdict, 'supported')
  assert.equal(supported.costReport.baseline.status, 'unknown')
  assert.equal(supported.costReport.baseline.tokens, null)
  assert.equal(supported.searchReductionRatio, 0.8)

  const speedWithoutQuality = computeReuseMetrics({
    baseline: { searchCalls: 20, fetchCalls: 10, factualAccuracy: 0.90, costKnown: true, tokens: 10000 },
    treatment: { searchCalls: 2, fetchCalls: 1, factualAccuracy: 0.70, attemptedKClaims: 10, adoptedKClaims: 8, falseReusedKClaims: 1, costKnown: true, tokens: 2000 },
  })
  assert.equal(speedWithoutQuality.h04Verdict, 'not_supported')
})

test('M0 false reuse uses adoptions as denominator and is undefined without adoptions', () => {
  const baseline = { searchCalls: 2, factualAccuracy: 1 }
  const treatment = { searchCalls: 1, factualAccuracy: 1, attemptedKClaims: 100, adoptedKClaims: 1, falseReusedKClaims: 1 }
  const result = computeReuseMetrics({ baseline, treatment })
  assert.equal(result.adoptionRate, 0.01)
  assert.equal(result.falseReuseRate, 1)
  assert.equal(computeReuseMetrics({ baseline, treatment: { ...treatment, adoptedKClaims: 0, falseReusedKClaims: 0 } }).falseReuseRate, null)
})
