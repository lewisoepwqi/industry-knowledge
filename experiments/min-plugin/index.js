// Minimal DSH Host plugin probe (no imports; raw JSON-Schema tool definition).
// Purpose: prove module load shape + ctx.tools.register() contract + effect-based teardown.
export const name = 'ik-probe'
export const inject = ['tools']

export function apply(ctx, config) {
  // Activation evidence for the P0 probe: printed to stderr at load time.
  console.error(`[ik-probe] activated; label=${String(config?.label ?? 'unset')}`)
  const disposers = []
  disposers.push(ctx.tools.register({
    name: 'ik_probe_echo',
    description: 'Probe tool: echoes the message and the plugin config label.',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'Text to echo' },
      },
      required: ['message'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          echo: { type: 'string' },
          label: { type: 'string' },
        },
        required: ['echo', 'label'],
        additionalProperties: false,
      },
      render: (args, value) => [{ type: 'text', text: `${value.echo} (${value.label})` }],
    },
    async execute(args) {
      return { echo: String(args.message), label: String(config?.label ?? 'unset') }
    },
  }))
  // Effect-based cleanup so unload/dispose unwinds registrations.
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => { for (const d of disposers.reverse()) d() })
  }
}
