# P2-6 · PoC 第一阶段端到端走查报告

- 日期：2026-12-03
- 依据：[P0-3 验收脚本](p0-3-poc-verification-script.md)、[PoC 任务清单](ai-native-task-breakdown.md)
- 结论：**通过**。已修复 2 项走查卡点，自动化两轮闭环走查（[poc-walkthrough.mjs](../../tools/poc-walkthrough.mjs)）与全仓检查（`npm run check`）全部通过。

---

## 1. 走查前发现并修复的 2 个关键卡点

1. **宿主默认对话缺少闭环工具引导（[index.mjs](../../src/plugin/index.mjs)）**
   - **现象**：之前只有 `ik-consulting` preset 的 Prompt 里写了“先检索 → 用判断卡呈现 → 缺口走预览”，默认 `host` 对话会话里的 Agent 只看到普通工具描述，容易绕过判断卡或直接总结。
   - **修复**：强化 `knowledge_search`、`render_judgment_card`、`knowledge_research` 的工具 `description`，在工具协议层直接约束默认工作流（先查 `includePending: true` → 呈现带引用校验的判断卡 → 缺口先 `preview` 再 `execute`）。

2. **会话头状态条暴露内部版本号且不反映待审沉淀（[api.mjs](../../src/ui/api.mjs)、[integrations.jsx](../../src/client/integrations.jsx)、[locales.js](../../src/client/locales.js)）**
   - **现象**：原 `HeaderStatus` 显示 `IK · genesis · 0`，既暴露了 `genesis` 等内部术语，又无法体现刚研究沉淀出来的 `pending_review` 知识数量。
   - **修复**：`/api/ik/status` 新增 `pendingClaimsCount`；`HeaderStatus` 升级为可读的知识边界胶囊（中文：`行业知识 · {count} 已核` + 有待审时追加 `· {count} 待审`；英文对应）。

---

## 2. 自动化端到端走查结果（`node tools/poc-walkthrough.mjs`）

在临时隔离 SQLite 库（不触碰日常 `web` profile 与 3080 端口）上，挂载真实的 `lib/client.js` 与 `src/plugin/index.mjs` 完成两轮走查：

| 轮次 | 验证点 | 结果 |
|---|---|---|
| **Turn 1** | 初始检索 `knowledge_search(includePending: true)` 无命中 | ✅ |
| **Turn 1** | `knowledge_research(mode: 'preview')` 生成计划预览（`willAutoPublish: false`）且 `ToolView` 正常渲染 | ✅ |
| **Turn 1** | `knowledge_research(mode: 'execute', confirmed: true)` 写入 `pending_review` 草稿 + 证据绑定 | ✅ |
| **Turn 1** | `GET /api/ik/status` 返回 `pendingClaimsCount: 1`；`GET /api/ik/runs/active` 返回 `stage: 'completed'` | ✅ |
| **Turn 2** | 再次 `knowledge_search(includePending: true)` 立即命中 Turn 1 沉淀条目 | ✅ |
| **Turn 2** | `render_judgment_card` 传入 `status: 'verified'` 时被核心层自动降级为 `pending_review`，且 `ToolView` 正常渲染 | ✅ |
| **Turn 2** | `GET /api/ik/claims?claimId=...`（右栏）与 `GET /api/ik/claims?includePending=true`（主面板）均返回完整主张与引文 | ✅ |

---

## 3. 在真实 DSH 界面做人工目视确认（可选）

如需在日常 DSH 浏览器界面体验最新改动：
1. 重启 DSH Host 进程，使其重新加载最新构建的 `lib/client.js` 与插件代码；
2. 打开一个普通对话，按 [P0-3 验收脚本](p0-3-poc-verification-script.md) 输入两轮咨询问题，即可在界面上观察研究计划预览卡、阶段进度、判断卡「看原文 / 去补」、右栏「复制引文」及主面板状态筛选。
