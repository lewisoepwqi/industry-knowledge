// src/providers/engines/metaso.mjs — 秘塔 AI 搜索适配器。
//
// 接口按秘塔开放平台搜索协议（POST JSON + Bearer）。不同账号/版本的返回字段
// 略有差异，这里只依赖 webpages[]（或 results[]/data[]）里的 title/link/snippet，
// 其余字段能取则取，取不到不编造。

import { postJson, EngineError } from './http.mjs'

export const METASO_DEFAULT_BASE_URL = 'https://metaso.cn/api/v1/search'
export const METASO_DEFAULT_COUNT = 10
export const METASO_DEFAULT_TIMEOUT_MS = 8_000

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return undefined
}

function publishedAtOf(row) {
  const raw = row?.date ?? row?.publishedAt ?? row?.publishTime ?? row?.published_date
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim()
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const millis = raw < 1e12 ? raw * 1000 : raw
    const date = new Date(millis)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return undefined
}

function rowsOf(payload) {
  for (const container of [payload, payload?.data]) {
    if (!container || typeof container !== 'object') continue
    for (const key of ['webpages', 'results', 'data']) {
      if (Array.isArray(container[key])) return container[key]
    }
  }
  return []
}

function assertNoError(payload) {
  if (!payload || typeof payload !== 'object') return
  const code = payload.errCode ?? payload.errorCode ?? payload.code
  if (code === undefined || code === null || code === 0 || code === '0' || code === 200) return
  const message = String(payload.errMsg ?? payload.message ?? payload.error ?? '秘塔返回错误').slice(0, 300)
  const unauthorized = [401, 403, 2005].includes(Number(code))
  throw new EngineError(unauthorized ? 'ENGINE_UNAUTHORIZED' : 'ENGINE_BAD_RESPONSE', `metaso: ${message} (code ${code})`, {
    engine: 'metaso',
    status: unauthorized ? 401 : null,
  })
}

/**
 * Build one Metaso engine handle.
 *
 * @param {object} options
 * @param {string} options.apiKey
 * @param {string} [options.baseUrl]
 * @param {number} [options.count] default result count when the request sets none
 * @param {number} [options.timeoutMs]
 * @param {string} [options.scope] webpage | document | scholar
 * @param {typeof fetch} [options.fetchImpl]
 */
export function metasoEngine({
  apiKey,
  baseUrl = METASO_DEFAULT_BASE_URL,
  count = METASO_DEFAULT_COUNT,
  timeoutMs = METASO_DEFAULT_TIMEOUT_MS,
  scope = 'webpage',
  fetchImpl,
}) {
  return {
    id: 'metaso',
    async search({ query, maxResults = count, signal } = {}) {
      const size = Math.max(1, Math.min(Number(maxResults) || count || METASO_DEFAULT_COUNT, 50))
      const payload = await postJson({
        engine: 'metaso',
        url: baseUrl,
        headers: { authorization: `Bearer ${apiKey}` },
        body: { q: query, scope, size, includeSummary: false, conciseSnippet: true },
        timeoutMs,
        signal,
        fetchImpl,
      })
      assertNoError(payload)
      const sources = []
      for (const row of rowsOf(payload)) {
        const url = firstString(row?.link, row?.url)
        if (!url) continue
        const source = { url }
        const title = firstString(row?.title, row?.name)
        if (title) source.title = title
        const snippet = firstString(row?.snippet, row?.summary, row?.description, row?.content)
        if (snippet) source.snippet = snippet
        const publishedAt = publishedAtOf(row)
        if (publishedAt) source.publishedAt = publishedAt
        sources.push(source)
      }
      return { sources, usage: { known: false } }
    },
  }
}
