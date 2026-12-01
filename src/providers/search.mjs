// src/providers/search.mjs — P3a-02 / P3a-10 受控 Search Provider
//
// 纪律：
//   * 域名 allowlist 检查（非白名单拒绝并落 search_logs status='blocked_by_rights'）；
//   * 幂等去重（同 run/unit/query/filters 复用缓存结果，不重复计费）；
//   * 预算预留与结算；每次调用写 search_logs。

import { createHash, randomUUID } from 'node:crypto'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

function hostOf(url) {
  try {
    const u = new URL(url)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !u.port
      ? u.hostname.toLowerCase() : null
  } catch { return null }
}

function domainAllowed(host, allowlist) {
  if (!host) return false
  return allowlist.some(d => {
    const norm = String(d).toLowerCase()
    return host === norm || host.endsWith('.' + norm)
  })
}

export function createSearchProvider({
  db,
  workspaceId,
  runId,
  budget = null,
  allowlist = [],
  transport = null,
  providerName = 'controlled',
  clock = () => new Date().toISOString(),
}) {
  const networkIsolated = false

  async function search({ query, filters = {}, round = 1, unitId = null, idempotencyKey = null } = {}) {
    if (typeof query !== 'string' || query.trim().length === 0) {
      throw err('INVALID_ARGUMENT', 'query 必填')
    }
    const filtersJson = JSON.stringify(filters ?? {})
    const now = clock()

    if (allowlist.length === 0 || (filters?.domain && !domainAllowed(String(filters.domain).toLowerCase(), allowlist))) {
      const searchId = `search:${randomUUID()}`
      db.prepare(`INSERT INTO search_logs(search_id,workspace_id,run_id,unit_id,round,provider,channel,query,filters_json,retrieved_at,result_count,result_ids_json,status,usage_json,error_code)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(searchId, workspaceId, runId, unitId, round, providerName, 'allowlist', query, filtersJson, now, 0, '[]', 'blocked_by_rights', '{}', 'UNAUTHORIZED')
      throw err('UNAUTHORIZED', `域名 ${filters?.domain ?? '(未指定)'} 不在允许的搜索范围内`)
    }

    const allowedCandidate = c => domainAllowed(hostOf(c?.url), allowlist)

    // 幂等去重：同 run + unit + query + filters 已有 ok 记录则直接返回缓存，不重复计费
    if (!idempotencyKey) {
      const cached = db.prepare(`SELECT search_id, result_ids_json FROM search_logs
                                  WHERE workspace_id=? AND run_id=? AND COALESCE(unit_id,'')=COALESCE(?,'')
                                    AND query=? AND filters_json=? AND status='ok'
                                  ORDER BY retrieved_at DESC, rowid DESC LIMIT 1`)
        .get(workspaceId, runId, unitId, query, filtersJson)
      if (cached) {
        let candidates = []
        try { candidates = JSON.parse(cached.result_ids_json) } catch { candidates = [] }
        return { searchId: cached.search_id, candidates: candidates.filter(allowedCandidate), cached: true, networkIsolated }
      }
    }

    if (typeof transport !== 'function') {
      throw err('PROVIDER_UNAVAILABLE', 'search transport 未配置')
    }

    let ledgerId = null
    if (budget) {
      const reserved = budget.reserve({
        runId,
        unitId,
        subject: 'search',
        amount: 1,
        callKey: `search:${runId}:${unitId ?? 'run'}:${idempotencyKey ??
          createHash('sha256').update(JSON.stringify([round, query, filtersJson])).digest('hex')}`,
      })
      if (reserved.replayed) throw err('PROVIDER_RECONCILIATION_REQUIRED', '同键搜索已有账本记录，需先核对结果和用量', {
        ledgerId: reserved.ledgerId,
      })
      ledgerId = reserved.ledgerId
    }

    const searchId = `search:${randomUUID()}`
    let rawResults
    try {
      rawResults = await transport({ query, filters, round, unitId })
    } catch (e) {
      const code = e?.code ?? 'TRANSIENT_PROVIDER_ERROR'
      db.prepare(`INSERT INTO search_logs(search_id,workspace_id,run_id,unit_id,round,provider,channel,query,filters_json,retrieved_at,result_count,result_ids_json,status,usage_json,error_code)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(searchId, workspaceId, runId, unitId, round, providerName, 'api', query, filtersJson, now, 0, '[]', 'failed', '{}', code)
      if (budget && ledgerId) {
        try { budget.settle({ ledgerId, actualAmount: 1, usageKnown: false }) } catch { /* ignore */ }
      }
      throw err(code, `search 失败: ${e?.message ?? e}`)
    }

    const list = Array.isArray(rawResults?.candidates ?? rawResults) ? (rawResults?.candidates ?? rawResults) : []
    const candidates = list.filter(allowedCandidate)

    const usageJson = JSON.stringify(rawResults?.usage ?? { known: false })
    db.prepare(`INSERT INTO search_logs(search_id,workspace_id,run_id,unit_id,round,provider,channel,query,filters_json,retrieved_at,result_count,result_ids_json,status,usage_json,error_code)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(searchId, workspaceId, runId, unitId, round, providerName, 'api', query, filtersJson, now, candidates.length, JSON.stringify(candidates), 'ok', usageJson, null)

    if (budget && ledgerId) {
      budget.settle({ ledgerId, actualAmount: 1, usageKnown: rawResults?.usage?.known === true })
    }

    return { searchId, candidates, cached: false, networkIsolated }
  }

  return { search }
}
