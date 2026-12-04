// src/plugin/search-provider.mjs — expose the multi-engine search as one DSH web provider.
//
// DSH selects exactly one registered search provider per request, so multiple
// engines cannot be registered side by side. This adapter presents one provider
// (`ik-multi`) that fans out internally. It is only registered when at least one
// engine is enabled with a key; otherwise the host keeps its existing provider.

import { createMultiSearchFromConfig, resolveEngineSpecs } from '../providers/engines/index.mjs'

export const IK_SEARCH_PROVIDER_ID = 'ik-multi'

const unavailable = message => Object.assign(new Error(message), { code: 'WEB_PROVIDER_UNAVAILABLE' })

/**
 * Whether a save may claim the global search provider for ik-multi.
 * Only when the user left it automatic, the auto-select switch is on, and at
 * least one engine is usable. An explicit choice is never overridden.
 */
export function shouldClaimDefaultSearchProvider({ searchConfig = {}, currentProvider = null, env = process.env } = {}) {
  if (searchConfig?.autoSelectProvider === false) return false
  if (typeof currentProvider === 'string' && currentProvider.trim() !== '') return false
  return resolveEngineSpecs(searchConfig, env).length > 0
}

/**
 * @param {object} options
 * @param {object} options.searchConfig persisted `search` section
 * @param {NodeJS.ProcessEnv} [options.env]
 * @param {typeof fetch} [options.fetchImpl] injectable for tests
 */
export function createIkMultiSearchProvider({ searchConfig = {}, env = process.env, fetchImpl } = {}) {
  const build = () => createMultiSearchFromConfig(searchConfig, { env, fetchImpl })

  return {
    id: IK_SEARCH_PROVIDER_ID,
    title: 'Industry Knowledge 多引擎搜索',
    description: {
      en: 'Runs the enabled engines (Metaso, Tavily) in parallel, then dedupes and fuses the results. Requires at least one engine key in the industry-knowledge settings.',
      zh: '并行检索已启用的引擎（秘塔、Tavily），去重并按排名融合。需要先在行业知识插件设置中配置至少一个引擎 Key。',
    },
    available() {
      return resolveEngineSpecs(searchConfig, env).length > 0
    },
    ready() {
      return Promise.resolve(resolveEngineSpecs(searchConfig, env).length > 0)
    },
    async search(request, signal) {
      const multi = build()
      if (!multi) throw unavailable('未启用任何搜索引擎（需要在插件设置中开启并配置 Key）')
      const maxResults = Number(request?.maxResults) > 0 ? Number(request.maxResults) : 10
      const result = await multi.search({ query: request.query, maxResults, signal })
      if (result.sources.length === 0) {
        const failed = result.engineStatus.find(status => status.ok === false)
        if (failed) {
          throw Object.assign(new Error(failed.error?.message ?? `${failed.engine} 搜索失败`), {
            code: failed.error?.code ?? 'WEB_PROVIDER_ERROR',
          })
        }
      }
      return {
        sources: result.sources.map(({ url, title, snippet, summary, publishedAt }) => ({
          url,
          ...(title ? { title } : {}),
          ...(snippet ? { snippet } : {}),
          ...(summary ? { summary } : {}),
          ...(publishedAt ? { publishedAt } : {}),
        })),
        truncated: false,
      }
    },
  }
}
