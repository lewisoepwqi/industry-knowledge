// 重复条目的证据追加：不改变已发布 release，只向 pending_review 主张补充证据。
import { createHash } from 'node:crypto'

const err = (code, message) => Object.assign(new Error(message), { code })
const sha256 = value => 'sha256:' + createHash('sha256').update(String(value)).digest('hex')

export function appendEvidenceToClaim({ db, workspaceId, claimId, finding, runId, now = new Date().toISOString() }) {
  const claim = db.prepare('SELECT claim_id, revision, lifecycle_status, scope_id FROM claims WHERE workspace_id=? AND claim_id=?')
    .get(workspaceId, claimId)
  if (!claim) return { appended: false, reason: 'missing' }
  if (claim.lifecycle_status !== 'pending_review') return { appended: false, reason: 'not_pending' }
  const quote = String(finding.quote ?? '').trim()
  const sourceUrl = String(finding.sourceUrl ?? '').trim()
  if (!quote || !sourceUrl) return { appended: false, reason: 'missing_quote' }
  const key = createHash('sha256').update(`${claimId}|${sourceUrl}|${quote}`).digest('hex')
  const bindingId = `bind:sup.${key.slice(0, 20)}`
  if (db.prepare('SELECT 1 FROM evidence_bindings WHERE workspace_id=? AND binding_id=? AND revision=1').get(workspaceId, bindingId)) {
    return { appended: false, reason: 'already_linked' }
  }
  const sourceId = `src:sup.${key.slice(0, 20)}`
  const snapshotId = `snap:sup.${key.slice(0, 20)}`
  const evidenceId = `ev:sup.${key.slice(0, 20)}`
  const familyId = `sf:sup.${createHash('sha256').update(sourceUrl).digest('hex').slice(0, 20)}`
  const rights = JSON.stringify({ access_level: 'public', use_scope: 'cite_only', retention: 'full_text' })
  const quoteHash = sha256(quote)
  const locator = JSON.stringify({ url: sourceUrl, title: finding.sourceTitle ?? '', fetchStatus: 'not_fetched', quoteVerified: false, supplement: true })
  const existingFamilies = new Set(db.prepare(`SELECT DISTINCT s.source_family_id AS family
    FROM evidence_bindings eb
    JOIN evidence e ON e.evidence_id=eb.evidence_id AND e.workspace_id=eb.workspace_id
    JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
    JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
    WHERE eb.workspace_id=? AND eb.claim_id=?`).all(workspaceId, claimId).map(row => row.family))
  const independent = existingFamilies.has(familyId) ? 0 : 1

  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT OR IGNORE INTO sources(source_id,workspace_id,source_family_id,publisher,origin,role,canonical_uri,rights_json,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(sourceId, workspaceId, familyId, finding.sourceTitle ?? null, 'public', 'primary', sourceUrl, rights, now)
    db.prepare(`INSERT OR IGNORE INTO snapshots(snapshot_id,workspace_id,source_id,uri,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json,text_available)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(snapshotId, workspaceId, sourceId, sourceUrl, now, quoteHash, 'text/plain', 'duplicate_supplement', '1.0.0', `inline:${snapshotId}`, rights, 1)
    db.prepare(`INSERT OR IGNORE INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,normalized_text,extraction_method,research_run_id,requires_visual_review,status,admitted_at,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(evidenceId, workspaceId, snapshotId, 'text', locator, quoteHash, quote, quote, 'manual', runId, 0, 'admitted', now, now)
    db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,assessed_by_run_id,independent_support,recorded_at)
      VALUES(?,1,?,?,?,?,?,?,?,?,?,?,?)`).run(bindingId, workspaceId, claimId, claim.revision, evidenceId, 'supports', 'direct', 'exact', now, runId, independent, now)
    db.prepare('UPDATE claims SET updated_at=? WHERE workspace_id=? AND claim_id=?').run(now, workspaceId, claimId)
    db.exec('COMMIT')
    return { appended: true, evidenceId, independentSupport: independent === 1 }
  } catch (cause) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    throw err('EVIDENCE_APPEND_FAILED', String(cause?.message ?? cause))
  }
}
