// src/core/retrieval.mjs — P2a-07 检索与复用（seam：createRetrieval）
//
// 权威：contracts/tools.json（knowledge_search 参数/返回）、coverage.md §2（可见性）、
//       RP02（reuse_only：0 搜索 + no_change receipt）、WF13（旧 release 永远可查）。
//
// 默认可见性（不得放宽）：
//   * 只返回 claims.lifecycle_status='published'
//   * 排除 release_advisory_claims 中的 advisory 主张（Q3 / CLOS-C3）
//   * 排除引用 provisional 实体的主张（AT-13 / CL-05）
//   * scope 过滤：incompatible 不返回；unknown 返回但不计覆盖（RP03）

import { createHash } from 'node:crypto'
import { matchScope, countsForCoverage } from './scope-match.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })
const sha256 = (s) => createHash('sha256').update(s).digest('hex')

export function createRetrieval({ db, workspaceId, closure = () => [] }) {
  /** 解析 release_selector → release_id（latest 用 current_release 指针）。 */
  function resolveRelease(selector = { kind: 'latest' }) {
    if (selector.kind === 'exact') {
      const r = db.prepare('SELECT release_id FROM releases WHERE release_id=? AND workspace_id=?').get(selector.value, workspaceId)
      if (!r) throw err('RELEASE_NOT_FOUND', `release ${selector.value} 不存在`)
      return r.release_id
    }
    if (selector.kind === 'as_of') {
      const r = db.prepare(`SELECT release_id FROM releases WHERE workspace_id=? AND published_at<=? ORDER BY seq DESC LIMIT 1`).get(workspaceId, selector.value)
      if (!r) throw err('RELEASE_NOT_FOUND', `as_of ${selector.value} 无可用 release`)
      return r.release_id
    }
    const cur = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (!cur) throw err('NO_CURRENT_RELEASE', 'current_release 缺失')
    return cur.release_id
  }

  /** 该 claim revision 的 expression_json（用于判定是否引用 provisional 实体）。 */
  function expressionOf(claimId, revision) {
    const row = db.prepare('SELECT expression_json FROM claim_revisions WHERE claim_id=? AND revision=?').get(claimId, revision)
    return row ? JSON.parse(row.expression_json) : {}
  }

  function provisionalEntityIds() {
    return new Set(db.prepare("SELECT entity_id FROM entities WHERE workspace_id=? AND status='provisional'").all(workspaceId).map(r => r.entity_id))
  }

  function entityRefsOf(expr) {
    const out = []
    const push = (t) => { if (t && typeof t === 'object' && t.entity_id) out.push(t.entity_id) }
    if (expr?.triple) { push(expr.triple.subject); push(expr.triple.object) }
    push(expr?.subject); push(expr?.object)
    return out
  }

  function scopeOf(scopeId) {
    const row = db.prepare('SELECT dimensions_json FROM scopes WHERE scope_id=? AND workspace_id=?').get(scopeId, workspaceId)
    return row ? { dimensions: JSON.parse(row.dimensions_json).dimensions ?? JSON.parse(row.dimensions_json) } : null
  }

  /**
   * knowledge_search（默认 visibility=published）。
   * returns { releaseId, items: [{claimId, revision, claimType, scopeMatch, countsForCoverage}] }
   */
  function search({ query, scope = null, claimTypes = null, limit = 20, releaseSelector = { kind: 'latest' } } = {}) {
    if (typeof query !== 'string' || query.length === 0) throw err('INVALID_ARGUMENT', 'query 必填')
    const releaseId = resolveRelease(releaseSelector)

    const memberIds = db.prepare(`SELECT member_id FROM release_members
                                   WHERE release_id=? AND member_kind='claim'`).all(releaseId).map(r => r.member_id)
    const advisoryIds = new Set(db.prepare('SELECT claim_id FROM release_advisory_claims WHERE release_id=?').all(releaseId).map(r => r.claim_id))
    const provisional = provisionalEntityIds()

    const items = []
    for (const claimId of memberIds) {
      if (advisoryIds.has(claimId)) continue
      const c = db.prepare('SELECT claim_id, revision, claim_type, scope_id, lifecycle_status FROM claims WHERE claim_id=? AND workspace_id=?').get(claimId, workspaceId)
      if (!c) continue
      if (c.lifecycle_status !== 'published') continue // 默认只返回已发布
      if (claimTypes && !claimTypes.includes(c.claim_type)) continue
      const expr = expressionOf(c.claim_id, c.revision)
      if (entityRefsOf(expr).some(e => provisional.has(e))) continue // provisional 实体不进默认检索

      let scopeMatch = 'unknown'
      if (scope) {
        const cs = scopeOf(c.scope_id)
        scopeMatch = cs ? matchScope(cs, scope, closure) : 'unknown'
        if (scopeMatch === 'incompatible') continue
      }
      items.push({ claimId: c.claim_id, revision: c.revision, claimType: c.claim_type, scopeMatch, countsForCoverage: countsForCoverage(scopeMatch) })
      if (items.length >= limit) break
    }
    return { releaseId, items }
  }

  /**
   * RP02：复用足够的 no_change receipt（produced_release_id=NULL，不产生 release/搜索）。
   * 同 idempotency_key 重放返回原 receipt。
   */
  function noChangeReceipt({ runId, patchId, basisReleaseId, idempotencyKey, payloadDigest, reusedClaimRefs = [], now = new Date().toISOString() }) {
    if (!idempotencyKey || !payloadDigest) throw err('INVALID_ARGUMENT', 'idempotencyKey/payloadDigest 必填')
    db.exec('BEGIN IMMEDIATE')
    try {
      const prior = db.prepare('SELECT payload_digest, receipt_id FROM idempotency WHERE workspace_id=? AND idempotency_key=?').get(workspaceId, idempotencyKey)
      if (prior) {
        if (prior.payload_digest !== payloadDigest) throw err('IDEMPOTENCY_CONFLICT', '幂等键已存在但 payload_digest 不同')
        db.exec('COMMIT')
        return { receiptId: prior.receipt_id, replayed: true, kind: 'no_change' }
      }
      const seq = db.prepare('SELECT COALESCE(MAX(rowid),0)+1 s FROM receipts').get().s
      const receiptId = `receipt:nochange.${seq}`
      const idemId = `idem:nochange.${seq}`
      db.prepare(`INSERT INTO receipts(receipt_id,workspace_id,kind,idempotency_key,basis_release_id,produced_release_id,reused_claim_refs_json,payload_digest,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(receiptId, workspaceId, 'no_change', idempotencyKey, basisReleaseId, null, JSON.stringify(reusedClaimRefs), payloadDigest, now)
      db.prepare(`INSERT INTO idempotency(idempotency_id,workspace_id,idempotency_key,payload_digest,receipt_id,created_at) VALUES(?,?,?,?,?,?)`)
        .run(idemId, workspaceId, idempotencyKey, payloadDigest, receiptId, now)
      const evSeq = db.prepare('SELECT COALESCE(MAX(seq),0)+1 s FROM events WHERE workspace_id=?').get(workspaceId).s
      db.prepare(`INSERT INTO events(event_id,workspace_id,seq,run_id,event_type,actor,actor_type,payload_json,recorded_at) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(`event:receipt_created.${seq}`, workspaceId, evSeq, runId, 'receipt_created', 'core', 'system',
          JSON.stringify({ receiptId, kind: 'no_change', basisReleaseId }), now)
      db.exec('COMMIT')
      return { receiptId, replayed: false, kind: 'no_change' }
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
  }

  /** run 的 outcome（reuse_only 由 no_change receipt 判定，见 §4 映射）。 */
  function outcomeForRun(runId) {
    const rec = db.prepare(`SELECT receipt_id FROM receipts WHERE workspace_id=? AND kind='no_change'
                             AND receipt_id IN (SELECT receipt_id FROM idempotency WHERE workspace_id=?)`).get(workspaceId, workspaceId)
    const searches = db.prepare('SELECT count(*) n FROM search_logs WHERE workspace_id=? AND run_id=?').get(workspaceId, runId).n
    if (rec && searches === 0) return 'reuse_only'
    return null
  }

  return { search, noChangeReceipt, outcomeForRun, resolveRelease }
}