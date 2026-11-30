# EXP1 — 首次真实知识生产探针（研究规格包）

> 状态：**规格草案**（待 lead 与业务方确认后执行）。本包只含研究规格与问题，不含任何研究结论、证据或事实性主张。

## 1. 目的

EXP1 要在**不依赖完整插件与数据库**的前提下，用「文件交接」把 Researcher / Compiler / Verifier 三个角色真实跑一遍，回答一个方法论问题：

> 这套 Claim–Scope–Evidence–Unit–Slot 的规格，能否以可接受的成本，在一个陌生行业里生产出**可定位、可独立验证、可追溯**的知识资产，并诚实地报告它没解决什么？

选择半导体封装测试（OSAT）服务企业作为陌生行业，研究链限定为：**生产运营价值链 → 生产计划职能 → 活动 → 组织实现模式 → 岗位职责与能力要求**。只设 2 个 Research Unit、9 个必答 slot，用远小于全局上限的预算换取可归因的成本数据。

## 2. 边界（明确不做）

| 不做 | 原因 |
|---|---|
| 不发布任何 release、不写正式知识 | EXP1 只有 staging，`produced_release_id = null`；候选最高到 `verified`(K2) |
| 不建库、不写 migration、不接插件 | 本轮验证方法而非实现 |
| 不联网外传客户资料或未授权材料 | 只用公开可获取来源；内部资料仅经授权且不出内网 |
| 不修改 `spec/` 既有文件 | 规格是输入，不是输出 |
| 不把候选当结论、不把单案例当行业规律 | 见 `protocol.md §9` 禁止事项 |
| 不做行业面扫描、不做竞品对比 | 只研究 1 条职能链 |

## 3. 交付物

| 文件 | 作用 |
|---|---|
| `research-spec.json` | 真实实例：task 元数据、scope、4 个研究问题、2 个 Unit、9 个 required slot、预算与停止策略 |
| `budget.json` | 全局候选上限 vs 首次实验实际配置、三层闸门、停止参数、记账口径、成本字段 |
| `protocol.md` | 角色与文件交接、S01–S06 流程、来源策略、反证要求、人工检查点、失败降级、禁止事项 |
| `evaluation-questions.md` | 30 题 P4 评测草案（事实/关系/适用性/迁移/预置错误），只给形态与锚点 |
| `README.md` | 本文件：目的、边界、执行方式、成功判定 |

## 4. 如何用文件交接执行

1. **冻结输入**：把 `research-spec.json` 与 `budget.json` 复制到 `run-001/s01/`，计算 `spec_hash`；人工完成 **H1**（确认 archetype 候选、排除项、unknown 维度）。
2. **S02 记 N/A**：`base_release_id=release:empty`，写 `run-001/s02/reuse-N-A.md`，声明 `reuse_rate=null`、`reuse_sufficient` 不可达。
3. **S03 计划**：产出 `run-001/s03/plan.json`（关键词矩阵、来源策略、slot 验收规则、预算分配），脚本重算 Σ ≤ 全局与最小可行值；人工完成 **H2**。
4. **S04 研究**：为 `unit:01` 起**新会话**，只喂 spec 片段 + plan 片段 + slot + 策略；输出写入 `run-001/s04-unit01/`；再对 `unit:02` 重复。两 Unit 不共享对话上下文。
5. **S05 编译**：新会话，只读 `s04` 全部 artifact 与本体快照，产出 `s05/patch.json`；人工完成 **H3**。
6. **S06 验证**：新会话，只读 `s05` + `s04` 原始快照（自行重开原文），产出 `s06/`；人工完成 **H4**。
7. **S08 评估**：产出 `gap-report.json`、`coverage-report.json`、`metrics.json`、`cost-log.jsonl`；人工完成 **H5**，确认「未发布」。

每一次角色调用都在 `cost-log.jsonl` 记一行，在 `handoff-ledger.jsonl` 记一次交接（谁、读了哪个 hash、写了什么）。角色之间只通过文件说话。

## 5. 如何判定 EXP1 成功（一页）

三条同时成立才算成功；缺任一条则本次「不成功」，但仍是有效实验（负数结果同样要记录）。

### S-1 可验证的真实知识资产
- ≥ **6 条** candidate claim 达到 `verified`（K1 → K2，经独立 Verifier 会话核验通过），且每条满足：有 `source snapshot + locator` 可定位证据、scope 非 unknown、`derivation` 与方法匹配。
- 9 个 required slot 中 ≥ **4 个** `covered`（`partial` 不计入），且这些 slot 的证据来自 **≥2 个独立来源家族**（lineage 去重后）。
- 0 条 claim 使用 `status!=active` 的类型或谓词；0 条 claim 把单企业事实写成行业规律。

> N=6 的来历：9 个 required slot，按「每 slot 至少 1 条 verified claim、允许 1/3 因证据不可得而带缺口结束」估算的保守下限。**阈值只允许上调**；确需下调必须记 spec 修订与理由，不得在执行后倒推。

### S-2 诚实的缺口清单
- 每个未覆盖 slot 都有 `reason_code` 与后续获取建议（访谈 / 授权资料 / 专家复核）。
- `not_applicable` 数为 0（EXP1 未授权任何 N/A）。
- 「检索未找到」与「证据证明不存在」在报告中分开表述。

### S-3 真实成本数据
- `cost-log.jsonl` 覆盖 100% 的外部与模型调用，`agent_invocations` 与 `llm_calls` 分列。
- 每个 unknown 都成对披露（哪个计数项、为什么、影响哪项可比性），`budget_mode` 明确声明。
- 给出「每条 verified claim 的调用成本」与「每个 covered slot 的成本」两个派生指标（含 unknown 时标注不可比）。

### 不达标时的诊断方向

| 现象 | 优先怀疑 | 下一步 |
|---|---|---|
| 0 条 verified claim | 来源不可达 / 解析失败 / 关键词矩阵太窄 | 先看 `cost-log.error_code` 分布与 `screening` 排除理由，再改检索式；不要先加预算 |
| 多数 slot 为 partial | 验收规则过严，或本体缺谓词（如 `OrganizationPattern` 关系、Metric 未启用） | 复核 `accept:*` 规则；把本体缺口写入 `ontology_gap`，不改规则凑覆盖 |
| 调用很多但知识很少 | slot 设计过宽（一 slot 装多个问题）或 Unit 边界不清 | 拆 slot 或缩 Unit；在下一 revision 重跑 S03 |
| 验证几乎全是 needs_revision | 编译口径与 spec 不一致（scope 放宽、类型混用） | 回看 H3；把反复出现的 issue 固化为验收规则 |
| 覆盖率好看但来源同一家族 | 转载/同源未去重，独立性失效 | 按 lineage 重算 `included_sources`，把覆盖率降回真实值 |
| 成本很低但主张很强 | 可能用常识补写 | 抽查引文与定位；任何无定位主张降为 `needs_evidence` |

## 6. 与 `spec/v1` 的关系与已知缺口

本包按 `spec/v1` 的字段与枚举编写，并在实现过程中发现以下规格缺口（**只记录，不改 spec**）：

1. `research_spec` 为 `additionalProperties:false` 且无 `units` 字段，而本任务要求 spec 内含 `units` → 本文件以「spec 字段 + `units`」组织，`units` 属 EXP1 局部扩展。
2. `research_unit` 为 `additionalProperties:false` 且无 `notes` 字段，无法按任务要求在 `notes` 记录 CQ 映射理由或 `cq_id=null` 的原因 → 本包改用 `question` / `evidence_requirements` / `protocol.md §10` 承载。
3. `research_unit.cq_id` 是单值，无法表达一个 Unit 覆盖多个 CQ（unit:02 实际覆盖 CQ09/CQ10/CQ11）→ 建议改为 `cq_ids[]` 或增加 `secondary_cq_ids`。
4. `budget_allocation` 的 `properties` 用 `max_*` 前缀，`required` 却用无前缀的 `search_calls` 等 7 个键，在 `additionalProperties:false` 下**不可满足**；且 `max_rounds` 与 `stop_policy.max_rounds` 语义重叠 → 本包采用 `required` 列出的 7 个无前缀键。
5. `research_spec` 不内嵌 Scope 对象，`unit.scope_id` 在 spec 内无法解析 → EXP1 只声明 scope 意图，`scope_match` 由人工裁决并记 `unknown`（unknown 不作 `compatible`）。
6. `target_scope.archetype_ids` 只有字符串数组，无法区分「已注册原型」与「候选待解析」→ 本包用 `assumptions` 显式声明候选。
7. `budget_limits` 无字符上限字段与货币单位字段（`budget.md §6` 要求 `max_chars`）→ 本包在 `budget.json` 侧补充 `max_chars`。
8. `metrics` 无 `agent_invocations` / `llm_calls` 字段（只有 `model_calls`）→ 本包在 `metrics.json` 侧扩展两列，并在报告中声明。

## 7. 版本

| 项 | 值 |
|---|---|
| 规格版本 | `spec_revision = 1`，`schema_version = 1.0.0` |
| 预算 | `budget:exp1_first_run`（2 Unit / 16 搜索 / 16 抓取 / 12 委派 / 120k tokens） |
| 发布 | 不发布；`base_release_id = release:empty` |
| 下一步 | 人工评审本规格包（执行前）→ 解除 P0 B1（凭证）→ 按 `protocol.md` 执行 run-001 |