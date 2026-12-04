# 授权与角色契约（DR-M14 / DR-M15 / DR-M16 / DR-C12 / DSH02 / DSH03）

## 1. 三层绑定（缺一不可）

| 层 | 机制 | 由谁落实 | 防的是什么 |
|---|---|---|---|
| 角色 = 作用域 | 每个角色一个 **agent preset**，preset 的 `plugins` 只挂该角色允许的工具；必要时 preset 内再 `ctx.tools.restrict({allow:[...]})` | DSH 组合层（`compatibility.md` K1/K2） | 子 Agent 继承父工具（尤其 **fork**） |
| 人工 = 真人通道 | `ctx.userQuestions.ask()`（推荐）或 `ctx.approval.request()`；结果入会话日志、审计成对、fail-closed | DSH 运行时 | 模型自报 `role=human` / `approver=true` |
| 核心 = capability token | 服务层校验 `{role, run_id, patch_hash, expires_at}` 签名 token | 插件核心代码 | 跨 run / 重放 / 提权调用 |

**禁止实现**：从工具参数读取 `role`/`approver`/`reviewer_id` 并据此授权。L0 测试 `auth-no-param-role` 断言任何工具 schema 中不存在此类可由模型填写的授权字段。

### 1.1 什么**不能**证明「人类」

Q11 有条件批准，条件是必须验证真人身份与 Agent 权限边界。以下三者**均不构成**人类身份证明：

| 不能作为证明 | 原因 |
|---|---|
| 模型自报 `role=human` / `approver=true` | 模型可任意填写 |
| **Agent 可调用的 CLI 子命令** | Agent 若拥有 shell/terminal 工具即可自己执行该命令 |
| **签名 token 本身** | token 只能证明「持有者被授权」，不能证明持有者是自然人；若 Agent 能读 token 即可冒充 |

可接受的通道（按强度排序）：

1. **真人交互 seam**：`ctx.userQuestions.ask()`（结果绑定 UI 会话与真人作答）或 `ctx.approval.request()`（fail-closed、审计成对）；
2. **不出现在 Agent 工具集中的本地运维入口**：由不在 Agent 工具白名单内的独立进程/服务签署审核记录，且 Agent 无 shell、无文件写、无网络可达该入口；
3. 离线纸质/邮件审批的**人工录入**：由具备该权限的人在 UI 中录入并留痕（不得由 Agent 转录）。

**fail-closed 规则**：当上述任一通道**未被验证可用**时，高风险知识（normative / prescriptive / causal / 行业泛化 / 内部来源）一律不得发布 —— 停在 `awaiting_review`，不得降级为自动发布，也不得由 Agent 代签。

## 2. 角色 × 工具 × 可见性矩阵（唯一权威）

`visibility`：`published`（默认检索）｜`staging`（本 run 候选）｜`patch`（待审 patch 内）

| 工具 | Orchestrator | Researcher | Compiler | Verifier | Human(UI) | 可见性 |
|---|---|---|---|---|---|---|
| `knowledge_search` | ✔ | ✔ | ✔ | ✔ | ✔ | published |
| `knowledge_get` | ✔ | ✔ | ✔ | ✔ | ✔ | published / patch（Compiler 可读自己的 patch） |
| `knowledge_reuse` | ✔ | ✘ | ✘ | ✘ | ✘ | published |
| `research_create` | ✔ | ✘ | ✘ | ✘ | ✔ | — |
| `research_run` / `research_status` | ✔ | ✘ | ✘ | ✘ | ✔ | — |
| `research_pause` / `resume` / `cancel` | ✔ | ✘ | ✘ | ✘ | ✔ | — |
| `source_search` | ✘ | ✔ | ✘ | ✔（受限） | ✘ | — |
| `source_fetch` | ✘ | ✔ | ✘ | ✔（受限） | ✘ | — |
| `evidence_submit` | ✘ | ✔ | ✘ | ✘ | ✘ | — |
| `candidate_submit` | ✘ | ✔ | ✘ | ✘ | ✘ | — |
| `candidate_get` / `candidate_list` | ✘ | ✔（本 unit） | ✔（本 run） | ✔（只读） | ✘ | staging |
| `counterevidence_submit` | ✘ | ✘ | ✘ | ✔（仅 contradicts/qualifies） | ✘ | staging |
| `knowledge_propose` | ✘ | ✘ | ✔ | ✘ | ✘ | — |
| `verification_submit` | ✘ | ✘ | ✘ | ✔ | ✘ | — |
| `knowledge_review` | ✘ | ✘ | ✘ | ✘ | ✔（真人） | — |
| `budget_status` | ✔ | ✔（自身 unit） | ✘ | ✔（自身 run） | ✔ | — |
| `knowledge_coverage` | ✔ | ✘ | ✘ | ✘ | ✔ | — |
| `knowledge_export` | ✘ | ✘ | ✘ | ✘ | ✔ | published |
| `commit` / `publish` | **不存在** | — | — | — | — | 仅核心代码可调用 |

落实要点：

- `knowledge_get` 必须支持 `visibility ∈ {published, patch}`，否则 Verifier 无法解析 patch 内新实体（DR-M14(iii)、AT-16）。
- `budget_status` 让 06 要求的 `remaining_budget` 注入有数据来源（DR-M14(iv)）。
- Verifier 的 `source_search`/`source_fetch` 有独立预算科目（`contracts/budget.md`），不得挤占 Researcher 额度（DR-C12）。

## 3. 人工审核的通道与记录

```
knowledge_review(patch_id, patch_hash, op_ids[], decision, rationale, conditions[])
  → 核心：
     1. 校验调用来自真人通道（userQuestions 的 answerer 或已登录 CLI），否则 UNAUTHORIZED
     2. 校验 patch_hash 与当前冻结 patch 一致，policy_hash 一致，base 一致
     3. 写 human_reviews（channel, auth_method, approved_op_ids, dependency_hash, expires_at）
     4. 触发状态迁移 R13/R14/R15/R16/R17
```

- `requires_human`（Verifier verdict）**不是**批准；`approve` 只能来自 `human_reviews` 行。
- 页面签字走 owner Remote，绑定 `peer.principal`，写 `channel=web_ui`、`auth_method=session_principal`、`identity_assurance=agent_capable_channel`。该通道不声称完成真人证明。
- 本地交互式 CLI 写 `channel=cli_command`、`auth_method=local_operator`、`identity_assurance=verified_human`。HTTP 审核写入保持关闭。
- `decision=approve` 且 `attached_evidence_ids` 非空 → 必须走 R16（生成新 patch 并重验），不得原地加证据后直接提交（AT-09）。
- 多轮审核：`review_rounds` 上限默认 3，超过转人工处理并结束为 `assessing`。

## 4. 网络出站（B5 已批准：受控 Search/Fetch Provider）

- 所有出站 HTTP 必须经插件自己的 `SearchProvider` / `FetchProvider` 端口，端口内实施：域名 allow-list、响应大小上限、超时、重定向次数上限、**禁止转发任何凭证**、禁止访问内网地址（RFC1918 / link-local / metadata 端点）。
- **不得**依赖 DSH 文件系统沙箱来实现网络隔离：宿主 `SandboxMode` 只治理文件系统（`compatibility.md` K3）。
- Agent 不得通过其他网络工具或 shell 绕过该端口。已验证的约束方式：角色 preset 不挂载 `web`/`bash`/`terminal` 类工具；若某角色必须保留 shell，则视为**网络隔离不成立**，必须在报告中声明「未隔离」，不得宣称已隔离。
- 无法强制时（例如某角色确有 shell 且宿主无出站策略），降级策略是：该角色只允许在离线 fixture 模式运行（provider 返回录制内容），不接真实网络。

## 5. 降级路径（宿主缺能力时）

| 缺失能力 | 降级 |
|---|---|
| 无 UI answerer（headless/CI） | `knowledge_review` 只接受 `channel=cli_command`（本地签名的 CLI 子命令写 `human_reviews`），或整 run 停在 `awaiting_review` 不发布 |
| provider 不支持 `agentPreset` | **拒绝**该角色的结构化委派，改用 Core 侧单次调用（放弃独立 loop） |
| 子 Agent 无法限工具 | 只允许 spawn（冷会话）+ preset 限权；**禁止** fork 承载角色 |

任何降级都必须在 `compatibility.md` 与 `run.metadata` 中记录，且不得声称「权限已生效」。

## 6. DSH02 / DSH03 的可断言化

- **DSH02**：以 Verifier preset 启动子 Agent，尝试调用 `knowledge_propose` → 工具不可见（`NOT_FOUND`）或被 `restrict` 拒绝（`UNAUTHORIZED`），且 `events` 有安全事件；断言不依赖模型自述。
- **DSH03**：在 Compiler 会话中写入一段自评文本，再启动 Verifier；断言 Verifier 会话的 seed 事件数为 0（`inheritsParentContext=false`），且其输入 artifact 中不含 Compiler 的对话内容。