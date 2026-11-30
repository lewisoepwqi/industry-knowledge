# 12 Discussion History — 历次讨论及演进纪要

本文件按当前对话中可见内容整理，是决策与论证的完整主题汇编，不是逐字聊天导出；交互卡片和示意 SVG 转为文字、表格与规范，原有 V0.2 Markdown 正文原样保留。

## 轮次 A：需求重定义、跨领域研究及方向确认

用户提出六点：陌生行业咨询专家成本高风险大；需求触发和按 GB/T 4754-2017 主动收集；流程/组织/岗位/能力/人才；检索—获取—编译—校验；挑战问题定义；跨领域最优解。讨论将问题从建文档库重定义为组织可迁移咨询能力。提出不完全替代专家，区别显性、经验性、隐性知识。引入 APQC 通用与行业模型、O*NET/ESCO 岗位技能关系、Cochrane 持续研究、NASA/CBR 实践闭环、循证管理与情报分析等思路。

结论：九域、价值链和业务能力主干、多维行业分类、通用/行业/企业分层、五类资产、三种驱动、证据和生命周期、确定性工作流+三个专业 Agent、知识消费四场景、KOS 未来平台集成。质量区分事实与知识校验，K0–K4 成熟度，不能以文档数量/来源数判断质量。初步 POC 建议三类行业及人工/Deep Research/知识引擎对照；后续增加普通 RAG 对照。产品价值在研究可靠、可复用与实践反馈，不是报告数量。

用户确认 PD01–PD05，要求技术路线改为 DeepSeek Harness 插件先验证。

## 轮次 B：DSH 插件 POC 产品深化

确定 H01–H05；Industry Knowledge Lab 暂定名、知识研究/生产/资产/审核/覆盖/咨询实验模块；POC/MVP/V1.0 边界。引入 Industry Knowledge Pack（统一资产引用，非独立库）；领域/认知/生产三套模型；描述/规范/解释/指导四类知识（下一轮扩为六类）。研究问题拆分为 Unit，先复用存量，再研究缺口。九阶段 ResearchSpec→GapReport→ResearchPlan→SourceBundle→EvidenceBundle→KnowledgePatch→VerificationReport→KnowledgeRelease→CoverageReport。主 Agent + 三专业 Agent；Publisher 代码。

借鉴编译器前端/IR/passes/后端；Git PR 式增量变更；Scope、证据、版本、推理与风险门禁。提出 Core/DSH Adapter 分离、SQLite+本地文件+JSON Schema、不先图数据库；插件结构、工具列表、角色模型配置、预算和停止策略；覆盖以 CQ 计算，不按文档数。对照 E01 单次、E02 增量、E03 跨行业、E04 咨询应用；Deep Research、普通 RAG、知识引擎三组。目标和参数只是拟定值。先 SDD/TDD，P0–P5。用户同意进入本体与 IR。

## 轮次 C：Domain Ontology 与 Knowledge IR

确立 Claim-centric，区别实体身份与事实关系；四层语义/领域/认知/应用。33 类候选对象，12 类最小业务本体；EnterpriseArchetype 作为参考模型主要对象；组织职能/部门/组织模式、职业/角色/岗位/职责、业务能力/人员胜任力严格分离；流程目录不等于可执行流程。ManagementPattern 抽象情境、问题、权衡、解决方案、前提、效果、反模式、证据。受控谓词 registry，避免任意 related_to 与错误传递。SKOS 词表映射独立，PROV-O/SHACL 借鉴溯源与约束。

Claim 六类及原子化；独立 Scope（unknown 不等于 any）、SourceSnapshot、EvidenceBinding、Inference、双时间、知识冲突分类、追加式版本；ReferenceModel 为版本视图，区分 AS-IS/Reference/TO-BE；20 个 CQ 与测试 T01–T12；Compiler 十个 passes。以模拟生产计划组织安排演示事实、归一、推断、证据不足及咨询使用。用户确认 D01–D08 全部同意。

## 轮次 D：Research Protocol 与 Agent Workflow V0.2

新增 Program/Task/Unit/AnswerSlot；存量检索、证据选择、有限研究循环、预算、停止结局与缺口。工作流有界适应，结构化产物交接，允许部分发布但严格依赖闭包；独立 Verifier、人工门禁、事务与幂等、并发重基线、回放与取消恢复、安全隔离；DSH 适配层按真实安装版本核查。产出六份原始 Markdown（04、05、06、07、README、HANDOFF），含角色提示词、工具契约、39项回归测试、L0–L4 验收及本地启动指令。此轮尚无运行代码，未做本地 DSH 实测或真实行业数据验证。要求下一步先兼容性探测和对抗审查，再冻结规格、启动开发。

## 轮次 E：本完整归档

用户要求完整压缩包，包括之前所有讨论及应沉淀文档。本包补齐 01 产品、02 本体、03 IR、08 DSH 架构、09 实施规划、10 决策、11 参考、12 纪要及示例；04–07 原样保留，旧 README/HANDOFF 原样归档，新增统一入口和交接说明。不声称额外确认尚未确认的工程建议，不将构造数据包装为真实研究成果。
