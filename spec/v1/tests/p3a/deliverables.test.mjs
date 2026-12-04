import test from 'node:test'
import assert from 'node:assert/strict'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { getDeliverable, listDeliverables, saveDeliverable } from '../../../../src/core/deliverables.mjs'

const WS = 'workspace:test'
const T0 = '2026-12-03T00:00:00.000Z'

function seedClaim(db, claimId) {
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at)
    VALUES(?,?,?,?,?,?,?)`).run(`scope:${claimId}`, WS, '{}', '{}', '{}', 'sha256:' + '0'.repeat(64), T0)
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,created_at,updated_at,lifecycle_status,maturity)
    VALUES(?,?,1,'descriptive','positive','actual',?,'direct_extraction',?,?,'pending_review','K1')`).run(claimId, WS, `scope:${claimId}`, T0, T0)
  db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,recorded_at)
    VALUES(?,1,?,'descriptive',?,'positive','actual',?,'{}','{}',?,'1.0.0','1.3.0',?)`)
    .run(claimId, WS, JSON.stringify({ text: '测试主张', slots: {} }), `scope:${claimId}`, 'sha256:' + '1'.repeat(64), T0)
}

test('交付物保存、版本递增、幂等与引用主张', () => {
  const store = openStore(':memory:')
  try {
    bootstrapGenesis(store.db, { workspaceId: WS, taskId: 'task:test', runId: 'run:test', now: T0, spec: { budget_json: '{}' } })
    seedClaim(store.db, 'claim:test')
    const first = saveDeliverable({ db: store.db, workspaceId: WS, title: '简报', markdown: '# v1\n正文' })
    assert.equal(first.version, 1)
    const replay = saveDeliverable({ db: store.db, workspaceId: WS, deliverableId: first.deliverableId, title: '简报', markdown: '# v1\n正文' })
    assert.equal(replay.replayed, true)
    assert.equal(replay.version, 1)
    const second = saveDeliverable({
      db: store.db, workspaceId: WS, deliverableId: first.deliverableId, title: '简报',
      markdown: '# v2\n正文', claimIds: ['claim:test'], status: 'final',
    })
    assert.equal(second.version, 2)
    assert.equal(second.claimCount, 1)
    const list = listDeliverables({ db: store.db, workspaceId: WS })
    assert.equal(list.length, 1)
    assert.equal(list[0].version, 2)
    assert.equal(list[0].claimCount, 1)
    const detail = getDeliverable({ db: store.db, workspaceId: WS, deliverableId: first.deliverableId })
    assert.match(detail.markdown, /# v2/)
    assert.equal(detail.refs[0].claim_id, 'claim:test')
    const historical = getDeliverable({ db: store.db, workspaceId: WS, deliverableId: first.deliverableId, version: 1 })
    assert.equal(historical.markdown, '# v1\n正文')
    assert.equal(historical.version, 1)
    assert.equal(historical.sourcePath, null)
    assert.equal(historical.releaseId, null)
  } finally {
    store.close()
  }
})
