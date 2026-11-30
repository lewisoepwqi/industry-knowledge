# 哈希与规范化契约 v1.1（DR-A24 / DR-B03 / DR-M05）

本文件定义四个关键 hash 的唯一算法，并给出**固定测试向量**。实现与本文件不一致时，`L0-HASH-*` 必须失败。

## 1. 规范序列化：RFC 8785 (JCS) + 精确小数扩展

- **默认采用 RFC 8785 JSON Canonicalization Scheme (JCS)**：对象键按 UTF-16 码元升序；无空白；字符串按 JSON 转义；UTF-8 输出。
- **数字受以下约束**（JCS 使用 ECMAScript 双精度序列化，会丢失十进制精确性，因此收紧为「本项目 JCS profile」）：
  1. **整数**：直接输出十进制，禁止 `1.0`、`1e3` 这类等价写法（构造对象时就必须是整数）。
  2. **非整数**：**禁止**用 JSON number 表达。必须写成 `{"$dec":"<十进制字符串>"}`，字符串保留原始十进制表示（含尾随零），序列化为该字符串。
  3. **金额/比率/统计量**一律用 `$dec`，禁止浮点运算后序列化。
  4. `NaN`/`Infinity` 非法。
- 布尔、`null`、字符串、数组、对象按 JCS 处理。
- **数组保序**（不去重、不排序）；**对象键排序**。
- `null` 与「字段缺失」不同：缺失字段不输出；`null` 输出 `null`。
- 时间统一 RFC 3339 UTC（`...Z`）；日期 `YYYY-MM-DD`。

```ts
type Canon = (value: unknown) => Uint8Array   // UTF-8; 实现见 §6 参考实现
```

## 2. 分域哈希

```
H(domain, value) = "sha256:" + hex(sha256( utf8("dsh-ik:v1:" + domain + "\0") || Canon(value) ))
```

`domain ∈ {artifact, patch, op, dependency, subset, scope, policy, manifest, prompt, receipt}`。

分域前缀防止跨用途互换（artifact hash 不能当 patch hash 用）。

## 3. 四个关键 hash 的投影清单

### 3.1 `content_hash`（artifact）

- 输入：payload **原始字节**（不重新序列化），`H("artifact", {bytes_sha256, payload_mime, size_bytes})`。
- 排除：`created_at`、`run_id`、`attempt`、`producer`、任何路径。

### 3.2 `op.payload_hash` / `patch_hash`

```
payload_hash = H("op", payload)
patch_hash   = H("patch", {
  patch_id, base_release_id, schema_version, ontology_version,
  predicate_registry_version, policy_hash, release_kind,
  operations: sort_by_op_id([{op_id, kind, target_id, expected_revision, payload_hash, depends_on_op_ids}]),
  dependencies
})
```

- 排除：`created_at`、`frozen_at`、`run_id`、`parent_patch_id`、`conflict_report_id`。
- op 按 `op_id` 字典序排序（执行顺序不影响 patch 身份）。

### 3.3 `approved_subset_hash`（幂等键组成）

```
approved_subset_hash = H("subset", {
  patch_hash, base_release_id, policy_hash,
  approved: sort_by_op_id([{op_id, payload_hash}])
})
```

- 排除：verdict 顺序、decision 顺序、审核时间、审核人。

### 3.4 `dependency_hash`（审核复用 / WF14）

**包含**（全部）：

```
claim_id, revision, claim_type, polarity, modality, causal_claim,
expression(Canon),                      // triple 或 template（含 slots）
scope_id, scope_hash,
scope.valid_time.{status, valid_from, valid_to, knowledge_cutoff},   // 知识有效时间（P1.1 新增）
lifecycle.effective_from, lifecycle.effective_to,                     // 语义有效期（P1.1 新增）
evidence_bindings[].{binding_id, revision, evidence_id, relationship, directness, scope_match},
evidence_bindings[].snapshot_content_hash,
derivation.method, derivation.premises[].{claim_id, revision, dependency_hash},
derivation.inference_id, derivation.generalization_warrant,
statistical_basis, normative_basis,
ontology_version, predicate_registry_version
```

**排除**（治理状态，不改变语义身份）：`lifecycle.status`、`lifecycle.maturity`、`lifecycle.published_release_id`、`recorded_at`、`created_at`、`research_run_id`、`notes`、审核人、任何 verdict。

> 说明：`valid_time`/`effective_*` **必须进入**依赖 hash —— 一段知识「有效期」变化会改变它的适用范围，属于语义变化；而 `status`/`maturity` 是治理状态，变化不应使审核失效。

审核复用：

```
reuse_allowed(review, claim) ⇔
    review.dependency_hash == dependency_hash(claim)
  ∧ review.policy_hash     == current_policy_hash
  ∧ review.base_release_id == current_base_release_id
  ∧ no_staleness_event(claim)
  ∧ (review.expires_at == null ∨ now < review.expires_at)
```

### 3.5 `manifest_hash`（release）

`H("manifest", {release 字段去掉 published_at/manifest_hash, closure_refs, claim_revision_refs, counter_binding_ids, advisory_claim_refs})`

## 4. 其余受管 hash

| hash | 定义 | 用途 |
|---|---|---|
| `scope_hash` | `H("scope", scope 去掉 scope_id)` | 依赖 hash、复用判定 |
| `policy_hash` | `H("policy", 规范化策略文档)`（内容寻址） | 审核复用、幂等键、G5 |
| `prompt_bundle_hash` | `H("prompt", {role, prompt_version, system_prompt_sha, tool_schema_sha})` | artifact envelope |
| `denominator_hash` | `H("subset", sorted(applicable_required_slot_ids) + spec_revision)` | 跨 run 覆盖度可比 |
| `receipt.payload_digest` | `H("receipt", {patch_hash, approved_subset_hash})` | 幂等内容比对 |

## 5. 固定测试向量（必须逐字匹配）

规范串与 hash（全部 `domain = "test"`）：

| ID | 输入对象 | 规范串 | 期望 hash |
|---|---|---|---|
| TV1 | `{"b":2,"a":1}` | `{"a":1,"b":2}` | `sha256:1ef1cbf7f5eacb154dccb401f266c0dbcc7a01e6114782c85762cc8ef5b3c95f` |
| TV2 | `{"a":1,"b":null}` | `{"a":1,"b":null}` | `sha256:38221f519dd6f4204827f5e16d020cefd5f487ff296898d67cd1888d3cca44e6` |
| TV3 | `{"a":1}` | `{"a":1}` | `sha256:307aa7035b21638b9b17ad6bd61083f9382ff46eb2618e9b73741b481b1832b9` |
| TV4 | `{"$dec":"0.10"}` | `{"$dec":"0.10"}` | `sha256:d5f30d0e482cc3725c57993696cc3e49479804d3df132a394dbc32948dc41902` |
| TV5 | `{"$dec":"0.1"}` | `{"$dec":"0.1"}` | `sha256:1006396d9cd53a60fa0fa4f943be0c8a55d37d9a70db9761279967a9d48706de` |
| TV6 | `{"name":"医药制造业"}` | `{"name":"医药制造业"}` | `sha256:57b211bfd5a06d80072a41a6d3017eff32e0e7febee38aa70a6272cd855561df` |
| TV7 | `[1,2]` | `[1,2]` | `sha256:087adc23b1c504453a87ff97298b948652b20f4ebf73e6ee94a5974d9601fc06` |
| TV8 | `[2,1]` | `[2,1]` | `sha256:900247e96279489719f80e7b9c4ee15586560a80033219bd6639cd168f609f4e` |

不变量（由向量推出）：

- TV1 = 键序无关；TV2 ≠ TV3（`null`≠缺失）；TV4 ≠ TV5（精确小数保留尾随零）；TV6 = UTF-8 原样传递；TV7 ≠ TV8（数组保序）。

## 6. 参考实现（Node，供测试与实现对照）

```js
import { createHash } from 'node:crypto'

function canon(v) {
  if (v === null) return 'null'
  const t = typeof v
  if (t === 'string') return JSON.stringify(v)
  if (t === 'boolean') return v ? 'true' : 'false'
  if (t === 'number') {
    if (!Number.isInteger(v)) throw new Error('非整数必须用 {"$dec":"..."} 表达')
    return String(v)
  }
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'
  const keys = Object.keys(v).sort()           // UTF-16 码元序
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
}

export function H(domain, value) {
  const bytes = Buffer.from('dsh-ik:v1:' + domain + '\0' + canon(value), 'utf8')
  return 'sha256:' + createHash('sha256').update(bytes).digest('hex')
}
```

## 7. L0 断言

| ID | 断言 |
|---|---|
| L0-HASH-T1 | TV1–TV8 全部逐字匹配 |
| L0-HASH-T2 | 非整数 JSON number 输入 → 抛错（禁止隐式浮点） |
| L0-HASH-T3 | 仅改 `created_at`/`research_run_id`/`notes` → `dependency_hash` 不变 |
| L0-HASH-T4 | 仅改 `binding.relationship` → `dependency_hash` 变化 |
| L0-HASH-T5 | 仅改 `scope.valid_time.valid_from` → `dependency_hash` 变化（P1.1 新增） |
| L0-HASH-T6 | op 顺序互换 → `patch_hash` 不变 |
| L0-HASH-T7 | 同字节不同 domain → 不同 hash |