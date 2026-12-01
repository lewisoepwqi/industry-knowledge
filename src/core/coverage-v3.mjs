// src/core/coverage-v3.mjs — EXP2 §5 四套诊断覆盖率（不替代正式覆盖率）
//
// 权威：experiments/exp2/research-spec.md §5。
// 四套指标并列报告，互不合并：
//   1. evidenceCoverage : 有 >=1 条 admitted evidence 的 required slot
//   2. candidateCoverage: 有 >=1 条 schema 有效 candidate+ claim（含 binding）的 required slot
//   3. verifiedCoverage : 有 >=1 条绑定 G1–G4 显式 pass claim 的 required slot
//   4. publishedCoverage: 在 stateAt(releaseId) 中有 >=1 条 published（非 advisory、scope 匹配）claim 的 required slot

import { matchScope } from './scope-match.mjs'
import { createReleaseView } from './release-view.mjs'

function ratioOf(covered, total) {
  return total === 0 ? null : covered / total
}

function slotClaims(db, workspaceId, slotId) {
  return db.prepare(`
    SELECT c.claim_id, c.revision, c.lifecycle_status, c.release_kind, cr.scope_id
      FROM claim_revisions cr
      JOIN claims c ON c.claim_id = cr.claim_id AND c.revision = cr.revision AND c.workspace_id = cr.workspace_id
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
}) {
  const required = slots.filter(s => s.required !== false)
  const total = required.length
  const releaseState = releaseId ? createReleaseView({ db, workspaceId }).stateAt(releaseId) : null

  const scopeCache = new Map()
  const scopeOf = (scopeId) => {
    if (!scopeId) return null
    if (scopeCache.has(scopeId)) return scopeCache.get(scopeId)
    const row = db.prepare('SELECT dimensions_json FROM scopes WHERE scope_id=? AND workspace_id=?').get(scopeId, workspaceId)
    const parsed = row ? { dimensions: JSON.parse(row.dimensions_json).dimensions ?? JSON.parse(row.dimensions_json) } : null
    scopeCache.set(scopeId, parsed)
    return parsed
  }

  let evCov = 0, candCov = 0, verCov = 0, pubCov = 0
  const details = []

  for (const s of required) {
    const slotScope = s.scope ?? scope
    const claims = slotClaims(db, workspaceId, s.slotId)

    let hasEvidence = false
    let hasCandidate = false
    let hasVerified = false
    let hasPublished = false

    for (const c of claims) {
      const bindings = db.prepare(`
        SELECT eb.binding_id, e.status AS ev_status
          FROM evidence_bindings eb
          JOIN evidence e ON e.evidence_id = eb.evidence_id AND e.workspace_id = eb.workspace_id
         WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
      `).all(workspaceId, c.claim_id, c.revision)

      const admittedBindings = bindings.filter(b => b.ev_status === 'admitted')
      if (admittedBindings.length > 0) hasEvidence = true
      if (bindings.length > 0) hasCandidate = true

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
      if (g1to4Pass && bindings.length > 0) hasVerified = true

      // Published（仅读 releaseState 视图 + scope 匹配）
      if (releaseState && c.release_kind !== 'advisory') {
        const relEntry = releaseState.claims[c.claim_id]
        if (relEntry && relEntry.lifecycle_status === 'published') {
          let sm = 'exact'
          if (slotScope) {
            const cs = scopeOf(c.scope_id)
            sm = cs ? matchScope(cs, slotScope, closure) : 'unknown'
          }
          if (sm === 'exact' || sm === 'compatible') hasPublished = true
        }
      }
    }

    // 也允许 slot 直接挂 admitted evidence_ids（尚未编译 claim 的早期阶段）
    if (!hasEvidence && Array.isArray(s.evidenceIds) && s.evidenceIds.length > 0) {
      for (const eid of s.evidenceIds) {
        const ev = db.prepare("SELECT status FROM evidence WHERE evidence_id=? AND workspace_id=?").get(eid, workspaceId)
        if (ev?.status === 'admitted') { hasEvidence = true; break }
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
