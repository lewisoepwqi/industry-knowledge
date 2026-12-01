// Run against the real DSH tool execution pipeline using host-created agent scopes.
import { writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const name = 'ik-v04-runtime-probe'
export const inject = ['tools', 'agents', 'agentPresets']

export function apply(ctx, { output }) {
  let executions = 0
  ctx.tools.register({
    name: 'ik_v04_probe_marker',
    description: 'In-memory marker for a role guard probe.',
    parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'object', required: ['marker'], properties: { marker: { type: 'boolean' } } },
      render: () => [{ type: 'text', text: 'marker' }] },
    execute() { executions++; return { marker: true } },
  })
  const call = (name, args, agent) => ctx.tools.execute({
    calls: [{ type: 'tool-call', id: randomUUID(), name, arguments: JSON.stringify(args) }],
    signal: AbortSignal.timeout(8000),
    agent,
  })
  const timer = setTimeout(() => {
    void (async () => {
      const results = {}
      try {
        results.hostQuery = await call('knowledge_search', { query: '计划部' })
        results.host = await call('ik_v04_probe_marker', {})
        for (const role of ['researcher', 'verifier', 'compiler', 'consulting']) {
          const preset = 'ik-' + role
          const handle = await ctx.agents.create({
            sessionId: randomUUID(),
            async setup(scoped) {
              await ctx.agentPresets.mount(scoped, preset)
              scoped.tools.register({
                name: 'structured_output',
                description: 'Emulate a child-scoped schema capture registration for the guard probe.',
                parameters: { type: 'object', properties: {} },
                output: { schema: { type: 'object' }, render: () => [{ type: 'text', text: 'captured' }] },
                execute: () => ({ captured: true }),
              })
            },
          })
          try {
            results[role] = {
              visible: !!ctx.tools.get('ik_v04_probe_marker', handle.agent),
              fileRead: await call('read', {}, handle.agent),
              scopedCapture: await call('structured_output', {}, handle.agent),
              result: await call('ik_v04_probe_marker', { role: 'host' }, handle.agent),
            }
          } finally {
            await handle.dispose()
          }
        }
      } catch (error) {
        results.error = { code: error.code ?? null, message: error.message }
      }
      writeFileSync(output, JSON.stringify({ executions, results }, null, 2) + '\n')
    })()
  }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
}
