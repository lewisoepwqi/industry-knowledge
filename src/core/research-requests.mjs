// 交互研究的服务端幂等：请求键、租约、接管与回执。
// 语义：
//   * (workspace_id, session_id, request_key) 唯一；
//   * attempt 是所有权代号，接管时递增；
//   * 到期只表示允许接管，所有权在接管事务提交时转移；
//   * 业务数据与 completed 回执在同一事务提交。

import { createHash, randomUUID } from 'node:crypto'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

export const LEASE_MS = 120_000

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function researchContentHash(input) {
  return 'sha256:' + createHash('sha256').update(stableJson(input)).digest('hex')
}

export function deriveRequestKey({ sessionId, question, scopeHint = '', gaps = [], releaseSelector = 'latest', findings = null }) {
  return 'req:' + createHash('sha256').update(stableJson({
    sessionId,
    question,
    scopeHint,
    gaps,
    releaseSelector,
    findings,
  })).digest('hex').slice(0, 32)
}

export function newPreviewRequestKey() {
  return `req:${randomUUID()}`
}

function leaseFrom(now) {
  return new Date(new Date(now).getTime() + LEASE_MS).toISOString()
}

/**
 * Claim or join a request. Returns one of:
 *   { acquired: true, runId, attempt, requestKey, baseReleaseId, takenOver? }
 *   { completed: true, runId, attempt, receipt }
 *   { inProgress: true, runId, attempt }
 * Throws IDEMPOTENCY_CONFLICT when the same key carries different content.
 */
export function acquireResearchRequest(db, {
  workspaceId, sessionId, requestKey, contentHash, baseReleaseId,
  reservation = 0, quotaLimit = null, quotaWindowMs = 10 * 60 * 1000, quotaConfirmed = false,
  now = new Date().toISOString(),
}) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const existing = db.prepare(`SELECT workspace_id, session_id, request_key, content_hash, run_id, base_release_id,
      status, stage, attempt, lease_expires_at, receipt_json
      FROM research_requests WHERE workspace_id=? AND session_id=? AND request_key=?`)
      .get(workspaceId, sessionId, requestKey)
    const recent = db.prepare(`SELECT coalesce(sum(CASE WHEN status='completed' THEN persisted_count ELSE reserved_count END),0) AS n
      FROM research_requests WHERE workspace_id=? AND session_id=? AND created_at>=?`)
      .get(workspaceId, sessionId, new Date(new Date(now).getTime() - quotaWindowMs).toISOString())
    const exceeds = quotaLimit != null && !quotaConfirmed && Number(recent?.n ?? 0) + Number(reservation) > quotaLimit
    if (exceeds) {
      db.exec('COMMIT')
      return { quotaExceeded: true, recent: Number(recent?.n ?? 0), reservation: Number(reservation) }
    }
    if (!existing) {
      const runId = `run:ir.${randomUUID().replace(/-/g, '').slice(0, 12)}`
      db.prepare(`INSERT INTO research_requests(workspace_id, session_id, request_key, content_hash, run_id,
        base_release_id, status, stage, attempt, lease_expires_at, reserved_count, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        workspaceId, sessionId, requestKey, contentHash, runId,
        baseReleaseId, 'running', 'planning', 1, leaseFrom(now), Number(reservation) || 0, now, now,
      )
      db.exec('COMMIT')
      return { acquired: true, runId, attempt: 1, requestKey, baseReleaseId }
    }
    if (existing.content_hash !== contentHash) {
      throw err('IDEMPOTENCY_CONFLICT', '同一请求键携带了不同的研究内容')
    }
    if (existing.status === 'completed') {
      db.exec('COMMIT')
      return { completed: true, runId: existing.run_id, attempt: existing.attempt, receipt: safeJson(existing.receipt_json) }
    }
    if (existing.status === 'running' && existing.lease_expires_at > now) {
      db.exec('COMMIT')
      return { inProgress: true, runId: existing.run_id, attempt: existing.attempt }
    }
    const attempt = Number(existing.attempt) + 1
    db.prepare(`UPDATE research_requests SET status='running', stage='planning', attempt=?,
      lease_expires_at=?, reserved_count=?, updated_at=? WHERE workspace_id=? AND session_id=? AND request_key=?`)
      .run(attempt, leaseFrom(now), Number(reservation) || 0, now, workspaceId, sessionId, requestKey)
    db.exec('COMMIT')
    return { acquired: true, takenOver: true, runId: existing.run_id, attempt, requestKey, baseReleaseId: existing.base_release_id }
  } catch (cause) {
    try { db.exec('ROLLBACK') } catch { /* already rolled back */ }
    throw cause
  }
}

/** Renew only while this attempt still owns the running request. */
export function renewResearchLease(db, { workspaceId, sessionId, requestKey, attempt, now = new Date().toISOString() }) {
  const result = db.prepare(`UPDATE research_requests SET lease_expires_at=?, updated_at=?
    WHERE workspace_id=? AND session_id=? AND request_key=? AND status='running' AND attempt=?`)
    .run(leaseFrom(now), now, workspaceId, sessionId, requestKey, attempt)
  return Number(result.changes) === 1
}

export function updateResearchStage(db, { workspaceId, sessionId, requestKey, attempt, stage, now = new Date().toISOString() }) {
  db.prepare(`UPDATE research_requests SET stage=?, lease_expires_at=?, updated_at=?
    WHERE workspace_id=? AND session_id=? AND request_key=? AND status='running' AND attempt=?`)
    .run(stage, leaseFrom(now), now, workspaceId, sessionId, requestKey, attempt)
}

/**
 * Must be called inside the business transaction. Returns false when the lease
 * was taken over; the caller must roll back the whole transaction.
 */
export function assertResearchOwnership(db, { workspaceId, sessionId, requestKey, attempt, now = new Date().toISOString() }) {
  return renewResearchLease(db, { workspaceId, sessionId, requestKey, attempt, now })
}

export function completeResearchRequest(db, {
  workspaceId, sessionId, requestKey, attempt, receipt, persistedCount = 0, now = new Date().toISOString(),
}) {
  const result = db.prepare(`UPDATE research_requests SET status='completed', stage='completed',
    receipt_json=?, persisted_count=?, reserved_count=0, lease_expires_at=?, updated_at=?
    WHERE workspace_id=? AND session_id=? AND request_key=? AND status='running' AND attempt=?`)
    .run(JSON.stringify(receipt ?? {}), Number(persistedCount) || 0, leaseFrom(now), now, workspaceId, sessionId, requestKey, attempt)
  return Number(result.changes) === 1
}

export function failResearchRequest(db, { workspaceId, sessionId, requestKey, attempt, message = '', now = new Date().toISOString() }) {
  try {
    db.prepare(`UPDATE research_requests SET status='failed', reserved_count=0, updated_at=?
      WHERE workspace_id=? AND session_id=? AND request_key=? AND status='running' AND attempt=?`)
      .run(now, workspaceId, sessionId, requestKey, attempt)
  } catch { /* best effort */ }
}

export function getResearchRequest(db, { workspaceId, requestKey, sessionId = null }) {
  return sessionId
    ? db.prepare('SELECT * FROM research_requests WHERE workspace_id=? AND session_id=? AND request_key=?').get(workspaceId, sessionId, requestKey)
    : db.prepare('SELECT * FROM research_requests WHERE workspace_id=? AND request_key=?').all(workspaceId, requestKey)
}

function safeJson(raw) {
  try { return JSON.parse(raw ?? '{}') } catch { return {} }
}
