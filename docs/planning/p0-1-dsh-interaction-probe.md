# P0-1 · DSH 0.2.x 交互与进度反馈探针报告

- 日期：2026-12-03
- 目标：在不动用日常 `web` profile 与 3080 端口的前提下，静态核查已安装的 DSH `0.2.2-rc.5` 运行时类型契约，解决两项关键技术不确定性：
  1. **决策 #2（卡片反推对话）**：`tool.call.toolview` 内的按钮如何触发对话/补证；
  2. **P1-3（长研究阶段进度）**：长耗时工具在 `phase === 'start'` 期间如何向用户展示里程碑进度；
  3. **ADR-0007 对齐**：确认 `ctx.userQuestions` / 审批通道与空态入口的宿主能力边界。
- 结论：**全部明确，无需猜测**。

---

## 1. 核查环境与依据来源

- 宿主版本：`@deepseek-ai/dsh@0.2.2-rc.5`（`/home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh`）
- 核查方式：只读检查官方 TypeScript 声明契约（`.d.ts`）：
  - `dsh-client-ui-tool/lib/types/client/contract/slots.d.ts`
  - `dsh-client-ui-conversation/lib/types/client/contract/slots.d.ts`
  - `dsh-client-ui-conversation/lib/types/client/contract/input.d.ts`
  - `dsh-client-ui-conversation/lib/types/client/contract/records.d.ts`
  - `dsh-tools/lib/types/contracts.d.ts`
  - `dsh-user-questions/lib/types/index.d.ts` & `dsh-tool-ask-user/lib/types/index.d.ts`

---

## 2. 逐项探针结论

### 2.1 卡片反推对话（解决决策 #2）

**实测契约**：
1. `tool.call.toolview` 的 slot 声明为 `scope: 'session'`（`dsh-client-ui-tool/.../slots.d.ts` L16–20）。
2. `dsh-client-ui-conversation` 向所有 `scope: 'session'` 的 slot 注入 `SessionStandardProps`（`dsh-client-ui-conversation/.../slots.d.ts` L499–506）：
   - `useConversation`
   - `useInput`
   - `inputActions: InputActions`
3. `InputActions`（`dsh-client-ui-conversation/.../input.d.ts` L245–274）直接暴露了：
   - `setDraft(text: string): void`：将当前会话输入框替换为纯文本；
   - `submit(): void`：按当前会话的默认提交通道直接发送消息。

**工程决策（决策 #2 拍板）**：
- **采用“会话输入注入”路径，不新增前端写接口**：点击判断卡上的「去补」按钮时，调用 `props.inputActions?.setDraft(prompt)` + `props.inputActions?.submit()`（若需用户微调范围，也可先只 `setDraft`；PoC 默认一键发送“请针对缺口「…」生成研究计划预览”）。
- **容错降级**：使用可选链检查 `props.inputActions?.setDraft` 与 `useInput`；若在非会话或不支持提交的上下文中不可用，降级为复制研究提示词到剪贴板并提示用户粘贴发送。
- **AI-native 收益**：用户点击按钮与自然语言输入走**完全同一条 Agent 路由**，符合 *agent-native* 原则，且不需要破坏 [ADR 0011](../adr/0011-in-host-readonly-ui.md) 的只读数据面边界。

---

### 2.2 长研究工具的阶段进度反馈（指导 P1-3）

**实测契约**：
1. 后端 `ToolDefinition.execute(args, exec)` 收到的 `exec: ToolRunContext`（`dsh-tools/.../contracts.d.ts` L231–248）仅提供 `deferContext(context)` 与 `concludeTurn()`，**没有**向前端推送流式进度事件或中间结果的回调。
2. 前端 `ToolView` 在工具运行期间收到 `phase: 'preparing' | 'start'`，其中 `StartedToolCall`（`records.d.ts` L290–293）只包含 `argsRaw`、`args`、`time` 与 `subCalls`（仅 PTC 子调用使用），**不包含**自定义进度负载。

**工程决策（指导 P1-3）**：
- **采用“工具写里程碑 + `ToolView` 在 `phase === 'start'` 轻量轮询”方案**：
  1. 后端 `knowledge_research` 执行 `plan → discover → compile → verify` 时，顺便把当前里程碑状态（`runId`、当前阶段、已处理来源数、最近更新时间戳）写入内存态/SQLite `events`；
  2. 在 `/api/ik/runs/active`（或 `/api/ik/runs/:id`）暴露只读状态查询（与现有 `/api/ik/*` 只读契约完全一致）；
  3. 前端 `ToolView` 仅在 `toolName === 'knowledge_research' && phase === 'start'` 时启动 `1.5s` 轻量轮询并在卡片内渲染里程碑进度行；进入 `phase === 'result'` 或组件卸载时立即停止轮询。
- **不采用的方案**：不修改 DSH 宿主核心工具协议，也不强行把研究拆成多次 LLM 往返来凑进度（会显著增加延迟和 token 消耗）。

---

### 2.3 人工确认与空态扩展能力（对齐 ADR-0007 与演进路线）

- **用户提问 / 审批通道**：DSH 0.2.2-rc.5 已内置 `ctx.userQuestions`（`@deepseek-ai/dsh-user-questions`）与 `@deepseek-ai/dsh-user-approval` / `dsh-client-ui-approval`。
  - **PoC 第一阶段**：计划确认直接通过对话自然语言完成（`knowledge_research` 先返回计划预览文本/卡片，用户回复确认或点击卡片触发执行），研究结果落为 `pending_review`；
  - **第二阶段演进**：可直接接入 `ctx.approval` 或面板待审签字队列将 `pending_review` 升为 `published`，与 [ADR 0007](../adr/0007-human-review-channel-and-authority.md) 完全兼容。
- **对话空态扩展位**：`dsh-client-ui-conversation` 提供 `conversation.hero.options`（`scope: 'session'`）与 `conversation.input.dock`（`scope: 'session'`），可供第二阶段按需挂接 Starter Prompts，第一阶段暂不启用以保持轻量。

---

## 3. 对排期与后续任务的影响

- **P1-3 工期确认合理（2 人日）**：后端只需在 `knowledge_research` 关键节点更新 run 阶段状态并加一个只读 endpoint，前端 `ToolView` 在 `phase === 'start'` 时轮询展示即可。
- **P2-3 工期确认合理（1.5 人日）**：`props.inputActions.setDraft + submit` 是 DSH 标准 `SessionStandardProps`，零黑魔法即可实现“去补”闭环。
