// 交付物资产化：正文、版本、引用主张与核验状态入库。
import { createHash, randomUUID } from 'node:crypto'

const err = (code, message) => Object.assign(new Error(message), { code })
const sha256 = value => 'sha256:' + createHash('sha256').update(String(value)).digest('hex')

export function saveDeliverable({
  db, workspaceId, deliverableId = null, title, markdown, status = 'final',
  claimIds = [], releaseId = null, sourcePath = null, createdBy = 'owner',
  now = new Date().toISOString(),
}) {
  if (!title || !String(title).trim()) throw err('INVALID_ARGUMENT', 'title 必填')
  if (!markdown || !String(markdown).trim()) throw err('INVALID_ARGUMENT', 'markdown 正文必填')
  if (!['draft', 'final', 'superseded'].includes(status)) throw err('INVALID_ARGUMENT', `未知 status: ${status}`)
  const body = String(markdown)
  const contentHash = sha256(body)
  const refs = [...new Set(claimIds.filter(Boolean))].map(claimId => {
    const claim = db.prepare('SELECT claim_id, revision, lifecycle_status, published_in_release_id FROM claims WHERE workspace_id=? AND claim_id=?')
      .get(workspaceId, claimId)
    if (!claim) throw err('INVALID_ARGUMENT', `引用的主张不存在: ${claimId}`)
    return { ...claim, releaseId: releaseId ?? claim.published_in_release_id ?? null }
  })

  db.exec('BEGIN IMMEDIATE')
  try {
    let id = deliverableId
    let version = 1
    if (id) {
      const existing = db.prepare('SELECT current_version FROM deliverables WHERE workspace_id=? AND deliverable_id=?').get(workspaceId, id)
      if (!existing) throw err('NOT_FOUND', `交付物不存在: ${id}`)
      const latest = db.prepare('SELECT version, content_hash FROM deliverable_versions WHERE workspace_id=? AND deliverable_id=? ORDER BY version DESC LIMIT 1')
        .get(workspaceId, id)
      if (latest?.content_hash === contentHash) {
        db.exec('COMMIT')
        return { deliverableId: id, version: latest.version, contentHash, replayed: true, claimCount: refs.length }
      }
      version = Number(existing.current_version) + 1
      db.prepare('UPDATE deliverables SET title=?, current_version=?, updated_at=? WHERE workspace_id=? AND deliverable_id=?')
        .run(String(title).trim(), version, now, workspaceId, id)
    } else {
      id = `deliv:${randomUUID().replace(/-/g, '').slice(0, 12)}`
      db.prepare('INSERT INTO deliverables(deliverable_id, workspace_id, title, current_version, created_at, updated_at) VALUES(?,?,?,?,?,?)')
        .run(id, workspaceId, String(title).trim(), version, now, now)
    }
    db.prepare(`INSERT INTO deliverable_versions(workspace_id, deliverable_id, version, body_markdown, content_hash, status, release_id, source_path, created_by, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(workspaceId, id, version, body, contentHash, status, releaseId, sourcePath, createdBy, now)
    const insertRef = db.prepare(`INSERT INTO deliverable_claim_refs(workspace_id, deliverable_id, version, claim_id, claim_revision, release_id, verification_status)
      VALUES(?,?,?,?,?,?,?)`)
    for (const ref of refs) insertRef.run(workspaceId, id, version, ref.claim_id, ref.revision, ref.releaseId, ref.lifecycle_status)
    db.exec('COMMIT')
    return { deliverableId: id, version, contentHash, replayed: false, claimCount: refs.length }
  } catch (cause) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    throw cause
  }
}

export function listDeliverables({ db, workspaceId }) {
  return db.prepare(`SELECT d.deliverable_id, d.title, d.current_version, d.updated_at,
      v.content_hash, v.status, v.release_id, v.source_path,
      (SELECT count(*) FROM deliverable_claim_refs r WHERE r.workspace_id=d.workspace_id AND r.deliverable_id=d.deliverable_id AND r.version=d.current_version) AS claim_count
    FROM deliverables d JOIN deliverable_versions v
      ON v.workspace_id=d.workspace_id AND v.deliverable_id=d.deliverable_id AND v.version=d.current_version
    WHERE d.workspace_id=? ORDER BY d.updated_at DESC`).all(workspaceId).map(row => ({
    deliverableId: row.deliverable_id,
    title: row.title,
    version: row.current_version,
    contentHash: row.content_hash,
    status: row.status,
    releaseId: row.release_id,
    sourcePath: row.source_path,
    claimCount: row.claim_count,
    updatedAt: row.updated_at,
  }))
}

export function getDeliverable({ db, workspaceId, deliverableId, version = null }) {
  const head = db.prepare('SELECT * FROM deliverables WHERE workspace_id=? AND deliverable_id=?').get(workspaceId, deliverableId)
  if (!head) throw err('NOT_FOUND', `交付物不存在: ${deliverableId}`)
  const v = version ?? head.current_version
  const body = db.prepare('SELECT * FROM deliverable_versions WHERE workspace_id=? AND deliverable_id=? AND version=?').get(workspaceId, deliverableId, v)
  if (!body) throw err('NOT_FOUND', `交付物版本不存在: ${deliverableId}@${v}`)
  const refs = db.prepare('SELECT claim_id, claim_revision, release_id, verification_status FROM deliverable_claim_refs WHERE workspace_id=? AND deliverable_id=? AND version=?')
    .all(workspaceId, deliverableId, v)
  return {
    deliverableId, title: head.title, version: v, markdown: body.body_markdown,
    contentHash: body.content_hash, status: body.status, releaseId: body.release_id,
    sourcePath: body.source_path, createdAt: body.created_at, refs,
  }
}
