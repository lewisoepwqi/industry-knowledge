// src/providers/engines/index.mjs — multi-engine search: config resolution, fan-out,
// URL canonicalization and reciprocal-rank fusion.
//
// Design notes:
//   * Engines are independent; one failure never fails the search. The caller gets
//     the surviving sources plus a per-engine status row.
//   * Fusion is RRF (1/(k+rank)) because vendor scores are not comparable. Ties
//     fall back to the better single-engine rank, then URL, so results are stable.
//   * Duplicates are collapsed by canonical URL (fragment, tracking params, case
//     and trailing slash normalized). The original URL is what we return.

import { metasoEngine, METASO_DEFAULT_BASE_URL, METASO_DEFAULT_COUNT, METASO_DEFAULT_TIMEOUT_MS } from './metaso.mjs'
import { tavilyEngine, TAVILY_DEFAULT_BASE_URL, TAVILY_DEFAULT_COUNT, TAVILY_DEFAULT_TIMEOUT_MS } from './tavily.mjs'

export const ENGINE_IDS = Object.freeze(['metaso', 'tavily'])
export const ENGINE_ENV_KEYS = Object.freeze({ metaso: 'METASO_API_KEY', tavily: 'TAVILY_API_KEY' })
export const DEFAULT_RRF_K = 60
export const MAX_MERGED_RESULTS = 50

const TRACKING_PARAM = /^(utm_.*|spm|scm|from|source|ref|referrer|gclid|fbclid|yclid|igshid|share_token|share_source)$/i

export function canonicalUrl(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null
  let url
  try { url = new URL(raw.trim()) } catch { return null }
  if (!['http:', 'https:'].includes(url.protocol)) return null
  if (url.username || url.password) return null
  url.hash = ''
  url.hostname = url.hostname.toLowerCase()
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(key)) url.searchParams.delete(key)
  }
  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '')
  return url.toString()
}

function stringValue(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function engineDefaults(id) {
  return id === 'metaso'
    ? { baseUrl: METASO_DEFAULT_BASE_URL, count: METASO_DEFAULT_COUNT, timeoutMs: METASO_DEFAULT_TIMEOUT_MS }
    : { baseUrl: TAVILY_DEFAULT_BASE_URL, count: TAVILY_DEFAULT_COUNT, timeoutMs: TAVILY_DEFAULT_TIMEOUT_MS }
}

/**
 * Turn the persisted `search.engines` config into runnable specs.
 * An engine runs only when enabled AND a key is configured or present in env.
 */
export function resolveEngineSpecs(searchConfig = {}, env = process.env) {
  const engines = searchConfig?.engines ?? {}
  const specs = []
  for (const id of ENGINE_IDS) {
    const cfg = engines?.[id] ?? {}
    if (cfg.enabled !== true) continue
    const apiKey = stringValue(cfg.apiKey) ?? stringValue(env?.[ENGINE_ENV_KEYS[id]])
    if (!apiKey) continue
    const defaults = engineDefaults(id)
    specs.push({
      id,
      apiKey,
      baseUrl: stringValue(cfg.baseUrl) ?? defaults.baseUrl,
      count: Number.isFinite(cfg.count) ? cfg.count : defaults.count,
      timeoutMs: Number.isFinite(cfg.timeoutMs) ? cfg.timeoutMs : defaults.timeoutMs,
      ...(id === 'tavily' ? { searchDepth: cfg.searchDepth, topic: cfg.topic } : {}),
    })
  }
  return specs
}

/** Engines that are enabled but have no key. Used by config validation and status. */
export function enginesMissingKeys(searchConfig = {}, env = process.env) {
  const engines = searchConfig?.engines ?? {}
  const missing = []
  for (const id of ENGINE_IDS) {
    const cfg = engines?.[id] ?? {}
    if (cfg.enabled !== true) continue
    if (!stringValue(cfg.apiKey) && !stringValue(env?.[ENGINE_ENV_KEYS[id]])) missing.push(id)
  }
  return missing
}

export function createEngine(spec, { fetchImpl } = {}) {
  return spec.id === 'metaso'
    ? metasoEngine({ ...spec, fetchImpl })
    : tavilyEngine({ ...spec, fetchImpl })
}

/**
 * Merge one search across engines.
 *
 * @param {object} options
 * @param {Array<{id:string, search:Function}>} options.engines
 * @param {string} options.query
 * @param {number} [options.maxResults]
 * @param {AbortSignal} [options.signal]
 * @param {number} [options.rrfK]
 * @param {number} [options.engineCount] per-engine result cap
 */
export async function multiSearch({
  engines,
  query,
  maxResults = 10,
  signal,
  rrfK = DEFAULT_RRF_K,
  engineCount = null,
}) {
  if (!Array.isArray(engines) || engines.length === 0) {
    return { sources: [], engineStatus: [] }
  }
  const perEngine = Math.max(1, Math.min(Number(engineCount) || Number(maxResults) || 10, MAX_MERGED_RESULTS))

  const settled = await Promise.allSettled(engines.map(async engine => {
    const startedAt = Date.now()
    const result = await engine.search({ query, maxResults: perEngine, signal })
    return {
      engine: engine.id,
      sources: Array.isArray(result?.sources) ? result.sources : [],
      usage: result?.usage ?? { known: false },
      ms: Date.now() - startedAt,
    }
  }))

  const engineStatus = []
  const merged = new Map()
  settled.forEach((outcome, index) => {
    const engine = engines[index]
    if (outcome.status === 'rejected') {
      const error = outcome.reason
      engineStatus.push({
        engine: engine.id,
        ok: false,
        count: 0,
        ms: null,
        error: { code: String(error?.code ?? 'ENGINE_UNAVAILABLE'), message: String(error?.message ?? error) },
      })
      return
    }
    const { sources, usage, ms } = outcome.value
    engineStatus.push({ engine: engine.id, ok: true, count: sources.length, ms, usage })
    sources.forEach((source, position) => {
      const key = canonicalUrl(source?.url)
      if (!key) return
      const rank = position + 1
      const existing = merged.get(key)
      if (existing) {
        if (!existing.engines.includes(engine.id)) existing.engines.push(engine.id)
        existing.score += 1 / (rrfK + rank)
        if (!existing.title && stringValue(source.title)) existing.title = source.title
        const snippet = stringValue(source.snippet) ?? stringValue(source.summary)
        if (snippet && snippet.length > (existing.snippet?.length ?? 0)) existing.snippet = snippet
        if (!existing.publishedAt && stringValue(source.publishedAt)) existing.publishedAt = source.publishedAt
        existing.bestRank = Math.min(existing.bestRank, rank)
        return
      }
      const entry = {
        url: source.url.trim(),
        engines: [engine.id],
        score: 1 / (rrfK + rank),
        bestRank: rank,
      }
      const title = stringValue(source.title)
      if (title) entry.title = title
      const snippet = stringValue(source.snippet) ?? stringValue(source.summary)
      if (snippet) entry.snippet = snippet
      const publishedAt = stringValue(source.publishedAt)
      if (publishedAt) entry.publishedAt = publishedAt
      merged.set(key, entry)
    })
  })

  const ordered = [...merged.values()]
    .sort((left, right) => right.score - left.score
      || left.bestRank - right.bestRank
      || left.url.localeCompare(right.url))
    .slice(0, Math.max(1, Math.min(Number(maxResults) || 10, MAX_MERGED_RESULTS)))
    .map(({ bestRank, ...source }) => ({ ...source, score: Number(source.score.toFixed(6)) }))

  return { sources: ordered, engineStatus }
}

/**
 * Build a ready-to-run multi engine from persisted config.
 * Returns null when no engine is enabled with a key.
 */
export function createMultiSearchFromConfig(searchConfig = {}, { env = process.env, fetchImpl } = {}) {
  const specs = resolveEngineSpecs(searchConfig, env)
  if (specs.length === 0) return null
  const engines = specs.map(spec => createEngine(spec, { fetchImpl }))
  return {
    engines,
    specs,
    search: options => multiSearch({ ...options, engines }),
  }
}
