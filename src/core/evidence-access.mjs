// The shared workspace view serves explicitly authorized public evidence.
const active = rights => !rights?.expires_at || Date.parse(rights.expires_at) > Date.now()

export function permitsLocalCopy(rights) {
  return active(rights) && (rights?.usage_scope === 'internal_analysis_only' ||
    (['public', 'internal', 'restricted'].includes(rights?.access_level) &&
     ['local_copy', 'redistributable'].includes(rights.use_scope) && rights.retention === 'full_text'))
}

export function permitsEvidence(rights, operation) {
  if (rights?.access_level !== 'public') return false
  if (!['short_excerpt', 'full_text'].includes(rights.retention)) return false
  if (!active(rights)) return false
  return operation === 'export'
    ? rights.use_scope === 'redistributable'
    : ['cite_only', 'local_copy', 'redistributable'].includes(rights.use_scope)
}

export function claimEvidence(db, workspaceId, claimId, revision, operation = 'query', publishedIn = null) {
  const rows = db.prepare(`
    SELECT eb.binding_id, eb.evidence_id, eb.relationship, eb.directness, eb.scope_match,
           e.snapshot_id, e.status, e.locator_kind, e.locator_json, e.original_text, e.quote_hash,
           e.reading_depth,
           sn.uri, sn.content_hash, sn.retrieved_at, sn.rights_snapshot_json,
           s.source_id, s.source_family_id, s.origin, s.rights_json,
           s.evidence_tier, s.effective_status, s.effective_date, s.superseded_by_source_id, s.source_lineage_id,
           b.content_hash AS raw_hash
      FROM evidence_bindings eb
      JOIN evidence e ON e.evidence_id=eb.evidence_id AND e.workspace_id=eb.workspace_id
      JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
      JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
      LEFT JOIN artifact_blobs b ON b.blob_id=sn.blob_id
     WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
       AND (? IS NULL OR EXISTS (
         SELECT 1 FROM release_members m
          WHERE m.release_id=? AND m.workspace_id=eb.workspace_id AND m.member_kind='binding'
            AND m.member_id=eb.binding_id AND m.member_revision=eb.revision
         UNION ALL
         SELECT 1 FROM release_counter_bindings cb
          WHERE cb.release_id=? AND cb.workspace_id=eb.workspace_id AND cb.claim_id=eb.claim_id
            AND cb.binding_id=eb.binding_id AND cb.binding_revision=eb.revision
       ))
     ORDER BY eb.binding_id, eb.revision
  `).all(workspaceId, claimId, revision, publishedIn, publishedIn, publishedIn)
  const authorized = rows.filter(row =>
    permitsEvidence(JSON.parse(row.rights_json ?? '{}'), operation) &&
    permitsEvidence(JSON.parse(row.rights_snapshot_json ?? '{}'), operation))
  const admitted = authorized.filter(row => row.status === 'admitted')
  return {
    rows: admitted,
    hasCandidateEvidence: authorized.some(row => row.status !== 'rejected'),
    restricted: authorized.length !== rows.length,
    hasAdmittedSupport: admitted.some(row => row.relationship === 'supports' && ['exact', 'compatible'].includes(row.scope_match)),
  }
}
