# K01 首个正式发布（V0.5 半导体封测行业知识包）

- **Release ID**：`release:workspacek01.r2`（Workspace `workspace:k01`，Run `run:k01`）
- **幂等键**：`idem:k01-formal-v05-r1`
- **编译管线**：A+B 路线（`DocumentProfile` + 离线 `Docling` + `GenericTableCompiler` + `researchFocus` 问题驱动 `GroundedNarrative`，`skipLegacyFreeExtraction: true`）

## 1. 发布与核验结果

| 指标 | 结果 | 说明 |
|---|---|---|
| 编译总候选 | **51** | 叙述 `10` + 结构化表格 `41` |
| 独立核验通过（`supported`） | **45** | 另有 `6` 条 `contradicted` 被核验拦截 |
| **正式发布主张（Published Claims）** | **28** | 另有 `17` 条缺明确时点（`scopeReviewRequired`）留待人审 |
| **正式发布企业实体（Published Entities）** | **3** | 佛山市国星光电股份有限公司、通富微电子股份有限公司等 |
| **工作区查询可达（`query`）** | **28 / 28 (100%)** | 全部绑定至 `stateAt(release:workspacek01.r2)` |
| **原件物理复开（Physical Reopen）** | **28 / 28 (100%)** | 100% 在原件 PDF 快照页命中 `verifyQuote` |
| **知识包导出确定性（Byte-Equal）** | **通过** | 连续两次 `exportKnowledgePack` JSON 与 Markdown 字节一致 |
| 编译开销 | `31` 次模型调用 / `275,279` tokens / `771,029 ms` | — |

## 2. 许可与导出边界说明

- 本批 K01 公开披露原件在取证阶段按 `use_scope: "local_copy"` 落库（仅授权本地分析与工作区查询，不授权对外再分发）。
- 因此 `exportKnowledgePack` 在 `operation: "export"` 下按门禁契约自动拦截再分发主张（`claims: 0`），同时完整保留 3 个已发布实体、9 个问题缺口与覆盖账本；工作区内 `operation: "query"` 可完整检索全部 **28/28** 已发布主张并支持 K03 后续连续积累。

## 3. 工件清单

- [release-receipt.json](release-receipt.json) — 完整发布回执、28 条已发布主张、23 条跳过明细与 28/28 物理复开审计
- [knowledge-pack.json](knowledge-pack.json) — `exportKnowledgePack` 确定性 JSON 导出
- [knowledge-pack.md](knowledge-pack.md) — `exportKnowledgePack` 确定性 Markdown 导出
