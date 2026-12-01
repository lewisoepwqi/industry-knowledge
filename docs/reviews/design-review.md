# design-review.md — 完整规格库的独立对抗性设计审查（P1）

- 审查对象：`spec/industry-knowledge-complete-v0.2/`（16 份文件 + 归档入口）
- 审查基线：PD01–PD06、D01–D08 为**不可变更**；ED01–ED09 为实施建议，可被证据修正
- 审查方式：三条相互独立、互不共享上下文的审查流并行执行，各自逐行取证（文件:行号 + 原文片段），再由本文件做去重、冲突裁决与优先级排序
- 审查人立场：**不默认现有方案正确**。每条发现必须可定位、可复现、可转化为断言；无法转化为断言的意见不进入本清单
- 日期：2026-11-30 ｜ 本地宿主基线：`@deepseek-ai/dsh@0.2.2-rc.5`（见 `compatibility.md`）

原始证据（完整 114 条发现，逐条含证据/影响/修订建议）：

| 审查流 | 文件 | 发现数 | Blocker | Major | Minor | Obs |
|---|---|---|---|---|---|---|
| A 领域语义与知识表示 | [`review/A-domain-ir.md`](review/A-domain-ir.md) | 41 | 10 | 22 | 6 | 3 |
| B 工作流、事务与发布 | [`review/B-workflow-publication.md`](review/B-workflow-publication.md) | 49 | 8 | 24 | 11 | 6 |
| C 研究方法、提示词与验收 | [`review/C-research-acceptance.md`](review/C-research-acceptance.md) | 24 | 4 | 14 | 4 | 2 |
| **合计** | | **114** | **22** | **60** | **21** | **11** |

---

## 1. 结论（给决策者的 10 行）

1. **P1 不能按现状冻结**：存在 22 个 blocker，其中 6 个会直接导致「发布错误知识」或「验收无法判定」，不是文档措辞问题。
2. **产品方向与 D01–D08 全部成立**：三条审查流独立得出同一结论——没有任何发现要求推翻已确认决策，问题集中在「从概念到可机检契约」的落差。
3. **最脆弱的三处**，按风险排序：
   - **依赖与版本链**（`dependency_hash` / `patch_hash` / `approved_subset_hash` / `content_hash` 四个 hash 无定义）——它是 G6 提交门禁、审核复用、幂等键三处正确性的共同支点，当前完全靠实现自选；
   - **人工审核门禁实际退化为「送审即通过」**（`AWAITING_REVIEW` 只有一条出边、`HumanReview` 无 `claim_id`/无按 op 授权、单进程插件无「人类」判别）；
   - **覆盖度与验收可被结构性游戏化**（`not_applicable` 无授权主体即可缩小分母；`≥95%` 在 20 条样本下 Wilson 下界只有 0.839）。
4. **本体名义完备、可机检不完备**：22 条候选谓词中只有 12 条能在 12 类最小本体内使用；20 条 CQ 中真正免改的只有 4 条。D08「按 CQ 演进」的触发条件已经成立，但**扩展治理机制不存在**。
5. **示例不可执行**：`examples/01` 的 C01–C04 所需谓词（企业→组织单元、组织单元→活动）在 registry 中根本不存在；C06/C07/C08 的类型标签（综合/泛化）不属于六类 claim_type。首个 fixture 在当前条件下**无法通过 G1**。
6. **宿主假设过强三处**（已实测）：不存在 `allowedTools` 参数（须 per-role preset）；`outputSchema` 不保证返回结构化结果；委派子 Agent 后 Core 看不到内部模型调用，`max_model_calls` 形同虚设。
7. **验收侧最薄弱**：39 项强制回归中 **26 项无任何 fixture/断言、7 项部分、仅 6 项可执行（15%）**；PRISMA、谱系、预算、幂等四个主题各只有 1 项覆盖且均不可执行。
8. **过度设计确实存在，但不在产品层**：真正的过度设计是 P2 阶段就实现完整 staging 状态机、多审核人、自动重基线、导出与视图渲染；本体层则是把 33 类与 5 种导出一次性铺开。
9. **需要用户拍板 12 项**（第 5 节 Q1–Q12），其余 102 条可在实施层直接修，不需要改动任何已确认决策。
10. **本审查不改变任何 PD/D**：所有修订落在 `spec/v1/`（可执行契约）、`adr/`（偏离与理由）、`plan.md`（顺序与门禁）、`acceptance-matrix.md`（需求→测试→证据）。

---

## 2. 22 个 blocker 的汇总与处置

> 「处置」列指向本仓库中承接它的具体产物；「决策」列指向第 5 节的问题编号（空＝不需用户决策）。

| ID | 主题（一句话） | 处置 | 决策 |
|---|---|---|---|
| DR-A01 | Scope 匹配枚举三套并存（compatible / applicable / scope_match） | 统一为 `common.schema.json#/$defs/scope_match` 单枚举；`applicable` 作为 `compatible` 别名并在 `spec/v1/README.md` 声明 | — |
| DR-A02 | unknown≠any 无判定算法；`as_of` 未区分 valid/system time | `spec/v1/contracts/scope-match.md` 给出逐维判定函数与 7 个用例；`scope.schema.json` 拆分时间字段 | — |
| DR-A03 | statistical/normative 缺类型专属必备字段 | `claim.schema.json` 增 `statistical_basis` / `normative_basis` 并条件必填 | — |
| DR-A04 | proposition 无法表达数值/区间/日期 | `common.schema.json#/$defs/term` 提供 entity_ref/literal/range/set 四种 | — |
| DR-A05 | Claim 生命周期状态表缺失（03 声明以 05 为准，05 无此表） | `spec/v1/state-machines.md` §3 三张表（claim / entity / release） | Q4 |
| DR-A12 | registry 不可机检（多值 domain 无表达、Entity 通配、inverse 未注册、承诺字段缺列） | `ontology/predicates.json` 重写：显式 domain/range 数组、inverse 双向闭合、基数/传递性/循环策略/allowed_claim_types | — |
| DR-A13 | 「组织单元执行活动」无谓词，fixture C02–C04 不可表达 | 新增 `executes` / `executed_by`（status=active） | — |
| DR-A23 | 企业事实→原型→行业 的防放大无机器校验 | `claim.schema.json` 增 `generalization_warrant`；G4 规则 `scope_expansion` 写入 `contracts/gates.md` | — |
| DR-A24 | 依赖 hash 覆盖字段未定义、binding 无 id/revision | `contracts/hashes.md` 给出包含/排除字段清单与 canonical JSON；`evidence_binding` 增 `binding_id`/`revision` | — |
| DR-A32 | 「受约束结构化文本」无 schema | `claim.expression` oneOf：`triple` 与 `template`，互斥 | — |
| DR-B01 | 状态机 3 状态无节点、30 个状态对未定义 | `spec/v1/state-machines.md` §1 表驱动 14 状态迁移表（含 CANCELED/FAILED 入边守卫） | — |
| DR-B02 | `AWAITING_REVIEW` 单出边 → 送审即通过 | 增 `AR→CO/RS/VE/AS/AR` 五条出边及守卫；`HumanReview` 按 op 授权 | — |
| DR-B03 | 四个 hash 无规范化算法 | `contracts/hashes.md`：分域前缀 + canonical JSON + 每个 hash 的投影清单 | — |
| DR-B04 | 部分发布依赖闭包无算子；release 不含闭包成员 | `contracts/closure.md` 形式定义 + `release.schema.json#/$defs/closure_refs` | — |
| DR-B05 | Claim/Entity 生命周期表缺失（与 DR-A05 同根） | 同 DR-A05 | Q4 |
| DR-B06 | 「新实体仅被拒主张使用→不写正式知识」与「claim 必须引用 entity_id」互斥 | `entities.status ∈ {provisional, published, deprecated}`；release 记录 `provisional_entity_ids` | — |
| DR-B07 | 发布事务无隔离级别/锁/CAS，存在孤儿 release | `migrations/001_init.sql`：WAL + `BEGIN IMMEDIATE` 约定 + `current_release` CAS；`contracts/publish-transaction.md` | — |
| DR-B08 | 委派子 Agent 后无法按调用计量（04:34 的 MUST 不可满足） | 三选一 → `adr/0006-budget-metering.md`；`research.schema.json.metrics.budget_mode` 强制披露 | **Q6** |
| DR-C01 | 全局预算与 Unit 默认预算数值互斥（48 > 40；verifier 轮次不足） | `contracts/budget.md` 分配向量 + Σ≤全局校验；预算表重算 | **Q5** |
| DR-C02 | 停止策略不可实现、stop_reason 枚举 8 项却按 7 项描述 | `contracts/stop-policy.md`：实质新增证据、关键策略已尝试的可判定定义；stop_reason 三分类 | **Q7** |
| DR-C03 | 覆盖分母可被 `not_applicable` 操纵 | `contracts/coverage.md`：N/A 授权主体、reason 枚举、上限、denominator_hash | **Q8** |
| DR-C04 | 验收阈值在给定样本量下统计不可达；「0 严重错误」不可判定 | `acceptance-matrix.md` §4：预注册样本量、Wilson 区间、高风险全量普查替代绝对 0 | **Q9** |

---

## 3. 跨报告去重与冲突裁决

三条审查流独立运行，因此存在同一缺陷被两方甚至三方命中的情况。合并如下（保留全部原始 ID 以便追溯）：

| 合并后的缺陷 | 命中的审查 ID | 裁决 |
|---|---|---|
| Scope 匹配枚举分裂 | A01, C18,（B-N03 的 release_selector 诉求相关） | 采纳 A 的单一枚举方案；`as_of` 按 A02 拆双时间，同时满足 C18 与 B-N03 |
| Claim/Entity 生命周期表缺失 | A05, B05 | 合并为一份三表（claim/entity/release），落 `state-machines.md` §3 |
| 依赖 hash 与审核复用 | A24, A25, B03, B-M05 | 合并为 `contracts/hashes.md` 一份规范；`reuse_allowed()` 判定写成伪代码 |
| 示例 vs 07 fixture 不一致 | A28, A29, C21 | 以 `examples/01` 的 C01–C10 为唯一权威语义，07 §3 的 7 条作为其子集并在 `fixtures/` 中显式映射 |
| 测试不可执行 | A34, C05, C23 | A34 管 CQ 维度，C05 管 RP/IR/WF/DSH 维度，合并进 `acceptance-matrix.md`，新增测试 ID 不重复计数 |
| 角色权限表三处不一致 | B-M14, C12,（我方案见 compatibility K1） | 统一为「角色 × 工具 × 可见性」单表，`allowed_tools` 由 preset 派生 |
| 过度设计 | A35, B-O01 | 合并为第 6 节的降级清单 |
| 人工审核通道与提权 | B-M15, C12（审核权优先级） | 合并为 Q11，一次决策解决通道与优先级 |

**未发现真实冲突**：三条审查流之间没有互斥结论。唯一需要裁决的是「MVP 是 12 类还是 15 类」——A 主张 15 类（否则实测 10 条谓词不可用），B/C 未表态；本报告采纳 A，并把它列为 Q1 待确认（因为它改变首期交付范围，属产品范围问题）。

---

## 4. 主题综合：六个真正的结构性缺口

把 114 条按根因归并，只剩六个主题。每个主题给出「机制—最坏后果—本仓库的处置」。细节证据见三份原始报告。

### T1 依赖与版本链：整条正确性链条缺支点

- **机制**：`content_hash`、`patch_hash`、`dependency_hash`、`approved_subset_hash` 四个值决定了（i）patch 是否被篡改、（ii）旧审核能否复用、（iii）重复提交是否幂等、（iv）release 能否重建。规格对四者只有一句「使用确定性 JSON 序列化或原始文件字节，明确算法」。
- **最坏后果**：同一逻辑子集算出不同 hash → 同一批操作被提交两次（重复发布）；不同内容算出相同 hash → 旧审核被错误复用（用 A 的批准发布 B）。两者都是「污染正式知识」级别。
- **处置**：`contracts/hashes.md` 冻结 canonical JSON（键升序、UTF-8、整数不受浮点影响、`null`≠缺失、数组保序）、分域前缀 `sha256("dsh-ik:v1:" + domain + "\0" + bytes)`、四个 hash 各自的**包含/排除字段清单**；`approved_subset_hash = H(sorted[(op_id, payload_hash)] + base_release_id + policy_hash)`。
- 关联：DR-A24、DR-B03、DR-M05、DR-O05、AT-02/03。

### T2 状态机与门禁：状态沦为标签，门禁沦为名词

- **机制**：14 个 Run 状态中 `PAUSED`/`CANCELED`/`FAILED` 在图中没有节点；30 个状态对无定义；`AWAITING_REVIEW` 单出边；G0–G6 没有绑定到任何阶段/状态；「安全检查点」从未定义。
- **最坏后果**：取消与失败无处落库（WF03/WF12 无锚点）；人工驳回无法离开审核态（等于自动批准）；门禁可以被实现者放在任意位置而验收无法察觉。
- **处置**：`state-machines.md` 表驱动（from/to/guard/副作用/事件/是否 checkpoint），mermaid 由表生成并在 CI 校验一致性；`contracts/gates.md` 给出 Gate × 阶段 × 失败归宿 × 是否可重试的完整矩阵。
- 关联：DR-B01/B02、DR-M02、DR-M03、DR-C02。

### T3 审核与权限：三重可造假面

- **机制**：（i）`knowledge_review` 是「人工授权入口」，但单进程插件没有「人类」判别，最省事实现即读取模型传入的 role 参数；（ii）`HumanReview` 无 `claim_id`、无按 op 授权、无 policy 版本；（iii）Verifier 被要求提交反证，而 `candidate_submit` 只授予 Researcher。
- **最坏后果**：任何 Agent 可自称人工批准自己的 patch（直接击穿 ED07 与 07 的 WF10）。
- **处置**：三层绑定写进 `contracts/authority.md`——角色＝preset 作用域（工具只在 preset 内注册）；人工决定只经宿主真人通道（`ctx.userQuestions.ask` 或 `ctx.approval`，审计成对、fail-closed）；核心侧 capability token（role/run_id/patch_hash/expires_at）在服务层复核。`HumanReview` 按 op 授权并绑定 `policy_hash`。`effective_review = policy_required OR verifier_flag`（只升级、不降级）。
- 关联：DR-B02、DR-M08、DR-M15、DR-M16、DR-C12、DSH02/DSH03。

### T4 范围与泛化：D03 的原则正确，但没有执行机构

- **机制**：unknown≠any 只有一句原则；「企业事实→原型→行业」只有散文；`generalization_warrant` 不存在；`not_applicable` 无授权主体。
- **最坏后果**：C08「行业通常应设独立部门」能否被拒取决于审核者心情；覆盖率可通过把 required slot 标 N/A 做到 100%。
- **处置**：`contracts/scope-match.md`（逐维判定函数）+ `claim.generalization_warrant`（G4 拒绝缺 warrant 的扩范围）+ `contracts/coverage.md`（N/A 需 spec 所有者提议 + 理由枚举 + 上限 10% + 分母 hash）。
- 关联：DR-A02/A23、DR-C03、DR-C11。

### T5 预算与评测：数字自相矛盾，统计不可达

- **机制**：4 Unit 满额需 48 次搜索/获取 > 全局 40；`max_verifier_rounds=2` 连 4 个 Unit 各验一次都不够；`≥95%` 在 20 条抽查下 Wilson 下界 0.839；委派后 Core 看不到子 Agent 的模型调用。
- **最坏后果**：任何真实任务都必然触发预算冲突（只能靠实现自选规则「恰好」通过）；P5 的对照实验在数学上无法宣布通过。
- **处置**：`contracts/budget.md`（分配向量 + Σ≤全局 + 每 Unit 最小可行值校验）、`contracts/stop-policy.md`、`acceptance-matrix.md` §4（预注册样本量：一致率零缺陷 n≥73、错误识别零漏检 n≥35、误拒 n≥30；绝对 0 改为高风险全量普查 + 3/n 上界 + 任一例阻断）、`adr/0006-budget-metering.md`。
- 关联：DR-C01/C02/C04/C14/C15、DR-B08、AT-01/AT-25。

### T6 本体与 CQ 闭合：名义 33 类，实际 12 条谓词可用

- **机制**：22 条谓词中 10 条的 domain/range 落在 12 类之外；缺 `executes`、`has_organization_unit`、`part_of`、`scopes_archetype`、`precedes_stage` 等 fixture 必需项；CQ01/06/07/11/16 无谓词可答；本体治理只有一句话。
- **最坏后果**：首个 fixture 在 G1 被拒 → P2 无法开始；「按 CQ 演进」没有提案/批准/版本化的流程 → 要么永远不改，要么被 Agent 顺手改掉。
- **处置**：`ontology/predicates.json` 重写并补 6 条；`ontology/cq-registry.json` 建立 CQ→谓词→测试映射；`contracts/ontology-governance.md` 定义 `OntologyChangeProposal` 与人工批准路径；MVP 类型集见 Q1。
- 关联：DR-A12/A13/A14/A16/A17/A21/A30/A34。

---

## 5. 需用户决策的 12 项（Q1–Q12）

> 每项给出：问题、选项、**建议默认**、影响面、以及「不改变哪条已确认决策」。未获答复前，`spec/v1/` 按「建议默认」冻结为 `proposed` 状态，并在文件头 `pending_decisions` 标注。

| ID | 问题 | 选项 | 建议默认 | 影响 | 基线 |
|---|---|---|---|---|---|
| **Q1** | 首期本体范围：12 类 vs 15/16 类；哪些类型移出 P0 | (a) 12 类严格；(b) 12 + ValueChain/Position/Requirement = 15 类；(c) 15 类 + OrganizationPattern = **16 类**（Q2 采纳时） | **(b)/(c)**：基线 15 类；Q2 若采纳组织模式则 16 类。统一移出 TalentProfile/BusinessObject/DecisionRight 与 knowledge-index/research-backlog 两种导出；pack 视图先做 6 个 | 决定 migration 表、fixture、coverage 分母 | 不改 D08（按 CQ 演进）；PD05 五类资产不变 |
| **Q2** | OrganizationPattern 与 ManagementPattern 的判别规则；组织模式是否入 P0 | (a) 只保留 ManagementPattern；(b) 两者并存并给判别规则 | **(b)** 并存；OrganizationPattern 只描述「职能由谁承担/如何分层」且必须挂 Function；ManagementPattern 描述情境-问题-权衡-解法 | CQ07/CQ08/CQ13 的答案集 | 不改 D02/D08 |
| **Q3** | 指导性谓词族（`recommends_*`）是否入 P0；假设/项目建议能否进入 release | (a) 入 P0 但仅 advisory 通道；(b) 移出 P0 | **(a)** 入 P0，claim 增 `release_kind=advisory`，advisory 不进默认咨询检索 | 「岗位说明书/组织建议」能否产出 | 不改 ED07（高风险人工） |
| **Q4** | claim 生命周期与成熟度矩阵（Published 是否要求 K≥1） | (a) Published 需 K≥1 且低风险自动发布后置 K1；(b) 允许 K0 发布 | **(a)** | 默认检索会不会返回未追溯知识 | 不改 D01 |
| **Q5** | 预算分配规则与 verifier 轮次 | (a) 显式分配向量 + 提高 verifier 轮次到 8；(b) 维持原数字并允许实现自选 | **(a)** 全局（搜索 60/获取 60/模型 60/verifier 12），每 plan 显式写分配向量、Σ≤全局 | 所有 L1 预算断言 | 不改 ED02 |
| **Q6** | 委派模式下的用量计量口径 | (a) 调用次数+字符数硬上限，usage 记 unknown；(b) 放弃独立 loop 改单次结构化调用；(c) 宿主拦截点（当前不可用） | **(a)**，并在 metrics 中强制 `budget_mode` | 04:34 的 MUST 如何落地；L4 成本可比性 | 不改 ED03 |
| **Q7** | 停止判据与 stop_reason 分类 | (a) 采用「slot 状态变化=0 连续 2 轮」+ 三分类映射；(b) 保留散文由模型判断 | **(a)** | RP08/WF11 可判定性 | 不改 ED02 |
| **Q8** | not_applicable 授权与上限 | (a) 仅 spec 所有者提议 + 理由枚举 + ≤10% 且 ≤1/spec + 记 spec 修订；(b) 允许执行期任意标 N/A | **(a)** | 覆盖率能否被游戏化 | 不改 D03 |
| **Q9** | 评测样本量与「0 严重错误」的替代判据 | (a) 预注册 n=73/35/30 + 高风险全量普查 + 3/n 上界；(b) 保留 20/10/10/10/15/3 最小集与绝对阈值 | **(a)** | L4 能否宣布通过 | 不改 ED08 |
| **Q10** | 来源独立性算法与是否双人筛选 | (a) independence_group + 相似度阈值 + 高风险子集双人筛选（报 κ）；(b) 仅靠 source_family_id | **(a)** 简化为：同 canonical URL/同声明原始来源/正文 Jaccard≥0.9 三条件判定同组；高风险子集双人筛选 | RP07 与 G2 的断言 | 不改 D05 |
| **Q11** | 人工审核通道、Verifier 反证权限、审核权优先级 | (a) 真人通道=`ctx.userQuestions.ask`，Verifier 得 `counterevidence_submit`，effective_review 只升级不降级；(b) 用 CLI 子命令；(c) 用 approval seam | **(a)**，CLI 作为离线备份通道 | 提权面是否封闭 | 不改 ED07 |
| **Q12** | 部分发布后剩余子集由谁提交；staging 归属 | (a) 禁止跨 run 晋升，剩余子集必须重新编译成新 patch；(b) 引入「续批 Run」 | **(a)** P2–P4 阶段保守；staging 按 run 归属、随 run 归档、不自动晋升 | 双提交风险；staging 表归属 | 不改 ED06 |

**决策如何落地**：用户确认后，逐项写入 `adr/`（每项一份，含被否决选项）并更新 `spec/v1/*` 头部 `freeze_status: proposed → frozen`。未确认项一律保持 `proposed`，不进入 P2 的实现范围。

---

## 6. 过度设计与范围裁决（不需要用户决策，建议直接收缩）

| 项 | 现状 | 裁决 | 理由 |
|---|---|---|---|
| 33 类本体 + 5 种 JSON 导出 + 10 个 pack 视图同时进 P0 | 01 §6、03 §7 | **降级**：15 类（Q2 采纳组织模式时 16 类）/ 3 个导出（manifest、evidence-index、coverage）/ 6 个视图 | 与「先验证生产-验证-增量-复用闭环」直接冲突（A35） |
| staging/quarantine 完整状态机 | 05 §6 | **降级**：三态 `staged/promoted/discarded`，不做隔离状态机 | P2 无消费者（B-O01） |
| 多审核人、审批角色矩阵 | 05 §4 | **降级**：单用户 + 单角色枚举，字段保留 | POC 无第二个真人 |
| 自动重基线 | 05 §6 | **降级**：手动 rebase，超限转人工 | 自动化成本 > POC 收益 |
| 导出格式丰富度 / 视图渲染 | 05 §10 | **保留 manifest 与 JSONL，不做渲染** | 无消费者 |
| FTS5 中文分词调优 | 08 §3 | **降级**：P2 只做 trigram 可行性实测，不做调优 | 复用验证不依赖分词质量 |
| 图数据库 / 向量库 | 01 §8 | 维持「不做」 | 已在规格中排除 |
| 独立 Web UI | 01 §6 | 维持「不做」 | 已在规格中排除 |

同时**拒绝**两条审查建议：
- **拒绝**把 `07` 扩成 46 项测试后再开发（C 建议 RP11–RP16、DSH06）：先冻结 39 项的**可断言化改写**，新增 7 项作为 P2 增量清单，避免测试规格先于实现膨胀。
- **拒绝**在 P1 就实现 `ReviewReuseDecision`、`Conflict` 一等对象、`gate_results` 的完整查询 API（B-O06/A36/O03）：字段与表先落，API 后置。

---

## 7. 遗漏的约束（本审查新增，直接进入 `spec/v1/`）

这些在原规格中没有位置，但缺失会在 P2 直接崩：

| 约束 | 落点 |
|---|---|
| canonical JSON 与四个 hash 的算法 | `contracts/hashes.md` |
| 发布事务的隔离级别、锁、指针 CAS、幂等表内容比对 | `contracts/publish-transaction.md` + migration |
| 依赖闭包算子（节点/边/不动点/拒传播/环拒绝） | `contracts/closure.md` |
| provisional 实体与「被拒主张引用的实体」 | `entity-types.json` + `release.closure_refs` |
| append-only 事件的强制（触发器而非约定） | `migrations/001_init.sql` |
| `schema_version` 兼容策略（N/N-1、只增字段、release 固化） | `contracts/versioning.md` |
| artifact 保留/GC/法务删除/路径穿越防护 | `contracts/artifacts.md` |
| migration 编号/事务/备份/禁降级/FTS 重建 | `migrations/README.md` |
| 每个错误码的可重试性与是否计预算 | `contracts/errors.json` |
| prompt/model 版本进入 envelope 与 release | `contracts/artifacts.md` |
| 本体变更提案与人工批准 | `contracts/ontology-governance.md` |
| CQ→谓词→测试的映射 | `ontology/cq-registry.json` |

---

## 8. 三条审查流一致确认「不要改」的部分

为避免修订时误伤，以下性质经独立复核成立，应在 P1 冻结中**保留**：

1. **D01 的投影语义**：`KnowledgePatch` 的 8 种操作全部落在实体/主张/范围/证据/推理/冲突/弃用/词表映射上，没有任何「直写关系边」的后门。
2. **D03 的原则**（unknown≠any）与 **D04 的多对多**（证据无固定方向）在三份文档中方向一致，缺的只是算法。
3. **D05 的 `source_family_id` + 转载折叠**是全规格最扎实的可执行约束。
4. **05 §5 G0–G6 的检查维度本身完整**（安全/结构/溯源/语义/推理/策略/一致性），缺的是与阶段、状态、事件的绑定。
5. **「预留—结算」预算模型与幂等键三元组思路正确**，缺的是细则与事务放置。
6. **「内部 publisher 不暴露无条件 commit 工具」**是权限面的一条硬保障，应保留。
7. **审查独立性要求**（Verifier 不读 Compiler 隐式推理、独立会话、不存思维链）三处表述自洽。
8. **07 §1 的 L0–L4 分层诚实**（L0–L2 通过 ≠ 知识可信），不得为了好看而合并。
9. **09 的阶段编排与 ED09 一致**，P0→P1 的交付清单恰好覆盖本次审查所需的证据面。

---

## 9. 本审查对已确认基线的影响声明

- **未改变** PD01–PD06、D01–D08 中的任何一项。
- **修改** ED01–ED09 中三项的实施解释（不改变其目标）：
  - ED05「SQLite 单一事实源」→ 实现为**插件自持 `node:sqlite`**，不用宿主 `ctx.storageDomain`（ADR-0004）；
  - ED03「Publisher 为代码」→ 追加「人工审核只经宿主真人通道，Agent 无 commit 能力」（ADR-0007）；
  - ED02「有限循环、全局预算」→ 追加「分配向量 + 三分类停止判据」（ADR-0005）。
- **新增** 12 项待决问题（Q1–Q12），任何一项被否决都会改变 `spec/v1/` 的对应文件，但不改变产品方向。

---

## 10. 下一步（与 `plan.md` 对齐）

1. 用户审阅本文件与 Q1–Q12；
2. 确认后，`spec/v1/` 从 `proposed` 升为 `frozen`，`acceptance-matrix.md` 成为 P2 的验收依据；
3. P1 退出条件（改写后）：`spec/v1/` 全部 schema 通过 L0、`state-machines.md` 与代码枚举一致、migration 可重复执行、fixture 端到端在 FakeAgent 下产出预期 release/阻断集合；
4. **P2 之前不写插件业务代码**，只允许写 L0 测试与 fake 组件。