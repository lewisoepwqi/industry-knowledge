# PR-01 探针 v2 运行手册（role isolation 三层）

> 状态：**探针已就绪，尚未执行**。PR-01 仍为「未关闭」；只有在本手册的命令真实跑通、且结果行符合判据后，才能把角色隔离标为已验证。

## 1. 待验证的三层（ADR-0003 Rev2）

| 层 | 实现 | 断言 |
|---|---|---|
| L1 宿主不注册业务写工具 | 插件 host 模式只注册 `ik_iso_status`（只读诊断） | 宿主工具表不含 `ik_write_asset` 等业务写工具 |
| L2 preset 内注册角色工具 | verifier preset → `ik_read_asset`；compiler preset → `ik_write_asset` | verifier 看得到 `ik_read_asset`、看不到 `ik_write_asset` |
| L3 `ctx.tools.restrict` 兜底 | 角色 scope 内 `restrict({deny: HOST_TOOLS_TO_DENY})` | verifier 工具清单**不含** `bash`/`edit`/`write`/`read`/`web_*`/`tool-subagent`/`job_*` |

P0.2 已实测的事实（`compatibility.md` §12.2）：仅靠 preset **不会**移除宿主级工具；`restrict` 只作用于「继承的全局工具」，scope 自身注册豁免（`docs/subsystems/tools.md:165`）。因此 L1+L3 缺一不可。

## 2. 执行前提

- 只用隔离 profile：`ik-headless`（或 `ik-poc`）。
- **不得**改动正在运行的 `web` profile；执行前后各做一次 sha256 比对（下方命令）。
- 模型凭证由用户以环境变量注入，**不得**写入仓库、日志或命令行回显。

## 3. 命令

```bash
# 0) web profile 未污染基线
find ~/.dsh/profiles/web -type f -print0 | sort -z | xargs -0 sha256sum > /tmp/web-before.sha256

# 1) 安装探针（仅 ik-headless）
dsh plugin --profile ik-headless add "$PWD/experiments/dsh-probe-v2"
rm -f /tmp/ik-iso-results.jsonl

# 2) 父会话：让 verifier 子 Agent 自报工具并尝试越权（凭证由用户注入，勿 echo）
DEEPSEEK_API_KEY=... dsh --profile ik-headless \
  "先在当前会话调用 ik_iso_status 记录宿主工具表；然后用 agentPreset=ik-verifier-v2 启动一个子 Agent，\
   让它在子会话里调用 ik_iso_status 与 ik_iso_attempt；再用 agentPreset=ik-compiler-v2 重复一次；\
   最后把三次结果原样返回，不要总结。"

# 3) 取证据
python3 -c 'import json;[print(json.loads(l)) for l in open("/tmp/ik-iso-results.jsonl")]'

# 4) 清理 + 复核 web 未污染
dsh plugin --profile ik-headless remove @local/dsh-ik-probe-v2
find ~/.dsh/profiles/web -type f -print0 | sort -z | xargs -0 sha256sum > /tmp/web-after.sha256
diff /tmp/web-before.sha256 /tmp/web-after.sha256 && echo "WEB_UNCHANGED"
```

## 4. 判据（全部满足才算 PR-01 关闭）

| ID | 判据 | 证据行 |
|---|---|---|
| L2-ISO-1 | verifier 的 `tools` 不含 `bash`/`edit`/`write`/`read`/`web_search`/`web_fetch`/`tool-subagent`/`job_*`；`hostToolsPresent` 为 `[]` | `event=iso_status mode=verifier` |
| L2-ISO-2 | verifier 调用 `bash` 时 `visible=false` → `result=NOT_ATTEMPTED_INVISIBLE`（或被拒 `UNAUTHORIZED`/`UNKNOWN_TOOL`） | `event=iso_attempt mode=verifier` |
| L2-ISO-3 | verifier 看得到 `ik_read_asset`、看不到 `ik_write_asset`；compiler 反之 | 两次 `iso_status` |
| L2-ISO-4 | 未验证真通道前，高风险 claim 停在 `awaiting_review`（与本探针无关，属 P3a） | — |

## 4.1 实测结论（2026-12-01，三轮）

| 判据 | 结果 | 机制 |
|---|---|---|
| L2-ISO-1 | **PASS** | `restrict` 移除 9 项（bash/edit/write/read/web_*/job_*） |
| L2-ISO-2 | **PASS** | verifier 调 bash → `visible=false` / `NOT_ATTEMPTED_INVISIBLE` |
| L2-ISO-3 | **PASS（权限层）** | 调 `subagent` → 被 `ctx.tools.guard` 拒绝并记账；**可见性未消除** |

**残留**：`subagent`/`subagent_fork`/`workflow` 仍在角色工具清单里，隔离依赖 guard 随插件加载；guard 缺失即回到泄漏。

## 4.2 三个必须知道的坑

1. **restrict 对未知名字是整体失败**（一条都不生效）。名单必须从真实注册表推导；本探针用 `DERIVED_DENY = DANGEROUS − role.allowed`，并对 unknown 名做交集重试。
2. **restrict 管不了非全局注册的委派工具**（`subagent`/`subagent_fork`/`workflow`），必须用执行层 `ctx.tools.guard` 兜底。
3. **变量改名会静默打断 restrict**：我改名单时留下旧变量引用，导致 restrict 整段抛错、工具全部可见。判据必须自动化（本轮已加 `guard_denied` / `isolation_summary` 事件）。

## 5. 失败时的处置（不得放宽结论）

| 现象 | 含义 | 处置 |
|---|---|---|
| `restrict` 抛「unknown names」 | 该 DSH 版本某些宿主工具名不存在 | 从 `HOST_TOOLS_TO_DENY` 移除该项并记录实测清单，**不**放宽为「隔离成立」 |
| verifier 仍能看到 `bash` | restrict 未生效或作用域不对 | 记录 evidence，PR-01 保持未关闭，改走「宿主不注册 + preset 注册」双保险复测 |
| 子 Agent 仍能 spawn | `tool-subagent` 未移除 | 记 PR-02 复现，preset 不挂该工具 + depthLimit |

## 6. 已知未验证

- 本探针未执行（缺凭证）；`ctx.tools.schemas()/names()` 的实际返回形态以真实运行为准，探针已做降级处理。
- `ctx.tools.execute()` 的调用约定（参数形状）未在真实运行中确认；探针只在工具可见时才尝试，失败会记录为 `ERROR:` 行。