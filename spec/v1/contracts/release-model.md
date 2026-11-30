# Release 模型契约：增量提交 + 完整清单 + 可重建视图（P1.1，III.9）

本文件回答一个必须在 P2 之前定死的问题：**release 是完整快照还是增量发布？如何重建历史视图并验证对应版本？**

## 1. 结论

- **release 是增量提交（incremental commit），不是全量快照**。
- **每个 release 都必须携带该次提交的完整清单**（`closure_refs` + `committed_operation_ids` + `claim_revision_refs` + `counter_binding_ids` + `advisory_claim_refs`），否则无法重建。
- **历史视图由「沿 parent 链折叠」重建**，不依赖任何当前状态。
- **导出用的物化快照是派生物**，不是事实源；可以生成、可以校验，但不回写。

## 2. 数据结构

```
Release(R) = {
  release_id, parent_release_id, published_at,
  patch_id, committed_operation_ids[],
  claim_revision_refs[],        // 本 delta 新增/变更的 claim revision
  closure_refs{...},            // 本 delta 的有效性闭包成员（DR-B04）
  counter_binding_ids[],        // 本 delta 涉及的反证（不进门禁，但留在历史）
  advisory_claim_refs[],        // Q3：advisory 草稿，不进入 published 视图
  ontology_version, predicate_registry_version, taxonomy_versions[],
  policy_version, schema_version,
  manifest_hash, release_kind (reference|advisory)
}
```

`parent_release_id` 形成 **DAG（单父链）**：每次发布只有一个父，指针 `current_release` 指向链尾。

## 3. 状态定义（`stateAt(R)`）

对任意 release `R`，定义「在 R 时点的知识状态」：

```
chain(R) = [R, parent(R), parent(parent(R)), ... , genesis]

stateAt(R) = {
  claims:       对每个 claim_id，取 chain(R) 中所有已发布 revision 的 **最大 revision**
  entities:     同上（entity_revision）
  scopes:       按 scope_id 精确引用（scope 不可变，见 migration 触发器）
  bindings:     被 chain(R) 中任一派生 claim revision 引用的 binding 版本
  evidences:    同上；snapshot 按 hash 引用
  inferences:   被引用的 inference 版本
  lifecycle:    每个 claim 的状态 = chain(R) 中**最晚**一次生命周期变更事件的结果
  advisory:     仅在 release_kind='advisory' 的视图中出现，永不进入 published 视图
}
```

关键规则：

1. **取最大 revision，而不是最后写入**——因为 revision 单调递增，与提交时间一致；若出现乱序提交（不可能，单链），视为数据损坏。
2. **生命周期按事件序折叠**：`published` 出现在 R 的祖先链中，而 `superseded`/`deprecated`/`conflicted` 只在其后的 release 中出现；因此在 R 时点仍是 published。
3. **不得读取「当前」指针或当前表状态**：`stateAt(R)` 只能读 `chain(R)` 涉及的不可变行。
4. **版本按 R 记录的值解释**：`stateAt(R)` 用 R 链中每步记录的 `ontology_version` / `predicate_registry_version` 解释谓词与类型；跨版本不混用。

## 4. 重建

```
rebuild_view(R) -> KnowledgeView
  1. 校验 R 存在且不可变（releases 触发器保证）
  2. chain = 沿 parent 回溯至 genesis（环即数据损坏 → fail-closed）
  3. 对 chain 中每个 release，按 §3 合并其 delta 的清单成员
  4. 按 claim 取 max revision；按 §3.2 折叠生命周期
  5. 校验 manifest_hash 与成员 hash 一致（不一致 → REBUILD_MISMATCH，拒绝输出）
  6. 输出确定性序列化的视图（同一 R 两次重建必须 byte-equal）
```

- `rebuild_view(R)` 必须在**不访问当前指针**的情况下可运行（用于审计与 WF13）。
- 物化快照：`materialize_snapshot(R)` 生成 `exports/<release_id>/`，其中 `manifest.json` 记录 `source_release_id` 与 `manifest_hash`；可被 `rebuild_view(R)` 的结果逐字节校验。

## 5. 验证对应版本

`VerificationReport` 与 `HumanReview` 都是 **patch 版本绑定**，不是 claim 全局绑定：

- `verification.patch_hash + base_release_id` 命中某个 release 的 `patch_id` 与 `parent_release_id`；
- `human_review.patch_hash + dependency_hash + policy_hash` 命中被批准的具体 revision；
- 重建视图时，每个可见 claim revision 应能追溯到「哪个 verification 的哪个 decision 让它通过」，否则视为审计缺口（`AUDIT_GAP`）。

## 6. advisory 通道（Q3）

- `release_kind='advisory'` 的 release 只能包含 `advisory_claim_refs`，且这些 claim 的 `claims.release_kind='advisory'`。
- advisory release **不推进** `current_release` 指针（或者推进到独立的 `current_advisory_release`，若将来需要）；P1.1 **不启用 advisory 发布**，仅允许生成草稿与 staging，因此当前实现只需保证：advisory claim 不可能进入 published 视图。
- 默认检索 `visibility=published` 永不返回 advisory；研究诊断模式可显式读取并标注 `advisory`。

## 7. 边界情形

| 情形 | 处理 |
|---|---|
| 两个 release 都修改同一 claim | revision 递增；`stateAt(R)` 取 R 链内最大值 |
| claim 在 R 后被 deprecate | `stateAt(R)` 仍为 published；`stateAt(R')` 为 deprecated |
| 反证在 R 之后才被发现 | R 的视图不含该反证；后续 release 的 `counter_binding_ids` 才含 |
| 证据因权利到期被删除 | `stateAt(R)` 保留引用 + `retention_restricted` 标记；不得静默消失 |
| parent 链断裂（行丢失） | fail-closed：`REBUILD_MISMATCH`，禁止输出部分视图 |
| 指针指向非链尾 release | 校验失败；指针只能指向某条链的末端 |

## 8. L0/L1 断言

| ID | Given | Then |
|---|---|---|
| RLM-01 | R1..R4 依次提交，每步只改 1 个 claim | `rebuild_view(R4)` 逐字段等于提交后快照；`rebuild_view(R2)` 不含 R3/R4 内容（AT-04） |
| RLM-02 | 同一 R 重建两次 | byte-equal；`manifest_hash` 一致 |
| RLM-03 | 篡改任一成员的 revision | `REBUILD_MISMATCH`，拒绝输出 |
| RLM-04 | R3 把 claim 标记 superseded | `stateAt(R2)`=published，`stateAt(R3)`=superseded |
| RLM-05 | 某 release 含 contradicts 绑定 | `rebuild_view` 能列出该反证（CQ14） |
| RLM-06 | advisory release 存在 | `visibility=published` 不返回其 claim |
| RLM-07 | 删除中间 release 行（模拟损坏） | 重建 fail-closed，不返回残缺视图 |