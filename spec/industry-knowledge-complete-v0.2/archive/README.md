# Industry Knowledge Engine POC — 研究生产规格包 V0.2

日期：2026-11-30；状态：拟定实施基线，需本地 Agent 对抗审查后冻结。

## 目标
在 DeepSeek Harness（DSH）上以独立插件验证行业管理知识的生产、验证、增量积累与复用。不是一次性研究报告生成器，不是完整 KOS 产品。DSH 为运行时，核心协议不依赖宿主私有接口。

## 已确认的不可擅自改变的决策
D01 Claim-centric：可验证业务事实以主张为最小单位；关系图为已发布主张的投影。D02 EnterpriseArchetype 为参考模型主要适用对象；行业为分类入口，经营原型可跨行业。D03 Scope 为一等对象；未知不等于任意。D04 EvidenceBinding 记录支持、反驳、限制等多对多关系。D05 SourceSnapshot 保留具体来源版本。D06 Inference 记录前提版本、推理方法、假设和限制。D07 ReferenceModel 为版本化知识组合，不是独立事实源。D08 Minimum Viable Ontology，按能力问题演进，不一开始实现全部候选类型。

三种生产入口：需求、知识缺口、项目实践；首期跑通需求入口，再加入其他入口。领域主链：价值链/环节—业务能力—流程/活动—组织职能/单元—岗位角色/职责—人员胜任力。不得将组织职能等同于部门、角色等同于实际岗位或行业分类等同于经营原型。

## 文件
- `04-research-protocol.md`：研究任务、检索、证据、停止与覆盖协议。
- `05-agent-workflow.md`：状态机、数据契约、工具、存储、发布及运行时适配。
- `06-agent-prompts.md`：主 Agent、Researcher、Compiler、Verifier 的基础提示词与调用规则。
- `07-acceptance-spec.md`：验收测试、对照实验、实施顺序。
- `HANDOFF.md`：交给本地开发 Agent 的启动指令。

## 规范用语与边界
MUST（必须）是发布或验收约束；SHOULD（建议）需记录偏离原因；MAY（可选）。示例数据均为构造测试样本，不代表真实行业结论。数值预算、阈值是初始可配置实验默认值，不是已验证最优值。本文是实施规格而非已经通过测试的代码或完整机器可执行 JSON Schema；开发方须将契约落实为 JSON Schema/类型、迁移及测试。发现冲突时优先保护证据真实性、隔离和版本一致性，不默默改动已确认决策。

## 外部参考（借鉴方法，不表示医学标准合规）
- Cochrane Handbook Ch.2：研究问题与范围 https://www.cochrane.org/authors/handbooks-and-manuals/handbook/current/chapter-02
- Cochrane Handbook Ch.4：多源检索和筛选 https://www.cochrane.org/authors/handbooks-and-manuals/handbook/current/chapter-04
- Cochrane Handbook Ch.21：持续更新 https://www.cochrane.org/authors/handbooks-and-manuals/handbook/current/chapter-21
- PRISMA 2020：筛选数量及排除理由 https://pmc.ncbi.nlm.nih.gov/articles/PMC8005925/
- DSH Architecture（master，接口以本地锁定版本为准） https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md
- DSH Extension Cookbook https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/extension-cookbook.md
- DSH 外部工作流插件（可选评估，不设为依赖） https://cordis.run/en/plugins/dsh-external-workflow
