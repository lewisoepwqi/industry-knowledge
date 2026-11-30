# Scope 匹配契约（DR-A01 / DR-A02 / DR-C18）

## 1. 唯一枚举

`scope_match ∈ {exact, compatible, partial, unknown, incompatible}`

- 原 `04:47` 的 `applicable` **是本枚举 `compatible` 的别名**，不得作为第六个值出现；旧数据迁移时 `applicable → compatible`。
- `03:87` 的 `binding.scope_match` 使用同一枚举。
- 置信度、理由永远另字段表达，不得出现「0.8 匹配」这类伪数值。

## 2. 逐维判定

输入：claim scope `C`、查询 scope `Q`（用户/客户情境），每个维度 `d` 各有 `status ∈ {specified, any, unknown, not_applicable}` 与 `values[]`（`specified` 时非空）。

```ts
matchDim(Cd, Qd): DimMatch
  if Qd.status == 'unknown' or Qd.status == 'any'          -> 'unknown'      // 查询情境未定，不能声称适配
  if Cd.status == 'unknown'                                -> 'unknown'      // D03：unknown 不是 any
  if Cd.status == 'not_applicable' and Qd.status == 'not_applicable' -> 'exact'
  if Cd.status == 'not_applicable' xor Qd.status == 'not_applicable' -> 'incompatible'
  if Cd.status == 'any'                                    -> 'compatible'   // 明确声明不限：主张覆盖一切查询值
  if setsEqual(Cd.values, Qd.values)                       -> 'exact'
  if subset(Qd.values, Cd.values)                          -> 'compatible'   // 查询情境 ⊆ 主张范围：主张完全适用
  if subset(Cd.values, Qd.values)                          -> 'partial'      // 主张 ⊂ 查询情境：只覆盖一部分，只能作背景/线索
  if disjoint(Cd.values, Qd.values)                        -> 'incompatible'
  else                                                     -> 'partial'
```

**包含方向必须记牢**：`Q ⊆ C` 是 `compatible`（客户情境落在主张声明的范围内）；`C ⊂ Q` 是 `partial`（主张只覆盖客户情境的一部分）。`subset` 与 `setsEqual` 都在**词表祖先闭包**上求值（`Industry` 用 GB/T 4754 层级；`archetype` 用显式多对多，不用层级），词表版本固定于 `taxonomy_versions`。

> P1.0 曾把这两个分支写反，导致 S2 用例（C=医药制造业，Q=制造业）与代码不一致。本版以 S2 的期望为准：**partial**。

`values` 的包含关系按 taxonomy 的**祖先闭包**计算（`Industry` 用 GB/T 4754 层级；`archetype` 用显式多对多，不用层级）。词表版本必须固定（`taxonomy_versions`）。

## 3. 聚合

```ts
matchScope(C, Q):
  dims = 所有已声明维度（含 both-unknown）
  if any(dims) == 'incompatible' -> 'incompatible'
  if any(dims) == 'unknown'      -> 'unknown'        // 保守：任一维未知即整体未知
  if all(dims) == 'exact'        -> 'exact'
  if any(dims) == 'partial'      -> 'partial'
  if any(dims) == 'compatible'   -> 'compatible'
  else                           -> 'unknown'
```

**硬规则**：

- `unknown` **不计覆盖**、不进入默认咨询检索、不得被当作「通用适用」（D03、RP03）。
- `partial` 只可作背景/候选线索，**不计覆盖**（`04:47`）。
- 只有 `exact` 与 `compatible` 可以使 slot 计为 covered。
- 除维度外，`conditions` 必须逐条求值：`exclusions` 命中 → `incompatible`；`all_of` 任一为假 → `incompatible`；`any_of` 非空且全为假 → `incompatible`；字段值未知 → `unknown`。条件字段必须来自 `ontology/condition-fields.json`（未注册 → G1 拒绝）。

## 4. 双时间（DR-A02 / DR-B-N03）

| 参数 | 语义 | 含义 |
|---|---|---|
| `valid_as_of` | 现实有效时间 | 「这条知识描述的是哪一时期的事实」→ 与 `scope.valid_time` 比较 |
| `system_as_of` | 系统时间 | 「在那一刻我们已知什么」→ 只返回该时刻之前已提交的 revision |

- 两个参数可同时给出，语义独立，结果取交集；混用报 `INVALID_QUERY`（AT/AC-A04）。
- `scope.valid_time.status=unknown` 且查询指定 `valid_as_of` → 该维判 `unknown`（不计覆盖）。
- 检索结果必须回传 `matched_revision` 与两个时间戳，便于审计。

## 5. 7 个 L0 用例（`tests/L0.md#scope-match`）

| # | C | Q | 期望 |
|---|---|---|---|
| S1 | industry=specified[医药制造业] | industry=specified[医药制造业] | exact |
| S2 | industry=specified[医药制造业] | industry=specified[制造业]（父类，Q 更宽） | partial（C ⊂ Q） |
| S3 | industry=any | industry=specified[医药制造业] | compatible |
| S4 | industry=unknown | industry=specified[医药制造业] | unknown（**不覆盖**） |
| S5 | industry=specified[煤炭开采] | industry=specified[医药制造业] | incompatible |
| S6 | industry=specified[..]，enterprise_size=unknown | 同 S1 的 Q + enterprise_size 未声明 | unknown（任一维未知即整体 unknown） |
| S7 | conditions.exclusions 命中 | — | incompatible |