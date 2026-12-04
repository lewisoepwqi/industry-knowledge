// spec/v1/tests/p3a/search-engines.test.mjs — Metaso/Tavily adapters + multi-engine fusion.
//
// Everything is offline: each engine receives a fetchImpl stub. The tests pin the
// vendor request shape, response mapping, error codes, URL canonicalization and
// the RRF ordering that the factory path and the ik-multi provider rely on.

import test from 'node:test'
import assert from 'node:assert/strict'
import { metasoEngine } from '../../../../src/providers/engines/metaso.mjs'
import { tavilyEngine } from '../../../../src/providers/engines/tavily.mjs'
import {
  canonicalUrl, createMultiSearchFromConfig, multiSearch, resolveEngineSpecs, enginesMissingKeys,
} from '../../../../src/providers/engines/index.mjs'
import { createIkMultiSearchProvider, shouldClaimDefaultSearchProvider } from '../../../../src/plugin/search-provider.mjs'
import { resolveRawConfig, validateRawConfig } from '../../../../src/plugin/config.mjs'

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

test('metaso adapter sends the documented body and maps webpages', async () => {
  const calls = []
  const engine = metasoEngine({
    apiKey: 'mk-test',
    count: 5,
    async fetchImpl(url, init) {
      calls.push({ url, init })
      return jsonResponse({
        credits: 3,
        webpages: [
          { title: '气派科技 2025 年半年度报告', link: 'https://static.cninfo.com.cn/a.pdf', snippet: '营收同比…', date: '2025-08-28' },
          { title: '无链接条目' },
          { title: '第二篇', link: 'https://example.com/b', snippet: '' },
        ],
      })
    },
  })

  const result = await engine.search({ query: '气派科技 年报', maxResults: 5 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://metaso.cn/api/v1/search')
  assert.equal(calls[0].init.headers.authorization, 'Bearer mk-test')
  const body = JSON.parse(calls[0].init.body)
  assert.deepEqual(body, { q: '气派科技 年报', scope: 'webpage', size: 5, includeSummary: false, conciseSnippet: true })

  assert.equal(result.sources.length, 2)
  assert.deepEqual(result.sources[0], {
    url: 'https://static.cninfo.com.cn/a.pdf',
    title: '气派科技 2025 年半年度报告',
    snippet: '营收同比…',
    publishedAt: '2025-08-28',
  })
  assert.deepEqual(result.sources[1], { url: 'https://example.com/b', title: '第二篇' })
  assert.equal(result.usage.known, false)
})

test('tavily adapter clamps results to the API maximum and maps results', async () => {
  let sent
  const engine = tavilyEngine({
    apiKey: 'tvly-test',
    searchDepth: 'advanced',
    topic: 'finance',
    async fetchImpl(_url, init) {
      sent = JSON.parse(init.body)
      return jsonResponse({
        results: [
          { title: 'Annual report', url: 'https://example.com/ar', content: 'Revenue grew', published_date: 'Tue, 11 Mar 2025 17:00:00 GMT', score: 0.9 },
          { title: 'No url' },
        ],
        usage: { credits: 2 },
      })
    },
  })

  const result = await engine.search({ query: 'annual report', maxResults: 50 })
  assert.equal(sent.max_results, 20)
  assert.equal(sent.search_depth, 'advanced')
  assert.equal(sent.topic, 'finance')
  assert.equal(sent.include_published_date, true)
  assert.deepEqual(result.sources, [{
    url: 'https://example.com/ar',
    title: 'Annual report',
    snippet: 'Revenue grew',
    publishedAt: 'Tue, 11 Mar 2025 17:00:00 GMT',
  }])
  assert.deepEqual(result.usage, { known: true, credits: 2 })
})

test('metaso error envelopes with HTTP 200 are not treated as empty results', async () => {
  const engine = metasoEngine({
    apiKey: 'bad',
    async fetchImpl() { return jsonResponse({ errCode: 2005, errMsg: 'API密钥无效' }) },
  })
  await assert.rejects(engine.search({ query: 'q' }), error => error.code === 'ENGINE_UNAUTHORIZED')
})

test('engine HTTP failures map to stable codes', async () => {
  const cases = [
    [401, 'ENGINE_UNAUTHORIZED'],
    [429, 'ENGINE_RATE_LIMITED'],
    [432, 'ENGINE_QUOTA_EXCEEDED'],
    [500, 'ENGINE_UNAVAILABLE'],
  ]
  for (const [status, code] of cases) {
    const engine = tavilyEngine({
      apiKey: 'k',
      async fetchImpl() { return jsonResponse({ detail: { error: 'nope' } }, status) },
    })
    await assert.rejects(engine.search({ query: 'q' }), error => error.code === code, `status ${status}`)
  }
})

test('engine timeout is reported as ENGINE_TIMEOUT and the caller can abort', async () => {
  const engine = metasoEngine({
    apiKey: 'k',
    timeoutMs: 20,
    fetchImpl(_url, init) {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
    },
  })
  await assert.rejects(engine.search({ query: 'q' }), error => error.code === 'ENGINE_TIMEOUT')

  const controller = new AbortController()
  const pending = engine.search({ query: 'q', signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, error => error.code === 'ENGINE_ABORTED')
})

test('canonicalUrl removes fragments, tracking parameters and trailing slashes', () => {
  assert.equal(
    canonicalUrl('HTTPS://Example.com/report/?utm_source=x&b=2#part'),
    'https://example.com/report?b=2',
  )
  assert.equal(canonicalUrl('https://example.com'), 'https://example.com/')
  assert.equal(canonicalUrl('ftp://example.com/a'), null)
  assert.equal(canonicalUrl('not a url'), null)
})

test('multiSearch dedupes and ranks sources found by both engines first', async () => {
  const result = await multiSearch({
    maxResults: 3,
    engines: [
      { id: 'metaso', async search() { return { sources: [
        { url: 'https://example.com/a?utm_source=metaso', title: 'A', snippet: 'short' },
        { url: 'https://example.com/b', title: 'B' },
      ] } } },
      { id: 'tavily', async search() { return { sources: [
        { url: 'https://example.com/a#top', title: 'A', snippet: 'a much longer snippet' },
        { url: 'https://example.com/c', title: 'C' },
      ] } } },
    ],
  })

  assert.deepEqual(result.sources.map(source => source.url), [
    'https://example.com/a?utm_source=metaso',
    'https://example.com/b',
    'https://example.com/c',
  ])
  assert.deepEqual(result.sources[0].engines, ['metaso', 'tavily'])
  assert.equal(result.sources[0].snippet, 'a much longer snippet')
  assert.ok(result.sources[0].score > result.sources[1].score)
  assert.equal(result.engineStatus.length, 2)
  assert.ok(result.engineStatus.every(row => row.ok))
})

test('one failing engine does not fail the search', async () => {
  const result = await multiSearch({
    query: 'q',
    engines: [
      { id: 'metaso', async search() { throw Object.assign(new Error('down'), { code: 'ENGINE_TIMEOUT' }) } },
      { id: 'tavily', async search() { return { sources: [{ url: 'https://example.com/ok', title: 'OK' }] } } },
    ],
  })
  assert.equal(result.sources.length, 1)
  assert.equal(result.engineStatus[0].ok, false)
  assert.equal(result.engineStatus[0].error.code, 'ENGINE_TIMEOUT')
  assert.equal(result.engineStatus[1].ok, true)
})

test('resolveEngineSpecs requires enabled plus a key, with env fallback', () => {
  const specs = resolveEngineSpecs({
    engines: {
      metaso: { enabled: true, apiKey: '' },
      tavily: { enabled: true, apiKey: 'tvly-config', count: 7 },
    },
  }, { METASO_API_KEY: 'mk-env' })
  assert.deepEqual(specs.map(spec => spec.id), ['metaso', 'tavily'])
  assert.equal(specs[0].apiKey, 'mk-env')
  assert.equal(specs[1].apiKey, 'tvly-config')
  assert.equal(specs[1].count, 7)

  assert.deepEqual(resolveEngineSpecs({ engines: { tavily: { enabled: true, apiKey: '' } } }, {}), [])
  assert.deepEqual(enginesMissingKeys({ engines: { tavily: { enabled: true, apiKey: '' } } }, {}), ['tavily'])
})

test('createMultiSearchFromConfig returns null without a usable engine', () => {
  assert.equal(createMultiSearchFromConfig({ engines: { metaso: { enabled: true, apiKey: '' } } }, { env: {} }), null)
  const multi = createMultiSearchFromConfig({
    engines: { metaso: { enabled: true, apiKey: 'mk' } },
  }, { env: {}, fetchImpl: async () => jsonResponse({ webpages: [] }) })
  assert.deepEqual(multi.engines.map(engine => engine.id), ['metaso'])
})

test('ik-multi provider reports availability only with an engine key', () => {
  const unavailable = createIkMultiSearchProvider({ searchConfig: { engines: { metaso: { enabled: true, apiKey: '' } } }, env: {} })
  assert.equal(unavailable.available(), false)

  const available = createIkMultiSearchProvider({
    searchConfig: { engines: { metaso: { enabled: true, apiKey: 'mk' } } },
    env: {},
    fetchImpl: async () => jsonResponse({ webpages: [] }),
  })
  assert.equal(available.available(), true)
  assert.equal(available.id, 'ik-multi')
})

test('ik-multi provider fans out and returns normalized sources', async () => {
  const provider = createIkMultiSearchProvider({
    searchConfig: { engines: { metaso: { enabled: true, apiKey: 'mk' }, tavily: { enabled: true, apiKey: 'tvly' } } },
    env: {},
    async fetchImpl(url) {
      if (url.includes('metaso.cn')) {
        return jsonResponse({ webpages: [{ title: 'M', link: 'https://example.com/a', snippet: 'm' }] })
      }
      return jsonResponse({ results: [{ title: 'T', url: 'https://example.com/a', content: 't' }] })
    },
  })
  const result = await provider.search({ query: 'q', maxResults: 5 })
  assert.equal(result.truncated, false)
  assert.equal(result.sources.length, 1)
  assert.equal(result.sources[0].url, 'https://example.com/a')
  assert.equal(result.sources[0].engines, undefined)
})

test('config schema defaults the engine block and rejects an enabled engine without a key', () => {
  const resolved = resolveRawConfig({}).search.engines
  assert.equal(resolved.metaso.enabled, false)
  assert.equal(resolved.metaso.count, 10)
  assert.equal(resolved.tavily.searchDepth, 'basic')
  assert.equal(resolved.tavily.topic, 'general')

  const rejected = validateRawConfig({ search: { engines: { metaso: { enabled: true } } } })
  assert.equal(rejected.ok, false)
  assert.equal(rejected.errors[0].path, 'search.engines.metaso.apiKey')

  const accepted = validateRawConfig({ search: { engines: { metaso: { enabled: true, apiKey: 'mk' } } } })
  assert.equal(accepted.ok, true)
})

test('auto-select claims the provider only when automatic, enabled, and keyed', () => {
  const keyed = { engines: { metaso: { enabled: true, apiKey: 'mk' } } }
  assert.equal(shouldClaimDefaultSearchProvider({ searchConfig: keyed, currentProvider: null, env: {} }), true)
  assert.equal(shouldClaimDefaultSearchProvider({ searchConfig: keyed, currentProvider: 'deepseek-search-api', env: {} }), false)
  assert.equal(shouldClaimDefaultSearchProvider({ searchConfig: { ...keyed, autoSelectProvider: false }, currentProvider: null, env: {} }), false)
  assert.equal(shouldClaimDefaultSearchProvider({ searchConfig: { engines: { metaso: { enabled: true } } }, currentProvider: null, env: {} }), false)
  assert.equal(shouldClaimDefaultSearchProvider({ searchConfig: { engines: { metaso: { enabled: true } } }, currentProvider: null, env: { METASO_API_KEY: 'mk-env' } }), true)
})

test('config defaults autoSelectProvider to true', () => {
  assert.equal(resolveRawConfig({}).search.autoSelectProvider, true)
})
