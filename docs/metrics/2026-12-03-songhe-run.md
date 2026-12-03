# 首轮真实研究指标（松鹤免疫 / CAR-T）

- 统计时间：2026-12-03
- 知识库：`~/.dsh/data/industry-knowledge/web/knowledge.sqlite`
- 最终版本：`release:workspacedefault.r6`

## 产出

| 指标 | 数值 | 口径 |
|---|---|---|
| 研究请求 | 4 | `research_requests.status='completed'` |
| 提出主张 | 17 | 所有 research 生成的 claim |
| 已发布 | 13 | `lifecycle_status='published'` |
| 已驳回 | 4 | `lifecycle_status='rejected'` |
| 发布率 | 76.5% | 13 / 17 |
| 已发布实体 | 8 | 6 企业 + 1 Metric + 1 Control |
| 证据快照 | 17 | sources / snapshots / evidence 各 17 |
| 人工审核批准记录 | 15 | 9 条历史 `unverified` + 6 条本地 TTY `verified_human` |
| 交付物 | 1 个，2 版 | `deliv:c378ef3a4420` v2 |
| 交付物引用 | 13 条主张 | 当前版本引用 13/15 条已发布主张 |

## 追加实体样本（2026-12-03）

| 类型 | 实体 | 主张 | 状态 |
|---|---|---|---|
| Metric | 合源生物天津基地满产年产能 | 2000 名患者/年 | 已发布 |
| Control | 合源生物全流程闭环追溯系统 | 行业标杆 | 已发布 |

Metric 口径（definition/unit/period/scope/source）已写入 `entity_revisions.attributes_json`。这证明新实体类型可以走完“研究 → 待审 → 人工签字 → 发布”的完整链路。

## 复用

- 交付物 v2 引用 13 条已发布主张，**已发布主张复用率 13/13 = 100%**（仅针对本简报）。
- 首版 v1 引用 11 条；补证后 v2 增至 13 条，说明“研究 → 交付物 → 补证 → 再交付”的回流路径可用。
- 未记录工时、模型 token、货币成本和客户采纳情况；这些是下一轮指标缺口。

## 质量

- 13 条发布主张中，至少 4 条由本地 TTY 通道批准（`verified_human`）；9 条为 W3a 之前的历史批准（`unverified`）。
- 4 条驳回：2 条因原文站点不可达、1 条 quote 非逐字、1 条 statement 笔误；其中 2 条已用新来源/更正版重新研究并批准。
- 剩余未补证据：松鹤「港澳台法人独资」的工商原文。

## 结论

首轮闭环证明了三件事：正式库可以零配置建库并持续发布；研究结果可以经人工审核进入版本；交付物可以回链到具体主张并记录版本。下一步应补成本/工时与客户采纳，否则只能衡量“产出”，不能衡量“价值”。
