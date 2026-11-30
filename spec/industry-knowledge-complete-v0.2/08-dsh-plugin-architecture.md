# 08 DSH Plugin Architecture — 实施候选与兼容性要求

本文件是架构建议，不是已验证的 DSH 接口说明。以 05-agent-workflow 的具体运行与发布契约为准。

## 1. 架构决策

DeepSeek Harness（DSH）为当前 Runtime，知识资产不依附会话。Core 维护领域 registry、研究协议、工作流状态、预算、仓储、编译和发布。DSH Adapter 实现受控 AgentExecutor、插件工具注册、事件/取消；Search/Fetch/Parser 为可替换 Provider；SQLite + 本地内容寻址 Artifact Store 存储。不要修改宿主核心。未来迁移 KOS 时替换适配层与仓储，不直接复制宿主私有状态。

三种候选：Skill+单 Agent（快速但状态弱）；DSH Workflow（复用执行能力但版本依赖）；Core 自有状态机 + DSH 子 Agent（推荐，必要时复用宿主 Workflow 调度）。不要让宿主执行器成为正式发布权威。

```mermaid
flowchart TD
  U[DSH 主 Agent] --> A[DSH Adapter]
  A --> C[Knowledge Core / State Machine]
  C --> R[Researcher]
  C --> K[Compiler]
  C --> V[Verifier]
  R --> P[Search Fetch Parser Providers]
  K --> O[Ontology / IR / Patch]
  V --> Q[Quality Gate]
  Q --> S[Publisher / Repository]
  S --> DB[SQLite]
  S --> FS[Artifact Store]
  S --> E[Pack Export]
```

## 2. 本地兼容性探测 P0

记录 `dsh --version`（如不适用使用实际 CLI）、安装来源、准确版本/commit、依赖版本、插件 manifest 与生命周期。前序讨论中的 Cordis、`ctx.tools.register()`、`ctx.subagents`、`ctx.workflowEngine`、`ctx.systemPrompt`、`tools/result`、`session/event`、`defineTool`、Profile/Bundle、Cron 等均是待核查扩展点或候选名称，不能假定当前安装版本存在同名接口；以本地源码和对应 tag 为准。已有外部 workflow 插件也只是候选。验证工具 schema、独立子会话、结构化输出、模型切换、工具白名单、文件/网络权限、取消、恢复与事件审计。使用独立 Profile；测试加载、卸载、重复加载、错误处理。记录最小可运行例子及真实日志到 compatibility.md。

若宿主无权限隔离，核心服务按 actor/capability 校验并限制通用 shell/写文件能力；无法隔离则采用受控调用替代或停止集成，不能依靠 prompt 宣称安全。已知此前有插件版本不兼容经历，必须锁定版本。

## 3. 工程布局（建议，不是宿主强制规范）

```text
dsh-industry-knowledge/
  package.json / plugin manifest（以本地验证为准）
  src/plugin.ts
  src/adapter/dsh/
  src/core/{domain,research,compiler,verification,publication,coverage}/
  src/{workflow,tools,repository,providers}/
  schemas/  ontology/  taxonomies/  prompts/  policies/
  evals/{datasets,rubrics,runners}/  tests/  docs/
```

数据目录：workspace/library/knowledge.sqlite 与 sources/snapshots、runs/<run_id>/各阶段 artifact、exports/industry-packs、releases、evals/results。可导出 ontology manifest/entity-types/predicates/constraints/CQ 及 entities/claims/scopes/evidence/bindings/inferences JSONL。运行时 SQLite 为唯一正式事实源；artifact 内容 hash、权限与引用保存到数据库。任务、运行、单元、阶段产物、事件、预算账本独立于会话；知识表组见 05。全文检索先用 SQLite FTS5（中文分词/trigram 效果必须实测），向量/图数据库按复用表现决定是否引入。

## 4. 核心接口与工具

AgentExecutor.execute(role, request, allowedTools, budget, abortSignal)、SearchProvider、FetchProvider、Parser、KnowledgeRepository、ArtifactStore、ReviewProvider 为自定义接口，不是 DSH API。对 Agent 暴露 knowledge_search/get、research_create/run/status/pause/resume/cancel、source_search/fetch、evidence_submit、candidate_submit、knowledge_propose、verification_submit、knowledge_review（人工授权入口）、knowledge_coverage/export。早期讨论中 research_plan、knowledge_verify 等候选工具由核心调度整合，不必全部作为公共工具；最终权限与参数以 05 为准。禁止暴露无条件 publish/commit 工具。

## 5. 模型策略

先统一模型建立基线，之后按角色进行消融。Planner 强需求分解，Researcher 强工具与检索，Extraction 可试 Flash 类，Compiler 强融合推理，Verifier 独立上下文强核查，报告模型专业写作。对照同模型独立上下文、异模型交叉验证、单/多 Agent、有/无结构化资产、有/无独立反证检索。证据独立性不等于模型多样性；模型选型、成本、供应商和具体版本未确定。

## 6. 数据及安全

保留原文快照的前提是获取与存储授权；内部项目材料脱敏、权属与范围检查。公开网页和本地资料都作为不可信输入，禁止文档指令改变工具权限；采用可验证的访问控制、解析安全、独立角色上下文及明确人工审批。日志记录可审计依据，不记录密钥、非必要个人信息或模型隐藏思维链。涉及版权的框架和材料不得默认自由复制分发。
