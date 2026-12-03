# ADR-0009：Q1–Q12 裁决记录与落地

- 状态：**accepted**（用户 2026-11-30 裁决）
- 影响：`spec/v1/` v1.1；`plan.md`；`acceptance-matrix.md`；`scope-matrix.md`
- 原则：裁决只关闭「本期正确性/安全性/核心验证」相关的阻塞；其余明确延期并登记启用条件

| Q | 裁决（要点） | 落地 | 延期/保留 |
|---|---|---|---|
| **Q1** | 批准 **16 类**首期本体；统一 Entity/Claim/Predicate 机制，不开发 16 套专用模块；未启用类型对应 CQ 延期或标部分支持 | `entity-types.json`（16 类 mvp=1）；`cq-registry.json`（CQ11/13 deferred、CQ12 partial） | Skill/KnowledgeArea/Qualification/Metric/TalentProfile 等保持未启用；**2026-12-03 由 ADR-0013 追加启用 Metric/Risk/Control/PracticeCase/ManagementPattern/ManagementProblem** |
| **Q2** | 批准 OrganizationPattern 与 ManagementPattern 的语义区分；首期启用 OrganizationPattern，ManagementPattern 延后 | `entity-types.json`；`predicates.json`（`realized_via`/`implemented_by` 启用）；CQ07/CQ08 ready | ManagementPattern/PracticeCase 完整实现延期（CQ13 deferred）；**2026-12-03 由 ADR-0013 启用并由 CQ13 转为 ready** |
| **Q3** | 批准指导性谓词；**首期只允许生成 advisory 草稿**，与正式知识、staging 三者区分；不进默认事实检索；完整 advisory 发布延后 | `claim.release_kind`；`release_advisory_claims`；`release-model.md §6`；schema allOf 禁 advisory→published | advisory 发布通道（指针/审核流程）延后 |
| **Q4** | 批准 **Published ≥ K1**；成熟度、生命周期、发布通道、可应用范围**分别判断** | `state-machines.md §3.1`；`claim.schema.json` allOf | — |
| **Q5** | 批准显式分配向量 + 原子预留结算；`60/60/60/400k/12` 仅为**候选上限**，不作每次任务默认；首次实验 1–2 Unit 校准 | `budget.md §1/§2`；EXP1 预算 16/16/12/120k/6 | 默认值校准结果待 P2a/EXP1 之后写回 |
| **Q6** | 委派模式 + unknown 披露；`agent_invocations` 与 `llm_calls` 分开；字符限制**不得**表述为 token 硬上限；须验证内部循环控制与外部限额 | `budget.md §3.1/§6`；`metrics.agent_invocations/llm_calls/llm_usage_known` | 精确 token 计量（需宿主 seam）延后 |
| **Q7** | 确定性停止判据；除 slot 状态外还须考虑新增反证、独立证据、证据质量改善 | `budget.md §7` `progressed()` | — |
| **Q8** | N/A 理由+上限+分母哈希+版本化；Orchestrator 只提议；人工或**预授权确定性规则**批准；执行期 Agent 不得改分母 | `coverage.md §3`；`slot_adjustment_proposals` | 预授权规则清单默认空（全部需人工） |
| **Q9** | 分阶段评测：P2/P3 确定性、P4 探索性、P5 预注册正式统计；统一 Wilson；误拒绝零错误 **n≥35** | `acceptance-matrix.md §6` | P4 只报描述性统计 |
| **Q10** | 批准 independence_group 与谱系；相似度阈值**只辅助**识别依赖，不能证明独立；保留 unknown；高风险双人筛选仅在真实独立审核人可用时开展 | `evidence.schema.json`（`independence_status`/`independence_basis`/`independent_support`） | 双人筛选延后到 P4 |
| **Q11** | **有条件**批准真人通道与 Verifier 反证权限；必须验证真人身份与 Agent 权限边界；禁止以模型自报、Agent 可调 CLI、签名 token 本身作为人类证明；未验证前高风险 fail-closed | `authority.md §1.1`；`human_reviews.identity_assurance`；`v_publishable_reviews` | 真通道验证属 P0.2-I / P3a；其后才允许高风险自动流转 |
| **Q12** | 批准**禁止跨 Run 自动晋升**；剩余子集必须重新编译、验证、提交新 Patch | `state-machines.md §3.4`；staging 归属 run | 续批 Run 概念不引入 |
| **B5** | 批准受控 Search/Fetch Provider；网络权限不依赖 DSH 文件系统沙箱；不得用其他网络工具或 shell 绕过；无法强制时不得宣称已隔离 | `authority.md §4` | 真实网络策略在 P3a 落地 |

## 未随本轮关闭、明确延期的项

| 项 | 理由 | 影响 | 启用条件 |
|---|---|---|---|
| 真通道身份验证（Q11 的「有条件」） | 需 UI answerer 或独立签署进程；headless 无 | 高风险知识停在 `awaiting_review` | P3a 前完成 P0.2-I |
| 精确 token/成本计量（Q6） | 宿主无稳定 LLM 拦截 seam | 成本结论标 `delegated_estimate`/不可比 | 宿主提供 seam 或改为单次结构化调用 |
| advisory 发布通道（Q3） | 需求尚未验证 | 只能产出 advisory 草稿 | P4 之后按需 |
| ManagementPattern 完整实现（Q2） | 与 OrganizationPattern 重叠，先验证后者 | CQ13 暂不能答 | CQ07/08 验证通过后 |
| 双人筛选与一致性（Q10） | 无第二独立审核人 | 高风险子集单审 | 有真实独立审核人时 |

## 落地补记（2026-11-30）

- **Q2**：本表「落地」列原写 `realized_via`/`implemented_by` 启用，但 predicates registry 1.1.0 实际未改（F-01 落地遗漏）。经用户确认选项 A，已由 **ADR-0010（OCP-001）** 补落地：两谓词转 active，registry 1.2.0；逆谓词维持 proposed（仅查询投影）。
