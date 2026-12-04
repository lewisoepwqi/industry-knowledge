import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeQueue, nextFocusIndex, partitionQueue, planBatchApprove, queueProgress, reviewCompletion,
} from '../../../../src/client/reviewQueue.js'

const items = normalizeQueue([
  { claimId: 'claim:1', statement: '甲', quoteVerified: true, lifecycleStatus: 'pending_review' },
  { claimId: 'claim:1', statement: '重复', lifecycleStatus: 'pending_review' },
  { claimId: 'claim:2', statement: '乙', quoteVerified: false, lifecycleStatus: 'pending_review' },
  { claimId: 'claim:3', statement: '已发布', lifecycleStatus: 'published' },
])

test('normalizeQueue deduplicates and keeps input order', () => {
  assert.deepEqual(items.map(item => item.claimId), ['claim:1', 'claim:2', 'claim:3'])
})

test('partitionQueue separates verified quotes from attention items', () => {
  const { ready, attention } = partitionQueue(items, new Set(['claim:1']))
  assert.deepEqual(ready.map(item => item.claimId), ['claim:1'])
  assert.deepEqual(attention.map(item => item.claimId), ['claim:2'])
})

test('batch approve excludes decided and non-pending items', () => {
  assert.deepEqual(planBatchApprove(items, { 'claim:1': 'skip' }), ['claim:2'])
})

test('queue progress counts skips but completion requires a real decision', () => {
  const decisions = { 'claim:1': 'skip', 'claim:2': 'skip' }
  assert.deepEqual(queueProgress(items, decisions), { total: 2, done: 2, remaining: 0 })
  assert.deepEqual(reviewCompletion(decisions), { approved: 0, rejected: 0, skipped: 2, complete: false })
  assert.equal(reviewCompletion({ ...decisions, 'claim:2': 'reject' }).complete, true)
})

test('focus advances through undecided pending items and wraps', () => {
  const decisions = { 'claim:1': 'approve' }
  assert.equal(nextFocusIndex(items, decisions, 0, 1), 1)
  assert.equal(nextFocusIndex(items, decisions, 1, 1), 1)
  assert.equal(nextFocusIndex(items, { 'claim:1': 'approve', 'claim:2': 'reject' }, 1, 1), null)
  assert.equal(nextFocusIndex(items, {}, 2, 1), 0)
})
