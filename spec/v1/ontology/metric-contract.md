# Metric 口径字段契约（2026-12-03）

启用 `Metric` 实体类型时，`entity_revisions.attributes_json` 至少应包含：

| 字段 | 必填 | 说明 |
|---|---|---|
| `definition` | 是 | 指标的业务定义，避免同名不同义 |
| `unit` | 是 | 单位，如 `%`、`万元`、`剂/年` |
| `period` | 是 | 统计期间或时点，如 `2024`、`2024Q4` |
| `numerator` | 条件 | 比率型指标的分子口径 |
| `denominator` | 条件 | 比率型指标的分母口径 |
| `scope` | 是 | 适用主体/范围，如合并口径、单体口径 |
| `source` | 是 | 首次登记时的来源或证据 ID |

约束：

- 比率型指标必须同时给出分子和分母；分母为零时记录为缺口，不写 0。
- 同一 `subject + metric + period + scope` 只能有一个已发布值；口径不同应建不同 Metric 实体或用 scope 区分。
- 指标值主张应使用 `measured_by` 谓词，并在 claim 的 scope 中带 `valid_time`。

本契约只约束实体属性，不改变 `Metric` 的 claim 表达方式。
