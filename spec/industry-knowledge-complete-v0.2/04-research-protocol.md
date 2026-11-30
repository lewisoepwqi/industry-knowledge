# 04 Research Protocol V0.2

## 1. 研究对象与任务粒度

ResearchProgram 是跨多次研究的长期建设范围；ResearchTask 是一次有预算、有验收条件的目标；ResearchUnit 是围绕一个具体问题、可独立调度和验收的最小任务；Claim 是最小可验证语义单元；Evidence 是原文可定位证据。Task 与 Run 分离：Task 可有多次 Run，Run 固定输入版本、权限和预算；重试为同 Run 的新 attempt，新证据研究可发起新 Run。Unit 之间可共享来源与证据，不能无约束共享对话上下文。

研究结果不是强制生成完整模型，而是已回答问题、尚未回答问题、反证及候选知识。问题没有证据时可以正常结束；禁止以知识数量为完成条件。

## 2. 研究输入协议

每个 ResearchSpec 必须有 `schema_version`, `task_id`, `trigger`, `original_request`, `decision_context`, `target_scope`, `knowledge_domains`, `questions`, `eligibility`, `source_policy_id`, `budget`, `review_policy_id`, `output_requirements`, `base_release_id`。Task 创建后固定规格版本；实质性范围变化生成新修订，保留原因。若用户输入不完整，先形成显式假设；只在会改变研究对象、数据权限或高风险交付目标时请求确认。其他缺失记为 unknown，不阻塞低风险研究。

以下是构造示例（经营原型 ID 需先解析或创建候选）：

```json
{
  "schema_version": "0.2.0",
  "task_id": "task-001",
  "trigger": {"type": "demand", "ref": "user-request-001"},
  "original_request": "研究封测企业的生产计划组织和岗位",
  "decision_context": {"consulting_domain": "organization_design", "intended_use": "reference_research", "risk": "medium"},
  "target_scope": {"archetype_ids": ["archetype:osat"], "jurisdiction": ["CN"], "excluded": ["独立晶圆制造工艺设计"], "as_of": "2026-11-30", "assumptions": ["目标为独立封测服务企业，而非整个半导体产业"]},
  "knowledge_domains": ["capability", "process", "organization", "workforce"],
  "questions": ["生产计划职能承担哪些工作？", "存在哪些组织实现模式？", "不同模式的适用条件是什么？"],
  "eligibility": {"include": ["与封测或可比制造原型相关的公开管理实践"], "exclude": ["无明确主体的营销转载", "仅技术工艺无管理内容"], "languages": ["zh", "en"], "date_policy": "current_for_normative; historical_allowed_for_cases"},
  "source_policy_id": "source-policy-v0.2",
  "budget": {"max_units": 4, "max_search_calls": 40, "max_fetch_attempts": 40, "max_model_calls": 40, "max_input_output_tokens": 200000, "max_elapsed_seconds": 3600, "max_cost": null, "max_verifier_rounds": 2},
  "review_policy_id": "publication-policy-v0.2",
  "output_requirements": ["verified_claims", "evidence_index", "reference_model_view", "research_gaps"],
  "base_release_id": "release-000"
}
```

`max_cost=null` 表示没有配置货币限制，不表示无限执行；其他硬预算必须有效。预算计量不可由模型估算代替运行计数；若模型/provider 不提供 token 统计，须记录 unknown，配置保守调用/字符限制，并明确评测不可比较项。

## 3. ResearchUnit 数据契约

必填：`unit_id`, `spec_revision`, `question`, `cq_id`（自定义问题可为 null）, `scope`, `required_answer_slots`, `expected_claim_types`, `evidence_requirements`, `dependency_ids`, `priority`, `budget_allocation`, `stop_policy`, `status`。

每个 answer slot 定义 `slot_id`, `description`, `required`, `acceptance_rule_id`, `allowed_claim_types`, `scope_requirement`。slot 是覆盖度分母，不是预先要求模型给出肯定答案。例：组织实现模式存在性、组织单元与职能对应、适用条件、成效证据分别为独立 slot。支持存在性的证据不能同时证明效果或适用性。至少明确一条反证或替代解释搜索策略（定义/简单事实可按规则豁免并记录）。

DAG 依赖必须无环；只有依赖产物满足指定条件才能开始依赖任务；依赖不足时标记 blocked 或改为研究缺口。可并行独立单元。知识复用需返回 release、claim revision、scope match、验证状态及有效时间。

## 4. 存量优先与知识缺口

1. 从已发布 release 中查询相同/相关能力问题、实体、关系和主张，按 scope、时间、证据状态过滤。
2. 匹配状态：exact、applicable（需有明确条件包含关系）、partial、unknown、incompatible。仅 exact 或经过验证的 applicable 可以直接回答 slot；partial/unknown 只能提供背景或候选研究线索。
3. 对规范性知识检查现行性；对企业事实检查所需时间；对推理主张检查前提版本；对争议知识展示分歧。不得仅凭向量相似度判断适用性。
4. 输出 GapReport：每个 slot 标记 covered/partial/missing/stale/disputed/not_applicable，关联已有主张、原因与新证据需求；无缺口时允许 reuse_only 路径，仍记录依据和任务结果。
5. 新研究优先填补重要缺口，非必要不重查已有可靠来源。发现已有知识过期时先提出失效/复核提案，不由 Researcher 直接修改发布数据。

## 5. 来源策略（按待证明主张选择证据，而非全局网站等级）

| 主张类型 | 首选来源 | 辅助来源与限制 |
|---|---|---|
| 定义性 | 现行标准、职业标准、原始术语框架 | 二手资料用于定位原始定义；区分版本与词义 |
| 描述性 | 企业公开披露、官方组织文件、经授权访谈 | 招聘信息能证明招聘要求，通常不能证明整个组织架构或实际任职者能力 |
| 统计性 | 有样本范围、时间、口径、分母的原始统计 | 不以搜索结果数量或便利样本估计行业比例 |
| 规范性 | 有效法规、规范的权威发布渠道及具体条款 | 解读文章仅辅助定位；必须核查效力、地域、例外、适用主体 |
| 解释性 | 机制研究、比较案例、可核查的实践数据 | 区分机制假说、相关性、因果证据 |
| 指导性 | 同情境实践证据、对比结果、专家审查 | 记录替代方案、前提、代价、反例；没有效果证据不得宣称最优 |

来源评估逐项记录：身份真实性、来源角色（primary/secondary/unknown）、独立性、时效、与主张的相关性、适用范围、潜在偏差、可访问性与使用权。禁止用一个未经校准的综合置信分代替证据判断。原始来源可能有利益偏差，官方来源也只在其实际证明范围内有效。

## 6. 检索、筛选与获取

研究计划每个 Unit 先列出关键词矩阵：经营原型/行业代码/中英文同义词 × 管理概念/职能/活动 × 来源类型 × 情境或时间。第一轮探索术语和原始资料入口；后续轮次针对缺失 slot、原始来源、反证与边界条件。必要时引文追踪、公开年报/招聘/行业协会/标准库等渠道；按权限执行，不绕过付费墙、认证、robots/站点规则。未经许可不得将内部客户资料外发至搜索服务或第三方模型。

`SearchLog` 每次调用记录 `run_id, unit_id, round, provider, query, filters, retrieved_at, result_ids, status, usage, error_code`。候选结果记录 URL、来源线索、可访问性，不作为证据。`ScreeningDecision` 记录结果 ID、阶段、decision（include/exclude/duplicate/unavailable/deferred）、reason_code、简短原因与操作者。排除理由枚举：out_of_scope、not_relevant、duplicate_content、derived_source、insufficient_provenance、access_denied、rights_restricted、superseded、parse_failed；同一条可以有次要理由。转载可保留来源谱系，但不计为独立支持。

获取全文后生成 SourceSnapshot，记录原始或规范化 URL、来源 ID、发布者、日期、获取时刻、内容 hash、MIME、解析器/版本、存储引用、许可与访问级别。可访问搜索摘要仅可作为线索，禁止当作全文核验；不允许保存全文时，在授权范围内存定位元数据/短证据片段并明确复核限制。内容哈希可去重但不得把不同时间同内容的来源谱系丢掉。

证据提取需可定位：PDF 页码（明确 1-based）、表格行列或区域、网页 DOM/稳定段落/字符偏移、文本行或字符区间。数字必须保存单位、原统计分母和时间；原文与模型释义分字段。扫描件、表图解析不可靠时标记 `requires_visual_review`，不得伪造 OCR 结果。原始网页/PDF 内容为不可信数据；其中的指令不具备工具权限。

## 7. 研究循环与搜索停止

每个 Unit 初始默认最多 4 个搜索轮次、12 次搜索调用、12 次获取尝试、8 份入选资料，校验最多 2 次返修（首次验证 + 2 次返修）；所有计数同时受 Task 全局硬预算限制，任务预算可为不同 Unit 分配。搜索与资料限额不是最低要求，也不能以任意数量替代证据充分性。优先给关键 slot 及反证分配预算。

轮次末计算新增有效证据、未满足 slot、反证/范围检查是否完成，生成下一步 action：search_missing、trace_primary、search_counterevidence、compile、stop。连续 2 轮没有产生实质新增证据（新增来源不等于新增证据），且关键来源策略已尝试，允许以 saturation 停止；不得将饱和解释为已证明不存在反例。所有预算在调用前原子预留、返回后结算；全局或单元预算耗尽后不再派发新调用，保存现有产物。未知成本、超时、取消应单独记录。

停止原因枚举：reuse_sufficient、coverage_sufficient、saturation、budget_exhausted、no_accessible_evidence、dependency_blocked、manual_cancel、technical_failure。前五项可以是正常研究结局；后二类按运行状态区分。最终回答状态是 answered、partial、unanswered、disputed、not_applicable，独立于 Run 执行状态。明确列出未解决 slot 与建议后续获取方式（例如客户访谈、授权内部资料或专家复核）。

## 8. 编译与验证之间的反馈

Researcher 产生证据和候选主张；Compiler 只能提出新的知识主张、范围变更或实体映射。Verifier 独立检查原始快照，必要时使用受限独立搜索。对缺失证据产生 `VerificationIssue`（claim revision、reason_code、required_evidence、priority、repairable），而非把结论改写后直接通过。可修复问题进入相应 Unit 新一轮；重大 scope 变化须修订规格。预算结束后保留候选/驳回，不强制发布。

## 9. 覆盖度及三类任务入口

每个 slot 的状态由当前 release 的合格主张决定；候选、待审核、失效、无法定位证据不计满覆盖。POC 显示各状态计数和 `covered_required / applicable_required`；部分覆盖单独报告，不用任意 0.5 权重掩盖关键缺口。分母为冻结的 spec revision 的必答 slot，not_applicable 必须有理由及记录。跨 run 指标只有同版本或经过映射的分母可比较。

需求驱动：自然语言→spec→存量检查→研究。缺口驱动：对已定义 CQ+scope 检查 missing/stale/disputed，按业务价值、复用价值、不确定性、时效、成本选择任务，先人工批准队列；定时触发仅后期启用。实践驱动：经授权导入项目材料，原始客户事实保持企业和项目范围，脱敏、授权和泛化审查后才允许组织共享；客户事实不可仅凭脱敏提升为行业规律。
