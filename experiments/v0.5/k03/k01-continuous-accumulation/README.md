# K03 同库持续积累验收报告（基于 K01 正式发布 `release:workspacek01.r2`）

- **基线版本**：`release:workspacek01.r2`（`28` 条主张、`3` 个企业实体）
- **增量版本**：`release:workspacek01.r3`（`30` 条主张、`3` 个企业实体）
- **运行编号**：`run:k03.r1`（`stage-round.mjs` 首次 `replayed: false`，重放 `replayed: true`，`stagingSha256: a24baf01bb57b1bb72718eb3c3b8616e4fabb0e69b98c009fa424225223e4b24`）

## 1. 核心验证结果

| 验证项 | 结果 | 说明 |
|---|---|---|
| **单调增量发布（`r2 → r3`）** | **通过** | `claims` `28 → 30`（`+2` 条通富微电子募投项目/募集资金进展，`removed = 0`） |
| **跨期实体复用与零重复** | **通过** | 复用既有 `通富微电子股份有限公司`（`ent:factory.845a31a7...`），`entities` 保持 `3` 条（`added = 0, removed = 0`） |
| **跨 Run `DocumentProfile` 缓存复用** | **通过** | 修复 `factory-compile-entry.mjs` 跨 Run `callKey` 冲突后，复用 `通富微电子` 既有档案；全轮编译耗时 `164,314 ms`（`9` 次模型调用、`76,346` tokens） |
| **幂等重放（零差量）** | **通过** | 同键 `idem:k03-r1-v05` 重放返回 `replayed: true`、`release:workspacek01.r3`，6 张核心表（`claims`/`claim_revisions`/`entities`/`evidence`/`evidence_bindings`/`releases`）行数差量为 `0` |
| **旧版历史视图与物理复开** | **通过** | `stateAt('release:workspacek01.r2')` 仍精确保持 `28` 主张 / `3` 实体；新增 `2/2 (100%)` 主张可在原件 PDF 第 12 物理页 `verifyQuote` 复开 |
| **受控同范围冲突拦截** | **通过** | 注入相反极性合成主张并标记 `G3: unresolved_conflict`，`createPublisher().commit` 拒绝提交（`PUBLISHABLE_REQUIRED`），`current_release` 保持 `release:workspacek01.r3` 不变 |

## 2. 工程修复记录

1. `src/core/factory-compile-entry.mjs`：`factory_document_profile` 支持跨 Run 按 `snapshotId` 复用，且 `callKey` 纳入 `runId`，避免多轮同库积累复用同原件时触发 `AGENT_RECONCILIATION_REQUIRED`；`verifyTimeoutMs` 默认提高至 `240s`。
2. `src/core/factory-publish.mjs`：`patch_ops.op_id` 纳入 `(runId, idempotencyKey)` 哈希盐值，避免同一工作区第二次发布时与历史 `op:claim:*` 主键冲突。

## 3. 工件清单

- [staging-receipt.json](staging-receipt.json) — `stage-round.mjs` 登记回执
- [release-delta-audit.json](release-delta-audit.json) — `audit-release.mjs` `r2 → r3` 增量审计
- [replay-idempotency-audit.json](replay-idempotency-audit.json) — 幂等重放与 6 表零差量核对
- [conflict-guard-negative.json](conflict-guard-negative.json) — 受控同范围冲突拒绝负例
