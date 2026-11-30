# 11 Research References — 跨领域调研与借鉴

以下是历次讨论采用的公开参考框架及方法来源，附稳定入口或原规格所列链接。此汇编未重新联网逐项核查当前版本、授权或接口，实际实施应核对现行版本和可访问性。不是完整原文转载，不能据此宣称符合相应标准。

| 体系 | 借鉴点 | 产品落实 | 参考入口 |
|---|---|---|---|
| GB/T 4754-2017 国民经济行业分类 | 经济活动分类、标准代码，2019年第1号修改单曾在讨论中核查 | Industry Taxonomy；非唯一管理主轴 | https://openstd.samr.gov.cn/ |
| 国家统计局 | 行业分类与统计口径 | 分类词表来源、标准版本 | https://www.stats.gov.cn/ |
| 中华人民共和国职业分类大典（2022年版）/国家职业标准 | 国内职业分类和任职要求 | Occupation 与 Role 分离 | https://www.mohrss.gov.cn/ |
| APQC PCF | 通用与行业流程分类、指标、共享管理语言 | 流程目录、通用/行业差异分层 | https://www.apqc.org/process-frameworks |
| TM Forum eTOM | 行业统一业务流程参考模型 | 行业参考模型组织 | https://www.tmforum.org/oda/business-architecture/process-framework-etom/ |
| O*NET Content Model | 工作活动、任务、知识、技能、能力和工作情境 | Role/Competency/Qualification 分离 | https://www.onetcenter.org/content.html |
| ESCO | 职业与技能/知识的语义关联 | 职业和能力映射 | https://esco.ec.europa.eu/en/classification |
| ArchiMate | 业务能力、行为、组织角色及视图 | 领域对象和参考视图边界 | https://www.opengroup.org/archimate-forum |
| Cochrane Handbook | 研究问题、纳入排除、多源检索、持续更新 | ResearchSpec、筛选日志、缺口驱动研究 | https://www.cochrane.org/authors/handbooks-and-manuals/handbook/current |
| PRISMA 2020 | 搜索、筛选、排除理由透明记录 | SearchLog、证据准入、可复查性 | https://pmc.ncbi.nlm.nih.gov/articles/PMC8005925/ |
| CEBMa 循证管理 | 科学研究、组织数据、实践经验、利益相关方信息 | 多源证据、避免只靠互联网 | https://www.cebma.org/resources/frequently-asked-questions/what-is-evidence-based-management |
| ODNI ICD 203 / Objectivity | 区分证据、假设与判断，来源评价、不确定性与替代解释 | 独立 Verifier、反证、置信边界 | https://www.dni.gov/index.php/how-we-work/objectivity |
| NASA Lessons Learned | 项目经验收集、审核、传播和应用 | 实践驱动生产、反馈闭环 | https://www.nasa.gov/nasa-lessons-learned/ |
| Case-Based Reasoning | Retrieve、Reuse、Revise、Retain | 历史案例检索复用、修正与保留 | https://www.cs.auckland.ac.nz/research/groups/ai-cbr/classroom/cbr-review.html |
| W3C SKOS | 独立词表、上下位、同近义映射 | Concept Scheme 和跨词表映射 | https://www.w3.org/TR/skos-reference/ |
| W3C PROV-O | 实体/活动/责任主体、派生与来源 | SourceSnapshot、Run、ClaimRevision 溯源 | https://www.w3.org/TR/prov-o/ |
| W3C SHACL | 结构约束与验证报告 | registry/Schema/确定性门禁 | https://www.w3.org/TR/shacl/ |
| 软件编译器、Git PR、设计模式 | IR、独立 passes、增量 patch、审核、版本、Context/Problem/Solution | Knowledge Compiler、Publisher、ManagementPattern | 概念借鉴，不指某一外部实现 |

APQC 及其他商业框架需核查许可；国内职业和监管场景不能直接套用海外实践。Cochrane/PRISMA 仅借鉴研究纪律，管理咨询不等同医学系统综述。来源适用性比来源数量重要；独立证据不是独立模型数量。

## DeepSeek Harness 待验证技术入口

- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md
- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/extension-cookbook.md
- https://cordis.run/en/plugins/dsh-external-workflow

这些是上一轮规格包所载链接；具体路径及接口须以实际安装版本/tag 核查。不要直接把 master API 当成本地契约。

## 中大咨询业务范围

前序讨论根据公开企业介绍与招聘材料，将战略规划、国企改革、组织管控、人力资源、流程、人才发展、风险与数字化转型作为业务关联方向，举例城投、建筑、能源电力、轨道交通、医药等行业。此处保留原判断的业务背景，但没有在汇编中取得相关原文链接或完成内部业务数据核验，不应作为公司已覆盖行业的正式清单。第一轮 POC 行业必须由业务方确认。
