import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { openQueryStore } from '../../../src/core/store.mjs'

const members = {
  claims: 'claim_id',
  claim_revisions: 'claim_id, revision',
  entities: 'entity_id',
  scopes: 'scope_id',
  evidence: 'evidence_id',
  snapshots: 'snapshot_id',
  evidence_bindings: 'binding_id, revision',
  inferences: 'inference_id',
  releases: 'release_id',
  release_members: 'release_id, member_kind, member_id, member_revision',
}

export function captureReplayState({ db, workspaceId, idempotencyKey }) {
  const ownTransaction = !db.isTransaction
  if (ownTransaction) db.exec('BEGIN')
  try {
    const receipt = db.prepare(`SELECT r.receipt_id AS receiptId, r.kind,
      r.basis_release_id AS basis, r.produced_release_id AS produced, r.reused_claim_refs_json AS reused,
      k.payload_digest AS digest, r.payload_digest AS receiptDigest
      FROM idempotency k JOIN receipts r ON r.receipt_id=k.receipt_id AND r.workspace_id=k.workspace_id
      WHERE k.workspace_id=? AND k.idempotency_key=? AND r.idempotency_key=k.idempotency_key`).get(workspaceId, idempotencyKey)
    if (!receipt || receipt.digest !== receipt.receiptDigest) throw new Error('未找到一致的幂等回执')
    const current = db.prepare('SELECT release_id AS releaseId, seq FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (!current) throw new Error('未找到工作区发布指针')
    const assets = Object.fromEntries(Object.entries(members).map(([table, order]) => {
      const hash = createHash('sha256')
      let rows = 0
      for (const row of db.prepare(`SELECT * FROM ${table} WHERE workspace_id=? ORDER BY ${order}`).iterate(workspaceId)) {
        hash.update(JSON.stringify(row)).update('\n')
        rows++
      }
      return [table, { rows, sha256: hash.digest('hex') }]
    }))
    const { receiptDigest, reused, ...identity } = receipt
    return { workspaceId, idempotencyKey, receipt: { ...identity, reused: JSON.parse(reused) }, current, assets }
  } finally {
    if (ownTransaction) db.exec('ROLLBACK')
  }
}

export function auditReplay({ before, after }) {
  if (before.workspaceId !== after.workspaceId || before.idempotencyKey !== after.idempotencyKey) {
    throw new Error('两次捕获来自不同工作区或幂等键')
  }
  const changedAssets = Object.keys(members).filter(table => !isDeepStrictEqual(before.assets[table], after.assets[table]))
  const sameReceipt = isDeepStrictEqual(before.receipt, after.receipt)
  const sameCurrentRelease = isDeepStrictEqual(before.current, after.current)
  return { workspaceId: after.workspaceId, receiptId: after.receipt.receiptId, sameReceipt, sameCurrentRelease,
    changedAssets, zeroDuplicateWrites: sameReceipt && sameCurrentRelease && changedAssets.length === 0 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [database, workspaceId, idempotencyKey, beforeFile] = process.argv.slice(2)
  if (!idempotencyKey) throw new Error('Usage: node audit-replay.mjs <database> <workspace> <idempotency key> [prior-capture.json]')
  const store = openQueryStore(database)
  try {
    const after = captureReplayState({ db: store.db, workspaceId, idempotencyKey })
    const result = beforeFile ? auditReplay({ before: JSON.parse(readFileSync(beforeFile, 'utf8')), after }) : after
    console.log(JSON.stringify(result, null, 2))
    if (beforeFile && !result.zeroDuplicateWrites) process.exitCode = 1
  } finally {
    store.close()
  }
}
