// CC-09（F9）：outcomeForRun 必须绑定当前 Run 自己的 no_change receipt。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRetrieval } from '../../../../src/core/retrieval.mjs'
import { setup, T0, WS, RUN, sha } from './fixture.mjs'

function ctx() {
  const { db, close } = setup()
  db.prepare(`INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,?,?,?)`)
    .run('run:other', WS, 'task:p2a1', 1, 'release:genesis', T0)
  return { db, close, retrieval: createRetrieval({ db, workspaceId: WS }) }
}
const nc = (r, runId, key) => r.noChangeReceipt({ runId, patchId: 'patch:genesis', basisReleaseId: 'release:genesis', idempotencyKey: key, payloadDigest: sha(key) })

test('CC-09a 别的 Run 的 no_change receipt 不得让本 Run 误判 reuse_only', () => {
  const { db, close, retrieval } = ctx()
  nc(retrieval, 'run:other', 'k:other')
  assert.equal(retrieval.outcomeForRun(RUN), null)
  assert.equal(retrieval.outcomeForRun('run:other'), 'reuse_only')
  assert.ok(db.prepare('SELECT run_id FROM receipts').get().run_id)
  close()
})

test('CC-09b 本 Run 有 receipt 且有搜索 → 不是 reuse_only', () => {
  const { db, close, retrieval } = ctx()
  nc(retrieval, RUN, 'k:own')
  db.prepare(`INSERT INTO search_logs(search_id,workspace_id,run_id,round,provider,query,retrieved_at,status) VALUES(?,?,?,?,?,?,?,?)`)
    .run('search:1', WS, RUN, 1, 'fixture', 'q', T0, 'ok')
  assert.equal(retrieval.outcomeForRun(RUN), null)
  close()
})
