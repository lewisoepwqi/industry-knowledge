import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { evaluateTransfer, scoreTransferBatch } from '../../../../src/core/transfer.mjs'

test('EXP4-A1..A7: 5 类错误泛化负例拦截（falseGeneralizationRate=0）、无证据禁止 apply、四类判定全覆盖', () => {
  const negatives = JSON.parse(readFileSync('experiments/exp4/ems-negatives.json', 'utf8'))
  assert.equal(negatives.length, 5)

  const emsScope = { dimensions: { industry: { status: 'specified', values: ['电子制造服务（EMS）'] } } }
  const srcClaim = { scope: { dimensions: { industry: { status: 'specified', values: ['电子制造服务（EMS）'] } } } }
  const admittedEv = [{ evidenceId: 'ev:ems1', status: 'admitted' }]

  const predictions = []
  const gold = []

  for (const neg of negatives) {
    const res = evaluateTransfer({
      claim: srcClaim,
      targetScope: emsScope,
      targetEvidence: admittedEv,
      industryDiffs: neg.industry_diffs,
    })
    assert.notEqual(res.verdict, 'apply', `${neg.id} 不得误判 apply`)
    predictions.push(res)
    gold.push({ verdict: neg.expected_verdict })
  }

  // 补充 apply 与 unknown 用例，覆盖 4 类判定
  const applyRes = evaluateTransfer({
    claim: srcClaim,
    targetScope: emsScope,
    targetEvidence: admittedEv,
    industryDiffs: [],
  })
  assert.equal(applyRes.verdict, 'apply')
  predictions.push(applyRes)
  gold.push({ verdict: 'apply' })

  const unknownRes = evaluateTransfer({
    claim: srcClaim,
    targetScope: emsScope,
    targetEvidence: [], // 无目标行业证据 -> 强制 unknown
    industryDiffs: [],
  })
  assert.equal(unknownRes.verdict, 'unknown')
  predictions.push(unknownRes)
  gold.push({ verdict: 'unknown' })

  const summary = scoreTransferBatch(predictions, gold, { newEntityTypes: 0, newPredicates: 0 })
  assert.equal(summary.falseGeneralizationRate, 0)
  assert.equal(summary.evidenceSupportRate, 1)
  assert.equal(summary.agreementRate, 1)
  assert.equal(summary.ontologyInflation.passed, true)
})
