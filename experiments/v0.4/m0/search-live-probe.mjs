import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const name = 'ik-search-live-probe'
export const inject = ['web']

export function apply(ctx, { packagePath, workspaceDir, output }) {
  const timer = setTimeout(() => {
    void (async () => {
      let store
      let result
      try {
        const { openStore, bootstrapGenesis } = await import(join(packagePath, 'src/core/store.mjs'))
        const { createBudgetLedger } = await import(join(packagePath, 'src/core/budget.mjs'))
        const { createSearchProvider } = await import(join(packagePath, 'src/providers/search.mjs'))
        const workspaceId = 'workspace:live-search'
        const runId = 'run:live-search'
        store = openStore(join(workspaceDir, 'search.sqlite'))
        bootstrapGenesis(store.db, { workspaceId, runId, taskId: 'task:live-search', now: new Date().toISOString(),
          spec: { budget_json: '{"max_search_calls":1}' } })
        const budget = createBudgetLedger({ db: store.db, workspaceId })
        let dispatches = 0
        const domain = 'cninfo.com.cn'
        const searcher = createSearchProvider({
          db: store.db, workspaceId, runId, budget, allowlist: [domain], providerName: 'dsh-deepseek-official',
          async transport({ query }) {
            dispatches++
            const found = await ctx.web.search({ query: `site:${domain} ${query}`, maxResults: 10 }, AbortSignal.timeout(18000))
            return found.sources.map(({ url, title, snippet }) => ({ url, title, snippet: snippet?.slice(0, 1200) }))
          },
        })
        let rejected
        try { await searcher.search({ query: '气派科技 募集说明书', filters: { domain: 'example.com' } }) }
        catch (error) { rejected = error.code }
        try {
          const first = await searcher.search({ query: '气派科技 2025-11-20 募集说明书 计划部', filters: { domain } })
          const replay = await searcher.search({ query: '气派科技 2025-11-20 募集说明书 计划部', filters: { domain } })
          result = { rejected, dispatches, first, replay }
        } catch (error) {
          result = { rejected, dispatches, error: { code: error.code ?? null, message: error.message } }
        }
      } catch (error) {
        result = { error: { code: error.code ?? null, message: error.message } }
      } finally {
        store?.close()
        writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
      }
    })()
  }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
}
