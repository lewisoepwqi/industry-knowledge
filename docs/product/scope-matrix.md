# scope-matrix.md — 本期实现 / 延期 / 不实现的能力矩阵

- 目的：把「本轮做什么、不做什么」变成可验收的清单，防止 P2a 范围膨胀，也防止把延期项当作已完成。
- 依据：Q1–Q12 裁决（`adr/0009`）、定向复核（`design-review-p1.1.md`）、P0.2 探针、EXP1 规格。
- 判据：「验收条件」列的每一条都必须能在 `acceptance-matrix.md` 找到对应测试 ID 或明确证据形式。

图例：`本期` = P1.1/P2a/EXP1/P3a 内必须完成；`延期` = 已完成设计、登记理由与启用条件；`不做` = POC 明确排除。

---

## 1. 本体与知识表示

| 能力 | 范围 | 验收条件 | 备注 |
|---|---|---|---|
| 16 类实体（Industry/EnterpriseArchetype/Enterprise/ValueChain/ValueStage/BusinessCapability/Process/Activity/Function/OrganizationUnit/OrganizationPattern/Role/Position/Responsibility/Competency/Requirement） | **本期** | `verify-spec#cq-integrity` + 每类至少 1 条 fixture claim 通过 G1 | Q1 |
| 64 谓词 registry（inverse 闭合、domain/range 显式） | **本期** | `verify-spec#pred-inverse-closure` / `#pred-no-wildcard-domain` | v1.1 |
| Claim 六类 + 类型专属必填（statistical/normative） | **本期** | `L0-SCH-06/15/16/17`、`verify-spec#claim-type-specific` | |
| Scope 一等对象 + unknown≠any + 双时间 | **本期** | `verify-spec#scope-match-S1..S7`、`L0-SCOPE-*` | |
| Evidence/Snapshot/Binding（含 binding revision、独立性状态） | **本期** | `verify-spec#fixture-hashes`、`L0-SCH-07/08` | Q10 |
| Inference 记录（前提版本、类型、假设、局限） | **本期** | `L0-SCH-25`、`inference.schema.json` | G-3 |
| 模板表达式（management_pattern@0.1） | **本期（仅注册与校验）** | `verify-spec#template-registry`、`L0-SCH-19/20` | G-1 |
| ManagementPattern / PracticeCase 完整实现 | **延期** | 启用条件：CQ07/CQ08 在真实研究中证明需要更抽象的模式表达 | Q2；CQ13 deferred |
| Skill / KnowledgeArea / Qualification / Metric / TalentProfile / BusinessObject / DecisionRight | **延期** | 启用条件：对应 CQ 进入 ready（当前 CQ11 deferred、CQ12 partial） | Q1 |
| 图数据库 / 向量库 | **不做** | — | PD/01 已排除 |

## 2. 研究协议与预算

| 能力 | 范围 | 验收条件 | 备注 |
|---|---|---|---|
| ResearchSpec/Unit/Slot + 预算分配向量 | **本期** | `EXP1` 规格通过 schema 校验；`verify-spec#exp1-budget-sum` | Q5 |
| 原子预留/结算 + 三层额度 + 超预留检测 | **本期** | `L0-BUD-*`、`PT-01..05` | Q5/Q6 |
| 确定性停止判据（含反证/独立证据/质量改善） | **本期** | `BG-04`、`BG-04b`、`BG-04c` | Q7 |
| 委派/真实调用双计量 + unknown 披露 | **本期（口径）+ 延期（精确值）** | `metrics` 字段 + `budget_mode` 披露；精确 `llm_calls` 待宿主 seam | Q6 |
| 存量复用（reuse_only） | **本期** | RP02、`receipts(kind=no_change)` | |
| 缺口驱动队列（自动排序/定时触发） | **延期** | 启用条件：需求驱动路径稳定后 | 04 §9 原定后期 |
| 实践驱动入口（项目材料导入/脱敏） | **延期** | 启用条件：有授权样本与脱敏流程 | C13 的 `data_governance` 字段已预留 |
| 中文 FTS5 调优 | **延期** | 启用条件：复用率实测不达标 | 08 §3 |

## 3. 工作流、发布与审核

| 能力 | 范围 | 验收条件 | 备注 |
|---|---|---|---|
| Run/Unit 状态机（28 迁移）+ 检查点 | **本期** | `L0-SM-*` | |
| G0–G6 门禁 + `gate_results` | **本期** | `L0-GATE-*`、`AT-07` | III.3 |
| 显式发布条件（gate_verdict=pass + 版本绑定） | **本期** | `L0-PUB-*` | |
| 发布事务（幂等前置、CAS、回滚） | **本期** | PT-01..05、`AT-10/11/20` | III.2 |
| 有效性闭包 + 反证历史保留 | **本期** | `L0-CLOS-01..07` | III.4 |
| release 增量 + 完整清单 + `rebuild_view` | **本期** | `RLM-01..07`、`AT-04`、WF13 | III.9 |
| 部分发布（合格子集 + 依赖闭包） | **本期** | WF08、WF09、`AT-13` | |
| 人工审核（真人通道 + 按 op 授权 + identity_assurance） | **本期（实现）+ 有条件（通道验证）** | `AT-18`、`v_publishable_reviews`；通道验证属 P3a | Q11 |
| 多审核人 / 审核角色矩阵 | **延期** | 启用条件：有第二名独立审核人 | Q10/Q11 |
| 自动重基线 | **延期** | 启用条件：单次重基线失败率 > 20% | 默认手动 |
| 复杂 staging 状态机 | **延期（保留三态）** | `staged/promoted/discarded` | |
| 跨 run 自动晋升 | **不做** | — | Q12 明确禁止 |
| advisory 发布通道 | **延期** | 启用条件：advisory 需求验证通过 | Q3；当前只产草稿 |

## 4. 运行时与集成

| 能力 | 范围 | 验收条件 | 备注 |
|---|---|---|---|
| 独立 profile 装载/卸载/激活 | **本期（已完成）** | `compatibility.md §3`、DSH01 | P0.1 |
| spawn + per-role preset | **已完成验证** | P0.2-A/B | |
| 角色工具边界（三层隔离） | **本期（P2a/P3a 实施）** | PR-01 关闭 + `AT-17`；**未关闭前不得声称隔离** | ADR-0003 Rev2 |
| 冷会话/上下文隔离 | **已完成验证** | P0.2-D/E | |
| 结构化输出 + 三段降级 | **已完成验证（降级链待 P2a）** | P0.2-E | |
| abort/timeout/dispose/迟到结果 | **部分验证** | P0.2-G；Core 侧 deadline 属 P2a | PR-03 |
| 精确用量计量 | **延期** | 启用条件：宿主提供 LLM 拦截 seam | Q6 |
| 受控网络（allow-list/大小/禁凭证转发） | **本期（P3a）** | B5 验收：绕过尝试被拒 + 报告声明 | B5 |
| Web GUI / 图形化工作流 | **不做** | — | 01 §8 |
| 宿主 workflow 作为权威执行器 | **不做** | — | ADR-0002 |

## 5. 评测

| 能力 | 范围 | 验收条件 |
|---|---|---|
| L0 确定性验收 | **本期** | `tools/verify-spec.mjs` 18/18 |
| L1 FakeAgent 端到端 | **本期（P2a 退出）** | `acceptance-matrix §4` 39 项 + 新增断言 |
| L2 真实 DSH 集成 | **本期（P3a）** | DSH01–05 + P0.2 补测 |
| L3 真实行业证据质量 | **延期（P4，探索性）** | 小样本描述性统计 + 失败案例 |
| L4 预注册统计验收 | **延期（P5）** | n≥73/n≥35/n≥30 + Wilson |
| 双人筛选一致性 κ | **延期** | 有独立审核人时 |

---

## 6. 本期「必须做」的清单（P2a/P3a 的边界）

1. 16 类 / 64 谓词的实际校验与 fixture 覆盖。
2. 状态机 + 门禁 + 发布事务 + 闭包 + release 重建。
3. 预算三层账本 + 双计量口径 + 停止判据。
4. coverage/N/A 授权 + 缺口报告。
5. 人工审核的**接口与记录结构**（通道验证另行）。
6. 角色工具边界的三层实现（PR-01 关闭）。
7. 受控 Search/Fetch Provider 的**端口与策略骨架**（真实网络在 P3a）。
8. L0 + L1 测试与故障注入。

## 7. 不许做（本轮红线）

- 为通过 fixture 放宽知识质量门禁。
- 用提示词代替权限/门禁。
- 未验证就宣称角色隔离、网络隔离、真人审核已生效。
- 把延期项当作已完成写进验收。
- 为延期能力预建抽象（多租户、图库、UI、通用平台）。