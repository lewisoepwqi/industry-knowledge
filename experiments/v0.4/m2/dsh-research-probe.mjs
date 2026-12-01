// Exercise the normal host tool through the isolated DSH execution pipeline.
import { writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const name = 'ik-v04-research-probe'
export const inject = ['agents', 'tools', 'agentDefaultModel']

export function apply(ctx, { output, sessionId, timeoutMs = 8000 }) {
  const call = async (args, agent) => {
    const batch = await ctx.tools.execute({
      calls: [{ type: 'tool-call', id: randomUUID(), name: 'industry_knowledge', arguments: JSON.stringify(args) }],
      agent, signal: AbortSignal.timeout(timeoutMs),
    })
    return batch.results[0].result
  }
  const timer = setTimeout(() => {
    void (async () => {
      let parent
      const result = {}
      try {
        result.search = await call({ action: 'search', query: '计划部' })
        result.gaps = await call({ action: 'gaps', spec: { questions: ['气派是否披露计划部？'] } })
        result.unowned = await call({ action: 'research' })
        const selection = ctx.agentDefaultModel.currentSelection()
        result.model = { provider: selection.provider ?? null, model: selection.model ?? null }
        parent = await ctx.agents.create({ sessionId, agentOptions: selection })
        result.source = await call({ action: 'import', sourceId: 'src:juxin' }, parent.agent)
        result.research = await call({ action: 'research' }, parent.agent)
        result.replay = await call({ action: 'research' }, parent.agent)
      } catch (error) {
        result.error = { code: error.code ?? null, message: error.message }
      } finally {
        await parent?.dispose()
        writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
      }
    })()
  }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
}
