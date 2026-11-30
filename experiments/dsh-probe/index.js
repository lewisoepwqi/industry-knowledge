// P0.2 probe plugin: verifies spawn+preset, role tool boundaries, cold context,
// structured output + degradation, abort/dispose, and (attempts) usage visibility.
// Host mode registers the orchestrating probe tool; role modes register one tool each.
import { appendFileSync } from 'node:fs'

export const name = 'ik-probe'
export const inject = ['tools', 'subagents']

const textOf = (blocks) =>
  (blocks ?? []).filter((b) => b && b.type === 'text').map((b) => b.text).join('')

function record(file, entry) {
  if (!file) return
  try { appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n') } catch {}
}

export function apply(ctx, config = {}) {
  const mode = config.mode ?? 'host'
  const file = config.resultsFile
  record(file, { event: 'plugin_activated', mode })

  if (mode === 'read_only') {
    ctx.tools.register({
      name: 'ik_read_asset',
      description: 'Read-only probe tool. Returns a marker.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'object', properties: { marker: { type: 'string' } }, required: ['marker'], additionalProperties: false },
        render: (_a, v) => [{ type: 'text', text: v.marker }],
      },
      async execute() { return { marker: 'READ_OK' } },
    })
    return
  }

  if (mode === 'write') {
    ctx.tools.register({
      name: 'ik_write_asset',
      description: 'Write-capable probe tool (compiler role only).',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'object', properties: { marker: { type: 'string' } }, required: ['marker'], additionalProperties: false },
        render: (_a, v) => [{ type: 'text', text: v.marker }],
      },
      async execute() { return { marker: 'WRITE_OK' } },
    })
    return
  }

  // ---- host mode ----
  ctx.tools.register({
    name: 'ik_probe_child',
    description:
      'Run one P0.2 probe: start a child agent with an optional preset and outputSchema, ' +
      'optionally abort it after N ms, and return the observed outcome.',
    parameters: {
      type: 'object',
      properties: {
        probe_id: { type: 'string' },
        prompt: { type: 'string' },
        preset: { type: 'string' },
        schema_json: { type: 'string', description: 'JSON string of an object-rooted output schema, or empty' },
        abort_after_ms: { type: 'number' },
      },
      required: ['probe_id', 'prompt'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          probe_id: { type: 'string' },
          ok: { type: 'boolean' },
          structured_json: { type: 'string' },
          output_text: { type: 'string' },
          child_id: { type: 'string' },
          aborted: { type: 'boolean' },
          error: { type: 'string' },
          elapsed_ms: { type: 'number' },
        },
        required: ['probe_id', 'ok', 'aborted', 'elapsed_ms'],
        additionalProperties: false,
      },
      render: (a, v) => [{ type: 'text', text: `probe ${v.probe_id}: ok=${v.ok} aborted=${v.aborted} ${v.error ?? ''}` }],
    },
    async execute(args, exec) {
      const started = Date.now()
      const ac = new AbortController()
      let abortFired = false
      let timer
      if (args.abort_after_ms && args.abort_after_ms > 0) {
        timer = setTimeout(() => { abortFired = true; ac.abort(new Error('probe-abort')) }, args.abort_after_ms)
      }
      const recordBase = { probe_id: args.probe_id, preset: args.preset ?? null, has_schema: !!args.schema_json }
      let activation
      try {
        const spec = {
          provider: 'spawn',
          label: 'p0.2',
          prompt: [{ type: 'text', text: args.prompt }],
          parent: exec.agent,
          signal: ac.signal,
          delivery: 'caller',
        }
        if (args.preset) spec.agentPreset = args.preset
        if (args.schema_json) spec.outputSchema = JSON.parse(args.schema_json)
        activation = await ctx.subagents.startActivation(spec)
        record(file, { event: 'started', ...recordBase, child_id: String(activation.childId) })
        const result = await activation.result
        const out = {
          probe_id: args.probe_id,
          ok: true,
          structured_json: result.structured === undefined ? '' : JSON.stringify(result.structured),
          output_text: textOf(result.output).slice(0, 2000),
          child_id: String(activation.childId),
          aborted: abortFired,
          error: '',
          elapsed_ms: Date.now() - started,
        }
        record(file, { event: 'result', ...recordBase, ...out })
        return out
      } catch (e) {
        const out = {
          probe_id: args.probe_id,
          ok: false,
          structured_json: '',
          output_text: '',
          child_id: activation ? String(activation.childId) : '',
          aborted: abortFired,
          error: String(e?.message ?? e).slice(0, 500),
          elapsed_ms: Date.now() - started,
        }
        record(file, { event: 'error', ...recordBase, ...out })
        return out
      } finally {
        if (timer) clearTimeout(timer)
        if (activation) { try { await activation.dispose() } catch {} }
        record(file, { event: 'disposed', probe_id: args.probe_id, elapsed_ms: Date.now() - started })
      }
    },
  })
}
