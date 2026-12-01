# p3a-integration-plan.md — P3a 最小真实集成计划

- 日期：2026-12-01
- 前置：P2a.1 的 B1（发布信任边界）与 B5（角色隔离）完成。**未完成不得进入真实发布。**
- 目标：用真实 DSH Agent、受控搜索/抓取、真实文档解析，跑通「研究 → 证据 → 候选知识 → 独立核验 → 低风险发布 → 检索复用」；高风险仍待人工。
- 原则：能复用就复用；不能验证的能力明确降级，不伪装。

---

## 1. 目标架构

```
ResearchSpec
  │
  ▼
Orchestrator（Core，唯一写入口）
  ├─ S01 入口：G0 安全/授权 + 预算
  ├─ S02 checking_existing：knowledge_search / gap report（复用判定）
  ├─ S03 planning：Unit DAG + slot + 预算分配
  ├─ S04 researching：Researcher（独立上下文）
  │     └─ source_search → source_fetch → snapshot → evidence(locator/quote)
  ├─ S05 compiling：Compiler（独立上下文）
  │     └─ candidate claims + bindings + derivation + patch
  ├─ S06 verifying：Verifier（独立上下文，不共享 Researcher 上下文）
  │     └─ G1–G4 + verification decisions
  ├─ S07 低风险自动 / 高风险 awaiting_review
  └─ S08 publish（事务）→ release → retrieval
```

**不变式**：

- Agent 不直接写 DB；所有写由 Core 的 seam 执行（`authority.md`）。
- Researcher / Compiler / Verifier 各自**冷启动**（seed=0），不 fork 父上下文，不互相看到对方的推理。
- 每个角色只拿 allowlist 内的工具（CC-12）。
- 任何未通过 G0–G4（或未满足 effective_review）的 op 不进入发布事务（CC-01–06）。

---

## 2. 工作流

### P3a-01 真实 AgentExecutor

- **输入**：`ResearchSpec`、阶段提示词、结构化输出 schema。
- **实现**：
  - 封装 `ctx.subagents.startActivation({ provider:'spawn', prompt, parent, agentPreset, signal })`；
  - 每次调用记录 `agent_invocations`（run/unit/role/model/开始结束/usage 可见性）；
  - 超时/abort 必须生效；迟到结果不得写库（`dispose()` + 事务外丢弃）。
  - 输出：`{ text, structured, usage }`；`structured` 必须过 schema。
- **测试**：
  - 假 provider 的确定性测试（已有 `fake-agent` 可保留）；
  - 真实 provider 冒烟：一次 spawn、一次结构化输出、一次 abort；
  - 上下文隔离负例：子会话不能复述父会话未提供的内容。
- **退出**：真实子 Agent 能按角色 preset 启动并返回结构化结果；abort 后无写库。
- **失败处置**：provider 不可用 → 只跑 fixture，P3a 标「阻塞」，不以假数据冒充真实集成。

### P3a-02 受控 Search Provider

- **接口**：`search({ query, filters, round, unitId })` → `{ candidates[], logId }`；每次调用写 `search_logs`。
- **策略**：
  - provider allowlist（域名/协议/内容类型）；
  - 请求超时、重试上限、每 Unit/每 Run 搜索上限（预算）；
  - 记录 query、filters、结果数、耗时、usage（未知则 `usage_known=false`）；
  - 不把搜索引擎摘要当证据；必须落到 `source_fetch`。
- **测试**：allowlist 拒绝非白名单域；超预算拒绝；日志齐全；同一 query 不重复计费（幂等键）。
- **退出**：一次真实搜索 + 一次被策略拒绝的负例。

### P3a-03 受控 Fetch Provider + 原文快照

- **接口**：`fetch({ candidateId })` → `{ snapshotId, contentHash, mime, bytes, status }`。
- **实现**：
  - 内容寻址存储：`artifact_blobs` + `snapshots`；先写 blob → fsync → DB；
  - 计算正文 UTF-8 的 sha256；`storage_ref` 必须在 workspace 内；
  - 记录 `retrieved_at`、`rights_snapshot`、`parser_name/version`；
  - 失败分类：网络、403、超时、内容类型不支持、解析失败；全部写日志，不静默。
- **测试**：hash 复算一致；路径逃逸拒绝；重复抓取复用 blob；失败有错误码。
- **退出**：真实抓取 1 个静态页面 + 1 个失败案例，均可在快照表追溯。

### P3a-04 PDF 与静态网页解析

- **PDF**：提取文本层 + 页码定位；`locator = { kind:'pdf', page, bbox? }`；扫描件无文本层 → `requires_visual_review=1`，不假装可读。
- **HTML**：正文抽取、标题/段落定位；动态渲染页面明确不支持（记录并降级）。
- **测试**：固定 PDF/HTML 样例的文本与 locator 可复现；quote 与原文一致（G2）；无文本层 PDF 走人工/视觉复核标记。
- **退出**：EXP1 遇到的「公告 PDF 读不了」问题有明确处理路径（能读或明确标记不可读）。

### P3a-05 本地文档导入

- **接口**：`import({ path, sourceMeta })`；路径必须在 workspace 内，拒绝 `..`/绝对路径/逃逸符号链接。
- **实现**：hash → snapshot → evidence（手工/文本定位）→ 可被 Compiler 引用。
- **测试**：正常导入、路径逃逸拒绝、重复导入幂等、权利字段必填。
- **退出**：能导入一份内部资料并在证据索引中出现。

### P3a-06 三角色独立上下文与结构化输出

- **Researcher**：输入问题/slot/来源策略；输出候选来源 + 摘录 + locator，不输出结论。
- **Compiler**：输入已 admitted 证据；输出原子 claim + binding + derivation + scope；不新增证据。
- **Verifier**：输入 claim + 证据 + 规则；输出 verdict/reason codes；不修改 claim。
- **结构化校验**：
  - JSON Schema（object 根）+ 业务规则（枚举、版本、scope、预算）；
  - 失败重试 1 次（结构修复），仍失败 → 该 Unit failed，不写半成品；
  - 确定性校验在 Core 执行，不依赖模型自述。
- **测试**：每角色 schema 负例；跨角色越权（Researcher 试图写 claim）被拒；Verifier 不读 expected。
- **退出**：三角色在真实模型下各跑通一次；隔离负例通过。

### P3a-07 低风险知识真实发布

- **前置**：CC-01–CC-06 绿；发布事务只读 DB 事实。
- **流程**：G0–G4 → `effectiveReview`（policy/verifier/reuse）→ 低风险自动 → G6 → release。
- **高风险**：`normative/prescriptive/causal/内部来源/范围扩张` → `awaiting_review`；PR-02 未验证前不自动发布。
- **测试**：低风险自动发布成功；高风险无审核被拒；审核绑定失效被拒；advisory 不进 published。
- **退出**：至少 1 条低风险 claim 真实发布，且能用 `stateAt` 重建。

### P3a-08 正式知识检索与复用

- **前置**：CC-07–CC-09 绿。
- **实现**：`knowledge_search` / `knowledge_get` / `knowledge_reuse` 接 Core；Consulting Agent 只读。
- **测试**：query 区分度、release 视图、跨 Run 复用判定、gap report。
- **退出**：新 ResearchSpec 能基于已发布知识产生 `reuse_only` 或明确的 gap report（CC-11）。

### P3a-09 成本与可观测性

- **记录**：`llm_calls` 可见则记精确 token；不可见则 `budget_mode='counted_with_unknown_usage'`，记录调用次数、耗时、估算区间。
- **禁止**：未知按 0 计；伪造精确成本；把估算值写成实测值。
- **测试**：未知用量路径的报表字段正确；预算耗尽停止；超时/重试计数。
- **退出**：一次真实运行的用量报告能区分「已知/未知」。

### P3a-10 网络与隔离披露

- **检查**：provider allowlist、DNS/协议、代理、出口；guard 是否加载；角色工具差集。
- **披露**：未成立就写「未隔离」，不得写「受控」。
- **测试**：非白名单请求被拒；guard 缺失时角色启动失败；隔离报告包含差集。
- **退出**：`p3a-run-report` 中网络/隔离两项有明确状态。

### P3a-11 端到端真实运行（最小）

- **范围**：1 个行业、1 个企业、1 个业务问题、3–5 个来源、1 个低风险 release。
- **产出**：run report（状态、覆盖、成本、失败、发布）、证据索引、release。
- **测试**：全链路一条命令可复现；失败可从 checkpoint 恢复；重复运行幂等。
- **退出**：报告可被第三方按证据复核。

### P3a-12 运行手册与回滚

- **运行手册**：启动、预算、停止、恢复、发布、回滚、清理。
- **回滚**：release 不可变；回滚 = 指针回退到旧 release（需新事务/管理员操作），不是删数据。
- **测试**：模拟中途失败 → 无半成品；恢复后状态一致。

---

## 3. 接口清单（Core seam）

| Seam | 方向 | 说明 |
|---|---|---|
| `createAgentExecutor` | Core → DSH | spawn/结构化/abort/usage |
| `createSearchProvider` | Core → 外部 | allowlist + 日志 + 预算 |
| `createFetchProvider` | Core → 外部 | 快照 + 解析 + 权利 |
| `createParser` | Core | PDF/HTML → text + locator |
| `createImporter` | Core | 本地文档 → snapshot/evidence |
| `createGateRunner` | Core | 已有，补绑定 |
| `createPublisher` | Core | 已有，按 CC-01–06 收紧 |
| `createRetrieval` | Core → Agent | 只读；按 CC-07–09 修 |
| `createReuse` | Core | gap report → reuse 决策（CC-11） |

所有 seam 的失败必须返回稳定错误码（`errors.json`），不得用自然语言表示失败。

---

## 4. 真实集成的降级矩阵

| 能力 | 若不可用 | 降级 | 披露 |
|---|---|---|---|
| 模型凭证 | 无法 spawn | 仅 fixture，P3a 阻塞 | 报告写明 |
| 结构化输出 | 返回文本 | 文本 JSON 抽取 + schema 校验；仍失败则 Unit failed | 记录降级次数 |
| abort | 不能终止 | 不接长任务；超时丢弃结果 | 标「未验证」 |
| 用量回传 | 无 token | `counted_with_unknown_usage` | 给区间，不按 0 |
| 网络白名单 | 无法强制 | 只跑固定来源/fixture | 标「未隔离」 |
| 真人审核 | 通道未验证 | 高风险 `pending_review` | 标「未启用」 |
| PDF 解析 | 无文本层 | 标 `requires_visual_review` | 不计入已核验 |

---

## 5. 里程碑与依赖

```
P3a-01 ─┬─ P3a-02 ─┬─ P3a-03 ─┬─ P3a-04 ─┐
         │          │          └─ P3a-05 ─┤
         └─ P3a-06 ─┴─────────────────────┼─ P3a-07 ─→ P3a-08 ─→ P3a-11
                                  P3a-09 ─┤
                                  P3a-10 ─┘
```

- P3a-07 必须等 B1 完成；P3a-08 必须等 B2 完成；P3a-06 必须等 B5 完成。
- P3a-11 是总验收，不替代单元/集成测试。

---

## 6. 风险

| 风险 | 处置 |
|---|---|
| 真实模型输出不稳定 | 结构化校验 + 重试 + Unit failed；不降级为「模型说了算」 |
| 抓取失败率高 | 失败分类与覆盖率分开统计；不把失败算成「没有知识」 |
| 角色隔离依赖插件 | guard 失败即阻断；不在缺少 guard 时跑真实发布 |
| 成本不可控 | 预算硬闸 + 提前停止；未知费用披露 |
| 发布门禁回归 | B1 的负例进入常规回归；任何新字段不得绕过 DB 事实 |