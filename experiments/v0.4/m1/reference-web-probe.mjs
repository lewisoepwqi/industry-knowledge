import { writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const name = 'ik-reference-web-probe'
export const inject = ['tools']

export function apply(ctx, { output, releaseId, cases }) {
  const call = async args => {
    const { results } = await ctx.tools.execute({
      calls: [{ type: 'tool-call', id: randomUUID(), name: 'industry_knowledge', arguments: JSON.stringify(args) }],
      signal: AbortSignal.timeout(5000),
    })
    const { result } = results[0]
    if (result.isError) throw new Error(result.error?.message ?? 'Web tool returned an error')
    return result.value
  }
  const timer = setTimeout(() => {
    void (async () => {
      try {
        const results = []
        for (const expected of cases) {
          const search = await call({ action: 'search', query: expected.query })
          if (search.releaseId !== releaseId || !search.items.some(item => item.claimId === expected.claimId)) {
            throw new Error('Published claim not found through the DSH Web tool')
          }
          const trace = await call({ action: 'trace', claimId: expected.claimId })
          if (trace.releaseId !== releaseId || trace.evidence[0]?.locator?.page !== expected.page ||
              !trace.evidence[0]?.raw_hash || !trace.evidence[0]?.parsed_hash || !trace.evidence[0]?.quote_hash) {
            throw new Error('Published claim did not resolve to a physical page and three hashes')
          }
          results.push({ search, trace })
        }
        writeFileSync(output, JSON.stringify({ releaseId, results }, null, 2) + '\n')
      } catch (error) {
        writeFileSync(output, JSON.stringify({ error: error.message }, null, 2) + '\n')
      }
    })()
  }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
}
