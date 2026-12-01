# ADR-0010：OCP-001 — 启用 realized_via / implemented_by（落地 Q2，修复 F-01）

- 状态：**accepted**（用户 2026-11-30 在本会话确认「选项 A：按 Q2 原意转 active」）
- 类型：OntologyChangeProposal（谓词状态变更，非新增谓词/类型）
- 影响：`spec/v1/ontology/predicates.json`（1.1.0→1.2.0）、`spec/v1/ontology/cq-registry.json`（1.1.0→1.2.0）、`tools/verify-spec.mjs`（cq-integrity 加强）、`adr/0009`（落地补记）、`spec/v1/README.md`、`experiments/exp1/protocol.md`

## 1. 背景（F-01 落地遗漏）

交接核对（2026-11-30）发现：ADR-0009 Q2 行写明「`realized_via`/`implemented_by` 启用；CQ07/CQ08 ready」，`cq-registry.json` CQ07 的 `status_note` 也已写「Q2 已批准…谓词启用」，但 `predicates.json` 中两谓词实际仍为 `status=proposed, pending_decision=DR-A17`。原 `verify-spec#cq-integrity` 只查「谓词已注册」不查「active」，18/18 绿掩盖了该矛盾。

后果：CQ07 的 ready 名不副实——G1 按 registry 拒绝 proposed 谓词，Compiler 无法合法表达「职能→组织模式→组织单元」链。

## 2. 裁决与变更

| 项 | 变更 |
|---|---|
| `realized_via` | `proposed → active`；semantics 去除「待确认」；`pending_decision` 改为 `decision_ref` |
| `implemented_by` | 同上 |
| 逆谓词 `realizes_organization` / `implements_pattern` | **维持 proposed**（仅查询投影用），沿用 `has_statistical_value(active)`/`statistical_value_of(proposed)` 先例；`pred-inverse-status-rule` 记录不失败。启用逆谓词需另行提案 |
| `pending_decisions` | 移除 `DR-A17`（已由 Q2 关闭） |
| `registry_version` | predicates 1.1.0→**1.2.0**；cq-registry 1.1.0→**1.2.0**（CQ07 notes 同步） |
| `verify-spec#cq-integrity` | 加强：**ready CQ 引用的谓词必须 active**（先红后绿：加强后 17/18 失败于 CQ07，修复后 18/18） |

被否决选项（用户裁决）：
- 选项 B：维持 proposed、CQ07 降 partial 并修订 ADR-0009 措辞——被否，Q2 原意即启用。
- 选项 C：本轮不动、登记待决——被否。

## 3. 兼容性说明（spec/v1 README §6 要求）

| 项 | 结论 |
|---|---|
| DDL / migration | **无变更**：ontology 由加载器运行时写入 registry 表，不改表结构 |
| `user_version` | **维持 2**，不递增 |
| 已有 release | 无（尚未有实现与发布）；fixture 不使用这两个谓词，fixture hash 不变 |
| 需重跑的测试 | `verify-spec` 全部 18 项（尤其 pred-inverse-closure / pred-no-wildcard-domain / cq-integrity / pred-inverse-status-rule）；L0-PRED-01/02/04/07/08（P2a 转写时按 registry 1.2.0 装载）；EXP1 实例 schema 校验 |

## 4. 证据

```
# 红（加强断言后、修复前）
$ node tools/verify-spec.mjs
  FAIL cq-integrity — CQ07: ready CQ 引用非 active 谓词 realized_via（status=proposed）
  17 passed, 1 failed   (exit 1)

# 绿（修复后）
$ node tools/verify-spec.mjs
  18 passed, 0 failed   (exit 0)
```

## 5. 残留观察（不在本次变更范围，未改动）

- `pending_decisions` 仍含 `DR-A40`，但 `has_statistical_value` 的 `added_for` 已声明关闭 G-2/IR07/DR-A40——疑似同类落地遗漏，登记待下次核对，不静默修改。
- EXP1 `protocol.md` 附录原写 CQ07 `blocked_by_decision`，随本次同步改为 ready（见该文件变更）。
