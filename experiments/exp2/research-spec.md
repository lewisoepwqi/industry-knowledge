# exp2-research-spec.md — EXP2 行业知识纵向深化（半导体封测 · 生产运营与计划）

- 日期：2026-12-01
- 定位：在 EXP1（6 条已核验主张、3 家企业）基础上，做**纵向知识链**与**经营模式—组织职能**假设检验；不追求知识包「完整」。
- 前置：P2a.1 的 B1/B2 完成（否则只能产出 candidate，不能发布）。
- 产出：第一个真实 Knowledge Release（reference）+ Industry Knowledge Pack + 缺口清单。

---

## 1. 目标与非目标

### 1.1 目标

1. 对**半导体封装测试**行业的**生产运营与生产计划管理**，形成一条可追溯的知识链：
   `EnterpriseArchetype → ValueChain → BusinessCapability → Process/Activity → Function → OrganizationPattern → Role/Responsibility → Competency`。
2. 选择 3–5 家**可比**企业或业务板块，逐节点给出证据或明确缺口。
3. 检验 EXP1 提出的假设：**经营模式（自营产品 vs 代工/服务）是否影响计划职能的组织安排**；同时找反例与替代解释。
4. 产出四套覆盖率（Evidence / Candidate / Verified / Published），互不混用。
5. 形成一个真实 release 与知识包，作为 EXP3 的输入。

### 1.2 非目标

- 不做全行业普查；不追求「每个节点都有结论」。
- 不用模型常识补齐公开资料缺失的内容。
- 不扩张顶层本体；新概念走提案（`spec/v1/ontology`）。
- 不发布高风险结论（无人工审核时保持 `pending_review`）。

---

## 2. 样本设计

### 2.1 分析单元

- 以**企业**为主；当企业含明显不同业务板块（如产品 vs 代工）时，以**业务板块**为子单元，禁止跨板块放大结论（EXP1 已发生并纠正过一次）。
- 每个结论必须绑定 scope：`industry=半导体封装测试`、`business_model=自营产品|代工服务|混合`、`company_size`、`region`、`valid_time`。

### 2.2 候选样本与可比性

| 候选 | 类型 | 入选理由 | 已知证据基础（EXP1） |
|---|---|---|---|
| 钜芯科技 | 自营产品（设计+封测） | 计划职能在资材部下设计划科 | 1 条已核验 |
| 气派科技 | 自营产品（封测） | 独立计划部，营销→计划→生产 | 已核验 |
| 华润微 | 产品 + 代工双板块 | 计划职能按板块分层 | 已核验（注意板块边界） |
| 长电科技 / 通富微电 / 华天科技 | 规模代工/OSAT | 与前三家形成规模/模式对照 | 通富微电：2026 年募集说明书第 35 页已取（[run-001](run-001/README.md)，6 条 candidate）；长电/华天仍待新增 |
| 一家中型 OSAT 或 EMS 延伸样本 | 代工服务 | 检验「模式」而非「规模」 | 需新增证据 |

**可比性维度**：业务模式、产品/客户结构、规模、区域、资本属性、披露质量。至少保证：
- 同一业务模式下 ≥2 家；
- 不同业务模式下 ≥2 家；
- 至少 1 家「同模式但组织不同」或「不同模式但组织相同」的对照（用于反例）。

### 2.3 最小样本与替换规则

- 最小 3 家、目标 5 家；某家证据不足时**保留缺口**，不用另一家替代其结论。
- 披露质量不足以支撑节点结论时，标 `insufficient_disclosure`，不推断。

---

## 3. 知识链：节点、问题、证据门槛

| 层 | 要回答的问题 | 典型 claim_type | 最低证据 | 允许的缺口 |
|---|---|---|---|---|
| EnterpriseArchetype | 这家企业/板块靠什么赚钱？自营/代工/混合？ | definition / descriptive | 年报/招股书业务描述 + 收入结构 | 可缺收入拆分，标 unknown |
| ValueChain | 在封测价值链的哪一段？前后向延伸到哪？ | descriptive | 官方业务流程图/年报 | 可缺具体工序 |
| BusinessCapability | 支撑该模式的关键能力是什么（计划、良率、交付、客户导入）？ | descriptive / explanatory | 至少 2 条独立证据或 1 条强证据 | 能力清单可缺 |
| Process/Activity | 生产计划的主流程与关键活动（S&OP、周计划、日排产、投料、在制品） | descriptive / prescriptive | 制度文件、岗位说明书、公开流程描述 | 内部流程常缺，标 gap |
| Function | 计划职能放在哪个部门？汇报给谁？与销售/生产/采购如何接口？ | descriptive | 组织架构图、年报、招聘 JD、访谈 | 汇报关系常缺 |
| OrganizationPattern | 集中/分散、按产品/按工厂/按客户；计划与执行是否分离 | explanatory | 多企业对照 + 组织图 | 可只有模式假设 |
| Role/Responsibility | 计划岗位的职责、权限、KPI、任职要求 | descriptive / normative | JD、岗位说明书、访谈 | 可缺薪酬/编制 |
| Competency | 需要什么知识/技能/经验（排产、MRP、跨部门协调、行业工艺） | descriptive / prescriptive | JD + 职业标准 + 访谈 | 可缺分级标准 |

**证据规则**：

- 每个 published claim 至少 1 条 `admitted` 支持绑定；高影响结论（组织模式、职能归属）至少 2 条独立来源。
- 引文必须能定位到原文片段；组织架构图需标注来源与日期。
- 招聘 JD 只能证明「岗位存在/职责描述」，不能单独证明「组织归属」；需与组织图/年报交叉。
- 访谈只能证明「受访者所述」，必须标注受访者角色、时间、匿名化处理；不能当企业级事实。

---

## 4. 知识获取策略（按知识类型）

| 知识类型 | 主要来源 | 获取方式 | 证据要求 | 禁止 |
|---|---|---|---|---|
| 公开资料研究 | 年报、招股书、官网、监管披露、行业报告 | Search → Fetch → 解析（PDF/HTML）→ snapshot → evidence | 可定位原文 + hash + 抓取时间 | 用摘要代替原文；用模型常识补缺 |
| 内部资料提取 | 客户提供的制度、流程、组织图、岗位说明书 | 本地导入（workspace 内）→ snapshot → evidence | 权利/保密标记；来源人；版本 | 未授权外传；把内部资料写成公开事实 |
| 职业标准 | 国家/行业职业标准、技能等级标准 | 公开检索/采购；登记标准号与版本 | 标准号 + 条款定位 | 把「标准要求」写成「企业现状」 |
| 企业招聘 | 招聘网站 JD、校招/社招页面 | Fetch → 解析 → 按岗位/时间存档 | JD 原文 + 发布时间 + 岗位地点 | 用 JD 推断组织层级 |
| 顾问实践 | 顾问项目经验、方法论 | 顾问撰写，标注 `expert_judgment` | 明确「实践观点」而非「行业事实」 | 伪装成证据支持的事实 |
| 专家访谈 | 行业专家、企业人员 | 访谈提纲 → 记录 → 受访者确认 | 角色/时间/匿名化；原话摘录 | 把单人口述当企业事实；未确认引用 |

**统一规则**：公开资料无法支持的结论，只能落到 `gap`、`expert_judgment` 或 `hypothesis` 三类，不得写成 `descriptive` 事实。

---

## 5. 四套覆盖率（独立指标，不改正式语义）

> 正式覆盖率（`coverage.mjs` 的 `coverage_ratio`）语义**不变**：分母 = required − not_applicable；只有 `exact/compatible` 且 `published` 的 claim 计入 covered。以下四套是**研究过程诊断指标**，不得替代或修改正式覆盖率。

### 5.1 Evidence Coverage（证据覆盖）

- 定义：`有 ≥1 条 admitted evidence 的 required slot 数 / required slot 数`。
- 准入：snapshot hash 复算一致；locator 可解析；quote 与原文一致；权利允许使用。
- 用途：判断「资料够不够」；不判断「结论对不对」。
- 不计入：抓取失败、仅有摘要、无定位的摘录。

### 5.2 Candidate Coverage（候选覆盖）

- 定义：`有 ≥1 条 schema-valid candidate claim 的 required slot 数 / required slot 数`。
- 准入：claim schema 通过；至少 1 条 binding；scope 合法；版本引用存在。
- 用途：判断「编译是否覆盖了证据」；允许 candidate 后来被拒。
- 不计入：只有模型叙述、没有 binding 的「结论」。

### 5.3 Verified Coverage（核验覆盖）

- 定义：`有 ≥1 条 verdict=pass（G1–G4）claim 的 required slot 数 / required slot 数`。
- 准入：独立 Verifier（不读 expected）；G1–G4 显式 pass；绑定与版本匹配。
- 用途：判断「可发布候选有多少」；不等于已发布。
- 不计入：needs_evidence / needs_revision / disputed。

### 5.4 Published Coverage（发布覆盖）

- 定义：`有 ≥1 条 published claim（当前 release 视图）的 required slot 数 / required slot 数`。
- 准入：发布事务成功；lifecycle=published；scope 匹配；非 advisory；非 provisional 实体引用。
- 用途：对外可引用的知识覆盖；与正式覆盖率使用**同一分母机制**（required − not_applicable），但判定更宽松（不要求 `acceptanceSatisfied`）。两者必须并列报告，**不得互相替代**。
- 不计入：candidate/verified/pending_review；旧 release 中被 supersede 的 claim。

### 5.5 报告格式

每次运行输出一张表，四列并列，禁止合并成一个百分比：

| slot | evidence | candidate | verified | published | 备注 |
|---|---|---|---|---|---|
| S-01 计划职能归属 | ✅ | ✅ | ✅ | ⬜ | 华润微板块边界待确认 |

---

## 6. 假设检验：经营模式 → 组织职能安排

### 6.1 假设

- **H-EXP2-1**：经营模式（自营产品 vs 代工/服务）影响计划职能的**归属层级与接口**，其解释力高于「企业是否设计划部」。
- **H-EXP2-1a（竞争解释）**：规模/客户集中度影响计划职能集中度。
- **H-EXP2-1b（竞争解释）**：集团管控/历史沿革决定职能归属。
- **H-EXP2-1c（竞争解释）**：产品复杂度/工艺段数决定计划岗位的层级。

### 6.2 证据设计

| 证据 | 支持 H-EXP2-1 | 反驳 H-EXP2-1 |
|---|---|---|
| 同模式、不同组织 | 若模式相同但组织不同 → 削弱 | — |
| 不同模式、组织相似 | — | 若模式不同但组织相同 → 削弱 |
| 组织图/年报明确说明「因业务模式设置」 | 强支持 | — |
| 计划职能接口（销售/生产/采购）随模式变化 | 支持 | 接口相同 → 削弱 |
| 规模/客户集中度与集中度相关 | — | 支持竞争解释 |

### 6.3 判定

- 不要求「证明因果」；要求给出：支持证据、反例、替代解释、当前置信度（高/中/低）与适用条件。
- 结论必须写成 scope 受限的 explanatory claim；不得写成「所有封测企业都……」。
- 若证据不足：输出 `hypothesis` + 缺口，不发布为事实。

---

## 7. ResearchSpec 草案（结构）

```json
{
  "task_id": "exp2-semiconductor-ops-planning",
  "trigger_type": "demand",
  "original_request": "半导体封测行业生产运营与生产计划管理的组织知识链",
  "target_scope": {
    "industry": "半导体封装测试",
    "business_model": ["自营产品", "代工服务", "混合"],
    "region": "CN",
    "valid_time": { "status": "specified", "valid_from": "2023-01-01" }
  },
  "knowledge_domains": ["value_chain", "capability", "process", "organization", "role", "competency"],
  "questions": [
    "计划职能在不同经营模式下放在哪里、向谁汇报？",
    "计划与销售/生产/采购的接口如何随模式变化？",
    "计划岗位的职责与能力要求有哪些共性/差异？",
    "哪些结论只在单家企业成立，不能泛化？"
  ],
  "source_policy": "public_first_with_interview_supplement",
  "budget": {
    "max_search_calls": 60,
    "max_fetch_attempts": 40,
    "max_agent_invocations": 30,
    "max_cost": null
  },
  "review_policy": "high_risk_requires_human",
  "output_requirements": ["knowledge_chain", "evidence_index", "coverage_report", "gap_register"]
}
```

**停止条件**：覆盖足够（Published 覆盖达到预设阈值且无 P0 缺口）/ 预算耗尽 / 无法访问证据 / 饱和（连续 N 个 Unit 无新增）——由 Core 裁决，不由模型自述。

---

## 8. 交付物

1. **Knowledge Release（reference）**：本 run 的 published claim 集合 + 闭包 + 反证 + 审核引用。
2. **Industry Knowledge Pack**：
   - 知识链视图（每节点：claim、scope、证据、成熟度、release）；
   - 企业对照表（模式、计划职能位置、接口、证据强度）；
   - 假设检验报告（支持/反例/替代解释/置信度）；
   - 证据索引（快照、定位、引文、权利）；
   - 缺口清单（按 CQ，标注原因与下一步）。
3. **Coverage Report**：四套指标并列 + 正式覆盖率（若发布）。
4. **Research Summary**：结论、限制、未解决问题、下一轮建议。

---

## 9. 验收标准

| ID | 断言 | 证据 |
|---|---|---|
| EXP2-A1 | ≥3 家企业/板块，每家有 ≥1 条 published claim 或明确 gap | release + gap register |
| EXP2-A2 | 知识链 8 层中 ≥6 层有结论或明确缺口（不允许空白无说明） | 知识包 |
| EXP2-A3 | 每条 published claim 有可定位证据；高影响结论 ≥2 独立来源 | 证据索引 |
| EXP2-A4 | 四套覆盖率分别报告，不合并、不替换正式覆盖率 | 报告 |
| EXP2-A5 | 假设检验包含至少 1 个反例或替代解释；无「所有企业」式结论 | 假设报告 |
| EXP2-A6 | 0 条「无证据但写成事实」的 claim（抽查 + 自动检查） | 审核记录 |
| EXP2-A7 | 板块边界不被跨板块放大（华润微类样本专项检查） | 审核记录 |
| EXP2-A8 | 高风险 claim 若无审核，保持 pending_review，不进 release | release 审计 |

---

## 10. 风险与处置

| 风险 | 处置 |
|---|---|
| 公开披露缺少汇报关系 | 保留 gap；用 JD/访谈补，标注来源类型 |
| 招聘 JD 误当组织证据 | 交叉验证规则；单 JD 不支撑组织结论 |
| 板块混合导致放大 | 每个 claim 绑定 business_model scope；专项审核 |
| 访谈不可复核 | 记录角色/时间/原话；不引用未确认内容 |
| 覆盖率被误读为质量 | 四套指标 + 明确「覆盖 ≠ 正确」 |
| 发布门禁未修复 | 只产 candidate；不发布 |