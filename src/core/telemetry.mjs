// src/core/telemetry.mjs — W10 研究成本与效能可观测性（严守：未知记 NULL，绝不按 0 计）

function intOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? Math.trunc(n) : null
}

export function recordResearchTelemetry(db, {
  workspaceId,
  sessionId,
  requestKey,
  provider = null,
  model = null,
  inputTokens = null,
  outputTokens = null,
  cacheReadTokens = null,
  searchCalls = null,
  fetchCalls = null,
  criticBlockedCount = null,
  wallClockMs = null,
  humanReviewSeconds = null,
  now = new Date().toISOString(),
}) {
  const res = db.prepare(`
    UPDATE research_requests
       SET provider = COALESCE(?, provider),
           model = COALESCE(?, model),
           input_tokens = COALESCE(?, input_tokens),
           output_tokens = COALESCE(?, output_tokens),
           cache_read_tokens = COALESCE(?, cache_read_tokens),
           search_calls = COALESCE(?, search_calls),
           fetch_calls = COALESCE(?, fetch_calls),
           critic_blocked_count = COALESCE(?, critic_blocked_count),
           wall_clock_ms = COALESCE(?, wall_clock_ms),
           human_review_seconds = COALESCE(?, human_review_seconds),
           updated_at = ?
     WHERE workspace_id = ? AND session_id = ? AND request_key = ?
  `).run(
    provider,
    model,
    intOrNull(inputTokens),
    intOrNull(outputTokens),
    intOrNull(cacheReadTokens),
    intOrNull(searchCalls),
    intOrNull(fetchCalls),
    intOrNull(criticBlockedCount),
    intOrNull(wallClockMs),
    intOrNull(humanReviewSeconds),
    now,
    workspaceId,
    sessionId,
    requestKey,
  )
  return { updated: Number(res.changes) === 1 }
}

/**
 * 汇总工作区研究效能与成本指标。
 * 纪律：若某项指标没有任何记录（COUNT(col)=0），返回 null（表示未知），不返回 0。
 */
export function summarizeWorkspaceTelemetry({ db, workspaceId }) {
  const reqAgg = db.prepare(`
    SELECT count(*) AS total_requests,
           sum(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed_requests,
           CASE WHEN count(input_tokens) > 0 THEN sum(input_tokens) ELSE NULL END AS total_input_tokens,
           CASE WHEN count(output_tokens) > 0 THEN sum(output_tokens) ELSE NULL END AS total_output_tokens,
           CASE WHEN count(cache_read_tokens) > 0 THEN sum(cache_read_tokens) ELSE NULL END AS total_cache_read_tokens,
           CASE WHEN count(search_calls) > 0 THEN sum(search_calls) ELSE NULL END AS total_search_calls,
           CASE WHEN count(fetch_calls) > 0 THEN sum(fetch_calls) ELSE NULL END AS total_fetch_calls,
           CASE WHEN count(critic_blocked_count) > 0 THEN sum(critic_blocked_count) ELSE NULL END AS total_critic_blocked,
           CASE WHEN count(wall_clock_ms) > 0 THEN sum(wall_clock_ms) ELSE NULL END AS total_wall_clock_ms,
           CASE WHEN count(human_review_seconds) > 0 THEN sum(human_review_seconds) ELSE NULL END AS total_human_review_seconds
      FROM research_requests
     WHERE workspace_id = ?
  `).get(workspaceId)

  const claimAgg = db.prepare(`
    SELECT count(*) AS total_claims,
           sum(CASE WHEN lifecycle_status='published' THEN 1 ELSE 0 END) AS published_claims,
           sum(CASE WHEN lifecycle_status='rejected' THEN 1 ELSE 0 END) AS rejected_claims
      FROM claims
     WHERE workspace_id = ?
  `).get(workspaceId)

  const citedPublished = db.prepare(`
    SELECT count(DISTINCT r.claim_id) AS n
      FROM deliverable_claim_refs r
      JOIN claims c ON c.workspace_id=r.workspace_id AND c.claim_id=r.claim_id
     WHERE r.workspace_id = ? AND c.lifecycle_status = 'published'
  `).get(workspaceId)?.n ?? 0

  const totalClaims = Number(claimAgg?.total_claims ?? 0)
  const publishedClaims = Number(claimAgg?.published_claims ?? 0)

  return {
    workspaceId,
    requests: {
      total: Number(reqAgg?.total_requests ?? 0),
      completed: Number(reqAgg?.completed_requests ?? 0),
    },
    tokens: {
      input: reqAgg?.total_input_tokens ?? null,
      output: reqAgg?.total_output_tokens ?? null,
      cacheRead: reqAgg?.total_cache_read_tokens ?? null,
    },
    operations: {
      searchCalls: reqAgg?.total_search_calls ?? null,
      fetchCalls: reqAgg?.total_fetch_calls ?? null,
      criticBlockedCount: reqAgg?.total_critic_blocked ?? null,
      wallClockMs: reqAgg?.total_wall_clock_ms ?? null,
      humanReviewSeconds: reqAgg?.total_human_review_seconds ?? null,
    },
    quality: {
      totalClaims,
      publishedClaims,
      rejectedClaims: Number(claimAgg?.rejected_claims ?? 0),
      publishRate: totalClaims > 0 ? Number((publishedClaims / totalClaims).toFixed(4)) : null,
      deliverableReuseRate: publishedClaims > 0 ? Number((citedPublished / publishedClaims).toFixed(4)) : null,
    },
  }
}
