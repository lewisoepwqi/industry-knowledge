// P0 座位探针 · 宿主层
//
// 只做两件事：
//   1. 作为一个可挂载的 bundle row 存在（客户端半由 dsh.client 扫描装配）。
//   2. 注册一个 `ik_probe_echo` 工具，用来在会话里产生一次真实 tool call，
//      验证 `tool.call.toolview` 的 keyed 卡片能按 wire name 命中。
//
// 不读库、不写文件、不注册 preset；profiles/ui-probe 专用，勿装进日常 profile。

export const name = '@local/dsh-ik-ui-probe'
export const inject = ['tools']

export function apply(ctx) {
  ctx.tools.register({
    name: 'ik_probe_echo',
    description: 'P0 probe: return a fixed claim so the Web GUI can render its keyed tool view.',
    parameters: {
      type: 'object',
      properties: {
        claimId: { type: 'string', description: 'Claim id to echo back.' },
        statement: { type: 'string', description: 'Optional statement to echo back.' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        required: ['ok', 'claimId', 'statement', 'at'],
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean' },
          claimId: { type: 'string' },
          statement: { type: 'string' },
          at: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `${value.claimId}: ${value.statement}` }],
    },
    async execute(args = {}) {
      return {
        ok: true,
        claimId: typeof args.claimId === 'string' && args.claimId.length > 0 ? args.claimId : 'claim:probe:default',
        statement: typeof args.statement === 'string' && args.statement.length > 0
          ? args.statement
          : 'P0 探针主张：这是工具结果卡渲染验证用的一句话。',
        at: new Date().toISOString(),
      }
    },
  })
}