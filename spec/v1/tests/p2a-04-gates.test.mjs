// P2a-04 gates seam — contracts/gates.md（G0–G6 / effective_review / publishable / §5 范围扩张）
// 被测公共接口：src/core/gates.mjs 的 GATE_VERDICTS / DECISION_VERDICTS / createGateRunner.evaluateGate /
//                policyRequiresReview / effectiveReview / publishable / isExpansion / checkTemplateRegistered /
//                checkInferenceStructure
// 纪律：门禁级 gate_verdict ∈ {pass,blocked,not_applicable} 与决策级 verdict 严格分离；
//       只有 pass 等于通过；not_applicable ≠ pass（III.3 / L0-GATE-E1）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import {
  GATE_VERDICTS, DECISION_VERDICTS, createGateRunner,
  policyRequiresReview, effectiveReview, publishable, isExpansion,
  checkTemplateRegistered, checkInferenceStructure,
} from '../../../src/core/gates.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
function setup() {
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0 })
  const gates = createGateRunner({ db, workspaceId: WS, clock: () => T0 })
  return { db, close, gates }
}

// ---------- 枚举单一来源（III.3） ----------
test('G-05 两套枚举分离且与 DB 约束一致（gate_verdict 3 值 / decision 6 值）', () => {
  assert.deepEqual([...GATE_VERDICTS].sort(), ['blocked', 'not_applicable', 'pass'])
  assert.deepEqual([...DECISION_VERDICTS].sort(), ['disputed', 'needs_evidence', 'needs_revision', 'pass', 'reject', 'requires_human'])
  assert.ok(!GATE_VERDICTS.includes('fail'), '门禁级不得有 fail')
  const { db, close, gates } = setup()
  assert.throws(() => gates.evaluateGate({ runId: RUN, stage: 'S06', gateId: 'G9', subjectKind: 'claim', subjectId: 'claim:c1', policyVersion: 'p1' }), /gate_id|G9|非法/)
  assert.throws(() => gates.evaluateGate({ runId: RUN, stage: 'S99', gateId: 'G1', subjectKind: 'claim', subjectId: 'claim:c1', policyVersion: 'p1' }), /stage|S99|非法/)
  assert.throws(() => gates.evaluateGate({ runId: RUN, stage: 'S06', gateId: 'G1', subjectKind: 'ghost', subjectId: 'x', policyVersion: 'p1' }), /subject_kind|非法/)
  close()
})

test('G-04 每次失败必写一行 gate_results，failed_check_ids 非空；行数与失败次数一致', () => {
  const { db, close, gates } = setup()
  const r1 = gates.evaluateGate({
    runId: RUN, stage: 'S06', gateId: 'G2', subjectKind: 'claim', subjectId: 'claim:c1', subjectRevision: 1,
    policyVersion: 'p1', policyHash: 'sha256:' + '1'.repeat(64),
    checks: [{ check_id: 'locator_resolvable', status: 'fail' }, { check_id: 'quote_match', status: 'pass' }],
    primaryReasonCode: 'locator_mismatch',
  })
  assert.equal(r1.gateVerdict, 'blocked')
  assert.equal(r1.passed, false)
  assert.deepEqual(r1.failedCheckIds, ['locator_resolvable'])
  const r2 = gates.evaluateGate({
    runId: RUN, stage: 'S06', gateId: 'G3', subjectKind: 'claim', subjectId: 'claim:c2', subjectRevision: 1,
    policyVersion: 'p1', checks: [{ check_id: 'atomicity', status: 'fail' }], primaryReasonCode: 'unsupported_claim',
  })
  assert.equal(r2.gateVerdict, 'blocked')
  const rows = db.prepare('SELECT count(*) n FROM gate_results').get().n
  assert.equal(rows, 2)
  const all = db.prepare('SELECT failed_check_ids_json FROM gate_results').all()
  for (const r of all) assert.ok(JSON.parse(r.failed_check_ids_json).length >= 1)
  close()
})

// ---------- L0-GATE-E1..E4 ----------
test('GATE-E1 gate_verdict=not_applicable 不得视为通过', () => {
  const { close, gates } = setup()
  const r = gates.evaluateGate({
    runId: RUN, stage: 'S06', gateId: 'G3', subjectKind: 'claim', subjectId: 'claim:c1',
    policyVersion: 'p1', applicable: false,
  })
  assert.equal(r.gateVerdict, 'not_applicable')
  assert.equal(r.passed, false)
  const p = publishable({ gateVerdicts: { G0: 'pass', G1: 'pass', G2: 'pass', G3: 'not_applicable', G4: 'pass' }, ...okRest() })
  assert.equal(p.ok, false)
  assert.ok(p.reasons.some(x => /G3/.test(x)))
  close()
})

test('GATE-E2 gate pass 但 payload_hash 与冻结 patch 不符 → 拒绝发布', () => {
  const p = publishable({ ...okRest(), gateVerdicts: allPass(), opPayloadHash: 'sha256:' + 'a'.repeat(64), frozenPayloadHash: 'sha256:' + 'b'.repeat(64) })
  assert.equal(p.ok, false)
  assert.ok(p.reasons.some(x => /PATCH_HASH_MISMATCH|payload_hash/.test(x)))
})

test('GATE-E3 决策级 needs_evidence 不得进入 approved_subset', () => {
  const p = publishable({ ...okRest(), gateVerdicts: allPass(), decisionVerdict: 'needs_evidence' })
  assert.equal(p.ok, false)
  assert.ok(p.reasons.some(x => /decision|verdict|needs_evidence/.test(x)))
})

test('GATE-E4 claim revision 已变 → 审核不得复用（依赖 hash 失配），仍需人工', () => {
  const review = { approvedOpIds: ['op:1'], patchHash: 'sha256:' + 'c'.repeat(64), policyHash: 'sha256:' + 'd'.repeat(64), baseReleaseId: 'release:genesis', dependencyHash: 'sha256:' + 'e'.repeat(64) }
  const eff = effectiveReview(
    { opId: 'op:1', claimType: 'descriptive', causalClaim: false, derivationMethod: 'direct_extraction', scopeExpansion: false, sourceOrigin: 'public' },
    { policyHash: 'sha256:' + 'd'.repeat(64), baseReleaseId: 'release:genesis' },
    { humanReview: review, currentDependencyHash: 'sha256:' + 'f'.repeat(64), verifierFlaggedHuman: false },
  )
  assert.equal(eff.requiresReview, true)
  assert.ok(eff.reasons.some(r => /reuse_invalid|dependency/.test(r)))
})

// ---------- G-01/G-02/G-03：effective_review 只升级不降级 ----------
test('G-01 高风险 claim（normative / causal）无人工审核 → G5 blocked 且不可发布', () => {
  const { close, gates } = setup()
  const r = gates.evaluateGate({
    runId: RUN, stage: 'S07', gateId: 'G5', subjectKind: 'claim', subjectId: 'claim:c9', subjectRevision: 1,
    policyVersion: 'p1', checks: [{ check_id: 'human_review_present', status: 'fail' }], primaryReasonCode: 'needs_human_review',
  })
  assert.equal(r.gateVerdict, 'blocked')
  const p = publishable({ gateVerdicts: { ...allPass(), G5: 'blocked' }, effectiveReview: true, hasValidHumanReview: false, ...okRest() })
  assert.equal(p.ok, false)
  close()
})

test('G-02 policy 要求人工但 verifier 未标记 → 仍需人工（不得降级）', () => {
  const eff = effectiveReview(
    { opId: 'o', claimType: 'normative', causalClaim: false, derivationMethod: 'direct_extraction', scopeExpansion: false, sourceOrigin: 'public' },
    { policyHash: 'sha256:' + '1'.repeat(64), baseReleaseId: 'release:genesis' },
    { humanReview: null, currentDependencyHash: 'sha256:' + '2'.repeat(64), verifierFlaggedHuman: false },
  )
  assert.equal(eff.requiresReview, true)
  assert.ok(eff.reasons.includes('policy_normative'))
})

test('G-03 policy 不要求但 Verifier 标记 requires_human → 仍需人工', () => {
  const eff = effectiveReview(
    { opId: 'o', claimType: 'descriptive', causalClaim: false, derivationMethod: 'direct_extraction', scopeExpansion: false, sourceOrigin: 'public' },
    { policyHash: 'sha256:' + '1'.repeat(64), baseReleaseId: 'release:genesis' },
    { humanReview: null, currentDependencyHash: 'sha256:' + '2'.repeat(64), verifierFlaggedHuman: true },
  )
  assert.equal(eff.requiresReview, true)
  assert.ok(eff.reasons.includes('verifier_flagged_human'))
})

test('policy_requires_review 最低集合：normative/prescriptive/causal/扩张/内部来源', () => {
  const base = { opId: 'o', claimType: 'descriptive', causalClaim: false, derivationMethod: 'direct_extraction', scopeExpansion: false, sourceOrigin: 'public' }
  assert.equal(policyRequiresReview(base).required, false)
  for (const [patch, reason] of [
    [{ claimType: 'normative' }, 'policy_normative'],
    [{ claimType: 'prescriptive' }, 'policy_prescriptive'],
    [{ causalClaim: true }, 'policy_causal'],
    [{ derivationMethod: 'inference', scopeExpansion: true }, 'policy_scope_expansion'],
    [{ sourceOrigin: 'project_internal' }, 'policy_internal_source'],
  ]) {
    const r = policyRequiresReview({ ...base, ...patch })
    assert.equal(r.required, true, JSON.stringify(patch))
    assert.ok(r.reasons.includes(reason), `${reason} missing in ${r.reasons}`)
  }
})

// ---------- S10/S11/X1/X2：范围扩张两步算法 ----------
const closure = (v) => ({ 'ind:a': ['ind:parent'], 'ind:parent': [], 'ind:b': [] }[v] ?? [])
const dim = (status, values = []) => ({ status, values })
const sc = (o) => ({ dimensions: o })

test('S10 前提 enterprise_A → 结论 industry（enterprise=any）→ 扩张', () => {
  const premise = sc({ industry: dim('specified', ['ind:parent']), archetype: dim('specified', ['arch:x']), enterprise: dim('specified', ['ent:a']) })
  const claim = sc({ industry: dim('specified', ['ind:parent']), archetype: dim('specified', ['arch:x']), enterprise: dim('any') })
  const r = isExpansion(claim, [premise], closure)
  assert.equal(r.expansion, true)
  assert.ok(r.hits.some(h => h.dimension === 'enterprise'))
})

test('S11 前提 A+B → 结论 sample（industry=unknown）→ 不扩张', () => {
  const pA = sc({ industry: dim('specified', ['ind:parent']), archetype: dim('specified', ['arch:x']), enterprise: dim('specified', ['ent:a']) })
  const pB = sc({ industry: dim('specified', ['ind:parent']), archetype: dim('specified', ['arch:x']), enterprise: dim('specified', ['ent:b']) })
  const claim = sc({ industry: dim('unknown'), archetype: dim('specified', ['arch:x']), enterprise: dim('specified', ['ent:a', 'ent:b']) })
  const r = isExpansion(claim, [pA, pB], closure)
  assert.equal(r.expansion, false)
})

test('X1 跨前提拼接：前提1={行业A,原型X}、前提2={行业B,原型Y}，结论={行业A,原型Y} → 判扩张（需 warrant）', () => {
  const p1 = sc({ industry: dim('specified', ['ind:a']), archetype: dim('specified', ['arch:x']) })
  const p2 = sc({ industry: dim('specified', ['ind:b']), archetype: dim('specified', ['arch:y']) })
  const claim = sc({ industry: dim('specified', ['ind:a']), archetype: dim('specified', ['arch:y']) })
  const r = isExpansion(claim, [p1, p2], closure)
  assert.equal(r.expansion, true)
  assert.ok(r.hits.some(h => h.kind === 'cross_premise_stitching'))
})

test('X2 结论为单前提的子集 → 不判扩张', () => {
  const p = sc({ industry: dim('specified', ['ind:parent']), archetype: dim('specified', ['arch:x']) })
  const claim = sc({ industry: dim('specified', ['ind:a']), archetype: dim('specified', ['arch:x']) }) // ind:a ⊆ ind:parent
  const r = isExpansion(claim, [p], closure)
  assert.equal(r.expansion, false)
})

test('S10b 扩张无 warrant → G4 needs_evidence + scope_expansion；有 warrant 仍进人工', () => {
  const { close, gates } = setup()
  const r = gates.evaluateGate({
    runId: RUN, stage: 'S06', gateId: 'G4', subjectKind: 'claim', subjectId: 'claim:c08', subjectRevision: 1,
    policyVersion: 'p1', checks: [{ check_id: 'generalization_warrant_present', status: 'fail' }], primaryReasonCode: 'scope_expansion',
  })
  assert.equal(r.verdict, 'needs_evidence')
  assert.equal(r.primaryReasonCode, 'scope_expansion')
  const eff = effectiveReview(
    { opId: 'o', claimType: 'descriptive', causalClaim: false, derivationMethod: 'inference', scopeExpansion: true, sourceOrigin: 'public' },
    { policyHash: 'sha256:' + '1'.repeat(64), baseReleaseId: 'release:genesis' },
    { humanReview: null, currentDependencyHash: 'sha256:' + '2'.repeat(64), verifierFlaggedHuman: false },
  )
  assert.equal(eff.requiresReview, true)
  close()
})

// ---------- ONT-1 / ONT-3：结构拒绝（不得 unknown 后放行） ----------
test('ONT-1 未注册 template_id → P01 拒绝（不得返回 unknown 放行）', () => {
  const registry = { templates: [{ template_id: 'management_pattern', version: '0.1.0' }] }
  assert.equal(checkTemplateRegistered({ kind: 'template', template_id: 'management_pattern' }, registry).ok, true)
  const bad = checkTemplateRegistered({ kind: 'template', template_id: 'ghost_template' }, registry)
  assert.equal(bad.ok, false)
  assert.equal(bad.reasonCode, 'unregistered_template')
})

test('ONT-3 inference_type=induction 缺 representativeness → 拒绝', () => {
  assert.equal(checkInferenceStructure({ inference_type: 'induction', representativeness: { basis: 'x' } }).ok, true)
  const bad = checkInferenceStructure({ inference_type: 'induction' })
  assert.equal(bad.ok, false)
  assert.equal(bad.reasonCode, 'representativeness_missing')
  assert.equal(checkInferenceStructure({ inference_type: 'deduction' }).ok, true)
})

function allPass() { return { G0: 'pass', G1: 'pass', G2: 'pass', G3: 'pass', G4: 'pass', G5: 'pass', G6: 'pass' } }
function okRest() {
  return {
    opPayloadHash: 'sha256:' + 'a'.repeat(64), frozenPayloadHash: 'sha256:' + 'a'.repeat(64),
    decisionVerdict: 'pass', effectiveReview: false, hasValidHumanReview: false,
    claimRevision: 2, reviewedClaimRevision: 2, closureAvailable: true,
  }
}
test('P01 模板按版本核验必填槽、列枚举和站点范围', () => {
  const registry = { templates: [{ template_id: 'supplier_assessment_item', version: '1.0.0',
    slots: { focus: { required: true, type: 'string' },
      column: { required: true, type: 'string', enum: ['Key items', 'Performance indicators'] },
      report_sites: { required: true, type: 'array', items: 'string', minItems: 1 } } }] }
  const valid = { kind: 'template', template_id: 'supplier_assessment_item', template_version: '1.0.0',
    slots: { focus: 'Ethics', column: 'Key items', report_sites: ['Carsem M'] } }
  assert.equal(checkTemplateRegistered(valid, registry).ok, true)
  assert.equal(checkTemplateRegistered({ ...valid, template_version: '2.0.0' }, registry).reasonCode, 'unregistered_template')
  for (const slots of [{ ...valid.slots, column: 'Results' }, { ...valid.slots, report_sites: [] },
    { focus: 'Ethics', column: 'Key items' }, { ...valid.slots, supplierPassed: true }]) {
    assert.equal(checkTemplateRegistered({ ...valid, slots }, registry).reasonCode, 'invalid_template_slots')
  }
})
