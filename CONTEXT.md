# 行业知识生产

行业知识资产按原文证据、统计主体和适用范围组织。系统的目标不是“回答问题”，而是把可复核的事实沉淀成可版本化、可复用的知识资产。

## 核心概念

**知识库 / 工作区**
一个 SQLite 库对应一个工作区（`workspace:<id>`）。正式库默认在 `$DSH_HOME/data/industry-knowledge/<profile>/knowledge.sqlite`；演示库只用于界面或测试。

**主张（claim）**
一条可复核的事实陈述，带类型、情态、范围和证据绑定。生命周期为 `pending_review` → `published` 或 `rejected`；发布后进入不可变 release。

**证据（evidence）**
来自原件或网页的短引文，绑定到 source/snapshot，并记录引文哈希、定位和核验状态。主张对外引用前必须有证据。

**发布版本（release）**
一次不可变的知识快照，按 `release:<workspace>.<seq>` 命名。`current_release` 指向当前版本；历史版本可重建、可对比、不可原地修改。

**待审 / 已驳回**
`pending_review` 是研究产出但未经人工签字的状态；`rejected` 表示证据不足、口径不符或内容错误，不能引用为已核验事实。

**实体（entity）**
企业、组织等可识别对象，带类型、规范名称和 revision。实体可以与主张的范围维度关联；只有随 release 发布的实体才计入面板实体数。

**范围（scope）**
主张适用的主体、时间和条件，例如“某企业 2024 年”“合并口径”。范围不同不一定是矛盾，可能只是口径不同。

**缺口（gap）**
公开资料无法回答的问题，或需要访谈/原件补证的事项。缺口是研究输入，不是失败。

**交付物（deliverable）**
面向客户的简报或报告，正文、版本、引用主张和核验状态登记在知识库；本地 Markdown 只是工作副本。

**研究请求（research request）**
一次交互研究的幂等单元，带 requestKey、租约、attempt 和回执；重复请求不会重复写入。

**真人审核**
页面签字通过 owner Remote 绑定当前登录用户，写 `web_ui` / `session_principal` / `agent_capable_channel`，不冒充 `verified_human`。只有本地交互式终端通道（`tools/ik-review.mjs`）能产生 `verified_human`。HTTP 与 Agent 可调用通道不能自证真人。

## 纪律

- 先有证据，再有主张；先审核，再发布。
- 交付物必须能回链到具体主张和 release。
- 变更历史 release 只能通过新 release，不能原地改。
