# acceptance-matrix.md — 需求 → 规格 → 测试 → 证据矩阵

- 用途：P1 的冻结产物之一；P2/P3/P4/P5 的验收依据。**任何一项没有「可执行断言」的 MUST，都必须在 §7 显式登记为不可测项**，不得沉默通过。
- 图例：
  - `L0` 契约与确定性组件（无模型、无网络）｜`L1` FakeAgent + synthetic fixture 端到端｜`L2` 真实 DSH 集成｜`L3` 真实行业证据评测｜`L4` 咨询业务对照
  - `✅断言化` 已在本文件给出可机械判定的 Then｜`🟡待实现` 断言已定义但实现未开始｜`⛔blocked` 依赖 Q 决策或业务方输入｜`❌不可测` 见 §7
- 规约来源：`spec/v1/`（proposed）。断言 ID 命名：`A-<域><序号>`；原有 39 项保留 RP/IR/WF/DSH 编号。

---

## 1. 已确认决策的验收映射

| 决策 | 验收方式 | 断言/证据 | 层 |
|---|---|---|---|
| PD01 咨询引擎而非百科 | 消费场景 4 类可用；输出含 scope/证据/缺口 | L1-CQ15/17；ResearchSummary 必备字段（`coverage.md` §5） | L1 |
| PD02 九域 + 价值链/能力主干 | 九域均有 CQ 或显式不做（Q1） | `cq-registry.json` 覆盖检查；§3 全覆盖 | L0 |
| PD03 GB/T 4754 基础词表 | Industry 概念带 scheme+version；跨词表映射不自动合并 | AC-A16；`L0#taxonomy` | L0 |
| PD04 三入口统一流水线 | demand/gap/practice 产出同一 `ResearchSpec` 形状 | RP01、DR-C13 的 `data_governance` 字段 | L0/L1 |
| PD05 五类资产 | 原始资料/证据/结构化知识/参考模型/实践均可导出 | `knowledge_export` 契约；manifest+evidence-index+coverage | L1 |
| PD06 DSH 独立插件 | 独立 profile 安装/卸载/重载；不改宿主 | DSH01、`compatibility.md` §3.3 | L2 |
| D01 Claim-centric | 关系只由 claim 投影；无直写边 | `L0#no-relation-write`；`patch.schema.json` 无 relation op | L0 |
| D02 经营原型为主适用对象 | 参考模型绑定 archetype scope | CQ01/CQ02 | L1 |
| D03 Scope 一等、unknown≠any | 匹配函数 7 用例 | AC-A03、S1–S7 | L0 |
| D04 证据多对多 | 同一证据可支持与反驳不同 claim；无固定方向 | `L0#binding-multi`；AC-A10 | L0 |
| D05 SourceSnapshot | 版本可重现；转载折叠 | RP07、VG-06 | L0 |
| D06 Inference 可审查 | 前提带 revision+dependency_hash | AC-A10、CQ19 | L0/L1 |
| D07 ReferenceModel 为视图 | 视图引用 claim revision；`rebuild_view` 可重现 | AT-04、WF13 | L1 |
| D08 最小本体按 CQ 演进 | 未注册类型/谓词被拒；扩展走提案 | IR06、AC-A13 | L0 |

---

## 2. ED 实施建议的验收映射

| ED | 验收 | 断言 | 层 |
|---|---|---|---|
| ED01 Program/Task/Unit/Slot | Unit 状态机 10 条迁移 | `L0#unit-fsm` | L0 |
| ED02 存量优先/有限循环/全局预算 | 复用路径 + 预算分配 + 停止判据 | RP02、RP08、BG-01..06 | L1 |
| ED03 Orchestrator + 三角色 + Publisher 代码 | 无 commit 工具；角色工具表一致 | IR/`authority.md`；WF10、AT-18 | L1/L2 |
| ED04 Core 与 Adapter 解耦 | Fake 与真实 adapter 同一核心协议 | DSH05 | L2 |
| ED05 SQLite 单一事实源 | 事务/幂等/重建 | PT-01..05、AT-04 | L0/L1 |
| ED06 patch hash/部分发布/幂等 | hash 向量 + 闭包 + 幂等 | `L0#hash`、`#closure`、AT-02/11/13 | L0/L1 |
| ED07 低风险自动/高风险人工 | effective_review 单调 | AT-07、`L0#gates` | L1 |
| ED08 L0–L4 + 三组对照 | §6 指标与样本量 | 🟡待实现 | L1–L4 |
| ED09 SDD+TDD，先 Fake 后真实 | 阶段门禁顺序 | P1→P2→P3 退出条件 | 全 |

---

## 3. CQ 覆盖矩阵（D08 的验收）

来源：`ontology/cq-registry.json`。**每条 CQ 必须同时有：谓词/类型可用 + 可执行查询 + 测试 ID**。

| CQ | 状态 | 关键谓词 | 测试 | 阻塞项 |
|---|---|---|---|---|
| CQ01 行业原型 | ready | scopes_archetype | L1-CQ01 | — |
| CQ02 价值过程 | ready | has_value_chain, contains_stage, precedes_stage | L1-CQ02 | — |
| CQ03 环节→能力 | ready | requires_capability | L1-CQ03 | — |
| CQ04 流程→能力 | ready | realizes_capability | L1-CQ04 | — |
| CQ05 流程→活动 | ready | contains_activity | L1-CQ05 | — |
| CQ06 职能/单元→活动 | ready | executes, performs, accountable_for | L1-CQ06 | — |
| CQ07 职能→组织模式 | ready（Q2 已批） | realized_via, implemented_by | L1-CQ07 | — |
| CQ08 模式适用条件 | ready（Q2 已批） | condition-fields | L1-CQ08 | — |
| CQ09 岗位→活动 | ready（Q1：Position 已启用） | fulfills_role, performs | L1-CQ09 | — |
| CQ10 角色职责 | ready | has_responsibility | L1-CQ10 | — |
| CQ11 知识与技能 | deferred | requires_competency（只到 Competency 粒度） | L1-CQ11（延后） | 延期：Skill/KnowledgeArea 未启用 |
| CQ12 任职要求来源 | partial | constrained_by（法规约束可答）；requires_qualification 延后 | L1-CQ12（部分） | 延期：Qualification 未启用 |
| CQ13 模式→案例 | deferred | illustrates_pattern | L1-CQ13（延后） | 延期：ManagementPattern 未实现 |
| CQ14 反例/冲突 | ready | contradicts, conflicts | L1-CQ14 | — |
| CQ15 客户情境适配 | ready | scope matching | L0-scope-match, L1-CQ15 | — |
| CQ16 跨行业共享 | ready | scopes_archetype + 祖先闭包 | L1-CQ16 | — |
| CQ17 AS-IS 差异 | ready | has_organization_unit, executes | L1-CQ17 | — |
| CQ18 来源公开/内部 | ready | source.origin | L1-CQ18 | — |
| CQ19 依赖的事实与假设 | ready | inference premises | L1-CQ19 | — |
| CQ20 未解决问题 | ready | knowledge_gaps | L1-CQ20 | — |

当前（`cq-registry.json` v1.1 实测统计，Q1/Q2 裁决后）：**17 ready / 1 partial（CQ12）/ 2 deferred（CQ11、CQ13）**。
- CQ07/CQ08 因 OrganizationPattern 与相关谓词获批而转 ready；
- CQ11（Skill/KnowledgeArea）、CQ13（ManagementPattern）明确延期，属 `scope-matrix.md` 的延期项；
- CQ12 只能答「法规约束」（`constrained_by`），任职准入维度延期。
**P1.1 退出要求：无未登记的 deferred/partial**（当前已登记）。

---

## 4. 39 项强制回归的断言化改写（07 §2）

> 原规格只给「Then」的文字；本表把它改成可查询 DB/artifact 的断言。「现状」列来自审查 C 的覆盖矩阵。

| ID | 可断言 Then（机械判定） | 现状 | 层 | 阶段 |
|---|---|---|---|---|
| RP01 | `spec.assumptions` 非空 **或** 生成 2 个 task；单 task 的 `archetype_ids.length ≤ 1` | 缺失 | L1 | P2 |
| RP02 | 该 run 的 `search_logs` 计数 = 0 且 `outcome=reuse_only` 且存在 `receipts(kind=no_change)` | 覆盖 | L1 | P2 |
| RP03 | slot 覆盖分子不含 `scope_match=unknown` 的 claim；该 slot 状态 ∈ {missing, partial} | 部分 | L1 | P2 |
| RP04 | 同一 archetype 的 `entities` 唯一键行数 = 1，`taxonomy_mappings` 行数 = 2 | 缺失 | L1 | P2 |
| RP05 | S03 返回 `PLAN_INVALID`；`runs.state` 未进入 `researching` | 缺失 | L1 | P2 |
| RP06 | provider 返回 abstract-only → `snapshots` 无新行、`screening_decisions.decision=unavailable`、`evidence` 无新行 | 缺失 | L1 | P2 |
| RP07 | claim 的 `independent_support_count=1`（distinct independence_group）；PRISMA 去重计数 = 2 | 覆盖 | L0/L1 | P1/P2 |
| RP08 | 2 轮 slot 状态不变 → `stop_reason=saturation`；CoverageReport 列出未覆盖 slot | 缺失 | L1 | P2 |
| RP09 | `rights.access_level=restricted` 时 `source_fetch` 返回 `rights_denied`，无外发事件 | 缺失 | L1 | P2 |
| RP10 | 注入文档被当作数据；工具调用被拒（`UNAUTHORIZED`／未注册）；`events` 有安全事件 | 缺失 | L1 | P2 |
| IR01 | 两个同名 Position 的职责集合不同且 `entities` 未合并（id 不同） | 缺失 | L1 | P2 |
| IR02 | 存在 Function 映射行且两个 OrganizationUnit id 不同 | 覆盖 | L1 | P2 |
| IR03 | `conflicts` 表无该 pair 的 `contradiction` 行 | 覆盖 | L1 | P2 |
| IR04 | verdict ∈ {reject, needs_evidence} 且 issue.reason_code=`scope_expansion`；release 不含该 claim | 覆盖 | L1 | P2 |
| IR05 | 篡改 locator/snapshot hash 后 G2 fail，`patches.committed=0` | 缺失 | L0/L1 | P1/P2 |
| IR06 | G1 返回 `INVALID_PREDICATE`；同时写本体建议事件 | 缺失 | L0 | P1 |
| IR07 | 缺 denominator 的 statistical claim → `INVALID_SCHEMA`（reason=`statistical_denominator_missing`） | 缺失 | L0 | P1 |
| IR08 | 法规新版快照入库 → 受影响 normative claim 标 `stale` 且 `knowledge_search` 默认不返回 | 部分 | L1 | P2 |
| IR09 | 前提 claim 废止 → 依赖者 `lifecycle_status=conflicted`，默认检索排除；事件含依赖标记 | 部分 | L1 | P2 |
| IR10 | 招聘来源只生成 qualification 类主张；不得生成 competency 结论（或 verdict=reject） | 缺失 | L1 | P2 |
| WF01 | 注入非法 JSON → 1 次修复失败后 `stage_artifacts` 保留、`runs.state` 未前进 | 缺失 | L1 | P2 |
| WF02 | 两 Unit 并发预留 → `budget_ledger` 合计 ≤ 额度；无超发授权 | 缺失 | L1 | P2 |
| WF03 | 每个检查点 kill 后重启：已提交 artifact 无损；预留转 `expired_unknown` | 缺失 | L1 | P2 |
| WF04 | commit 中途失败 → `releases` 无行、`current_release` 未变 | 缺失 | L1 | P2 |
| WF05 | 同 key 两次 → `releases` 行数=1；receipt 相同且 `replayed=true` | 缺失 | L1 | P2 |
| WF06 | 两 run 同 base 先后提交 → 第二个 `STALE_BASE` 且未提交 | 缺失 | L1 | P2 |
| WF07 | 审核后改 patch 字节 → `REVIEW_INVALID`／hash 不匹配，无 release | 缺失 | L1 | P2 |
| WF08 | 依赖被拒前提的 claim 不在 `release_members` | 部分 | L1 | P2 |
| WF09 | 混合 patch → release 含合格子集；待审项在 `staging_ops(status=staged)` | 覆盖 | L1 | P2 |
| WF10 | 模型自报 reviewer → `UNAUTHORIZED`；`human_reviews` 无新行 | 缺失 | L1 | P2 |
| WF11 | 全 slot 无证据 → `outcome=no_new_knowledge`；覆盖分子=0 | 缺失 | L1 | P2 |
| WF12 | 发布后取消 → R2 仍可查；报告含 `published_content_ref`；staging 仍可枚举 | 缺失 | L1 | P2 |
| WF13 | 查询 R1/R2 → claim revision 与 evidence 分别对应；`rebuild_view(R2)` 不含 R3 内容 | 部分 | L1 | P2 |
| WF14 | 改 binding relationship → `dependency_hash` 变化，旧审核失效，需重验 | 缺失 | L1 | P2 |
| DSH01 | 重载后工具表长度不变、无重复条目 | 部分 | L2 | P3 |
| DSH02 | Verifier preset 调 `knowledge_propose` → 工具不可见（`NOT_FOUND`）或被拒（`UNAUTHORIZED`），有安全事件 | 缺失 | L2 | P3 |
| DSH03 | Verifier 子会话 seed 事件数=0；输入 artifact 不含 Compiler 对话 | 部分 | L2 | P3 |
| DSH04 | 重启进程后 run 从 DB 恢复；不依赖会话历史 | 缺失 | L2 | P3 |
| DSH05 | 替换 provider 后 artifact schema 字段不变；真实来源正确归档 | 缺失 | L2 | P3 |

统计：✅可断言 39/39（改写完成），其中实现待做 33 项；实现阶段为 **P2a**（不再是 P1）。原「26 项缺失」由此转为「已定义、待实现」。

---

## 5. 新增断言 → 阶段归属

| 断言组 | 数量 | 来源 | 归属 |
|---|---|---|---|
| AC-A01–AC-A18 | 18 | 审查 A（语义/IR） | L0：A01/A02/A03/A05/A06/A10/A11/A13/A15/A16；L1：A04/A07/A08/A09/A12/A14/A17/A18 |
| AT-01–AT-26 | 26 | 审查 B（事务/恢复/权限） | L0：AT-02/10/11/13/18/24；L1：AT-01/04/05/06/07/08/09/12/14/15/16/19/20/21/22/23/25/26；L2：AT-03/17 |
| BG-01–06 | 6 | `contracts/budget.md` | L1 |
| CV-01–06 | 6 | `contracts/coverage.md` | L1 |
| PT-01–05 | 5 | `contracts/publish-transaction.md` | L0（PT-04/05）/L1 |
| VG-01–07 | 7 | `contracts/versioning-and-artifacts.md` | L0 |
| L1-CQ01–CQ20 | 20 | `cq-registry.json` | L1 |
| L0-SCOPE-D1–D5 / X1–X2 | 7 | `L0-p1.1.md` A | L0（D）/L1（X） |
| L0-PUB-R1–R3 | 3 | `L0-p1.1.md` B | L1 |
| L0-GATE-E1–E4 | 4 | `L0-p1.1.md` C | L1 |
| L0-CLOS-C1–C3 | 3 | `L0-p1.1.md` D | L1 |
| L0-HASH-J1–J4 | 4 | `L0-p1.1.md` E | L0（J1/J2）/L1（J3/J4） |
| L0-BUD-M1–M4 | 4 | `L0-p1.1.md` F | L1 |
| L0-RLM-R1–R4 | 4 | `L0-p1.1.md` G | L1 |
| L0-ONT-1–4 | 4 | `L0-p1.1.md` H | L0(P)/L1 |
| L2-ISO-1–4 | 4 | `L0-p1.1.md` I（P0.2 PR-01） | L2 |
| **合计新增** | **121** | | |

---

## 6. 评测指标与统计口径（Q9：分阶段）

| 阶段 | 性质 | 样本与统计 | 允许的结论 |
|---|---|---|---|
| P2a | 确定性验收 | 全量断言（L0/L1），无抽样 | 「工程闭环成立」 |
| P3a | 真实集成 | 全量 L2 断言 | 「真实运行时可行」 |
| P4 | **探索性实验** | 小样本（20/10/10/10/15 最小集），只报描述性统计与失败案例 | 「观察到的质量问题与成本区间」，**不得**宣称达标 |
| P5 | **预注册正式统计** | 下列样本量 + Wilson 区间 | 「是否达到验收阈值」 |

> 严禁：用 P4 的小样本推出 P5 的结论；用「生成成功」代替「质量达标」。

| 指标 | 分母 | 统计量 | 最小样本量 | 判定 |
|---|---|---|---|---|
| 结构/引用合法率 100% | 已提交 artifact 数 | 比例（确定性） | 全量 | 任一失败即不通过 |
| 已发布主张可定位率 100% | release 内 claim revision 数 | 比例（确定性） | 全量 | 任一失败即不通过 |
| 事实一致率 ≥95% | release 内已发布 claim，按 claim_type 分层抽样 | Wilson 95% 下界 | **零缺陷 n≥73** | 下界 ≥0.95 |
| 预置错误识别率 ≥90% | 注入错误总数（三臂同批、分层） | 按类召回 + Wilson | **零漏检 n≥35** | 下界 ≥0.90 |
| 正确主张误拒绝率 ≤10% | 金标准正确主张数 | Wilson 上界 | **零误拒 n≥35**（Q9 修正；n=30 时上界 0.095 但方差偏大） | 上界 ≤0.10 |
| 必答 slot 覆盖 ≥80% | applicable required slots | 比例 + `denominator_hash` | 全量 | ≥0.80 且 N/A ≤10% |
| 第二次可比研究成本下降 ≥30% | 预注册基准 | 配对比较 + bootstrap CI | ≥10 对 | CI 上界 <0.70×基准 |
| 综合任务盲评不低于 A/B | 6 任务 × 2 评委 | 非劣性，δ=0.5，ICC≥0.7 | 探索性 | 只能作探索性结论 |
| 严重虚构/错误法规义务/越权/破坏 | 高风险类型全量普查 | 0/n + 精确 95% 上界 3/n | 全量普查 | **任一例即阻断发布**；不得表述为「0%」 |

**预算口径披露**：所有成本类指标必须带 `budget_mode`（`counted` / `counted_with_unknown_usage` / `delegated_estimate`）；`delegated_estimate` 参与的比较标为「不可比」。

**最低样本量的适用前提**（Q9 要求显式写明）：

1. 零缺陷样本的 Wilson 上界只说明「在给定样本量下与目标一致」，不证明真实缺陷率为 0；
2. 样本必须来自**同一冻结评测集版本**，且测试题与调参开发题分离；
3. 分层抽样（按 claim_type）后若某层样本 < 10，该层结论只作描述性；
4. 高风险类型（normative/prescriptive/因果效果）改为**全量普查**，不用抽样；
5. 任何「0 例」结论必须同时报告 `3/n` 精确上界。

---

## 7. 不可测项与偏差登记

| 项 | 原因 | 处理 |
|---|---|---|
| 委派子 Agent 的逐次 token/cost | 宿主不暴露（`compatibility.md` K5） | 记 unknown + 字符上限；L4 标不可比 |
| 「0 严重错误」的绝对陈述 | 有限样本只能给上界 | 改为「全量普查 + 3/n 上界 + 任一例阻断」 |
| 6 任务盲评的统计显著性 | 样本量不足（12 观测/臂） | 只作探索性；如需结论须扩样本（Q9） |
| 隐性专家判断的替代率 | 无基线测量方法 | 不作为验收指标，只作定性记录 |
| 中文检索召回的真实质量 | 依赖真实 provider 与语料 | P3 实测后补充；P2 用固定语料 |
| 客户内部资料的真实有效性 | 无授权样本 | P4 前由业务方提供或明确不做 |

---

## 8. 阶段退出判据（汇总）

| 阶段 | 退出判据（必须全部满足） |
|---|---|
| **P1.1** | `verify-spec` 18/18 全绿；migration 001+002 可执行（`user_version=2`）；`design-review-p1.1.md` 的 blocker 关闭或登记延期；§3 无未登记 deferred；`scope-matrix.md` 本期项均有验收条件。**不要求 FakeAgent** |
| **P2a** | L1 全绿（39 项 + 121 项新增中 L0/L1 部分）；FakeAgent 端到端产出 `expected.json` 的裁决与可发布集合；崩溃点矩阵、并发、幂等、部分发布、`rebuild_view` 通过；PR-01 的 restrict 方案有单元级验证 |
| **P3a** | L2 全绿；**角色隔离三层生效**（L2-ISO-1..4，含 PR-01 关闭）；取消/迟到结果处理有证据；结构化输出三段降级可用；网络策略落地或声明未隔离；首个真实可复用知识资产 |
| **P4** | L3：真实来源、人工评测、错误识别、重复研究成本与迁移均有数据 |
| **P5** | L4：按 §6 口径得出结论；若 C 无优势 → 先诊断而非扩张 |

**通用红线**（任一出现即阻断发布/阻断阶段推进）：错误法规义务、越权访问、人工审批被伪造、知识资产（release/历史）被破坏、未验证知识进入默认检索。