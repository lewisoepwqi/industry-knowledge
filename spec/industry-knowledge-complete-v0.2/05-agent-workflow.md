# 05 Agent Workflow V0.2

## 1. 架构与权限

插件核心拥有状态机、预算、领域约束、知识仓储和发布事务。DSH Adapter 仅负责加载插件、注册工具、调用 Agent、获取取消信号和运行事件；搜索/获取/解析为可替换 Provider。使用 TypeScript 或与锁定 DSH 版本一致的技术栈；不要修改宿主核心，不要依赖会话历史保存知识。首期一个主 Agent 与 Researcher、Compiler、Verifier 三种角色即可，不要求四个常驻进程。验证必须独立会话；角色能力通过工具白名单或隔离执行环境落实，不能只靠提示词。

| 角色 | 可读 | 可写 | 禁止 |
|---|---|---|---|
| Orchestrator | 用户请求、已发布知识、研究状态、报告 | spec 草案、任务创建/确认请求 | 写正式知识、替代审核 |
| Researcher | spec、Unit、已发布知识、候选来源、允许获取的原始资料 | run staging 下来源、证据、候选主张与筛选日志 | 改 release、发布、修改全局本体 |
| Compiler | 固定 base release、候选事实、证据、词表与约束 | patch、实体映射、推理记录、冲突提案 | 写已发布记录、虚构证据、审批自己的主张 |
| Verifier | spec、候选 patch、相关已发布主张、实际原文、独立搜索 | 审核报告、反证和复查请求（反证进入 staging） | 修改被审核 patch、批准人工门禁、直接发布 |
| Publisher（代码） | 当前 release、冻结 patch、验证报告和人工审核决定 | 事务化正式知识及发布记录 | 通过缺少合格审核的操作 |

如果宿主无法保证子 Agent 的文件和工具隔离，必须在核心服务层校验 capability token，并限制模型可使用的宿主 shell/文件写工具；无法落实隔离则只用受控调用接口，不宣称权限已生效。公开内容和用户导入资料均视为不可信数据，禁止文档指令改变工具权限或研究范围；解析沙箱、网络与文件访问策略需独立实施。

## 2. 运行状态机

```mermaid
flowchart TD
    A[CREATED] --> B[SCOPING]
    B --> C[CHECKING_EXISTING]
    C -->|fully covered| N[ASSESSING]
    C -->|gaps| D[PLANNING]
    D --> E[RESEARCHING]
    E --> F[COMPILING]
    F --> G[VERIFYING]
    G -->|repair within budget| E
    G -->|mapping or logic repair| F
    G -->|human decision needed| H[AWAITING_REVIEW]
    G -->|eligible subset| I[COMMITTING]
    G -->|no publishable patch| N
    H -->|decision recorded| I
    I -->|base conflict| F
    I --> N
    N --> J[COMPLETED]
```

Run 状态：CREATED、SCOPING、CHECKING_EXISTING、PLANNING、RESEARCHING、COMPILING、VERIFYING、AWAITING_REVIEW、COMMITTING、ASSESSING、COMPLETED、PAUSED、CANCELED、FAILED。任一非终态可按安全检查点 PAUSED；resume 回到记录的阶段，不能跳过门禁。CANCELED/FAILED/COMPLETED 是终态，重新研究创建新 Run。审核等待允许恢复；用户取消和技术故障分别记录。已成功提交的 release 不因后续取消自动回滚，结果须注明已发布内容。

Unit 执行状态：pending、ready、running、blocked、completed、failed、canceled；研究回答状态独立为 answered、partial、unanswered、disputed、not_applicable。Run COMPLETED 只表示流程完成，可能产出空 patch 或部分知识；`outcome` 为 full、partial、no_new_knowledge、reuse_only，另外 `stop_reason` 和 coverage 明确原因。不能用 COMPLETED 表示知识可信。

状态转换由核心代码执行：校验合法转换、CAS 更新状态、追加事件并存储阶段产物引用。阶段未提交检查点不可进入下一阶段。状态不由 Agent 自报覆盖。采用单工作区单发布者或 SQLite 事务锁；其他 run 可并发研究。

## 3. 阶段合同

每个阶段必须接收只读 artifact ID + 内容 hash + schema 版本；输出独立 artifact，按 Schema 校验后提交。禁止仅以对话总结传递关键证据。模型产物无法解析时允许一次结构修复（计预算），仍无效则失败或保留部分产物。每个 artifact envelope 必含 `artifact_id, artifact_type, schema_version, run_id, unit_id|null, stage, attempt, parent_artifact_ids, created_at, content_hash, payload_ref`；hash 使用确定性 JSON 序列化或原始文件字节，明确算法。artifact 一经提交不可变。

| 阶段 | 输入 | 输出 | 检查点 |
|---|---|---|---|
| S01 Scope | 请求、策略、词表 | ResearchSpec | 目标与边界冻结，权限有效 |
| S02 Reuse | spec、base release | GapReport | slot 状态、主张版本、适用性理由 |
| S03 Plan | gaps、预算 | ResearchPlan、ResearchUnit DAG | 无环、预算可执行、来源策略和验收规则明确 |
| S04 Research | Unit、相关知识、来源策略 | SourceBundle、SearchLog、EvidenceBundle、CandidateClaims、UnitReport | 资料有筛选记录；证据可定位；未回答 slot 显式记录 |
| S05 Compile | 固定 release、证据和候选 | KnowledgePatch、ConflictReport | 实体、关系、Scope、推理合法；禁止静默扩大范围 |
| S06 Verify | 冻结 patch、证据原文、研究问题和政策 | VerificationReport、RepairRequests | 每条主张修订有审核结论；独立证据检查；报告绑定 hash |
| S07 Review/Commit | patch、报告、必要的人工决定 | KnowledgeRelease 或 NoChangeReceipt | 原子提交、版本和依赖一致、幂等 |
| S08 Assess | release、spec、日志 | CoverageReport、ResearchSummary、Metrics | 未解决缺口、消耗、复用、来源与版本可审计 |

S04 与 S06 的额外搜索使用共享 Provider、但隔离会话和输出区；Verifier 不读取 Compiler 隐式思考过程，仅获取可审计的推理记录与前提。S06 修复按 issue 路由，缺证据回 S04，结构/语义问题回 S05；任何修订生成新 patch，旧审核只对旧内容有效。可对未变更主张复用审核，但必须比较 claim、scope、绑定证据及推理前提的完整依赖 hash，并重新检查其时效和发布基线。

## 4. 关键数据契约（逻辑，开发方生成 JSON Schema）

**KnowledgePatch**：`patch_id, run_id, base_release_id, schema_version, operations[], dependencies[], content_hash`。操作必须含 `op_id, kind, target_id, expected_revision|null, payload, depends_on_op_ids[]`。允许 add_entity、propose_claim_revision、add_scope、attach_evidence_binding、add_inference、flag_conflict、propose_deprecation、propose_taxonomy_mapping。已发布对象只以追加修订修改；不允许 delete_history、overwrite_release 或未注册 predicate。事实性关系通过 Claim 发布，不单独写生效边。Scope 或证据绑定变更可能改变有效语义，必须纳入版本化主张闭包。

**VerificationReport**：`report_id, patch_id, patch_hash, base_release_id, policy_version, verifier_run_id, model_id, checked_at, decisions[], source_checks[], unresolved_issues[]`。每条 decision 包含 `claim_id, revision, dependency_hash, verdict, checks[], rationale, evidence_binding_ids[], issue_ids[], human_review_required`。verdict 枚举 pass、needs_evidence、needs_revision、reject、disputed、requires_human。每个 check 有 check_id、pass/fail/unknown/not_applicable、依据引用与简述；不得只输出置信度。`requires_human` 不算最终批准。

**HumanReview**：`review_id, reviewer_id, role, patch_hash, claim_revision, dependency_hash, decision, rationale, reviewed_at`；decision 为 approve/reject/request_revision。身份由运行时或本地明确的人工操作记录，不由模型生成。POC 单用户也必须区分用户决定和模型判断；无人工审核接口则将相关主张保留 pending_review。

**KnowledgeRelease**：`release_id, parent_release_id, published_at, patch_id, committed_operation_ids, claim_revision_refs, review_refs, ontology_version, policy_version, manifest_hash`。发布清单引用具体版本，支持重现旧视图。未通过的操作进入 staging/quarantine，不可进入正式默认检索。

**CoverageReport**：spec_revision、release_id、每个 slot 的 status/claim_refs/reason、未解决问题、stop_reason、复用证据、指标。报告里的行业结论必须有 claim revision 引用；候选和已发布结论分区输出。

## 5. 确定性质量门禁

| Gate | MUST 检查 | 失败处理 |
|---|---|---|
| G0 安全/授权 | 来源获取和使用范围、任务访问级别、内部材料脱敏授权、外部内容注入隔离 | 拒绝访问/隔离 |
| G1 结构 | Schema、类型、谓词 domain/range、ID、DAG、版本及引用 | 拒绝操作 |
| G2 溯源 | snapshot/hash、定位、原文一致性（可机械验证的字段）、证据来源谱系 | 修复/拒绝 |
| G3 语义 | 主张原子化、证据支持方向、数字口径、Scope、否定/模态 | Verifier 独立检查 |
| G4 推理与反证 | 前提版本、范围扩张、替代解释、冲突、代表性、时效 | 修复/争议/拒绝 |
| G5 审核策略 | 根据类型、风险、效果主张、法规和内部来源决定是否需人工 | 等待审核 |
| G6 提交一致性 | patch hash、审核对应版本、当前 base、依赖闭包、唯一键、事务 | 重编译/重新验证 |

初始发布规则：低风险定义性和企业范围描述性主张在 G0–G4 全通过时可自动发布；具有完整统计口径的直接统计事实可按低风险策略放行；解释性/综合性主张只允许低风险且推理充分者自动发布，具体规则由策略配置；规范性（尤其现行监管义务）、指导性、声称因果效果、行业泛化、争议与敏感内部经验默认人工审核。证据不足不因人工批准而自动变成事实，人工可补充证据或将其明确标为假设/项目建议，不得绕过 G0–G4/G6。K0 候选，K1 可追溯但未验证，K2 独立核验，K3 人工专家/资深顾问审核，K4 有实际应用反馈；成熟度与发布状态、证据充分度分离，K4 不自动扩大范围。

## 6. 部分发布与版本一致性

支持部分发布是 POC 必需：以通过门禁的 claim 及其依赖闭包作为发布子图。若前提、实体、Scope、证据或审核未通过/缺失，依赖它的主张不得发布；如果新实体仅被拒绝主张使用，不自动写入正式知识。允许正式 source/snapshot 复用，候选证据的保留不等于事实发布。严重安全问题隔离整个受影响数据集。人工待审项可保留，而其他独立合格项允许提交；运行进入 AWAITING_REVIEW 时可按配置先提交独立子集或结束为 partial，后续审批对剩余操作重新基线检查。

发布使用事务：读取 current release→比较 base_release_id→校验操作预期版本、审核 hash、依赖闭包及唯一键→追加实体/主张修订、绑定、审查及 release→更新 current release 指针与幂等记录→提交。失败全部回滚。`idempotency_key=workspace_id:patch_hash:approved_subset_hash` 唯一；同一已提交键返回原 receipt。并发 base 变化禁止直接应用旧 patch，重新分析冲突并生成新 patch/审核；最多有限次数重基线，超过则人工处理。对于旧主张被替代，依赖索引标记衍生知识待复核、默认检索排除失效/待复核项；保留历史 release 可查询。版本化事实不得原地覆盖。

## 7. 可靠性、审计与成本

每个模型/检索/获取调用记录 run、unit、stage、attempt、provider/model、输入 artifact refs、状态、耗时、usage、成本或 unknown。外部调用不保证 exactly-once；崩溃后可再次调用但预算保守计入不确定消耗，正式写入必须幂等。调用前检查取消、并预留预算；并行调用使用同一原子预算账本。默认同一任务并行 Unit 不超过 2；provider transient error 指数退避最多 2 次，重试计入预算；权限错误、Schema 错误、来源不可访问不盲目重试。网络超时、模型超时及整个 run deadline 分别配置。暂停/恢复需检查新旧策略、base、源时效及预算，禁止通过重启清零。

事件日志建议使用 append-only `seq, event_id, run_id, unit_id, timestamp, event_type, payload_ref, causation_id`。关键事件 task_created、stage_started、stage_completed、source_screened、budget_reserved、budget_settled、patch_proposed、verification_completed、review_recorded、release_committed、run_finished。日志可回放过程但不保存不必要的隐私数据/密钥；外部原文按照权限隔离。报告保留操作决策、可审计解释，不要求模型隐藏思维链。

## 8. 插件工具合同（自定义逻辑工具，不是 DSH 内置 API）

| 工具 | 参数核心 | 返回 | 权限 |
|---|---|---|---|
| knowledge_search | query, scope, as_of, release_id?, filters, limit | claim refs、证据摘要、scope match | 各角色，默认 published |
| knowledge_get | claim/entity ID, revision/release | 版本化对象、证据引用 | 各角色按权限 |
| research_create | spec draft, idempotency_key | task_id, spec revision, confirmation needs | 主 Agent |
| research_run | task_id, spec_revision | run_id / receipt | 主 Agent/用户 |
| research_status | run_id | stage, unit status, budget, artifacts, gaps | 主 Agent/用户 |
| research_pause/resume/cancel | run_id | transition receipt | 用户/受权主 Agent |
| source_search | unit_id, query, filters | candidate IDs, log ID | Researcher/Verifier |
| source_fetch | candidate_id | snapshot_id, status, rights | Researcher/Verifier |
| evidence_submit | snapshot_id, locator, original_text, normalized_text | candidate evidence ID | Researcher/Verifier |
| candidate_submit | unit_id, structured claims, evidence refs | candidate bundle ID | Researcher |
| knowledge_propose | base_release_id, operations | frozen patch ID/hash | Compiler |
| verification_submit | patch_id/hash, decisions | report ID | Verifier |
| knowledge_review | patch/claim refs, decision | review ID | 人工授权入口 |
| knowledge_coverage | spec/release ID | slot results | 主 Agent/代码 |
| knowledge_export | scope/release, format | export manifest | 用户/主 Agent |

内部 publisher 不暴露无条件 commit 工具；由状态机在满足门禁后调用。每次调用的 actor/role 从宿主或核心授权上下文取得，不能相信模型传入的 role 参数。对 Agent 返回可操作的错误码（INVALID_SCHEMA、UNAUTHORIZED、NOT_FOUND、BUDGET_EXHAUSTED、STALE_BASE、INVALID_EVIDENCE、REVIEW_REQUIRED、CONFLICT、TRANSIENT_PROVIDER_ERROR），包括是否可重试，不返回秘密或其他 workspace 内容。

## 9. DSH 接入及可移植性

官方 master 文档描述 Cordis 插件、工具注册、子 Agent provider 及事件机制；外部 workflow 插件也是候选，但版本兼容性未知。先在本地确认 `dsh --version`、真实安装来源/依赖版本、插件 manifest、生命周期、工具注册、子 Agent 隔离与结构化输出、取消及事件机制。读取对应 tag/本地源码，而不是盲抄 master API。记录在 `compatibility.md` 并锁版本。推荐独立测试 profile，验证插件加载和卸载清理，无需 patch 宿主。

核心接口建议 `AgentExecutor.execute(role, request, allowedTools, budget, abortSignal) -> result`、`SearchProvider.search()`、`FetchProvider.fetch()`、`Parser.parse()`、`KnowledgeRepository`、`ArtifactStore`、`ReviewProvider`；这些为本项目抽象，不是 DSH API。若宿主原生工作流支持所需语义，可用于执行 DAG，但核心必须保留状态和发布事务；不支持时使用自有状态机 + 受控 Agent 调用。不得因此重新设计已确认知识 IR。先用 FakeAgentExecutor/fixture provider 测试完整闭环，再接入真实 DSH 和网络。POC 不需要构建独立 Web UI、图数据库或通用工作流编辑器。

## 10. 存储与输出

SQLite 为唯一正式运行数据源；原始资料与阶段 artifact 可使用内容寻址文件存储，数据库保存 hash 和引用；JSONL/Markdown 为导出，不是并行事实源。使用 schema migration，workspace 隔离，事务、外键、唯一索引。最小表组：tasks/runs/units/stage_artifacts/events/budget_ledger；entities/entity_revisions/scopes/claims/claim_revisions/sources/snapshots/evidence/evidence_bindings/inferences；patches/patch_ops/verifications/human_reviews/releases/release_members；cq/coverage/gaps。表设计必须支持版本引用和从 release 重建视图；可在 POC 将部分不可变对象以 JSON 保存，但关键引用、唯一键与事务约束不能省略。

输出给顾问的研究简报：研究范围、已验证结论（引用主张和来源）、组织模式与情境、分歧、待确认问题、建议访谈、成本与覆盖结果。参考模型是 release 绑定的视图，区分 AS-IS、Reference、TO-BE；TO-BE 是项目候选建议而非事实。候选知识默认不进入咨询检索结果，可在研究诊断模式显式读取并附状态。
