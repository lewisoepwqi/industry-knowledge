import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aggregateQuestions, dispositionLabelKey, entityTypeLabelKey, groupPending, outcomeLabelKey,
  pendingBlocker, questionKind, releaseVersion, runStateLabelKey,
} from '../../../../src/client/panelModel.js'

const claim = (id, evidence, decision = null, extra = {}) => ({
  claimId: id,
  evidences: [evidence],
  decision,
  ...extra,
})

test('pendingBlocker reads both flat and locator evidence fields', () => {
  assert.equal(pendingBlocker(claim('a', { fetchStatus: 'unreachable' })), 'open')
  assert.equal(pendingBlocker(claim('b', { locator: { fetchStatus: 'forbidden' } })), 'open')
  assert.equal(pendingBlocker(claim('c', { locator: { fetchStatus: 'parse_failed' } })), 'parse')
  assert.equal(pendingBlocker(claim('d', { locator: { fetchStatus: 'fetched', quoteVerified: false } })), 'quote')
  assert.equal(pendingBlocker(claim('e', { locator: { fetchStatus: 'fetched', quoteVerified: true } })), 'other')
  assert.equal(pendingBlocker(claim('f', { fetchStatus: 'unreachable' }, { outcome: 'supported' })), 'supported')
})

test('groupPending keeps the approved order and omits empty groups', () => {
  const groups = groupPending([
    claim('quote', { fetchStatus: 'fetched', quoteVerified: false }),
    claim('open', { fetchStatus: 'unreachable' }),
    claim('supported', { fetchStatus: 'fetched', quoteVerified: true }, { outcome: 'supported' }),
  ])
  assert.deepEqual(groups.map(group => group.key), ['open', 'quote', 'supported'])
  assert.deepEqual(groups.map(group => group.claims.map(item => item.claimId)), [['open'], ['quote'], ['supported']])
})

test('questionKind separates source checks, research questions, and gaps', () => {
  assert.equal(questionKind('需人工核对原文：年报', '研究问题'), 'verify')
  assert.equal(questionKind('研究问题', '研究问题'), 'research')
  assert.equal(questionKind('公开资料没有回答的问题', '研究问题'), 'gap')
})

test('aggregateQuestions deduplicates across runs and marks the latest run', () => {
  const runs = [
    { runId: 'run:new', request: '新问题', slots: [
      { question: '新问题', domain: '总问题' },
      { question: '缺口甲', domain: '组织' },
      { question: '需人工核对原文：年报', domain: 'evidence' },
    ] },
    { runId: 'run:old', request: '旧问题', slots: [
      { question: '旧问题', domain: '总问题' },
      { question: '缺口甲', domain: '组织' },
    ] },
  ]
  const rows = aggregateQuestions(runs)
  assert.equal(rows.length, 4)
  const gap = rows.find(row => row.key === '缺口甲')
  assert.equal(gap.kind, 'gap')
  assert.equal(gap.runCount, 2)
  assert.equal(gap.latest, true)
  assert.equal(rows.find(row => row.key === '旧问题').latest, false)
  assert.equal(rows.find(row => row.key === '年报').kind, 'verify')
})

test('label keys translate internal enums without leaking raw values', () => {
  assert.equal(entityTypeLabelKey('Metric'), 'entityType.Metric')
  assert.equal(dispositionLabelKey('unverified_quote'), 'disposition.unverified_quote')
  assert.equal(outcomeLabelKey('insufficient'), 'outcome.insufficient')
  assert.equal(runStateLabelKey('awaiting_review'), 'runState.awaiting_review')
  assert.equal(releaseVersion({ seq: 7 }), 'v7')
  assert.equal(releaseVersion(null), '—')
})
