# STATUS.md — 当前状态快照

- 记录时间：2026-12-04（Asia/Shanghai）
- 分支：`main`（本地与 `origin/main` 已同步到 `c265ede` 之后的文档提交）
- 用途：仓库唯一活状态快照；动态数字以本文件为准，历史流水见 [归档](docs/history/status-2026-12-03-archive.md)

## 当前阶段

行业知识资产建设已从实验阶段进入“真实研究闭环”阶段。插件具备：零配置正式库、安全升级、交互研究幂等、默认自动沉淀、实体归一、真人审核和交付物资产化。

## 正式知识库（profile `web`）

| 项 | 数值 |
|---|---|
| 路径 | `~/.dsh/data/industry-knowledge/web/knowledge.sqlite` |
| schema | v12（正式库待升级到 v15） |
| 当前版本 | `release:workspacedefault.r6` |
| 已发布主张 | 15 |
| 待审 | 0 |
| 已驳回 | 4 |
| 已发布实体 | 8（6 企业 + Metric + Control） |
| 交付物 | `deliv:c378ef3a4420` v2，引用 13 条主张 |

## 优化批次

| 阶段 | 状态 | 内容 |
|---|---|---|
| W0 | ✅ | 下线 `/ik` 旧页；`/api/ik` 迁至 `http-api.mjs`；仓库卫生 |
| W1 | ✅ | 零点击默认库、effective.json、预检/备份/单事务升级、维护错误态 |
| W2 | ✅ | requestKey 幂等、租约与 attempt、回执同事务、进度查询、历史版本可见性 |
| W3a | ✅ | HTTP 审核关闭；本地 TTY 审核唯一 `verified_human` 通道 |
| W3b | ✅ | 默认自动沉淀、结构化 findings、四类判定、额度占位、重复证据追加 |
| W3c | ✅ | 交付物/版本/引用主张三表；`deliverable_save` 与本地登记命令 |
| W4 | ✅ | 研究路由护栏（提示词层）与去内部化 |
| W5 | ✅ | 抓取失败结构化缺口、批量检索、PDF 状态细分 |
| W6 | 🔄 | 文档/指标/本体激活完成；K02 与成本指标待办 |
| W7 | ✅ | 主面板信息架构重设计三批完成；页面签字、右栏审核台、跨批次缺口汇总与真实覆盖率 |
| W8 | ✅ | 证据纪律（v13 迁移：三层分类/阅读深度/时效/同源标记）、交付物纠错反向传播与 `client_ready` 对外放行预检 |
| W9 | ✅ | 研究方法论引擎（v14 迁移：边界/反误区卡、冲突台账、多视角规划、对抗式 Critic、DRL 导出与客户内部资料安全导入） |
| W10 | ✅ | 轻量实体关系图谱（v15 迁移 + 递归 CTE/Mermaid）、三类咨询模板与单文件 HTML 研报渲染、研究成本与效能可观测（未知记 NULL） |

计划与验收：[docs/planning/optimization-plan-2026-12.md](docs/planning/optimization-plan-2026-12.md)
## 首轮真实研究

主题：松鹤免疫及可比 CAR-T 企业的流程体系与组织治理。4 次研究请求、17 条主张 → 13 条发布、4 条驳回；6 个实体；1 份交付物 v2。指标见 [docs/metrics/2026-12-03-songhe-run.md](docs/metrics/2026-12-03-songhe-run.md)。

## 验证

- `npm run check`：**443/443 测试、110/110 spec**；Client 新鲜度通过；打包验证通过
- 交付物预览真实宿主验证：9/9；概览与列表均可打开指定版本正文，并返回列表。
- 第三批真实宿主验证：13/13；历史演示库 22 个去重问题，最近一批 7 个，5 个研究问题有证据；批次覆盖率随所选研究记录切换。
- 真实宿主冒烟：零点击建库、6 个 API 200、重启持久化；3080 当前读取 r6；见 [证据](experiments/ui-probe/evidence/ik-smoke-20261203.md)

## 未完成 / 风险

- 松鹤「港澳台法人独资」仍缺可抓取的工商原始文件。
- 9 条历史主张的审核记录为 W3a 之前的 `unverified`；本地 TTY 新审核为 `verified_human`，页面签字为 `agent_capable_channel`。
- 工时、token、货币成本和客户采纳尚未记录；K02 召回基线未重跑。
- W1b 源库已归档但未合并（单工作区模型）；W4 运行时强制禁止文件访问延后；W5 已决定继续拒绝 3xx 跳转。
- 主面板与右栏审核台已完成真实宿主点测；完整业务真人验收仍待。

## 入口

- 真实使用：[docs/USAGE.md](docs/USAGE.md)
- 安装：[docs/INSTALL.md](docs/INSTALL.md)
- 文档导读：[docs/README.md](docs/README.md)
- 术语：[CONTEXT.md](CONTEXT.md)
- 人工审核：页面签字，或终端 `node tools/ik-review.mjs --db <db> --workspace <id> --list`
- 交付物登记：`node tools/ik-deliverable.mjs --db <db> --workspace <id> --title <t> --file <md>`
