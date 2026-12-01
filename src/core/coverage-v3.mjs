// src/core/coverage-v3.mjs — EXP2 §5 四套诊断覆盖率（不替代正式覆盖率）
//
// 权威：experiments/exp2/research-spec.md §5。
// 四套指标并列报告，互不合并：
//   1. evidenceCoverage : 有 >=1 条 admitted evidence 的 required slot
//   2. candidateCoverage: 有 >=1 条 schema 有效 candidate+ claim（含 binding）的 required slot
//   3. verifiedCoverage : 有 >=1 条绑定 G1–G4 显式 pass claim 的 required slot
//   4. publishedCoverage: 当期发布知识达到复用充分性要求的 required slot

import { claimEvidence, permitsEvidence } from './evidence-access.mjs'
import { createRetrieval } from './retrieval.mjs'
import { createReuse } from './reuse.mjs'

function ratioOf(covered, total) {
  return total === 0 ? null : covered / total
}

function slotClaims(db, workspaceId, slotId) {
  return db.prepare(`
    SELECT cr.claim_id, cr.revision
      FROM claim_revisions cr
     WHERE cr.workspace_id = ?
       AND (json_extract(cr.expression_json, '$.slot_id') = ?
         OR json_extract(cr.derivation_json, '$.slot_id') = ?)
  `).all(workspaceId, slotId, slotId)
}

export function computeFourCoverages({
  db,
  workspaceId,
  releaseId = null,
  slots = [],
  scope = null,
  closure = () => [],
  semanticVerifier = null,
  operation = 'query',
}) {
  const required = slots.filter(s => s.required !== false)
  const total = required.length
  const retrieval = createRetrieval({ db, workspaceId, closure })
  const reuse = createReuse({ retrieval, semanticVerifier })

  let evCov = 0, candCov = 0, verCov = 0, pubCov = 0
  const details = []

  for (const s of required) {
    const claims = slotClaims(db, workspaceId, s.slotId)
    const answer = releaseId && s.question
      ? reuse.gapReport({ spec: { slots: [{ ...s, scope: s.scope ?? scope }] }, basisReleaseId: releaseId, operation }).slots[0]
      : null
    const hasPublished = answer?.sufficient === true

    let hasEvidence = false
    let hasCandidate = false
    let hasVerified = false

    for (const c of claims) {
      const evidence = claimEvidence(db, workspaceId, c.claim_id, c.revision, operation)
      if (evidence.rows.length > 0) hasEvidence = true
      if (evidence.hasCandidateEvidence) hasCandidate = true

      // G1–G4 绑定显式 pass
      const gRows = db.prepare(`
        SELECT gate_id, gate_verdict FROM gate_results
         WHERE workspace_id=? AND subject_kind='claim' AND subject_id=? AND subject_revision=?
           AND gate_id IN ('G1','G2','G3','G4')
         ORDER BY decided_at DESC, rowid DESC
      `).all(workspaceId, c.claim_id, c.revision)
      const latestByGate = new Map()
      for (const r of gRows) if (!latestByGate.has(r.gate_id)) latestByGate.set(r.gate_id, r.gate_verdict)
      const g1to4Pass = ['G1', 'G2', 'G3', 'G4'].every(g => latestByGate.get(g) === 'pass')
      if (g1to4Pass && evidence.hasAdmittedSupport) hasVerified = true
    }

    // 也允许 slot 直接挂 admitted evidence_ids（尚未编译 claim 的早期阶段）
    if (!hasEvidence && Array.isArray(s.evidenceIds) && s.evidenceIds.length > 0) {
      for (const eid of s.evidenceIds) {
        const ev = db.prepare(`SELECT e.status, sn.rights_snapshot_json, s.rights_json
          FROM evidence e JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
          JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
          WHERE e.evidence_id=? AND e.workspace_id=?`).get(eid, workspaceId)
        if (ev?.status === 'admitted' && permitsEvidence(JSON.parse(ev.rights_snapshot_json), operation) &&
            permitsEvidence(JSON.parse(ev.rights_json), operation)) { hasEvidence = true; break }
      }
    }

    if (hasEvidence) evCov++
    if (hasCandidate) candCov++
    if (hasVerified) verCov++
    if (hasPublished) pubCov++
    details.push({
      slotId: s.slotId,
      evidence: hasEvidence,
      candidate: hasCandidate,
      verified: hasVerified,
      published: hasPublished,
      relevant: answer?.relevant ?? false,
      applicable: answer?.applicable ?? false,
      sufficient: hasPublished,
    })
  }

  return {
    evidenceCoverage: { covered: evCov, total, ratio: ratioOf(evCov, total) },
    candidateCoverage: { covered: candCov, total, ratio: ratioOf(candCov, total) },
    verifiedCoverage: { covered: verCov, total, ratio: ratioOf(verCov, total) },
    publishedCoverage: { covered: pubCov, total, ratio: ratioOf(pubCov, total) },
    details,
  }
}
