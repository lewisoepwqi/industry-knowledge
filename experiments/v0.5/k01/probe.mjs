import { writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
export const name = 'ik-factory-probe'
export const inject = ['agents', 'tools', 'agentDefaultModel']
export function apply(ctx, { sessionId, output, actions = ['plan', 'discover', 'plan', 'discover'] }) {
  const timer = setTimeout(async () => {
    const result = {}
    let parent
    try {
      parent = await ctx.agents.create({ sessionId, agentOptions: ctx.agentDefaultModel.currentSelection() })
      for (const action of actions) {
        const batch = await ctx.tools.execute({ agent: parent.agent, signal: AbortSignal.timeout(action === 'plan' ? 100000 : 1500000),
          calls: [{ type: 'tool-call', id: randomUUID(), name: 'industry_knowledge', arguments: JSON.stringify({ action }) }] })
        const value = batch.results[0].result
        result[result[action] ? action + 'Replay' : action] = value
        if (value?.isError) break
      }
    } catch (error) { result.error = error.message }
    finally { await parent?.dispose(); writeFileSync(output, JSON.stringify(result, null, 2)) }
  }, 1200)
  ctx.on('dispose', () => clearTimeout(timer))
}
