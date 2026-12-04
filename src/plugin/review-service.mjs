import { Service } from '@deepseek-ai/cordis'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { decideHumanReview } from '../core/human-review.mjs'
import { openStore } from '../core/store.mjs'
import { H } from '../core/hashes.mjs'

function ownerOnly(ctx) {
  let peer
  try {
    peer = ctx.invocation?.peer
  } catch {
    peer = undefined
  }
  if (!peer || peer.principal?.kind !== 'owner') {
    throw new RemoteError('ikReview/forbidden', 'Only the signed-in Host owner can sign a review', {})
  }
}

function bindRemoteMetadata(service, serviceKey, namespace) {
  try {
    const root = service.ctx?.root
    if (root?.reflect?.props && !Object.hasOwn(root.reflect.props, 'invocation')) {
      root.accessor?.('invocation', { get: () => void 0 })
    }
  } catch {
    // DSH Desktop restricts ctx.root access on third-party plugin contexts.
  }
  return Object.freeze({ service, serviceKey, namespace })
}

function normalizeRequest(request) {
  const claimIds = [...new Set((Array.isArray(request?.claimIds) ? request.claimIds : [])
    .filter(value => typeof value === 'string' && value.length > 0))]
    .sort()
  if (claimIds.length === 0 || claimIds.length > 100) {
    throw new RemoteError('ikReview/invalid-argument', 'claimIds must contain 1 to 100 claim ids', {})
  }
  const decision = request?.decision
  if (decision !== 'approve' && decision !== 'reject') {
    throw new RemoteError('ikReview/invalid-argument', 'decision must be approve or reject', {})
  }
  const note = typeof request?.note === 'string' ? request.note.trim().slice(0, 500) : ''
  const requestKey = typeof request?.requestKey === 'string' ? request.requestKey.trim().slice(0, 200) : ''
  if (!requestKey) throw new RemoteError('ikReview/invalid-argument', 'requestKey is required', {})
  return { claimIds, decision, note, requestKey }
}

function replay(row, digest) {
  if (row.payload_digest !== digest) {
    throw new RemoteError('ikReview/idempotency-conflict', 'This requestKey was already used for a different review', {})
  }
  if (row.status === 'running') {
    throw new RemoteError('ikReview/in-progress', 'This review request is still running. Retry with the same requestKey.', {})
  }
  if (row.status === 'failed') {
    const error = row.error_json ? JSON.parse(row.error_json) : {}
    throw new RemoteError(error.code ?? 'ikReview/failed', error.message ?? 'The previous review attempt failed', {})
  }
  return { ...JSON.parse(row.result_json ?? '{}'), replayed: true }
}

export class IkReviewService extends Service {
  static inject = ['typert']

  constructor(ctx, hooks) {
    super(ctx, 'ikReview')
    this.typertRemote = bindRemoteMetadata(this, this.name, 'industryReview')
    this.hooks = hooks
  }

  async decide(request = {}, signal) {
    try {
      return await this.decideInternal(request, signal)
    } catch (cause) {
      if (cause instanceof RemoteError) throw cause
      throw new RemoteError('ikReview/internal', String(cause?.message ?? cause), {
        code: String(cause?.code ?? 'ikReview/internal'),
        stack: String(cause?.stack ?? ''),
      })
    }
  }

  async decideInternal(request = {}, signal) {
    ownerOnly(this.ctx)
    signal?.throwIfAborted()
    const normalized = normalizeRequest(request)
    const dbPath = this.hooks.getDbPath()
    const workspaceId = this.hooks.getWorkspaceId()
    if (!dbPath) throw new RemoteError('ikReview/not-configured', 'The knowledge base is not configured', {})
    const digest = H('web_review_request', normalized)
    const store = openStore(dbPath)
    try {
      const existing = store.db.prepare('SELECT * FROM review_requests WHERE workspace_id=? AND request_key=?')
        .get(workspaceId, normalized.requestKey)
      if (existing) return replay(existing, digest)

      const now = new Date().toISOString()
      const inserted = store.db.prepare(`INSERT OR IGNORE INTO review_requests
        (workspace_id, request_key, payload_digest, status, claim_ids_json, decision, result_json, error_json, created_at, updated_at)
        VALUES (?, ?, ?, 'running', ?, ?, NULL, NULL, ?, ?)`).run(
        workspaceId, normalized.requestKey, digest, JSON.stringify(normalized.claimIds), normalized.decision, now, now,
      )
      if (inserted.changes === 0) {
        const row = store.db.prepare('SELECT * FROM review_requests WHERE workspace_id=? AND request_key=?')
          .get(workspaceId, normalized.requestKey)
        return replay(row, digest)
      }

      try {
        const result = decideHumanReview({
          db: store.db,
          workspaceId,
          claimIds: normalized.claimIds,
          decision: normalized.decision,
          reviewer: 'web-owner',
          reviewerRole: 'owner',
          note: normalized.note || (normalized.decision === 'reject' ? 'Rejected from web UI' : 'Approved from web UI'),
          channel: 'web_ui',
          authMethod: 'session_principal',
          identityAssurance: 'agent_capable_channel',
        })
        const output = { ...result, requestKey: normalized.requestKey, replayed: false }
        store.db.prepare("UPDATE review_requests SET status='completed', result_json=?, updated_at=? WHERE workspace_id=? AND request_key=?")
          .run(JSON.stringify(output), new Date().toISOString(), workspaceId, normalized.requestKey)
        return output
      } catch (cause) {
        store.db.prepare("UPDATE review_requests SET status='failed', error_json=?, updated_at=? WHERE workspace_id=? AND request_key=?")
          .run(JSON.stringify({ code: String(cause?.code ?? 'ikReview/failed'), message: String(cause?.message ?? cause) }), new Date().toISOString(), workspaceId, normalized.requestKey)
        throw cause
      }
    } finally {
      store.close()
    }
  }
}
