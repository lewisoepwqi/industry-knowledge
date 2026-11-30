# 02 Domain Ontology — 领域本体 V0.1（汇编）

基线 D01–D08 已获用户确认。类型与谓词清单为设计候选，需转成可执行 registry 后冻结。知识域是研究/组织视角，不是实体类型。语义层（本体、词表、约束、能力问题）、领域对象层、认知层（主张/证据/范围/验证）、应用层（参考模型/知识包/交付物）分离；生产模型记录任务运行。Agent 可提出扩展，不得未经治理修改本体。

## 1. 候选实体类型

| 知识域 | 类型 | 定义 | 候选优先级 |
|---|---|---|---|
| 行业 | Industry | 有明确分类依据的经济活动类别 | P0 |
| | IndustrySegment | 产业链、技术、产品或市场细分 | P0 |
| | EnterpriseArchetype | 相似价值创造与经营管理逻辑的企业原型 | P0 |
| | Enterprise | 现实企业主体 | P0 |
| | BusinessModel | 经营和收益机制 | P1 |
| | ProductService | 产品与服务 | P1 |
| 价值链 | ValueChain | 价值创造体系 | P0 |
| | ValueStage | 价值创造环节 | P0 |
| | BusinessCapability | 组织必须能够做什么 | P0 |
| 流程 | Process | 达成业务结果的工作组织方式 | P0 |
| | Activity | 工作活动 | P0 |
| | BusinessObject | 工作涉及的业务对象 | P1 |
| | BusinessRule | 业务规则 | P1 |
| 组织 | Function | 相对稳定的组织职能 | P0 |
| | OrganizationUnit | 实际组织单元 | P0 |
| | OrganizationPattern | 职能分配及组织实现模式 | P0 |
| | DecisionRight | 决策权 | P1 |
| 岗位 | Occupation | 社会职业分类意义上的职业 | P0 |
| | Role | 为业务目标承担的工作角色 | P0 |
| | Position | 企业实际设置的岗位 | P0 |
| | Responsibility | 工作责任 | P0 |
| 人才 | Competency | 人员胜任力 | P0 |
| | KnowledgeArea | 专业知识 | P0 |
| | Skill | 技能 | P0 |
| | Qualification | 任职准入要求 | P0 |
| | TalentProfile | 人才画像 | P1 |
| 绩效 | Metric | 有口径的绩效/经营指标 | P1 |
| 风险 | Risk | 风险 | P1 |
| | Control | 控制措施 | P1 |
| | Requirement | 规范性要求 | P0 |
| 实践 | ManagementPattern | 可复用管理解决模式 | P1 |
| | ManagementProblem | 管理问题 | P1 |
| | PracticeCase | 实践案例 | P0 |

共33种候选。首轮 Minimum Viable Ontology（D08）仅启用 Industry、EnterpriseArchetype、Enterprise、ValueStage、BusinessCapability、Process、Activity、Function、OrganizationUnit、Role、Responsibility、Competency 等12类业务对象；按 fixture 实际需要启用 ValueChain、Position、Requirement 等，不为保持数字而禁止必要类型，也不得用错误类型代替。P0 表示业务设计重点，不是强制首期全部实现。证据与认知对象见 03。

## 2. 六组重要语义边界

- Industry ≠ IndustrySegment ≠ EnterpriseArchetype ≠ Enterprise：统计行业与原型可跨越、多对多。例如创新药研发、原料药生产、制剂生产、CDMO 为讨论中的候选原型，并非正式统计分类。同一企业可能符合多个原型。参考模型以经营原型为主要适用对象。
- ValueChain/ValueStage 描述价值创造；BusinessCapability 描述组织能做什么；Process 描述取得结果的工作；Activity 描述具体活动。能力可由流程、人员、组织、制度、系统共同实现。流程目录不等于流程执行模型；顺序、分支和例外证据充分才生成 BPMN。
- Function ≠ OrganizationUnit ≠ OrganizationPattern：相同质量职能可由独立部门、中心下属或分级结构承担（假设示例，不是行业建议）。研究职能及可选分配方式而非照抄部门。
- Occupation ≠ Role ≠ Position ≠ Responsibility：岗位与角色多对多，岗位名称相似不等于职责相同；归一基于业务目标及实际工作。企业岗位及部门 ID 必须保留主体身份。
- BusinessCapability ≠ Competency：企业业务能力与人员能力分离；人员胜任力与知识、技能、行为、熟练度、资质有关；学历和年限不是胜任程度本身。
- ManagementPattern ≠ PracticeCase：案例是具体情境与观察；模式包含 Context、Problem、Forces、Solution、Preconditions、Consequences、Anti-patterns、Evidence，需独立证据。集中采购示例：共同品类可能受益于集中策略，但响应速度和异质需求限制适用性；未验证时仅候选。

## 3. Relation Registry（候选）

| Predicate | Domain | Range | 语义 |
|---|---|---|---|
| classified_as | Enterprise | Industry | 企业所属经济活动类别 |
| matches_archetype | Enterprise | EnterpriseArchetype | 企业符合经营原型 |
| has_value_chain | EnterpriseArchetype | ValueChain | 原型具有价值链 |
| contains_stage | ValueChain | ValueStage | 价值链包含环节 |
| requires_capability | ValueStage | BusinessCapability | 环节需要能力 |
| realizes_capability | Process | BusinessCapability | 流程支撑能力 |
| contains_activity | Process | Activity | 流程包含工作活动 |
| precedes | Activity | Activity | 活动先后（限定流程情境） |
| supports_capability | Function | BusinessCapability | 职能支撑能力 |
| accountable_for | Role/Function | Activity/Process | 承担结果责任 |
| performs | Role/Function | Activity | 执行活动 |
| realizes_function | OrganizationUnit | Function | 实际组织承担职能 |
| belongs_to | Position | OrganizationUnit | 岗位归属组织 |
| fulfills_role | Position | Role | 实际岗位承担角色 |
| has_responsibility | Role | Responsibility | 角色具有职责 |
| requires_competency | Role | Competency | 角色要求胜任力 |
| requires_qualification | Role/Position | Qualification | 任职要求 |
| measured_by | Process/BusinessCapability | Metric | 衡量指标 |
| mitigates | Control | Risk | 控制降低风险 |
| addresses_problem | ManagementPattern | ManagementProblem | 模式解决问题 |
| illustrates_pattern | PracticeCase | ManagementPattern | 案例体现模式 |
| constrained_by | Entity（按具体类型约束） | Requirement | 对象受规范要求约束 |

每个谓词定义 id、名称、语义、domain、range、基数、inverse、传递性、自引用/循环约束、scope/evidence 需求。如 contains_activity 为多对多、非传递、inverse activity_of；关系必须通过 Claim 表达。`related_to` 不能作为未经治理的万能事实谓词。未注册谓词拒绝发布，允许扩展提案。前序示例中的 recommended_function、实体所属企业等可能缺少候选 registry 定义，实施前补齐/改写 fixture；不要静默接受。

禁止默认传递：某岗位执行流程的一个活动，不等于对流程或能力整体结果负责；名称相似不能推导职责或技能等价。语义规则与推理候选均需保留前提及范围。

## 4. 分类词表

分别管理 Industry Taxonomy（GB/T 4754 版本和代码）、Industry Segment Taxonomy、Occupation Taxonomy（国内职业分类优先）、Management Taxonomy（流程、咨询领域等）。Concept Scheme 独立于实体类型 registry；每个概念记录 scheme/version/id、名称、别名、来源、上下位关系。跨词表映射借鉴 SKOS：exactMatch、closeMatch、broadMatch、narrowMatch、relatedMatch，不因同名自动合并，也不默认拥有商业框架的批量复制/分发授权。

## 5. Competency Questions

| ID | 能力问题 |
|---|---|
| CQ01 | 行业有哪些经营原型？ |
| CQ02 | 原型的价值创造过程是什么？ |
| CQ03 | 各价值链环节需要哪些业务能力？ |
| CQ04 | 哪些流程支撑特定业务能力？ |
| CQ05 | 流程包含哪些工作活动？ |
| CQ06 | 哪些组织职能承担这些活动？ |
| CQ07 | 同一职能有哪些组织实现模式？ |
| CQ08 | 各模式适用条件是什么？ |
| CQ09 | 哪些岗位角色承担特定活动？ |
| CQ10 | 角色主要职责是什么？ |
| CQ11 | 履职需要哪些专业知识和技能？ |
| CQ12 | 任职要求来自法规、职业标准还是企业实践？ |
| CQ13 | 管理模式有哪些实践案例？ |
| CQ14 | 是否存在反例或冲突证据？ |
| CQ15 | 知识是否适用于指定客户情境？ |
| CQ16 | 两个行业共享哪些管理知识？ |
| CQ17 | 客户 AS-IS 与参考模型有何差异？ |
| CQ18 | 知识来自公开资料还是内部项目？ |
| CQ19 | 建议依赖哪些事实、推理和假设？ |
| CQ20 | 哪些问题尚未解决？ |

组织域可继续细化：核心职能、职能与能力关联、模式、条件、协作、独立性/监管、常见管理问题。CQ→Knowledge Requirement→Evidence Requirement→Research Unit/AnswerSlot→Coverage。Schema 能力测试（是否能表达）和实际知识覆盖测试（是否有足够证据）分开。以真实研究与错误回归驱动扩展，不以类型数量衡量成熟度。
