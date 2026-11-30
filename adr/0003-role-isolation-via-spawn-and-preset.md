# ADR-0003：角色隔离用 spawn + per-role preset，禁止 fork；`allowedTools` 参数不存在

- 状态：accepted
- 相关：`compatibility.md` K1/K2；DR-M14/M16；DSH02/DSH03

## 背景
05 §9 建议 `AgentExecutor.execute(role, request, allowedTools, budget, abortSignal)`。P0 核实：0.2.2-rc.5 的 `dsh-tool-subagent` 已移除 `persona`/`toolFilter`；子 Agent 只能通过 `agentPreset` 选择组合；**fork 继承父 preset，无法独立限工具**；`ToolRestriction` 只作用于继承链上的工具，scope 自身注册豁免。

## 决定
1. 三个专业角色 = 三个 agent preset（`ik-researcher`/`ik-compiler`/`ik-verifier`），每个 preset 只挂该角色允许的工具插件。
2. 子 Agent 一律用 `spawn` provider（`inheritsParentContext=false`，冷会话）；**禁止**用 `fork` 承载任何角色。
3. `AgentExecutor.execute(role, request, presetId, budget, signal)`：`presetId` 由 Core 决定，不来自模型。
4. 核心服务层再校验 capability token（`authority.md` §1）。

## 后果
- DSH02/DSH03 可断言（工具不可见 = 明确错误码，而非「模型答应不做」）。
- 每个角色需要独立 preset 声明，新增角色 = 新增 bundle 行。
- `allowedTools` 字段从所有契约中删除；出现即视为缺陷。

---

## Rev 2（2026-11-30，P0.2 实测后修订）

**实测发现**（`compatibility.md` §12.2）：

1. `spawn + agentPreset` 可用，角色专属工具确实按 preset 生效（verifier 看不到 `ik_write_asset`，compiler 可以看到）。
2. **但宿主级工具会泄漏进子 Agent**：verifier 子会话的工具列表同时包含 `bash`、`edit`、`ik_probe_child`、`job_*` 等宿主工具。
3. 子 Agent 可再次 `spawn`（工具列表里就有 `ik_probe_child`），存在递归与成本放大风险。
4. `abort` 信号会触发，但不保证终止已发布的子 Agent 运行（15.5s 长任务仍完成）。

**因此本 ADR 的决定修订为「三层缺一不可」**：

| 层 | 要求 |
|---|---|
| 1. 宿主层 | 业务写工具（`provenance`/`commit`/`write`/`network` 类）**不在 Host 注册**，只存在于角色 preset 内 |
| 2. 角色层 | 每个角色一个 preset，只挂该角色工具；子 Agent 用 `spawn`（禁 `fork`） |
| 3. 兜底层 | preset 内 `ctx.tools.restrict({ allow: [...] })` 显式 allow-list；核心服务再校验 capability token |

补充要求：

- 角色 preset 必须移除 `bash`/`terminal`/`web`/`subagent` 等可绕过通道的工具，否则「网络/文件隔离不成立」（`authority.md §4`）。
- 递归 spawn：角色 preset 一律不挂 `tool-subagent` 与自身 probe 工具；若需嵌套，Core 显式设置 `depthLimit=1`。
- 取消：**不得**依赖 `abortSignal` 终止子 Agent 内部循环；Core 必须自持 deadline + 阶段检查点 + `dispose()`，并把「迟到结果」当作可能事件处理（结果返回后仍要校验 run 是否已取消）。

原 Rev 1 的 `execute(role, request, presetId, budget, signal)` 签名与「禁 fork」结论不变。
