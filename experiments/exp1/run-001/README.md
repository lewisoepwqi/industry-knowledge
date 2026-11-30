# EXP1 run-001 — 执行包状态（草案，无研究结论）

> 本目录是 `experiments/exp1/protocol.md` 的执行实例。**当前只有 S01–S03 草案与空账本；S04 及以后未启动；没有任何研究结论、证据或事实性主张。**

## 阶段状态

| 阶段 | 状态 | 产物 | 门禁/检查点 |
|---|---|---|---|
| S01 范围冻结 | **草案**（`draft_pending_H1`） | `s01/research-spec.json`、`s01/budget.json`、`s01/spec-frozen.json` | **H1 待人工确认** |
| S02 存量检查 | 已记录 N/A | `s02/reuse-N-A.md`（`base_release_id=release:empty`，`reuse_rate=null`） | — |
| S03 计划 | **草案**（`draft_pending_H2`），`PLAN_VALID` 已重算 | `s03/plan.json` | **H2 待人工确认** |
| S04 研究 | **未启动** | — | 需 H1+H2 通过 + 凭证（用户环境变量注入） |
| S05–S08 | 未启动 | — | — |

## 关键 hash（可复算）

| 项 | 值 |
|---|---|
| `spec_hash` | `sha256:13b86c27e8ba1103367ea7cc1d98e1715a22430a51c57c77d9a9d2724f431ddc` |
| `budget_hash` | `sha256:9daf03a091163d2a9b1b3b334c6dfccd6b04d443a9440d3aefccfc22c37de5c1` |
| `plan.content_hash` | `sha256:25e51683e35c546b4e4aa70e2b84dc56f1f5bbde8d181cb65d9611bc9a36832d` |

算法：`H('artifact', value) = sha256('dsh-ik:v1:artifact\0' + CJ(value))`，CJ 为 RFC 8785 JCS profile（`contracts/hashes.md`；与 `tools/verify-spec.mjs` hash-vectors 参考实现一致）。

## 复算命令

```bash
node tools/freeze-spec.mjs        # 重新冻结（spec 未变时 hash 不变）
node tools/exp1-plan-check.mjs    # S03 硬校验重算（Σ≤全局 + 最小可行 + CE 覆盖 + 与 spec 一致）
```

## 账本

- `cost-log.jsonl`：空（尚未发生任何外部/模型调用）。
- `handoff-ledger.jsonl`：2 行草案交接记录（S01/S03）。

## 禁止事项（提醒）

- H1/H2 未确认前不得启动 S04；人工决定不得由模型自报（protocol §6）。
- 不得把本目录任何草案内容表述为研究结论。
- 凭证只经环境变量注入，不得写入本目录任何文件。
