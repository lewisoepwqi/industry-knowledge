// src/providers/engines/tavily.mjs — Tavily Search 适配器。
//
// Tavily 的 max_results 上限是 20，超过会被拒绝，因此请求层先夹到 20；
// 结果统一成 { url, title, snippet, publishedAt }，与秘塔/内置引擎一致。

import { postJson } from './http.mjs'

export const TAVILY_DEFAULT_BASE_URL = 'https://api.tavily.com/search'
export const TAVILY_DEFAULT_COUNT = 10
export const TAVILY_DEFAULT_TIMEOUT_MS = 8_000
export const TAVILY_MAX_RESULTS = 20
export const TAVILY_DEPTHS = Object.freeze(['basic', 'advanced', 'fast', 'ultra-fast'])
export const TAVILY_TOPICS = Object.freeze(['general', 'news', 'finance'])

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return undefined
}

/**
 * Build one Tavily engine handle.
 *
 * @param {object} options
 * @param {string} options.apiKey
 * @param {string} [options.baseUrl]
 * @param {number} [options.count]
 * @param {number} [options.timeoutMs]
 * @param {'basic'|'advanced'|'fast'|'ultra-fast'} [options.searchDepth]
 * @param {'general'|'news'|'finance'} [options.topic]
 * @param {typeof fetch} [options.fetchImpl]
 */
export function tavilyEngine({
  apiKey,
  baseUrl = TAVILY_DEFAULT_BASE_URL,
  count = TAVILY_DEFAULT_COUNT,
  timeoutMs = TAVILY_DEFAULT_TIMEOUT_MS,
  searchDepth = 'basic',
  topic = 'general',
  fetchImpl,
}) {
  return {
    id: 'tavily',
    async search({ query, maxResults = count, signal } = {}) {
      const limit = Math.max(1, Math.min(Number(maxResults) || count || TAVILY_DEFAULT_COUNT, TAVILY_MAX_RESULTS))
      const payload = await postJson({
        engine: 'tavily',
        url: baseUrl,
        headers: { authorization: `Bearer ${apiKey}` },
        body: {
          query,
          max_results: limit,
          search_depth: TAVILY_DEPTHS.includes(searchDepth) ? searchDepth : 'basic',
          topic: TAVILY_TOPICS.includes(topic) ? topic : 'general',
          include_answer: false,
          include_raw_content: false,
          include_published_date: true,
        },
        timeoutMs,
        signal,
        fetchImpl,
      })
      const sources = []
      for (const row of Array.isArray(payload?.results) ? payload.results : []) {
        const url = firstString(row?.url, row?.link)
        if (!url) continue
        const source = { url }
        const title = firstString(row?.title, row?.name)
        if (title) source.title = title
        const snippet = firstString(row?.content, row?.snippet, row?.description)
        if (snippet) source.snippet = snippet
        const publishedAt = firstString(row?.published_date, row?.publishedAt)
        if (publishedAt) source.publishedAt = publishedAt
        sources.push(source)
      }
      const credits = payload?.usage?.credits
      return {
        sources,
        usage: Number.isFinite(credits) ? { known: true, credits } : { known: false },
      }
    },
  }
}
