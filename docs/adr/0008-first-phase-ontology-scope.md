# ADR-0008：首期本体范围与 P0 收窄

- 状态：proposed（依赖 Q1/Q2/Q3 确认）
- 相关：DR-A14/A17/A18/A35/A38、DR-C09/C10

## 背景
02 声明「12 类最小本体」，但 22 条候选谓词中 10 条的 domain/range 落在 12 类之外，其中 4 条对应 01 标为 P0/P1 的绩效、风险、模式、案例域。03 的 pack 又要求 10 个视图与 5 种导出。

## 决定（建议默认）
1. 首期启用 **15 类**：12 类 + `ValueChain`、`Position`、`Requirement`；Q2 若采纳组织模式，则再加 `OrganizationPattern` = **16 类**（`entity-types.json` 已按此置 `mvp_enabled=true`）。
2. 移出 P0：`TalentProfile`、`BusinessObject`、`DecisionRight`。
3. `OrganizationPattern` 入 P0（CQ07），但必须与 `ManagementPattern` 有判别规则（Q2）。
4. 指导性谓词族 `recommends_*` 入 P0，仅允许 `prescriptive` 且走 advisory 通道（Q3）。
5. 导出只做 `manifest` / `evidence-index` / `coverage`；pack 视图做 6 个（overview、industry-context、value-chain、capabilities、processes、organization）。

## 后果
- migration、fixture、coverage 分母均按 15 类（Q2 采纳后 16 类）设计。
- 未启用的类型保留在 registry（status=proposed/deferred），启用时走 `OntologyChangeProposal`。
- 不违背 D08（按 CQ 演进）与 PD05（五类资产仍产出）。
