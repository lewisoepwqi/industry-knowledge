# Industry Knowledge Engine — 完整项目规格库 V0.2

2026-11-30 | 面向中大咨询的行业管理知识与咨询能力引擎 | DSH 插件 POC

## 目的与状态

本包汇编从原始需求、跨领域调研、产品方向确认、领域本体和 Knowledge IR 到 Research Protocol、Agent Workflow、Agent Prompts、验收与实施交接的全部实质性设计。用户已确认 PD01–PD05、DSH 插件先行（调整 PD06）、D01–D08。其余为待本地审查和验证的实施建议。未实现或测试插件，不代表真实行业研究已完成。

## 阅读顺序及文档地图

| 文件 | 用途 |
|---|---|
| 01-product-spec.md | 原始需求、底层目标、九域、五资产、三路径、应用、KOS 未来关系 |
| 02-domain-ontology.md | 33 候选实体、12 类最小本体、谓词、词表、20 CQ |
| 03-knowledge-ir.md | Claim、Scope、Evidence、Inference、版本、知识包与编译 passes |
| 04-research-protocol.md | 研究任务、来源、证据、预算、停止、覆盖（原 V0.2） |
| 05-agent-workflow.md | 状态机、阶段契约、门禁、事务、工具、存储（原 V0.2） |
| 06-agent-prompts.md | 角色提示词与输出规则（原 V0.2） |
| 07-acceptance-spec.md | 39 项回归测试、真实数据与对照实验（原 V0.2） |
| 08-dsh-plugin-architecture.md | 运行时解耦、兼容性检查、工程结构与模型策略 |
| 09-implementation-plan.md | P0–P5 路线、交付和退出标准 |
| 10-decision-register.md | 确认决策、技术候选、演进冲突处理 |
| 11-research-references.md | 跨领域参考和方法边界、技术入口 |
| 12-discussion-history.md | 历次讨论的主题与决策纪要（非逐字记录） |
| examples/01-synthetic-manufacturing.md | 构造端到端研究样例 |
| HANDOFF.md | 本地开发 Agent 启动指令 |
| archive/README.md、archive/HANDOFF.md | 上一轮原始入口及交接文件，供溯源 |

## 规范优先级

用户已确认决策（10）优先；04–07 原 V0.2 是当前实施建议基线；01–03、08–09 为完整归档补齐的概念/逻辑设计。早期示例不等于可执行 schema，存在语义/字段差异时须在 P1 对抗审查中记录并修正，不能静默改变已确认决策。MUST 为强制、SHOULD 需记录偏离、MAY 可选。所有预算、验收数字是初始实验值。参考链接未在本次归档重新核查，实施时须验证真实版本、授权与适用性。

## 如何使用

解压并把整个目录交给本地 Agent，先读取本 README、10-decision-register 和 HANDOFF，再完整读取其余规格。第一轮只做 P0/P1：本地 DSH 兼容性、对抗审查、机器可执行 schema 与测试规划，待确认后开发。不要把归档目录当作已存在的插件源码或安装包。
