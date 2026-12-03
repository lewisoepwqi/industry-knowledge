# ADR-0013：启用绩效、风险与实践案例实体类型

- 状态：accepted（2026-12-03，W6）
- 关联：ADR-0009 Q1/Q2、DR-A14/A15/A19/A35、`spec/v1/ontology/metric-contract.md`

## 背景

首期只启用 16 类，`Metric`、`Risk`、`Control`、`PracticeCase`、`ManagementPattern`、`ManagementProblem` 均为 proposed/deferred。真实交付物反复需要 KPI、风险、控制措施和实践案例，导致这些内容只能写成自由文本，无法进入实体目录。

## 决定

1. 在 `entity-types.json` 中把以下类型转为 `active` + `mvp_enabled=true`：
   - `Metric`、`Risk`、`Control`
   - `PracticeCase`、`ManagementPattern`、`ManagementProblem`
2. 同步启用谓词：`measured_by` / `measures`、`mitigates` / `mitigated_by`、`addresses_problem` / `addressed_by`、`illustrates_pattern` / `illustrated_by`。
3. `CQ13` 从 deferred 改为 ready；`CQ11`（知识/技能）仍 deferred，因为 Skill/KnowledgeArea 未启用。
4. `Metric` 的口径字段契约写入 `spec/v1/ontology/metric-contract.md`（定义、单位、期间、分子/分母、范围、来源）。
5. 交互研究接受 `entityType`，支持创建上述实体；未在激活清单内的类型继续拒绝。

## 后果

- 实体目录可以承载 KPI、风险、控制措施和实践案例；交付物可以回链到这些实体。
- `entity-types.json` 的 `freeze_status` 仍为 proposed：DR-A14/A15/A19/A35 的完整裁决未一次性关闭，本次是按需激活，不代表整个本体冻结。
- 现有 workspace 的 `entity_type_registry` 在首次创建对应实体时按需插入注册行，不需要迁移旧库。
- 指标值主张仍需人工审核；`Metric` 实体本身不自动发布。
