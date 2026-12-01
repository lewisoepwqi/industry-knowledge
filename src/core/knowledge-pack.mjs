// src/core/knowledge-pack.mjs — EXP2 §8 Industry Knowledge Pack 确定性导出器
//
// 纪律：
//   * 仅读取 stateAt(releaseId) 不可变视图，不读活表可变状态；
//   * 两次调用输出（JSON 与 Markdown）必须 byte-equal；
//   * 明确列出缺口（missing / partial），不用模型常识补齐。

import { createReleaseView } from './release-view.mjs'
import { computeFourCoverages } from './coverage-v3.mjs'

export function exportKnowledgePack({
  db,
  workspaceId,
  releaseId,
  slots = [],
  scope = null,
  closure = () => [],
}) {
  if (!releaseId) throw Object.assign(new Error('releaseId 必填'), { code: 'INVALID_ARGUMENT' })
  const relRow = db.prepare('SELECT release_id, manifest_hash, published_at FROM releases WHERE release_id=? AND workspace_id=?')
    .get(releaseId, workspaceId)
  if (!relRow) throw Object.assign(new Error(`release ${releaseId} 不存在`), { code: 'RELEASE_NOT_FOUND' })

  const state = createReleaseView({ db, workspaceId }).stateAt(releaseId)
  const coverages = computeFourCoverages({ db, workspaceId, releaseId, slots, scope, closure })

  const claims = []
  const evidenceMap = new Map()

  for (const claimId of Object.keys(state.claims).sort()) {
    const entry = state.claims[claimId]
    if (entry.lifecycle_status !== 'published') continue
    const rev = db.prepare(`SELECT claim_type, scope_id, expression_json, derivation_json
                              FROM claim_revisions WHERE claim_id=? AND revision=? AND workspace_id=?`)
      .get(claimId, entry.revision, workspaceId)
    const sc = rev?.scope_id
      ? db.prepare('SELECT dimensions_json FROM scopes WHERE scope_id=? AND workspace_id=?').get(rev.scope_id, workspaceId)
      : null
    const bindings = db.prepare(`
      SELECT eb.binding_id, eb.evidence_id, eb.relationship, eb.directness, eb.scope_match,
             e.snapshot_id, e.locator_kind, e.locator_json, e.original_text,
             sn.uri, sn.content_hash, sn.retrieved_at, sn.rights_snapshot_json, s.origin
        FROM evidence_bindings eb
        JOIN evidence e ON e.evidence_id = eb.evidence_id AND e.workspace_id = eb.workspace_id
        JOIN snapshots sn ON sn.snapshot_id = e.snapshot_id AND sn.workspace_id = e.workspace_id
        JOIN sources s ON s.source_id = sn.source_id AND s.workspace_id = sn.workspace_id
       WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
       ORDER BY eb.binding_id
    `).all(workspaceId, claimId, entry.revision)

    for (const b of bindings) {
      if (!evidenceMap.has(b.evidence_id)) {
        evidenceMap.set(b.evidence_id, {
          evidenceId: b.evidence_id,
          snapshotId: b.snapshot_id,
          uri: b.uri,
          contentHash: b.content_hash,
          retrievedAt: b.retrieved_at,
          origin: b.origin,
          locatorKind: b.locator_kind,
          locator: JSON.parse(b.locator_json || '{}'),
          quote: b.original_text,
          rights: JSON.parse(b.rights_snapshot_json || '{}'),
        })
      }
    }

    claims.push({
      claimId,
      revision: entry.revision,
      sinceRelease: entry.since_release,
      claimType: rev?.claim_type ?? 'descriptive',
      scope: sc ? JSON.parse(sc.dimensions_json || '{}') : {},
      expression: rev ? JSON.parse(rev.expression_json || '{}') : {},
      evidenceIds: bindings.filter(b => b.relationship === 'supports').map(b => b.evidence_id),
    })
  }

  const entities = state.entities
    .filter(e => e.state === 'published')
    .map(e => {
      const row = db.prepare('SELECT entity_type, canonical_name FROM entities WHERE entity_id=? AND workspace_id=?').get(e.id, workspaceId)
      return { entityId: e.id, revision: e.revision, entityType: row?.entity_type ?? null, canonicalName: row?.canonical_name ?? e.id }
    })

  const evidenceIndex = [...evidenceMap.values()].sort((a, b) => (a.evidenceId < b.evidenceId ? -1 : a.evidenceId > b.evidenceId ? 1 : 0))
  const gaps = coverages.details
    .filter(d => !d.published)
    .map(d => ({
      slotId: d.slotId,
      status: d.verified || d.candidate || d.evidence ? 'partial' : 'missing',
      hasEvidence: d.evidence,
      hasCandidate: d.candidate,
      hasVerified: d.verified,
    }))

  const lines = [
    `# Industry Knowledge Pack (${releaseId})`,
    '',
    `- Manifest Hash: \`${relRow.manifest_hash}\``,
    `- Published At: ${relRow.published_at}`,
    `- Published Claims: ${claims.length}`,
    `- Evidence Items: ${evidenceIndex.length}`,
    `- Gaps: ${gaps.length}`,
    '',
    '## Coverage Summary (Four Independent Metrics)',
    `- Evidence Coverage: ${coverages.evidenceCoverage.covered}/${coverages.evidenceCoverage.total}`,
    `- Candidate Coverage: ${coverages.candidateCoverage.covered}/${coverages.candidateCoverage.total}`,
    `- Verified Coverage: ${coverages.verifiedCoverage.covered}/${coverages.verifiedCoverage.total}`,
    `- Published Coverage: ${coverages.publishedCoverage.covered}/${coverages.publishedCoverage.total}`,
    '',
    '## Published Claims',
    ...claims.map(c => `- \`${c.claimId}@${c.revision}\` (${c.claimType}): ${c.expression?.text ?? JSON.stringify(c.expression)} [evidence: ${c.evidenceIds.join(', ') || 'none'}]`),
    '',
    '## Knowledge Gaps',
    ...(gaps.length === 0 ? ['- (none)'] : gaps.map(g => `- \`${g.slotId}\`: ${g.status} (evidence=${g.hasEvidence}, candidate=${g.hasCandidate}, verified=${g.hasVerified})`)),
  ]

  return {
    releaseId,
    manifestHash: relRow.manifest_hash,
    publishedAt: relRow.published_at,
    claims,
    entities,
    evidenceIndex,
    gaps,
    coverages,
    markdown: lines.join('\n'),
  }
}
