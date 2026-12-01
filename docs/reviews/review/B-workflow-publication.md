# B — Agent Workflow / 发布事务 对抗审查

| 项 | 值 |
|---|---|
| 审查角色 | 独立对抗性规格审查（分布式系统 / 事务 / 状态机） |
| 审查对象 | `spec/industry-knowledge-complete-v0.2/05-agent-workflow.md`（主责）、`08-dsh-plugin-architecture.md`、`09-implementation-plan.md` |
| 交叉参照 | `04`（预算语义）、`06`（角色输出契约）、`07`（WF/DSH 测试）、`03`（IR 数据契约）、`02`（本体/谓词）、`10`、`HANDOFF` |
| 不可变更基线 | D01、D03–D07、ED03、ED05（技术候选）、ED06；本次审查未建议推翻任何一条 |
| 本地宿主实证版本 | `@deepseek-ai/dsh` **0.2.2-rc.5**（`.../node_modules/@deepseek-ai/dsh/package.json:4`） |
| 方法 | 逐行比对 + 状态对穷举（14×14）+ 事务/预算反例推演 + 本地宿主源码文档核对 |
| 语料约定 | `05:39` = 该文件第 39 行；`DSH docs/...` = 已安装包的 `docs/` 下同名文件 |

> 说明：§3 的宿主实证只证明「该版本的该 seam 存在及其字面契约」，**不证明**它能满足 05/08 假设的业务语义。08:29 已自承「均是待核查扩展点或候选名称」，本审查把「待核查」推进为「已核到的现状 + 缺口」。

---

## 0 结论摘要

1. 状态机不作为可交付规格：14 个 Run 状态里 `PAUSED`、`CANCELED`、`FAILED` 在 mermaid 中**没有任何节点**，`FAILED`/`CANCELED` 在所有位置**零入边**；穷举 14×14（196 格，非自反迁移格 182）后有 **30 个状态对完全未定义**（占非自反格 16.5%），其中 22 个属「任何非终态是否可取消/是否可失败」这一族。
2. `AWAITING_REVIEW` **只有一条出边**（→ COMMITTING）。人工驳回、要求修订、补证、结束为 partial 全部无路径，且与 05:86「人工可补充证据…不得绕过 G0–G4/G6」正面冲突——补证没有回边，等于「审核即通过」。
3. 四个关键 hash（`content_hash`、`patch_hash`、`dependency_hash`、`approved_subset_hash`）**全部无规范化算法**，而 G6、审核复用、幂等键三处正确性全部押在它们上面：同一逻辑内容可产生不同 hash，同一 hash 也可对应不同内容。
4. 「部分发布依赖闭包」**没有闭包算子**，`KnowledgeRelease` 也不记录 entity/scope/inference/snapshot 成员——WF08/WF09 没有任何可断言之物，发布清单无法满足 05:70「支持重现旧视图」。
5. 发布事务写的是「读 → 比 → 写」序列，未指定 `WAL`/`BEGIN IMMEDIATE`/指针 CAS，且 05:43 用「单工作区单发布者**或** SQLite 事务锁」把实现选择留成二义——多进程或崩溃恢复下会产生「知识行已提交、指针被覆盖」的孤儿 release。
6. `03:111` 明确把 Claim 生命周期迁移的权威交给「05 冻结后状态表」，但 05 **只有 Run 和 Unit 两张状态表**：P1 退出条件（09:8「状态迁移表」）在字面上不成立。
7. 预算侧不是「并发不够紧」而是**计量根不存在**：委派给 DSH 子 Agent 后，Core 看不到子 Agent 内部的逐次模型调用（宿主只回传最终 structured 结果，token-meter 是上下文压力快照而非 per-call 计费），04:34 的 MUST「不得由模型估算代替运行计数」在推荐架构下无法满足。
8. 权限存在一条可执行的提权路径：`knowledge_review`（05:116「人工授权入口」）在单进程插件里没有任何「人类」判别机制，05:120 只说「从宿主或核心授权上下文取得」却没给实现，最省事的实现就是读模型传来的 role 参数。
9. 数据契约整体偏「够描述、不够重建」：缺 `entity_revision_refs`/`scope_refs`/`snapshot_refs`、缺 receipt 与 ConflictReport 契约、缺 staging 表、`HumanReview` 连 `claim_id` 都没有（只有裸的 `claim_revision`）。
10. 工程面缺的全是「不写就会在 P2 崩」的项：schema_version 兼容窗口、migration 前后兼容与备份、artifact 保留/GC/法务删除、workspace 隔离与路径穿越、恢复扫描与半写 artifact 处置。
11. 验收侧 07 的 WF/DSH 断言方向正确但**浅一层**：无「预算预留后崩溃」「审核复用 hash 等价性」「release DAG 重建」「取消后部分发布」「重基线上限」断言（本报告 §4 补 26 条）。
12. 结论：**P1 不能按现状冻结**。以下 8 条 blocker 必须先落成表/算法/字段，其余 24 major 可在 P1 内以 ADR 记录后并行推进。
13. 需用户决策 7 条：DR-B08、DR-M05、DR-M10、DR-M12、DR-M15、DR-M22、DR-M24。
14. 未发现需要推翻 D01/D03–D07/ED03/ED05/ED06 的冲突；所有问题都在实施层可修，不必动基线。

---

## 1 发现清单

严重性：**blocker** = 不解决则 P1 无法冻结或会导致数据损坏/错误发布；**major** = 返工或正确性风险；**minor** = 一致性与可读性；**observation** = 可选优化。

### 1.1 Blocker（8）

| ID | 级别 | 主题 | 证据（文件:行 / 原文） | 影响 | 修订建议 | 决策 |
|---|---|---|---|---|---|---|
| DR-B01 | blocker | 状态机有 3 个状态无节点、30 个状态对未定义，无法产出「状态迁移表」 | `05:20-36`（mermaid 仅 11 节点 A–J/N，无 PAUSED/CANCELED/FAILED）；`05:39`「任一非终态可按安全检查点 PAUSED…CANCELED/FAILED/COMPLETED 是终态」；`09:8` P1 退出条件要求「状态迁移表」 | FAILED/CANCELED 无入口 → 技术故障与用户取消无处落库；「安全检查点」未定义，PAUSED 的入口条件不可实现；实现方只能自造迁移，WF03/WF12 断言失去锚点 | 改为表驱动：`(from, to, guard, 副作用, 事件类型, 是否需 checkpoint)`；逐状态写明 CANCELED/FAILED 入口守卫；定义「安全检查点 = 阶段边界 + 预算结算完成 + 发布事务之外」；mermaid 由表生成（见 DR-O02） | — |
| DR-B02 | blocker | `AWAITING_REVIEW` 单出边：人工驳回/修订/补证/partial 结束全无路径 | `05:33` `H -->\|decision recorded\| I`；`05:68`「无人工审核接口则将相关主张保留 pending_review」；`05:86`「人工可补充证据…不得绕过 G0–G4/G6」 | 只有 approve 能离开该状态 → 语义等于「送审即通过」；`HumanReview.decision` 有 reject/request_revision 枚举却无对应迁移；人工补证若走 COMMITTING 必然绕过 G2/G3，形成自我矛盾的发布路径 | 增 `AR→COMPILING`（request_revision/mapping 修复）、`AR→RESEARCHING`（补证=needs_evidence 路由）、`AR→ASSESSING`（全部驳回或按配置结束 partial）、`AR→AR`（多轮/多审核人，需轮次上限）；补证必须生成新 patch 并重新过 S06（禁止原地加证据后直接提交） | — |
| DR-B03 | blocker | 四个 hash 无规范化算法，却承载 G6、审核复用、幂等三处正确性 | `05:47`「hash 使用确定性 JSON 序列化或原始文件字节，明确算法」；`05:66` decision 含 `dependency_hash`；`05:92` `idempotency_key=workspace_id:patch_hash:approved_subset_hash`；`05:84` G6「patch hash、审核对应版本」 | 未定义则「同一逻辑子集」可算出不同 hash → 重复发布；「不同内容」也可能复用同一审核（审核复用误判）→ 错误发布。这是 05 中唯一被三处共同依赖的隐含算法 | 定义 canonical JSON（键升序、UTF-8、数字禁浮点、`null` 与缺失区分、数组有序）+ 分域前缀 `sha256("dkp:v1\0"+bytes)`；为每个 hash 写明**字段投影清单与排除字段**（如 `created_at`、provider 元数据、`attempt`）；给出 approved_subset_hash = `H(sorted[(op_id, H(op_payload))] + base_release_id + policy_version)` | — |
| DR-B04 | blocker | 部分发布「依赖闭包」无算子；release 清单不含闭包成员引用 | `05:90`「以通过门禁的 claim 及其依赖闭包作为发布子图」；`05:70` release 字段仅到 `claim_revision_refs, review_refs`；`07:38-39` WF08/WF09 | 闭包成员（entity_revision、scope、evidence_binding、evidence、snapshot、inference、premise 的 claim revision、predicate registry 版本、taxonomy concept、ontology_version）一条都没列举；release 也不存这些引用 → 无法重建视图（`05:70`「支持重现旧视图」），WF08/WF09 无可判定对象 | 给出闭包形式定义：`closure(S) = 最小集 s.t. 每个成员的全部引用闭合`，逐类对象给「成员判定 + 传递边」；拒绝传播规则（被拒成员 → 依赖它的 claim 不得进子图）；release 增 `closure_refs{entity_revision_ids[], scope_ids[], evidence_binding_ids[], snapshot_ids[], inference_ids[], predicate_registry_version, taxonomy_versions[]}` | — |
| DR-B05 | blocker | Claim/Entity 生命周期状态表缺失（03 已把该职责交给 05） | `03:111`「合法迁移以 05 冻结后状态表为准」；`05:19-41` 仅 Run/Unit 状态；`03:44` `lifecycle: {status, maturity}` | candidate/verifying/verified/pending_review/published/superseded/deprecated 与 entity 的候选/正式无迁移权威；deprecation 的生效语义（`03:68` 双时间）无载体；WF14、IR08、IR09 的断言无法落到状态字段 | 补三张表（claim / entity / release）＋字段 `lifecycle_status`、`status_changed_at`、`effective_from/effective_to`、`supersedes/superseded_by`；规定状态只由「release 提交」或「依赖失效扫描」两类代码路径改变，Agent 无写权限 | — |
| DR-B06 | blocker | 「新实体仅被拒主张使用→不写正式知识」与「claim 必须引用 entity_id」互斥 | `05:90`「如果新实体仅被拒绝主张使用，不自动写入正式知识」；`03:37-40` claim proposition 用 `entity_id`；`05:79` G1 校验「ID…引用」；`05:64`「事实性关系通过 Claim 发布」 | 实体不入库 → patch 的 `add_entity` op 与依赖它的 op 出现悬空 `target_id`（G1 应拒/外键失败）；实体入库 → 未过 G3/G4 的实体进了正式知识。两条路都违规，发布算法自相矛盾 | 分离「实体身份」与「实体事实主张」：实体在过 G0–G2 后可写入 `provisional` 状态，默认检索不投影，release 记录 `unreferenced_entity_ids[]` 与 `provisional_entity_ids[]`；被拒主张的实体保持 provisional 且不进闭包；provisional 的晋升/GC 由单独策略决定 | — |
| DR-B07 | blocker | 发布事务「读→比→写」无隔离级别/锁/指针 CAS，存在丢失更新与孤儿 release | `05:92`「读取 current release→比较 base_release_id→…→更新 current release 指针」；`05:43`「单工作区单发布者**或** SQLite 事务锁」 | 默认 deferred 事务或自动提交下，两个写者可同时通过 base 检查，后者覆盖指针，前者提交的知识行成为不可达孤儿（半成品 release）；「或」让实现可能选进程内互斥锁，跨进程/崩溃即失效 | MUST：`journal_mode=WAL`＋`busy_timeout`＋`BEGIN IMMEDIATE`；指针用 CAS（`UPDATE ... WHERE workspace_id=? AND release_id=<expected>` 且 `changes()==1`，否则回滚重编译）；幂等键插入同事务且 `UNIQUE(workspace_id, idempotency_key)`；`SQLITE_BUSY` 映射为可重试错误码（05:120 需补 `BUSY`/`DEADLINE_EXCEEDED`） | — |
| DR-B08 | blocker | 委派子 Agent 的内部模型调用无法满足 04:34 的「必须以运行计数计量」 | `04:34`「预算计量不可由模型估算代替运行计数」；`05:96`「每个模型/检索/获取调用记录…usage、成本或 unknown」；`08:9` 推荐「Core 自有状态机 + DSH 子 Agent」；`DSH docs/subsystems/subagent.md:272-279`（父只拿最终 `structured`/text）；`DSH docs/subsystems/token-meter.md:3`（measurement 是 request-pressure 快照，不是计费） | Core 只看见子 Agent 的最终结果，看不见其内部 N 次调用的 tokens/cost；`max_model_calls`、`max_input_output_tokens`（`04:27`）在委派模式下不可计数 → WF02 的「原子预留」只约束 Core 自己发起的调用，子 Agent 内部可无界超发 | 三选一（需决策）：(a) 预算以「一个委派=一个预算包」下发，并在适配层包装 LLM 调用点计数（要求宿主提供可拦截的 LLM seam，当前 0.2.2-rc.5 未见）；(b) 退化为「调用次数 + 字符数」硬上限，usage 记 unknown 并在评测声明不可比（符合 `04:34` 的 unknown 分支）；(c) 子 Agent 只做单次结构化调用，不跑完整 loop（放弃 ED03 的独立 loop 能力） | **需用户决策** |

### 1.2 Major（24）

| ID | 级别 | 主题 | 证据 | 影响 | 修订建议 | 决策 |
|---|---|---|---|---|---|---|
| DR-M01 | major | Unit 状态机只有枚举、无迁移规则，`blocked` 无解锁条件 | `05:41`（Unit 状态枚举）；`04:42`「依赖不足时标记 blocked 或改为研究缺口」；`04:85`「可修复问题进入相应 Unit 新一轮」 | `blocked→ready` 的触发（依赖产物门禁通过事件？）、`failed→ready` 重试上限、`running→canceled` 守卫全未定；崩溃恢复后无法判定 Unit 状态 | 补 Unit 迁移表：`blocked` 解锁 = 依赖 artifact 的 G 门禁通过事件；`failed` 重试上限复用 `04:77` 的返修计数；`canceled` 不可逆；`ready→running` 需预算预留成功 | — |
| DR-M02 | major | G0–G6 未映射到阶段/状态，失败「归宿状态」缺失 | `05:76-84`（6 个门禁只有 MUST 检查 + 动词「拒绝/修复/等待审核」）；`05:49-58`（阶段表无 Gate 列）；`09:9` P2 退出条件含「门禁」 | 无法回答「G1 在 S03 还是 S05 强制」「G5 失败进哪个状态」「G6 失败回 COMPILING 还是 FAILED」；验收无法定位断言点，实现可把门禁放在任意位置 | 补映射表：Gate × 强制阶段 × 检查对象 × 失败目标状态 × 事件 × 可重试性。建议：G0 在 S01 入口与 S04/S06 取源前双重强制；G1 在 S03/S05/S07；G2 在 S04/S06；G3/G4 在 S06；G5 在 `VE→CM` 与 `AR` 入口；G6 仅在 COMMITTING，失败回 COMPILING | — |
| DR-M03 | major | `reuse_only` 路径跳过 S07 → NoChangeReceipt 永不产生；CoverageReport.release_id 无定义 | `05:23` `C -->\|fully covered\| N`；`05:57` S07 输出「KnowledgeRelease 或 NoChangeReceipt」；`05:72` CoverageReport 含 `release_id` | fully covered 分支既无 release 也无 receipt → 无幂等凭据，reuse_only 结果不可复核；WF05 在该路径不适用；无新 release 时 `release_id` 取值未定义 | 把 S07 改为「Commit/NoChange」状态，reuse_only 也必须进入并产出 NoChangeReceipt；CoverageReport 增 `basis_release_id`（读取的 release）与 `produced_release_id\|null` | — |
| DR-M04 | major | artifact envelope 缺关键字段；`parent_artifact_ids` 不要求无环、不要求含输入 | `05:47` envelope 字段清单；`05:79` G1 只写「DAG」（未说哪个 DAG） | 缺 `content_hash_algorithm`、`size_bytes`、`payload_mime`、`producer{role,model_id,prompt_version,policy_version}`、`attempt_of`；输入未强制进入 parent → 溯源链可断（`05:47` 只禁「仅以对话总结传递」） | envelope 增上述字段；G1 增加 artifact 图无环校验与「本阶段消费的输入 artifact 必须 ⊆ parent 且已提交」校验；`attempt` 与预算账本 attempt 对齐 | — |
| DR-M05 | major | 审核复用判定缺 `dependency_hash` 成员定义与「时效」阈值 | `05:60`「必须比较 claim、scope、绑定证据及推理前提的完整依赖 hash，并重新检查其时效和发布基线」；`05:66`/`05:68` 两处引用 `dependency_hash` | WF14（审核通过后 scope/证据前提变化）无法判定 pass；「时效」无阈值 → 实现自选，可能长期复用过期审核 | 定义 `dependency_hash` = H({claim_revision payload, scope_ids+各自 revision, evidence_binding 集合(id,relationship,directness,scope_match), inference premises 的 revision, predicate_registry_version, ontology_version})；给 stale 规则（统一 TTL、规范性主张强制 TTL、base 变化必失效、来源快照过期必失效） | **需用户决策（阈值）** |
| DR-M06 | major | CAS 状态更新 / 事件追加 / artifact 引用是否同事务未规定；事件日志仅「建议」 | `05:43`「校验合法转换、CAS 更新状态、追加事件并存储阶段产物引用」（一句话四件事）；`05:98`「事件日志**建议**使用 append-only」 | 出现「有状态无事件」或「有事件无状态」→ 审计与重放不可信；WF03/WF10 依赖事件，但规格未 MUST 化 → 实现可省 | MUST：单事务完成「状态 CAS + stage_artifact 插入 + events 插入 + budget 结算」；events 改 MUST，`seq` 每 workspace 单调、`event_id` 唯一、派生事件必须带 `causation_id` | — |
| DR-M07 | major | VerificationReport 决策粒度（claim）与提交粒度（op）不一致，非 claim 操作无审核载体 | `05:66` decisions 键为 `claim_id, revision`；`05:64` ops 含 `add_entity/add_scope/add_inference/propose_deprecation/propose_taxonomy_mapping`；`05:92` `approved_subset_hash` | 非 claim 操作既无 verdict 也无 `human_review_required` → 要么无审核发布（违反 G3/G4），要么永不发布；`approved_subset` 无法从 decisions 派生（DR-B03 的一半根因） | decisions 增 `op_id`（1:1，或显式 op→decision 映射表）；为非 claim 操作定义审核谓词（身份/存在性/范围合法性/词表映射合理性）；`approved_subset` = 过门禁且 decision∈{pass} 的 `op_id` 排序集 | — |
| DR-M08 | major | HumanReview 字段不足以支撑绑定、复用、补证、时效 | `05:68` 字段清单（只有裸 `claim_revision`，无 `claim_id`）；`05:86`「人工可补充证据」；`05:66`「requires_human 不算最终批准」 | 无法定位被审对象；缺 `base_release_id`/`policy_version` → 无法判断审核是否仍适用；缺 `approved_op_ids`/`conditions`/`auth_method`/`expires_at`/`attached_evidence_ids` → 人工补证无落点（与 DR-B02 联动） | 补全字段；`decision` 增 `approve_with_conditions`；规定「任何 evidence 变更使该审核立即失效并回到 S06」 | — |
| DR-M09 | major | NoChangeReceipt / ConflictReport / 「receipt」三个被引用对象完全没有字段契约 | `05:57`（NoChangeReceipt）；`05:55`（ConflictReport 为 S05 输出）；`05:92`「同一已提交键返回原 receipt」；`06:49`「`KnowledgePatch` + `ConflictReport`（见 05）」 | 06 显式指向 05 的 ConflictReport 契约，而 05 未定义；receipt 无字段 → 幂等重放无法比对内容；冲突报告无 schema → G4 无法机械校验 | 补三份契约。receipt 至少含：`receipt_id, kind∈{release,no_change}, idempotency_key, patch_hash, approved_subset_hash, release_id\|null, committed_at, replayed:bool` | — |
| DR-M10 | major | staging/quarantine 无状态归属、无表、无检索规则、无晋升、无 GC | `05:70`「未通过的操作进入 staging/quarantine，不可进入正式默认检索」；`05:10`/`05:12`（Researcher/Verifier 写「run staging」）；`05:130` 表清单无 staging/quarantine 表 | 归属（按 run 还是按 workspace 长期）不清 → 后续 run 能否晋升未定义；「默认检索排除」只在文字层，无实现点；无 GC → 无限增长；与 §10 表清单冲突 → P1 migration 不完整 | 定义 `staging_ops(workspace_id, run_id, patch_id, op_id, reason_gate, status∈{staged,quarantined,promoted,discarded}, created_at, promoted_release_id)` 及迁移；唯一晋升路径 = 新 patch + 新审核（禁止原地复活）；所有检索入口默认 `visibility=published` | **需用户决策（归属：run 内 vs workspace 长期）** |
| DR-M11 | major | 预算预留/结算规则缺失：崩溃回收、过期、取消竞态、unknown 科目 | `04:79`「所有预算在调用前原子预留、返回后结算」；`05:96`「崩溃后可再次调用但预算保守计入不确定消耗」；`05:98`（`budget_reserved`/`budget_settled` 事件） | 崩溃后 `reserved` 行永久占用 → 假性预算耗尽（无 TTL 无回收扫描）；「已完成未结算」与取消竞态会重复计入或漏计；`budget_ledger` 表无字段契约 | 定义账本行（`ledger_id, workspace_id, run_id, unit_id, stage, attempt, 科目, reserved_amount, settled_amount\|null, status∈{reserved,settled,expired_unknown}, expires_at`）；规定「重启扫描 reserved 且 attempt 已终止 → 转 expired_unknown 并按保守值计入」；取消时先结算已发出调用再终态 | — |
| DR-M12 | major | 预算时钟与 pause/resume、`max_elapsed_seconds`、unknown cost 的可执行性 | `04:27`（`max_elapsed_seconds`、`max_cost:null` 语义）；`05:96`「暂停/恢复需检查…预算，禁止通过重启清零」；`04:34`（unknown 分支） | 暂停期间是否计时未定 → 用户可无限延长单次预算；`max_cost=null` 时无货币闸；unknown cost 使 `max_cost` 事实上不可执行 | 定义双口径：`active_elapsed`（pause 不计）与 `wall_clock`（含 pause）各自上限；unknown 成本时强制 fallback 到调用数/字符数硬上限并记录 `budget_mode` | **需用户决策（口径）** |
| DR-M13 | major | 并行度口径歧义（task vs run）；多 Run 并发绕过限制 | `05:96`「默认同一任务并行 Unit 不超过 2」；`04:5`「Task 可有多次 Run」；`05:43`「其他 run 可并发研究」 | 若限「每 task 2」，多 run 并发则总并发无上限；若限「每 run 2」，多 run 同样无上限 → provider 限流与账本超发（WF02 测不到跨 run 场景） | 三层闸：workspace 全局并发 / run 并发 / unit 并发；限流错误退避是否计预算需明确 | — |
| DR-M14 | major | 05 §1 角色表、05 §8 工具表、06 `allowed_tools` 三处不一致；Verifier 看不到 patch 新增实体 | `05:7-13`（角色表）；`05:102-118`（工具表）；`06:3`（注入 `allowed_tools`、`remaining_budget`）；`05:104`（`knowledge_search`「各角色，默认 published」）；`05:11`（Compiler 可读「候选事实」） | (i) Compiler 的「候选事实」无对应工具（`candidate_submit` 只写不回读）；(ii) Verifier 校验 patch 新增 entity 时 `knowledge_get` 默认 published → NOT_FOUND，G1/G3 无法完成；(iii) 06 要求注入 `remaining_budget` 但无预算查询工具（`research_status` 限主 Agent）；(iv) `research_*` 限「主 Agent/用户」，而 Orchestrator 在 §1 只有 spec/任务写权限 | 工具表增 `candidate_get/list`（Compiler）、`budget_status(unit_id)`（各角色只读自身）、`knowledge_get(visibility∈{published,staging,patch})`；`research_*` 显式列 Orchestrator；产出一张「角色 × 工具 × 可见性」矩阵并让 06 从中派生 `allowed_tools` | — |
| DR-M15 | major | 「actor/role 不可伪造」与「人类」判定在单进程插件中无实现路径，存在提权后门 | `05:120`「actor/role 从宿主或核心授权上下文取得，不能相信模型传入的 role 参数」；`05:68`「身份由运行时或本地明确的人工操作记录，不由模型生成」；`05:116` `knowledge_review`「人工授权入口」；`08:31`「若宿主无权限隔离…校验 actor/capability」 | 规格只给要求不给机制 → 最省事实现就是读模型传的 `role`/`approver` 参数：任何 Agent 可自称 Human 批准自己的 patch（提权）；也无「宿主不提供身份」的降级方案 | MUST 三层绑定：(1) 角色 = 注册作用域（每角色一个 agent preset，工具在 preset 内注册，DSH `ToolRestriction` 支持 allow-list）；(2) 人类决定经宿主审批 seam（`ctx.approval.request`，`allowed-once`，审计成对）；(3) 核心侧 capability token（`role, run_id, patch_hash, expires_at`）在服务层校验。降级：无审批 seam 时 `knowledge_review` 仅由本地 CLI 子命令产生，`human_reviews.channel=cli` | **需用户决策（通道选型）** |
| DR-M16 | major | `execute(..., allowedTools, ...)` 在 DSH 无直接对应：`persona`/`toolFilter` 已移除 | `05:126`；`08:29`「`ctx.subagents` 等均是待核查扩展点」；`DSH docs/upgrade-guide/v0.2.1-alpha.1/subagent-preset-composition/guide.md:12`「rejects `persona` and `toolFilter`… selects a preset through `agentPreset`」「Fork inherits the parent's preset and cannot independently change persona or restrict tools」 | 把 `allowedTools` 传给子 Agent 在 0.2.2-rc.5 不可行；Fork 无法限工具 → Verifier 可能继承 Compiler 的写工具，DSH02/DSH03 直接失败 | 改用「per-role agent preset + preset 插件内 `ctx.tools.restrict({allow})`」；**禁止用 fork 作为角色隔离手段**；`allowedTools` 降级为「preset 已限定工具集」的声明字段，Core 侧再做 capability 复核 | — |
| DR-M17 | major | 结构化输出契约不足：不保证存在、仅 object 根、冷恢复不继承 schema | `05:47`「模型产物无法解析时允许一次结构修复」；`06:73`「输出结构无效先走确定性校验，必要时一次修复」；`DSH docs/subsystems/subagent.md:272-279`「Requesting a schema does not guarantee presence」；`:578`（object-rooted）；`:140`「a later cold resume does not inherit the output schema」 | 假定 `structured` 必存在会在 provider 不支持时崩；非 object 根契约被宿主拒绝；恢复后 schema 丢失导致 attempt 2 输出无法按同规则校验 | 三段降级：`structured` → 文本 + Core 侧确定性抽取（parse + schema 校验）→ 一次修复 → 失败保留 checkpoint；所有契约冻结为 object 根；恢复时由 Core 重新下发 schema，不依赖宿主记忆 | — |
| DR-M18 | major | 崩溃恢复边界未定义：宿主只保证 session log，插件私有状态恢复算法缺失 | `05:43`；`05:96`；`DSH docs/subsystems/persistence.md:376`（append、flush 是 durability barrier）；`:230`（`ctx.agents.resume({resumeSessionId})`）；`DSH docs/subsystems/session.md:788`（插件记录为 experimental 且 `ignorable: true`） | run 状态、预算、发布指针全在插件 SQLite → 「哪些调用已发出、哪些 artifact 半写、COMMITTING 是否已提交」必须自恢复，规格无算法 → WF03/WF04 无法通过 | 定义启动恢复扫描（run 状态 + 最近事件 + artifact 存在性 + DB 事务结果）；规定写入序：内容寻址写 blob → fsync → DB 事务提交引用；COMMITTING 崩溃以「是否存在 release 行」为唯一判据；把「插件记录」明确定位为非事实源 | — |
| DR-M19 | major | `schema_version` 兼容策略缺失 | `05:47`（envelope 含 `schema_version`）；`05:64`（patch 含 `schema_version`）；`03:33` 示例 `0.1.0` 与 `04:18` 示例 `0.2.0` 并存；`09:8` P1 要冻结 schema | schema 升级后旧 release 的 artifact 是否可读未定；未知字段（`additionalProperties`）策略未定 → 迁移后旧 release 无法重建（违反 WF13「重现相应知识版本」） | 定义 semver + 只增字段的 minor 规则、reader 支持 N/N-1、冻结后 `additionalProperties:false` 且新增字段必须走 minor + 默认值、每个 release 固化其 `schema_version` 快照并纳入 golden rebuild 测试 | — |
| DR-M20 | major | migration 前后兼容与 SQLite 运维约束缺失 | `05:130`「使用 schema migration，workspace 隔离，事务、外键、唯一索引」（一句话）；`09:8` P1 交付「SQLite migration」；`08:46`「SQLite FTS5（中文分词/trigram 效果必须实测）」 | 无迁移编号/校验和/事务包裹/失败回滚；未规定升级后旧 run 能否 resume（旧 artifact 可能不可解析）；未禁止 downgrade；FTS5 索引重建未进迁移 | MUST：编号迁移 + 单事务 + `PRAGMA user_version` + 迁移前 `VACUUM INTO` 备份 + 检测到更高版本 fail-closed（禁降级）+ FTS 重建步骤 + 迁移后自检（行数/外键/FTS 命中） | — |
| DR-M21 | major | artifact 保留、GC、DB↔FS 引用一致性缺失 | `05:130`「原始资料与阶段 artifact 可使用内容寻址文件存储」；`08:46`（目录结构）；`03:72`（授权与版权约束） | 无引用计数/保留期/孤儿清理/一致性校验 → 磁盘无限增长；或删除仍被引用的原文 → 证据不再可定位（G2 失效）；授权到期必须删除时无流程 | 定义 `artifact_blob(hash, size, refcount, retention_class, legal_hold, created_at)`；引用计数 + 定期 GC dry-run 报告 + 授权到期流程（证据转 `retention_restricted` 并退出检索，保留定位元数据） | — |
| DR-M22 | major | 取消语义在 COMMITTING / 审核中未定义 | `05:39`「任一非终态可按安全检查点 PAUSED」「审核等待允许恢复」「已成功提交的 release 不因后续取消自动回滚，结果须注明已发布内容」；`05:109`（`research_pause/resume/cancel`） | COMMITTING 内取消与事务原子性冲突（不能停在半提交）；取消后 staging 操作、pending review、依赖索引标记的归属未定；CANCELED run 无 `outcome`（`05:41` 只在 COMPLETED 语境定义）→ 无法「注明已发布内容」 | 规定「取消只在检查点生效；COMMITTING 内取消置位、提交后立即生效，终态为 `COMPLETED(outcome=partial, cancel_requested=true)`」或新增独立终态；CANCELED 必须写 `published_content_ref`；取消不得丢弃已提交 release、staging 记录与依赖标记任务 | **需用户决策（终态建模）** |
| DR-M23 | major | 07 的 WF/DSH 断言浅一层，未覆盖本报告多数风险 | `07:31-49`（WF01–WF14、DSH01–DSH05）；`07:51`「必须以断言验证持久化状态…不能仅凭模型文本中说通过」 | 无「预留后崩溃」「审核复用 hash 等价」「release DAG 重建」「取消后部分发布」「重基线上限」「门禁→状态映射」「staging 不可检索」「Verifier 解析新实体」等断言 → 上述缺陷可全部通过现有验收 | 采纳 §4 的 26 条断言，并把每条绑定到对应 DR-ID，形成「发现 → 断言」可追溯矩阵 | — |
| DR-M24 | major | 部分发布后的「后续审批」无载体：run 已终态，谁提交剩余子集？ | `05:39`「重新研究创建新 Run」；`05:90`「运行进入 AWAITING_REVIEW 时可按配置先提交独立子集或结束为 partial，后续审批对剩余操作重新基线检查」 | run 终态后，剩余 staging 操作的批准没有归属状态机；新 Run 会改变 `run_id`，而 patch/idempotency key 绑定旧 run → 可能出现「两份 patch 针对同一批 op」的双提交风险 | 二选一（需决策）：(a) 引入 `RESUME_FOR_COMMIT`/「续批 Run」概念：新 Run 只允许 S06→S07，输入为旧 patch 的 staging 子集 + 新 base，且 `patch_id` 派生链显式记录 `parent_patch_id`；(b) 禁止跨 run 晋升，剩余子集只能重新研究/重新编译生成新 patch | **需用户决策** |

### 1.3 Minor（11）

| ID | 级别 | 主题 | 证据 | 影响 | 修订建议 | 决策 |
|---|---|---|---|---|---|---|
| DR-N01 | minor | Unit 回答状态（5 值）与 `stop_reason`（7 值）、coverage 分母的关系未定义 | `05:41`；`04:81`（stop_reason 枚举）；`04:89`（分母为「冻结 spec revision 的必答 slot」） | `disputed`/`not_applicable` 如何影响分母、`unanswered` 与 `partial` 的判定边界未定 → 覆盖率口径可被无意放大 | 给「slot 状态 ← claim 状态 + stop_reason」判定表；`not_applicable` 必须带理由并从分母剔除且单独报告 | — |
| DR-N02 | minor | WF12 只测「release 不回滚」，未测 staging/pending review 归属 | `07:42`「取消后已存在合法 release → 不自动回滚，记录已发布内容」 | 取消后 staging 与待审项的行为无人断言（与 DR-M22 联动） | 扩为三条断言：release 不回滚、staging 仍可枚举且不可检索、pending review 有明确终态 | — |
| DR-N03 | minor | `knowledge_search` 的 `release_id?/as_of` 表达力不足 | `05:104`（参数）；`03:68`（双时间维度）；`07:43` WF13 要求「分别重现相应知识版本」 | 只有单值 `release_id?` → 无法表达「该 release 及其历史链」与「某时点的知识视图」，WF13 只能部分满足 | 参数改为 `release_selector{kind: latest\|exact\|as_of, value}`；`as_of` 明确是 system time 还是 valid time（两者都要能表达） | — |
| DR-N04 | minor | 「重试 2 次」与「返修 2 次」两个 2 未定义是否叠加 | `05:96`「transient error 指数退避最多 2 次」；`04:77`「校验最多 2 次返修」 | 同一阶段可能 2 次重试 × 3 轮返修 = 6 次调用，预算与耗时估算偏差 | 明确两个计数器独立、各自上限、以及总调用上限（`max_model_calls`）为硬闸 | — |
| DR-N05 | minor | 错误码未逐项标注可重试，且缺 BUSY/DEADLINE | `05:120`「包括是否可重试」+ 枚举清单 | 实现需自行猜可重试性 → 重试策略与预算记账不一致 | 每个错误码加 `retryable` 与 `计预算?(是/否/unknown)` 两列 | — |
| DR-N06 | minor | `CandidateBundle` 与 `candidate_submit` 的对象命名不一致 | `06:35`（`CandidateBundle {...}`）；`05:113`（返回「candidate bundle ID」）；`05:11`（Compiler 读「候选事实」） | 实现方需自造对象名 → schema 与测试 fixture 漂移 | 统一为一个类型名并写入 §4 契约清单，附 `schema_version` | — |
| DR-N07 | minor | 报告要求「成本与覆盖结果」但未绑定 CoverageReport/Metrics 字段 | `05:132`（输出给顾问的研究简报）；`05:72`（CoverageReport 含未定义的「指标」） | 「成本」在报告中无字段来源 | `CoverageReport.metrics` 给出固定字段（calls/search/fetch/model/tokens/cost_or_unknown/reuse_rate/wall_clock） | — |
| DR-N08 | minor | `max_model_calls`、`max_verifier_rounds` 在 05 无消耗归属 | `04:27`（两个预算项）；`05:96`（只提 search/fetch/model 调用记录，未说 verifier round 计数） | S06 返修路由的轮次无计数主体 → 超轮次无法阻止 | 在预算账本中增 `verifier_round` 科目，由 S06 入口原子预留 | — |
| DR-N09 | minor | 05 §10 表组与 §4 对象不闭合 | `05:130`（最小表组）；`05:57/70`（NoChangeReceipt、staging） | 无 `receipts`/`conflict_reports`/`staging_ops` 表 → migration 遗漏，实现时临时加表导致迁移不可控 | 表组补 `receipts`、`conflict_reports`、`staging_ops`、`gate_results`（若采纳 DR-O03） | — |
| DR-N10 | minor | 08 数据目录未体现 workspace 维度 | `08:46`「workspace/library/knowledge.sqlite」；`05:130`「workspace 隔离」 | 多 workspace 时目录与路径规则不清（叠加路径穿越风险） | 目录模板明确 `workspaces/<workspace_id>/...`，且 `workspace_id` 必须是所有唯一键前缀 | — |
| DR-N11 | minor | 09 P2 退出条件未含运维与恢复扫描 | `09:9`「L1 通过；故障注入、原子发布、幂等、并发、拒绝未验证知识」 | WAL/备份/迁移回滚/恢复扫描没有退出条件 → P2 可「测试全绿但无法存活一次崩溃」 | P2 退出条件追加：崩溃恢复扫描、备份/还原演练、迁移失败回滚演练 | — |

### 1.4 Observation（6）

| ID | 级别 | 主题 | 证据 | 建议 |
|---|---|---|---|---|
| DR-O01 | observation | P2 阶段的明显过度设计 | `09:9`（P2 范围）；`05:70`（staging/quarantine）；`05:68`（`role` 字段暗示多角色审批）；`05:92`（重基线自动化）；`05:118`（`knowledge_export`）；`05:132`（参考模型视图） | P2 只做：单 workspace、单进程、单用户审批、手动 rebase（超限即人工）、无 export、无视图渲染、无 FTS 中文调优。staging 只做 `staged/ promoted/ discarded` 三态，不做完整隔离状态机 |
| DR-O02 | observation | mermaid 与文字漂移已实际发生（3 个状态无节点） | `05:20-36` vs `05:39` | 状态机改为表驱动，mermaid 由表生成；CI 校验「表中状态集 == 文中枚举集」 |
| DR-O03 | observation | G0–G6 结果应成为可审计产物 | `05:76-84` | 增 `gate_results` 表/artifact（`gate_id, subject_ref, verdict, failed_check_ids[], decided_at`），G6 的「事务」项由代码断言而非人工 |
| DR-O04 | observation | 缺「从 release 重建视图」的可执行校验 | `05:70`「支持重现旧视图」；`07:43` WF13 | 提供 `rebuild_view(release_id)` 命令 + golden fixture，作为 WF13 的实现载体 |
| DR-O05 | observation | 幂等表应有内容比对，而非只比 key | `05:92`「同一已提交键返回原 receipt」 | 幂等行存 `payload_digest`；键命中但 digest 不符 → 返回 `IDEMPOTENCY_CONFLICT`（防哈希碰撞与实现漂移静默复用） |
| DR-O06 | observation | 审核复用是隐式的，不可审计 | `05:60` | 产出显式 `ReviewReuseDecision{decision_id, reused_review_ids[], dependency_hash, base_release_id, staleness_check, decided_at}` |

---

## 2 状态机迁移矩阵

### 2.1 (a) 图中存在但文字未定义入口/出口的状态

mermaid 只有 11 个节点（`05:20-36`：CREATED、SCOPING、CHECKING_EXISTING、PLANNING、RESEARCHING、COMPILING、VERIFYING、AWAITING_REVIEW、COMMITTING、ASSESSING、COMPLETED），而文字列 14 个（`05:39`）。逐项核对后，**不存在「图有而文字完全无描述」的状态**（§3 阶段表 S01–S08 可一一对上），真正的问题是**入口守卫未定义**，共 3 处：

| 状态 | 图上的入边 | 文字状态 | 缺口 |
|---|---|---|---|
| COMMITTING | 从 VERIFYING（`05:31`「eligible subset」）、从 AWAITING_REVIEW（`05:33`） | `05:57` S07「patch、报告、必要的人工决定」 | **入口守卫未定义**：图允许 `VE→CM` 直连，等于允许跳过 G5；必须写明「高风险/规范/指导性主张在 VERIFYING 出边前必须已满足 G5，否则只允许进入 AWAITING_REVIEW」 |
| ASSESSING | 从 CHECKING_EXISTING（`05:23`）、VERIFYING（`05:32`）、COMMITTING（`05:35`） | `05:58` S08 | **入口前置未定义**：复用路径上无 release 也无 receipt，S08 的输入声明是「release、spec、日志」——release 可缺失，但 `05:72` 的 CoverageReport 必填 `release_id`；且 S03–S07 的产物一律为空，S07 的 NoChangeReceipt 无人产生 |
| COMPLETED | 从 ASSESSING（`05:36`） | `05:39` 终态；`05:41` `outcome` | **入口与 outcome 的映射未定义**：`outcome` 有 4 值但未说明由谁在何时写入；CANCELED 无对应字段（见 DR-M22） |

### 2.2 (b) 文字列出但图中不可达的状态

| 状态 | 图中入边数 | 文字授予的入口 | 结论 |
|---|---|---|---|
| PAUSED | **0（无节点）** | `05:39`「任一非终态可按安全检查点 PAUSED」 | 文字授予「所有非终态」，但「安全检查点」从未定义 → 入口可实现为任意时机（含事务中途），与 `05:92` 的原子事务冲突 |
| CANCELED | **0** | 无直接授予；仅 `05:39`「CANCELED/FAILED/COMPLETED 是终态」「用户取消和技术故障分别记录」+ `05:109` `research_pause/resume/cancel` 工具 | **不可达**：从 10 个非终态到 CANCELED 没有任何一条文字授权，工具存在但状态机无入口 |
| FAILED | **0** | 无直接授予；仅 `05:39` 同类句子 | **不可达**：既未说明「哪种技术故障进入 FAILED」，也未说明「何时应重试而非失败」；`04:81` 的 `technical_failure` 是 stop_reason 而非状态 |

逐一检查 10 个非终态（CREATED→ASSESSING）：**PAUSED 全部可达（文字层面）；CANCELED、FAILED 从每一个非终态都不可达**（图中零入边、文字无逐个授权）。

### 2.3 (c) 非法或缺失迁移

| 编号 | 问题 | 证据 | 后果 |
|---|---|---|---|
| C-1 | `AWAITING_REVIEW` 只有一条出边 | `05:33` | reject / request_revision / 补证 / partial 结束均无路径 = 「送审即通过」（DR-B02） |
| C-2 | `CHECKING_EXISTING --fully covered--> ASSESSING` 直接跳过 S03–S07 | `05:23` | 无 ResearchPlan、无 patch、无 verification、**无 S07 产出的 NoChangeReceipt**；S08 的 `release_id` 无值；S08 要求的「日志」中 S03–S07 段为空 → CoverageReport 的「复用证据」无结构来源（DR-M03） |
| C-3 | COMPLETED 与 `outcome` 无绑定关系 | `05:41` | 状态与结果可任意组合（可写出 `COMPLETED + outcome=full` 而实际只有空 patch）；CANCELED 无 outcome → 「注明已发布内容」无字段 |
| C-4 | CANCELED 后已提交 release 的语义只有一句话 | `05:39`「已成功提交的 release 不因后续取消自动回滚，结果须注明已发布内容」 | 无 `published_content_ref`；未说明 staging 操作/pending review/依赖索引标记在取消时如何处置；未说明取消请求在 COMMITTING 事务内的时序（DR-M22） |
| C-5 | `VERIFYING --eligible subset--> COMMITTING` 无 G5 守卫 | `05:31` | 高风险主张可沿此边自动发布，绕过 `05:86`「规范性…声称因果效果…默认人工审核」 |
| C-6 | `COMMITTING --base conflict--> COMPILING` 只覆盖一种失败 | `05:34` | 唯一键冲突、外键失败、`SQLITE_BUSY`、依赖闭包校验失败均无归宿（应回 COMPILING/VERIFYING/FAILED，未定义） |

### 2.4 (d) 门禁与阶段的对齐

| Gate | 应在哪个阶段作为退出条件 | 图中/文字是否强制 | 失败后应回到 | 规格现状 |
|---|---|---|---|---|
| G0 安全/授权 | S01（spec 的 eligibility/权限）+ S04/S06 每次取源前 | 仅在 `05:78` 写「拒绝访问/隔离」 | S01（拒任务）或 S04（换源） | **未绑定阶段**；无「隔离」的目标状态/表（应落 staging/quarantine） |
| G1 结构 | S03（计划与 DAG）、S05（patch）、S07（发布前复核） | `05:79` 只写「拒绝操作」 | S03 / S05 | 未说明是三处强制；「DAG」指 Run 内 Unit DAG 还是 artifact 图不清 |
| G2 溯源 | S04（证据入库）、S06（复核原文） | `05:80`「修复/拒绝」 | S04 | 未说明失败是否可原地修（应禁止原地改 artifact，只能新 attempt） |
| G3 语义 | S06 | `05:81`「Verifier 独立检查」 | S05（需重新编译） | 只说「独立检查」，未说失败→哪个状态 |
| G4 推理与反证 | S06 | `05:82`「修复/争议/拒绝」 | S05 / S04 | 「争议」应映射到 claim `disputed` 状态（该状态表不存在，DR-B05） |
| G5 审核策略 | `VERIFYING→COMMITTING` 出边 + `AWAITING_REVIEW` 入口 | 仅 `05:83`「等待审核」 | AWAITING_REVIEW | 图上有 `VE→CM` 直连，门禁形同虚设（C-5） |
| G6 提交一致性 | COMMITTING | `05:84`「重编译/重新验证」 | COMPILING / VERIFYING | 未说明哪些失败回 CO、哪些回 VE、哪些直接回滚为 FAILED |
| 通用 | — | `05:76-84` 无一处要求「门禁结果写事件/artifact」 | — | 门禁不可审计（DR-O03），WF 断言只能靠「最终没发布」间接推断 |

### 2.5 迁移矩阵（14 × 14）

图例：**自** = 自反（非法）；**合** = 合法（图与文字一致支持）；**禁** = 非法（终态出边、回退需跳过门禁）；**未** = 未定义（图中无边且文字未规定）。

列序：`CR`=CREATED `SC`=SCOPING `CE`=CHECKING_EXISTING `PL`=PLANNING `RS`=RESEARCHING `CO`=COMPILING `VE`=VERIFYING `AR`=AWAITING_REVIEW `CM`=COMMITTING `AS`=ASSESSING `CP`=COMPLETED `PA`=PAUSED `CA`=CANCELED `FA`=FAILED

| from \ to | CR | SC | CE | PL | RS | CO | VE | AR | CM | AS | CP | PA | CA | FA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **CR** | 自 | 合 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 合 | 未 | 未 |
| **SC** | 禁 | 自 | 合 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 合 | 未 | 未 |
| **CE** | 禁 | 禁 | 自 | 合 | 禁 | 禁 | 禁 | 禁 | 禁 | 合 | 禁 | 合 | 未 | 未 |
| **PL** | 禁 | 禁 | 禁 | 自 | 合 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 合 | 未 | 未 |
| **RS** | 禁 | 禁 | 禁 | 禁 | 自 | 合 | 禁 | 禁 | 禁 | 禁 | 禁 | 合 | 未 | 未 |
| **CO** | 禁 | 禁 | 禁 | 禁 | 禁 | 自 | 合 | 禁 | 禁 | 禁 | 禁 | 合 | 未 | 未 |
| **VE** | 禁 | 禁 | 禁 | 禁 | 合 | 合 | 自 | 合 | 合 | 合 | 禁 | 合 | 未 | 未 |
| **AR** | 禁 | 禁 | 禁 | 禁 | 未 | 未 | 未 | 未 | 合 | 未 | 未 | 合 | 未 | 未 |
| **CM** | 禁 | 禁 | 禁 | 禁 | 禁 | 合 | 禁 | 禁 | 自 | 合 | 禁 | 未 | 未 | 未 |
| **AS** | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 自 | 合 | 合 | 未 | 未 |
| **CP** | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 自 | 禁 | 禁 | 禁 |
| **PA** | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 禁 | 未 | 未 | 未 |
| **CA** | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 自 | 禁 |
| **FA** | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 禁 | 自 |

矩阵备注：
- `AS→RS` 判「禁」依据 `05:39`「重新研究创建新 Run」——评估发现缺口应新开 Run，不回退。
- `PA→CM` 判「合」仅按 `05:39`「resume 回到记录的阶段」的字面推理；这与 `CM→PA` 未定义构成一对**内生矛盾**：若 COMMITTING 不可暂停（事务不可中断），则 `PA→CM` 只能是「恢复到已提交后的补记状态」，需显式说明。
- `CE→AS` 判「合」是图上的合法边，但其产物缺失问题见 C-2。

### 2.6 未定义迁移清单（共 **30** 项）

**A 族：CANCELED / FAILED 入口（22 项）** —— 从 11 个非终态（10 个阶段态 + PAUSED 本身）到 `CA`、`FA` 各自未定义：

`CR→CA, SC→CA, CE→CA, PL→CA, RS→CA, CO→CA, VE→CA, AR→CA, CM→CA, AS→CA, PA→CA`（11）
`CR→FA, SC→FA, CE→FA, PL→FA, RS→FA, CO→FA, VE→FA, AR→FA, CM→FA, AS→FA, PA→FA`（11）

需补：每个状态的取消守卫（是否需先结算预算、是否保留 staging）、每个状态的技术故障判定（可重试 vs 终态）、以及 `CM→FA` 与 `CM→CO` 的分界（事务失败是否可回滚重试）。

**B 族：AWAITING_REVIEW 出边（6 项）**

`AR→VE`（人工补证后重新验证）、`AR→CO`（驳回/要求修订→重编译）、`AR→RS`（补证路由回研究）、`AR→AS`（结束为 partial 或全拒）、`AR→CP`（审核终结且无剩余可发布项）、`AR→AR`（多轮/多审核人）。

需补：每条边的守卫（例如 `AR→CO` 要求 `decision=request_revision`；`AR→AR` 要求轮次 < 上限）。

**C 族：COMMITTING 与 PAUSED 的自反/互转（2 项）**

`CM→PA`（提交事务内是否可暂停）、`PA→PA`（PAUSED 本身是否可再次暂停）。

**合计 = 22 + 6 + 2 = 30。**

---

## 3 宿主能力降级对照表

实证版本：`@deepseek-ai/dsh` **0.2.2-rc.5**（本地已安装包 `package.json:4`）。下文路径相对于 `<pkg>/docs/`。

| # | 能力 | 05/08 的假设（证据） | 本地实证 | 若不足 → 降级方案 Y | compatibility.md 必验项 |
|---|---|---|---|---|---|
| 1 | **工具白名单 / 角色能力** | `05:5`「角色能力通过工具白名单或隔离执行环境落实，不能只靠提示词」；`05:126` `execute(role, request, allowedTools, …)` | ✅ 有 seam，但**不是** `allowedTools` 参数：`subsystems/tools.md:165` `ToolRestriction{allow,deny}` 作用于作用域继承链；`:182` `ctx.tools.resolve()` 每步裁决；`upgrade-guide/v0.2.1-alpha.1/subagent-preset-composition/guide.md:12`「rejects `persona` and `toolFilter`… selects a preset through `agentPreset`」「Fork…cannot independently change persona or restrict tools」 | Y1 = 每角色一个 agent preset，在 preset 插件内 `ctx.tools.restrict({allow:[...]})`；Y2 = 若 preset 无法按 run 动态生成 → 角色拆成固定 3 个 preset + Core 侧 capability 复核；**禁止**用 fork 做隔离 | 每个 preset 实际可见工具集快照；fork 子 Agent 的工具集实测（预期 = 父 preset） |
| 2 | **独立会话 / 上下文** | `05:5`「验证必须独立会话」；`06:73`「每个新验证调用使用独立会话」 | ✅ `subsystems/subagent.md:140` 本地子 Agent 有 durable Session；`:363` `inheritsParentContext` 标志；fork 会 seed 父历史 | Y1 = 用 `inheritsParentContext=false` 的冷子会话（非 fork）；Y2 = 只能 fork 时，禁止 Compiler→Verifier 直接 fork，改为 Core 序列化 artifact 后另起冷会话 | Verifier 会话的 seed 是否为空（对比父事件数）；fork 与 cold 两种模式下 Verifier 上下文差集 |
| 3 | **结构化输出** | `05:47`「一次结构修复」；`06:73` | ⚠️ `subsystems/subagent.md:272-279`：请求 `outputSchema` **不保证**有 structured（provider 决定）；`subsystems/tools.md:578` 仅 object 根；`subagent.md:140`「a later cold resume does not inherit the output schema」 | Y1 = structured → 文本 + Core 侧 `JSON.parse` + schema 校验 → 一次修复 → 失败留 checkpoint；Y2 = 所有契约冻结为 object 根；Y3 = 恢复时由 Core 重新下发 schema | 无 schema 支持时 structured 是否恒为 `undefined`；冷恢复后 schema 是否真的丢失 |
| 4 | **取消** | `05:126` `abortSignal`；`05:96`「调用前检查取消」 | ✅ `subsystems/subagent.md:97`「Cancellation signal from the spawning context（the tool's `exec.signal`）」；`subsystems/workflow.md:95`「The PTC engine has **no overall elapsed deadline**; it immediately aborts the managed process when cancelled」 | Y1 = run deadline 由 Core 自持定时器 + 调用级 `AbortController`（不依赖宿主 deadline）；Y2 = 不用宿主 workflow 承载 deadline；Y3 = 取消信号必须下沉到 Search/Fetch Provider 的 fetch | 取消后子进程/子 Agent 是否真的终止；取消 → 结算事件的顺序；workflow 取消是否留下半写 artifact |
| 5 | **持久化 / 恢复** | `05:43` CAS + 事件 + 产物引用；`09:10` P3「状态恢复」 | ⚠️ 只有 session 事件日志是 durable（`subsystems/persistence.md:376` 的 append/flush barrier；`:230` `ctx.agents.resume({resumeSessionId})`）；插件私有记录是 experimental 且 `ignorable: true`（`subsystems/session.md:788`） | Y1 = **Core SQLite 是唯一权威**，宿主 session 只用于对话连续性；Y2 = 启动恢复扫描（run 状态 × 事件 × artifact 存在性 × release 行）；Y3 = 不把 plugin record 当事实源（只作展示缓存） | 崩溃点矩阵：各阶段中断后 session 与 SQLite 的一致性；resume 能否在无聊天历史时重建 run |
| 6 | **事件审计** | `05:98` append-only（**建议**） | ⚠️ 宿主事件是 agent/session 词汇（turn/step/tool/approval），不是业务事件；`subsystems/approval.md:86` 提供成对 `approval/asked`+`approval/decided` 审计 | Y1 = 自建 `events` 表并 MUST 化（DR-M06），宿主事件只存引用（`session_id + seq`）不搬运；Y2 = 业务审计断言只对自建表成立 | 宿主日志是否记录模型调用与 tool 调用参数（决定能否作为交叉校验源） |
| 7 | **DAG / 工作流执行** | `05:126`「若宿主原生工作流支持所需语义，可用于执行 DAG，但核心必须保留状态和发布事务」 | ⚠️ `subsystems/workflow.md:5` 单引擎、脚本由模型写、`:65` `stopReason` 闭合 `{completed,cancelled,error}`、`:95` 无总时长 deadline | Y = Core 自有表驱动调度器执行 Unit DAG；宿主 workflow 仅用于「探索性 fan-out」，**不承载状态、预算与发布**（与 `08:9`「不要让宿主执行器成为正式发布权威」一致） | workflow 中断后能否恢复；`maxTotalAgents` 与 05 的并行上限如何对齐 |
| 8 | **人工审批** | `05:68`「身份由运行时或本地明确的人工操作记录」；`05:116`「人工授权入口」 | ✅ `subsystems/approval.md:86` `ctx.approval.request(req)`：需请求会话处于 open turn、outcome 闭合（`allowed-once`）、`unavailable` fail-closed、审计成对；`:33` 支持 `ask`/`never` 策略 | Y1 = 用 approval seam 作为人类通道（推荐），审阅内容经 `displayReason` + artifact 引用呈现；Y2 = 无 UI answerer 时退化为本地 CLI 子命令写 `human_reviews(channel=cli)`，单写者；Y3 = **绝不**用模型自报 approve | 「无 answerer」时 outcome 是否确为 `unavailable`（而非静默 allowed）；open-turn 约束对「暂停后恢复再审」的影响 |
| 9 | **模型调用计量** | `04:34`「预算计量不可由模型估算代替运行计数」；`05:96` 逐调用记录 usage/cost | ⚠️ `subsystems/llm-streaming.md:722` `TokenUsage` 是「per-call accounting」但仅在 adapter 发 `usage` chunk 时存在（`:198`）；`subsystems/token-meter.md:3` 的 `TokenMeasurement` 是「request pressure / positional surface」快照，**不是计费** | Y1 = 委派改为 Core 侧单次结构化调用以便计数（牺牲独立 loop）；Y2 = 只上「调用次数 + 字符数 + turn 数」硬上限，usage 记 unknown 并声明评测不可比；Y3 = 若宿主暴露 LLM 拦截点则包装计数（当前版本未见稳定 seam） | adapter 是否稳定输出 usage；`TokenMeasurement` 能否按 step 差分近似 per-call（只能近似，需标注估算） |
| 10 | **文件 / 网络隔离** | `05:15`「公开内容和用户导入资料均视为不可信数据」+「解析沙箱、网络与文件访问策略需独立实施」 | ⚠️ `subsystems/sandbox.md:11`「`SandboxMode` governs filesystem effects **only**…**Network and process visibility are outside this vocabulary**」 | Y1 = 网络出站策略在 Search/Fetch Provider 层实现（域名 allow-list + 大小上限 + 无凭证转发）；Y2 = 解析器跑独立子进程 + 文件沙箱；Y3 = 无网络隔离能力时拒绝 P3 真实网络接入，只跑 fixture provider | sandbox 模式对子进程的实际覆盖；网络是否完全不受宿主约束（决定 Y1 是否为硬性自建项） |

**§3 的净结论**：05/08 里最需要改的不是「宿主没有能力」，而是 **05 把 DSH 当成「有 `allowedTools` 参数、有结构化输出保证、有 per-call 计费」的宿主**。上表 1/3/6/9 四项的假设都比本地真实能力更强，其中 #9 直接构成 DR-B08（blocker）。

---

## 4 建议新增验收断言

格式：**Given / When / Then**。每条绑定发现 ID，供 07 增补。

| ID | Given | When | Then | 关联 |
|---|---|---|---|---|
| AT-01 | run 在 VERIFYING，预算已预留但未结算 | 进程在模型调用返回前崩溃并重启 | 预留行转 `expired_unknown` 并按保守值计入；run 恢复后不重复预留；账本总额不超过 `max_*` | DR-M11, DR-B08, WF03 |
| AT-02 | 同一 patch 在两次执行中产生 `decision` 顺序不同的报告 | 计算 `approved_subset_hash` | 两次 hash 相等；产生同一 release 指针与同一 receipt（`replayed=true`） | DR-B03, WF05 |
| AT-03 | claim 内容未变，但 scope revision 或 evidence_binding 集合变化 | 尝试复用旧审核 | `dependency_hash` 不同 → 旧审核判失效，必须重新过 S06；发布被拒 | DR-M05, WF14 |
| AT-04 | release R1..R4 已提交且每步 parent 唯一 | 从 R4 逐级回放重建视图，并与 R4 提交时快照比对 | 视图逐字段相等；`rebuild_view(R2)` 得到 R2 时点的知识，不混入 R3/R4 | DR-B04, DR-M08, WF13 |
| AT-05 | run 已提交部分子集（release R2）后收到取消 | 取消在 ASSESSING 边界生效 | run 终态记录为「已发布 partial + `published_content_ref=R2`」；R2 不回滚；staging 项仍可枚举且不出现在 published 检索 | DR-M22, WF12 |
| AT-06 | 同一 patch 连续遇到 base 变化 | 触发第 N+1 次重基线 | 超出配置上限 → 转人工处理状态/事件；不再自动生成新 patch；计数持久化，重启不清零 | DR-M24, DR-M05 |
| AT-07 | patch 含 reject 决定的高风险主张 | Verifier 输出后直接请求 commit | 提交被拒并返回 `REVIEW_REQUIRED`；事件日志有被拒记录；无 release 行 | DR-M02, WF10 |
| AT-08 | 人工审核 decision=request_revision | 审核提交 | run 进入 COMPILING（非 COMMITTING），旧审核不再适用；旧 patch hash 不匹配 | DR-B02, WF07 |
| AT-09 | 人工在审核中补充一条新证据 | 审核 decision=approve | 系统拒绝直接提交，要求生成新 patch 并重新过 S06（G2/G3 不得被绕过） | DR-B02, DR-M08 |
| AT-10 | 两个进程/连接同时对同一 workspace 发布同一 base | 并发执行发布事务 | 一个成功，另一个得到 `STALE_BASE` 或 `BUSY` 且可重试；无孤儿 release（知识行数与 release 成员数一致） | DR-B07, WF06 |
| AT-11 | 两个连接以同一 `idempotency_key` 并发发布 | 并发提交 | 只有一个 release；第二个返回原 receipt；`UNIQUE` 约束生效 | DR-B07, WF05 |
| AT-12 | 一个 run 进入 reuse_only（fully covered） | 运行到终态 | 产出 NoChangeReceipt（字段完整）；CoverageReport 的 `basis_release_id` 有值、`produced_release_id=null`；无 release 行 | DR-M03, RP02 |
| AT-13 | patch 新增 entity 且仅被驳回主张引用 | 执行发布 | 实体不进入 published 默认检索；release 记录 `unreferenced/provisional_entity_ids`；无悬空 `target_id`；外键全部可解析 | DR-B06, WF09 |
| AT-14 | patch 含 `add_entity`、`propose_deprecation`、`propose_taxonomy_mapping` | 查询 VerificationReport | 每个 op 都有 `op_id` 级 decision；缺 decision 的 op 不得进入 approved_subset | DR-M07 |
| AT-15 | 存在 quarantine 操作 | 调用 `knowledge_search`（默认参数） | 结果不含 quarantine 实体/主张；显式 `visibility=staging` 才可见且带状态标注 | DR-M10 |
| AT-16 | 当前 release 中无某实体，patch 新增该实体 | Verifier 用 `knowledge_get` 解析该实体 | 能解析到 patch 作用域内的候选实体（不得返回 NOT_FOUND） | DR-M14 |
| AT-17 | 子 Agent 以 Verifier 角色运行 | 尝试调用 `knowledge_propose` 或写工具 | 工具在该 preset 作用域内不可见/被 `restrict` 拒绝；记录 `UNAUTHORIZED` 事件 | DR-M16, DSH02 |
| AT-18 | 模型在参数里自报 `role=human`、`approver=true` | 调用 `knowledge_review` | 核心按 capability token 判定拒绝；`human_reviews` 无新增行 | DR-M15, WF10 |
| AT-19 | provider 不支持 `outputSchema` | Agent 返回纯文本 JSON | 文本被抽取 + schema 校验通过则接受；不通过则一次修复；仍失败保留 checkpoint 且不进入下一阶段 | DR-M17, WF01 |
| AT-20 | 各阶段边界处崩溃（含 COMMITTING 事务中途） | 重启并执行恢复扫描 | 状态 CAS 与事件数一致（无「有状态无事件」）；COMMITTING 中断时以 release 行存在性为唯一判据；无半写 artifact 被引用 | DR-M18, DR-M06, WF04 |
| AT-21 | artifact 已按 hash 写入磁盘但 DB 事务未提交 | 崩溃后启动 GC dry-run | 该 blob 被识别为孤儿并可回收；已提交 artifact 一个字节都不被改动（不可变） | DR-M18, DR-M21 |
| AT-22 | 旧 release 用 schema 1.x 写入，当前 reader 为 2.0 | 读取并重建旧 release 视图 | 读取成功（N-1 兼容）或明确 fail-closed 并给出迁移路径；不得静默丢字段 | DR-M19 |
| AT-23 | 数据库处于迁移中途失败 | 重新启动 | 数据库回落到迁移前可用状态（备份还原或事务回滚）；不出现半迁移 schema | DR-M20 |
| AT-24 | 构造 artifact path 含 `../` 或绝对路径 / 符号链接 | 请求写入或读取 | 拒绝并记录安全事件；只能访问 `<workspace>/` 下的内容寻址路径 | DR-M21, DR-N10 |
| AT-25 | run 在 PAUSED 状态停留超过 `max_elapsed_seconds` | 恢复执行 | `active_elapsed` 不超限；`wall_clock` 超限 → 按配置拒绝恢复或要求人工重置（重置必须留痕，不得静默清零） | DR-M12 |
| AT-26 | run 已以 partial 结束，剩余 staging 操作存在 | 用户批准剩余子集 | 只有两种情况之一发生：发起「续批 Run」并记录 `parent_patch_id`；或明确拒绝跨 run 晋升并要求重新编译。不得出现两份 patch 提交同一批 op | DR-M24, DR-M10 |

---

## 5 我确认没有问题的部分

以下经逐条核对，**不存在**与 D01/D03–D07/ED03/ED05/ED06 的冲突，也不建议改动；后续修订请保留这些性质。

1. **「事实性关系通过 Claim 发布，不单独写生效边」**（`05:64`）与 D01 的投影语义自洽：`KnowledgePatch` 的 op 集合里没有直写关系边的后门（`05:64` 的 8 种 op 全部落在实体/主张/范围/证据/推理/冲突/弃用/词表映射上），这是本规格最干净的一处设计。
2. **「版本化事实不得原地覆盖」+ 追加修订**（`05:92`、`03:113`）方向正确，且 WF07（patch 改动后 hash 失配即拒发布）与之一致——问题只在 hash 算法缺失（DR-B03），不在模型本身。
3. **Run 状态与 Unit 执行状态、研究回答状态三者分离**（`05:41`）是正确建模：`COMPLETED` 不表示知识可信、`outcome` 区分 full/partial/no_new_knowledge/reuse_only，与 WF11、`04:81` 的 stop_reason 语义相容。
4. **G0–G6 的检查内容本身**（`05:76-84`）维度完整：安全/结构/溯源/语义/推理/策略/一致性七层没有明显遗漏（缺的是与阶段、状态、事件的绑定，不是检查项本身）。
5. **「预留—结算」原子预算模型**（`04:79`、`05:96`）方向正确，是处理外部调用不可 exactly-once 的合理选择；WF02 的断言形式也正确——缺的是崩溃回收与竞态细则（DR-M11）。
6. **幂等键三元组思路**（`workspace:patch_hash:approved_subset_hash`，`05:92`）方向正确：把「子集」纳入键，恰好防止「部分发布」被重复整体提交——缺的是子集 hash 的定义与事务放置（DR-B03/DR-B07）。
7. **「内部 publisher 不暴露无条件 commit 工具」**（`05:120`、`08:50`）与 ED03「Publisher 为代码」一致，工具清单里也确实没有任何 publish/commit 入口，这是权限面的一条硬保障。
8. **审查独立性要求**（`05:60`「Verifier 不读取 Compiler 隐式思考过程，仅获取可审计的推理记录与前提」、`06:73` 独立会话、`03:48`「不要存储或索要模型隐含思维链」）三处表述自洽，且与 DSH03 的断言方向一致。
9. **默认检索排除候选/失效/待复核**（`05:92`、`05:132`）与 `04:89` 的覆盖度口径（候选、待审核、失效不计满覆盖）完全一致，两侧没有口径漂移。
10. **存储选型**（SQLite 单一事实源 + 内容寻址 artifact + JSONL 仅导出，`05:130`、`08:46`）符合 ED05 的候选定位；最小表组的**划分维度**（运行侧 / 知识侧 / 发布侧 / 覆盖侧）合理，缺表项已列在 DR-N09，不是结构性问题。
11. **09 的阶段编排**（P0 探测 → P1 冻结 → P2 Fake 闭环 → P3 真机 → P4 真实知识 → P5 对照，`09:7-12`）与 ED09「先 FakeAgentExecutor 后真实 DSH」一致；P0/P1 的交付清单恰好覆盖本审查所需的证据面。
12. **08:29 的自律表述**（「均是待核查扩展点或候选名称，不能假定当前安装版本存在同名接口」）值得保留为实施纪律；本报告 §3 只是把其中一部分推进为「已核到的现状」，没有改变「以本地版本为准」的原则。