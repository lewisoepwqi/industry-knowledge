// P2a-08 recovery seam — contracts/publish-transaction.md §4 + versioning-and-artifacts.md §6（DR-M18）
// 被测公共接口：src/core/recovery.mjs 的 createRecovery（scan）
// 纪律：只报告与安全修复，不臆造状态；committing 以 releases 行存在性为唯一判据；
//       reserved 超期转 expired_unknown（保守）；孤儿 blob 只报告不删除。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis, appendEvent } from '../../../src/core/store.mjs'
import { createRecovery } from '../../../src/core/recovery.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const sha = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex')

function setup({ path = ':memory:' } = {}) {
  const { db, close } = openStore(path)
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0, spec: { budget_json: '{}' } })
  return { db, close, recovery: createRecovery({ db, workspaceId: WS, clock: () => T0 }) }
}
function addRelease(db, id, seq) {
  db.prepare(`INSERT INTO releases(release_id,workspace_id,seq,published_at,patch_id,committed_operation_ids_json,closure_refs_json,ontology_version,predicate_registry_version,policy_version,manifest_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, WS, seq, T0, 'patch:genesis', '[]', '{}', '1.0.0', '1.2.0', 'p1', sha(id), T0)
}

test('干净 run（状态与最后事件一致）→ 无 AUDIT_GAP', () => {
  const { db, close, recovery } = setup()
  db.prepare('UPDATE runs SET state=? WHERE run_id=?').run('scoping', RUN)
  appendEvent(db, { workspaceId: WS, eventType: 'run_started', actor: 'core', actorType: 'system', runId: RUN, payload: { transition: 'R01', to: 'scoping' }, now: T0 })
  const r = recovery.scan({ now: T0 })
  assert.equal(r.runs.find(x => x.runId === RUN).auditGap, false)
  close()
})

test('状态已前移但无对应事件 → AUDIT_GAP（只报告，不改数据）', () => {
  const { db, close, recovery } = setup()
  db.prepare('UPDATE runs SET state=? WHERE run_id=?').run('researching', RUN)
  const r = recovery.scan({ now: T0 })
  const row = r.runs.find(x => x.runId === RUN)
  assert.equal(row.auditGap, true)
  assert.equal(db.prepare('SELECT state FROM runs WHERE run_id=?').get(RUN).state, 'researching', '不得擅自改状态')
  close()
})

test('committing 且存在 release 行 → 视为已提交（不回滚）；无 release 行 → 需按 STALE_BASE 重试', () => {
  const { db, close, recovery } = setup()
  db.prepare('UPDATE runs SET state=? WHERE run_id=?').run('committing', RUN)
  // 情形 A：无 release 行
  let r = recovery.scan({ now: T0 })
  let row = r.runs.find(x => x.runId === RUN)
  assert.equal(row.committingVerdict, 'not_committed')
  assert.equal(row.action, 'retry_or_stale_base')
  // 情形 B：有 release 行
  addRelease(db, 'release:committed_ok', 2)
  r = recovery.scan({ now: T0 })
  row = r.runs.find(x => x.runId === RUN)
  assert.equal(row.committingVerdict, 'committed')
  close()
})

test('reserved 超期账本行 → scan 转 expired_unknown（保守计入）', () => {
  const { db, close, recovery } = setup()
  db.prepare(`INSERT INTO budget_ledger_v2(ledger_id,workspace_id,run_id,level,subject,reserved_amount,status,reserved_at,expires_at)
              VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('ledger:x', WS, RUN, 'run', 'search', 2, 'reserved', T0, T0)
  const r = recovery.scan({ now: '2026-11-30T01:00:00Z' })
  assert.equal(r.budgetReaped, 1)
  const row = db.prepare('SELECT status, settled_amount, usage_known FROM budget_ledger_v2 WHERE ledger_id=?').get('ledger:x')
  assert.equal(row.status, 'expired_unknown')
  assert.equal(row.settled_amount, 2)
  assert.equal(row.usage_known, 0)
  close()
})

test('孤儿 blob（无 stage_artifacts 引用且超期）→ 只报告为 GC 候选，不删除', () => {
  const { db, close, recovery } = setup()
  const hash = sha('orphan-bytes')
  const hex = hash.slice(7)
  db.prepare(`INSERT INTO artifact_blobs(blob_id,content_hash,media_type,byte_size,storage_ref,created_at) VALUES(?,?,?,?,?,?)`)
    .run('blob:orphan', hash, 'text/plain', 12, `blobs/${hex.slice(0, 2)}/${hex.slice(2, 4)}/${hex}`, '2026-01-01T00:00:00Z')
  const r = recovery.scan({ now: T0, graceDays: 7 })
  assert.ok(r.gcCandidates.some(c => c.blobId === 'blob:orphan'))
  assert.equal(db.prepare('SELECT count(*) n FROM artifact_blobs WHERE blob_id=?').get('blob:orphan').n, 1, '不得删除')
  close()
})

test('scan 报告结构稳定（runs/budgetReaped/gcCandidates），无 run 时不报错', () => {
  const { db, close, recovery } = setup()
  db.prepare('DELETE FROM units WHERE run_id=?').run(RUN)
  const r = recovery.scan({ now: T0 })
  assert.ok(Array.isArray(r.runs))
  assert.equal(typeof r.budgetReaped, 'number')
  assert.ok(Array.isArray(r.gcCandidates))
  close()
})