# L0 证据：schema 元校验与实例校验（2026-11-30 实测）

本文件记录 `spec/v1/schemas/` 的**真实运行证据**，用于 P1 退出判据中的「schema 通过 L0」一项。
运行环境：Python `jsonschema 4.10.3`（Draft 2020-12）。Node `24.19.0` 用于 JSON 解析与 migration 执行。

## 1. 元校验：7 个 schema 均为合法 JSON Schema 2020-12

```
$ python3 -c "from jsonschema import Draft202012Validator; ... check_schema(每个文件)"
schema-ok  claim.schema.json
schema-ok  common.schema.json
schema-ok  evidence.schema.json
schema-ok  patch.schema.json
schema-ok  release.schema.json
schema-ok  research.schema.json
schema-ok  scope.schema.json
checked 7 bad 0
```

## 2. 实例校验：claim.schema.json

| 用例 | 输入 | 期望 | 实测 |
|---|---|---|---|
| CH-1 | 合法 descriptive claim（`executes` + enterprise scope + direct_extraction + candidate/K0） | 通过 | **VALID** |
| CH-2 | `claim_type=statistical` 但无 `statistical_basis` | 拒绝 | **rejected**（IR07 / DR-A03） |
| CH-3 | `claim_type=normative` 但无 `normative_basis` | 拒绝 | **rejected**（fixture C10 / DR-A03） |
| CH-4 | `expression.kind=triple` 同时携带 `slots` | 拒绝 | **rejected**（oneOf 互斥 / DR-A32） |
| CH-5 | `lifecycle.status=published` 且 `maturity=K0` | 拒绝 | **rejected**（DR-A09 / Q4 建议默认） |

## 3. 实例校验：scope.schema.json

| 用例 | 输入 | 期望 | 实测 |
|---|---|---|---|
| SC-1 | industry=unknown / archetype=specified / jurisdiction=specified，conditions 三键齐全 | 通过 | **VALID** |
| SC-2 | `status=specified` 但 `values=[]` | 拒绝 | **rejected**（空数组不得表示 any 或 specified） |
| SC-3 | `conditions` 缺 `any_of`/`exclusions` | 拒绝 | **rejected** |

## 4. 实例校验：evidence.schema.json#/$defs/evidence_binding

| 用例 | 输入 | 期望 | 实测 |
|---|---|---|---|
| EB-1 | 合法绑定（supports/direct/exact/assessed_at） | 通过 | **VALID** |
| EB-2 | `relationship=irrelevant` | 拒绝 | **rejected**（DR-A10：移出绑定枚举） |
| EB-3 | `scope_match=applicable`（旧枚举） | 拒绝 | **rejected**（DR-A01/C18：统一为 compatible） |
| EB-4 | 缺 `binding_id` | 拒绝 | **rejected**（DR-A24） |

## 5. Migration：空库可执行、约束生效

```
$ node -e 'db.exec(readFileSync("spec/v1/migrations/001_init.sql","utf8"))'
user_version  {"user_version":1}
tables        41

$ insert workspaces(ws1) + events(ev1)
$ update events set event_type=... where event_id='ev1'
blocked: UPDATE | events 是 append-only：禁止 UPDATE（migration 001 / WF03）
$ delete from events where event_id='ev1'
blocked: DELETE | events 是 append-only：禁止 DELETE（migration 001 / WF03）
rows: 1
```

## 6. 谓词 registry 闭合

```
$ node -e '...inverse 双向检查...'
predicates: 62   unique: 62   inverse issues: 0
```

## 7. 仍未验证（必须带入 P1 剩余任务）

- `patch.schema.json` / `release.schema.json` / `research.schema.json` 的实例级校验（依赖 fixture，待 `tests/L0.md` 落地）。
- Google/Ajv 之外的实现一致性（`format` 断言在 Python 与 Node 实现中可能不同；L0 需固定使用一种校验器）。
- `format: date-time` 的实际严格性（jsonschema 默认不校验 format，除非启用 `format_checker`）；L0 必须启用 `FormatChecker`。
- migration 在**文件型**库（非 `:memory:`）上的 WAL 行为与 `busy_timeout`。

以上四项已写入 `plan.md` P1-02/P1-05 的验收补充。