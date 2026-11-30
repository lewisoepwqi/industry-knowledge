# 依赖闭包契约（DR-B04 / DR-A26）

## 1. 节点

`Node = (kind, id, revision)`，`kind ∈ {entity, scope, claim, evidence, snapshot, binding, inference, predicate, taxonomy_concept}`。

- `predicate` / `taxonomy_concept` 的 `revision` 是 registry/concept scheme 版本号。
- 同一 `(kind,id)` 可有多个 revision 共存，闭包按 revision 精确引用。

## 2. 边（语义依赖，方向：依赖者 → 被依赖者）

| 边 | 来源 |
|---|---|
| claim → claim | `derivation.premises[]` |
| claim → scope | `claim.scope_id`（精确 revision = `scope_hash`） |
| claim → entity | `expression.subject/object` 中的 `entity_ref`（取该 patch/ release 中生效的 entity revision） |
| claim → binding | `evidence_bindings` 中 `relationship ∈ {supports, qualifies, contextualizes}`（**有效性边**） |
| binding → evidence → snapshot → source | 逐级引用 |
| claim → inference | `derivation.inference_id`（method=inference 时必填） |
| claim → predicate | `expression.predicate` |
| claim → taxonomy_concept | `scope.dimensions[*].values` 与 `expression.set.concept_ids` |
| op → op | `patch_ops.depends_on_op_ids` |

### 1.1 两个不同的图：有效性闭包 vs 发布历史（P1.1 修正）

| 图 | 成员 | 作用 |
|---|---|---|
| **有效性闭包 V**（本文件 §2–§5） | supports / qualifies / contextualizes 绑定及其证据、快照、前提、scope、实体、推理、谓词/词表 | 决定「能不能发布」：任一成员不可用则依赖者不得进入发布子图 |
| **发布历史集 H**（每个 release 都记录） | V ∪ 该 release 涉及的 `contradicts` 绑定 + 其 evidence/snapshot + advisory claim + 被拒但保留的候选引用 | 决定「历史可重现、反证不丢失」：反证是知识的一部分，不能因为不参与门禁就消失 |

规则：

- `contradicts` 绑定**不进入有效性闭包**（不阻断发布，只驱动 verdict 与 `conflicts` 记录）。
- 但发布事务必须把本 release 涉及的 contradicts 绑定写入 `release_counter_bindings`（`release.schema.json` 的 `counter_binding_ids`），**连同其 evidence/snapshot 引用**；因此 `rebuild_view(R)` 能重现「当时已知的反证」，CQ14 可回答「该主张在其发布版本上有哪些反例」。
- 反证的 evidence/snapshot 若因权利到期被删除，必须保留定位元数据与 hash，并在视图中标注 `retention_restricted`（不静默消失）。

## 3. 发布子图（最小不动点）

```
S0 = { claim 节点 : 其 op 的 verdict == pass ∧ effective_review 已满足 }
S  = 最小集，使得 S ⊇ S0，且对每个 n ∈ S 的每条出边 (n → m)，m 可用（见 §4）

publishable = S
```

实现为迭代到不动点（最多 `|nodes|` 轮）；任一节点缺 revision 或不可用 → 该节点被移除，随后**依赖它的节点也必须在下一轮被移除**（传播）。

## 4. 节点「可用」判定

| 节点 | 可用条件 |
|---|---|
| claim | 已在 base release（且未 stale）**或** 本 patch 中 verdict=pass 且纳入 approved_subset |
| entity | 已发布 **或** 本 patch 中通过 G0–G2（可 `provisional`，但 provisional 的 claim 不得发布——见 §5） |
| scope | 已存在 **或** 本 patch 中 `add_scope` 通过 G1 |
| binding / evidence / snapshot | 已存在且 `status=admitted` **或** 本 patch 中新增且通过 G2 |
| inference | 已存在 **或** 本 patch 新增且通过 G4 |
| predicate / taxonomy_concept | registry / scheme 版本在 `patch` 中声明且 `status≠deprecated` |

## 5. 拒绝传播与 provisional 实体（DR-B06）

- 若某 claim 未通过（reject / needs_evidence），依赖它的 claim **不得进入 S**（WF08）。
- 若某实体**仅**被被拒 claim 引用：实体可保留为 `provisional`，但**不进入 S 的 claim 部分**，也不进默认检索；release 记录在 `provisional_entity_ids` 与 `closure_refs.entity_revision_ids` 之外（AT-13）。
- 「实体存在」与「实体事实成立」分离：`add_entity` 只建立身份，事实必须由 claim 表达（D01）。

## 6. 环

- `claim → claim`（premises）出现环 → **拒绝整个 patch**（`CYCLE_IN_CLOSURE`）。前提图必须是有向无环。
- `entity.part_of` 等 registry 层声明的 `cycle_policy=forbidden` 谓词在 claim 图层面出现的环，由 G1 拒绝。

## 7. 产物

- `release.closure_refs` = S（有效性闭包）中全部成员（去重、按 kind 分组），写入 `release_members(release_id, member_kind, member_id, member_revision)`；
- `release.counter_binding_ids` = 本 release 涉及的 contradicts 绑定，写入 `release_counter_bindings`；
- `release.advisory_claim_refs` = 只进入 advisory 通道的主张（Q3），写入 `release_advisory_claims`，**不进入** `release_members` 的 published 部分。
- 必须支持 `rebuild_view(release_id)`：仅用 release 行 + closure 成员 + artifact blob 重建视图，不读当前状态（AT-04、WF13）。

## 8. L0 断言

1. 前提环 → `CYCLE_IN_CLOSURE`。
2. 被拒前提的依赖者不在 `release_members`。
3. provisional 实体不出现在默认检索视图（`visibility=published`）。
4. `rebuild_view(R2)` 不包含 R3/R4 的内容。
5. 同一 release 两次重建 byte-equal。
6. 一个带 `contradicts` 绑定的 claim 发布后：`release_counter_bindings` 有行、`rebuild_view(R)` 能列出该反证（CQ14），且该反证**没有**阻断发布（对照：若把它改成 supports 缺失则阻断）。
7. advisory claim 不出现于 `visibility=published` 检索，但出现在 `release_advisory_claims` 与 advisory 视图。