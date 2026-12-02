import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parsePdfBuffer, parseHtml } from '../providers/parser.mjs'
import { permitsEvidence, permitsLocalCopy } from './evidence-access.mjs'

const hash = data => 'sha256:' + createHash('sha256').update(data).digest('hex')
const usable = value => permitsEvidence(value) && permitsLocalCopy(value)

export function findFactorySnapshot({ db, workspaceId, artifactStore, url, snapshotId = null, includeRaw = false }) {
  const rows = db.prepare(`SELECT sn.*, s.rights_json, s.source_family_id, b.content_hash AS raw_hash
    FROM snapshots sn JOIN sources s ON s.workspace_id=sn.workspace_id AND s.source_id=sn.source_id
    JOIN artifact_blobs b ON b.blob_id=sn.blob_id
    WHERE sn.workspace_id=? AND sn.uri=? AND (? IS NULL OR sn.snapshot_id=?) AND s.origin='public'
    ORDER BY sn.retrieved_at DESC, sn.snapshot_id`).all(workspaceId, url, snapshotId, snapshotId)
  for (const row of rows) {
    if (![row.rights_json, row.rights_snapshot_json].every(value => usable(JSON.parse(value)))) continue
    const parser = row.mime === 'application/pdf' ? parsePdfBuffer
      : ['text/html', 'application/xhtml+xml'].includes(row.mime) ? data => parseHtml(data.toString('utf8')) : null
    if (!parser) continue
    const raw = readFileSync(artifactStore.resolvePayloadRef(row.storage_ref.replace(/^blobs\//, '')))
    if (hash(raw) !== row.raw_hash) throw new Error('快照原件哈希不一致')
    const parsed = parser(raw)
    if (!parsed.ok || hash(parsed.fullText) !== row.content_hash) continue
    return { snapshotId: row.snapshot_id, rawHash: row.raw_hash, parsedHash: row.content_hash,
      textAvailable: parsed.textAvailable, requiresVisualReview: parsed.requiresVisualReview, parsed,
      sourceFamilyId: row.source_family_id, ...(includeRaw ? { raw } : {}) }
  }
  return null
}
