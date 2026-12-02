# spec/v1 — 行业管理知识引擎的可执行规格（P1，proposed freeze）

本目录是 `spec/industry-knowledge-complete-v0.2/` 的**实施级补齐**：后者保留为语义与决策基线（不可改），本目录负责把其中的逻辑契约转成**可机检**的 schema、registry、状态机、事务与测试规格。

- 状态：**v1.1（Q1–Q12 已裁决，本期范围可冻结；四项能力仍未验证，见 `design-review-p1.1.md` §4）**。
- 版本：schema `1.0.0`（含 P1.1 增量）；migration `user_version=7`（001..007；003 补 `runs.resume_target_state`，004 补 `budget_ledger_v2` 的 `call_key` 与 run/unit 两层超发触发器，005 补门禁级 `gate_results.gate_verdict`，006 补 `gate_results` 绑定列与 `patches.policy_hash`，007 补 `receipts.run_id` 与 `release_lifecycle_changes`）；predicate registry `1.3.0`；CQ registry `1.2.0`（ADR-0010/OCP-001：realized_via/implemented_by 转 active，落地 Q2；该变更无 DDL 改动）。
- 本轮新增：`inference.schema.json`、`ontology/template-registry.json`、`contracts/release-model.md`、`migrations/002_p1_1_revisions.sql`、`tests/L0-p1.1.md`、`tools/verify-spec.mjs`。
- 决策基线：PD01–PD06、D01–D08 未被修改；被细化的 ED 见 ADR-0002/0004/0005/0006/0007/0008。

## 1. 文件地图

| 路径 | 内容 | 主要承接 |
|---|---|---|
| `schemas/common.schema.json` | 共用 ID/时间/哈希/枚举/术语/预算结构 | DR-A01/A04/A07、DR-C18 |
| `schemas/scope.schema.json` | Scope 一等对象、逐维状态、条件、双时间 | D03、DR-A02/A22 |
| `schemas/claim.schema.json` | 六类主张、字面值、类型专属必填、derivation、生命周期 | D01、DR-A03/A04/A07/A08/A23/A32 |
| `schemas/evidence.schema.json` | Source / Snapshot / Evidence / Binding | D04、D05、DR-A10/A24 |
| `schemas/patch.schema.json` | KnowledgePatch / Operation / ConflictReport | DR-B03/B04/B06、DR-M07 |
| `schemas/release.schema.json` | VerificationReport / HumanReview / Release / NoChangeReceipt | DR-B02/B04、DR-M03/M07/M08 |
| `schemas/research.schema.json` | ResearchSpec / Unit / AnswerSlot / GapReport / CoverageReport | DR-C01/C02/C03、DR-M03 |
| `schemas/inference.schema.json` | 推理记录与 inference_type 枚举（关闭 G-3） | D06、DR-A07 |
| `ontology/template-registry.json` | expression 模板白名单（关闭 G-1） | DR-A32 |
| `contracts/release-model.md` | release 增量/重建/验证版本绑定 | III.9 |
| `ontology/entity-types.json` | 33 候选 → active/mvp/proposed/deferred | D08、DR-A14/A35 |
| `ontology/predicates.json` | 谓词 registry（补齐 7 字段 + inverse 闭合 + 6 条新谓词） | DR-A12/A13/A16/A17/A18/A21 |
| `ontology/condition-fields.json` | Scope 条件字段词表 | DR-A20 |
| `ontology/cq-registry.json` | 20 CQ → 谓词 → 查询 → 测试 | DR-A34 |
| `state-machines.md` | Run / Unit / Claim / Entity / Release 五套状态机 | DR-B01/B02/B05、DR-A05 |
| `contracts/hashes.md` | canonical JSON + 四个 hash 的投影清单 | DR-A24、DR-B03、DR-M05 |
| `contracts/scope-match.md` | 逐维匹配函数 + 7 用例 + 双时间 | DR-A01/A02、DR-C18 |
| `contracts/closure.md` | 依赖闭包算子 + 拒传播 + provisional | DR-B04/B06 |
| `contracts/gates.md` | G0–G6 × 阶段 × 失败归宿 + effective_review | DR-M02/O03、DR-C12 |
| `contracts/publish-transaction.md` | WAL / BEGIN IMMEDIATE / 指针 CAS / 幂等 / 恢复 | DR-B07、DR-M06/M18 |
| `contracts/budget.md` | 分配向量 / 预留结算 / 三层闸门 / 停止判据 | DR-C01/C02、DR-B08、DR-M11/M13 |
| `contracts/coverage.md` | slot 判定 / N/A 授权 / 分母 hash | DR-C03、DR-N01 |
| `contracts/authority.md` | 角色×工具×可见性 / capability token / 真人通道 | DR-M14/M15/M16、DR-C12 |
| `contracts/versioning-and-artifacts.md` | 版本策略 / envelope / blob GC / migration / 恢复扫描 | DR-M18/M19/M20/M21、DR-C17 |
| `contracts/tools.json` | 19 个工具的机器可读契约 | 05 §8、DR-M14 |
| `contracts/errors.json` | 错误码 + retryable + budget 记账 | DR-N05 |
| `migrations/001_init.sql` | SQLite DDL（表、约束、触发器、索引） | 05 §10、DR-N09 |
| `migrations/002_p1_1_revisions.sql` | P1.1 增量（release_kind、反证表、三层账本、N/A 提案、审核身份） | Q3/Q6/Q8/Q10/Q11 |
| `migrations/003_run_resume_target.sql` | `runs.resume_target_state`（R23/R24；P2a-01 红测试暴露的 spec-DDL 缺口） | P2a-01 |
| `migrations/004_budget_ledger_v2_gates.sql` | `budget_ledger_v2`：`call_key` 去重 + run/unit 两层超发触发器（P2a-03 红测试暴露的 spec-DDL 缺口） | P2a-03 |
| `migrations/005_gate_verdict.sql` | 门禁级 `gate_verdict` 列（III.3；关闭 §4 登记的延期项） | P2a-04 |
| `tests/L0-p1.1.md` | 定向修订后的新增断言 | III.1–III.10 |
| `../tools/verify-spec.mjs` | 确定性验收脚本（18 项） | P1.1 退出 |
| `migrations/README.md` | 迁移纪律（备份/单事务/禁降级/自检） | DR-M20 |
| `fixtures/synthetic-manufacturing/` | 三份 synthetic 来源 + C01–C10 机器可读 + 期望 | 07 §3、DR-A27/A28/A29 |
| `tests/L0.md` | L0 测试规格（schema/谓词/状态/hash/事务/账本） | 09 §P1 |

## 2. 权威顺序（冲突时）

1. 用户已确认决策：PD01–PD06、D01–D08
2. `spec/v1/schemas/*.json`、`contracts/*.json`（机器可读）
3. `spec/v1/contracts/*.md`、`state-machines.md`
4. `spec/v1/ontology/*.json`
5. `spec/industry-knowledge-complete-v0.2/` 的 04–07（语义来源，但与本目录冲突时以本目录为准）
6. 01–03、08–12（概念与历史，供追溯）

任何「本目录与 v0.2 冲突」的情况都必须在 §4 登记，不得静默覆盖。

## 3. 决策状态（Q1–Q12 已裁决，见 `adr/0009`）

| Q | 影响文件 | 裁决结果 |
|---|---|---|
| Q1 首期类型集 | `entity-types.json` | 12+ValueChain/Position/Requirement=15；(Q2 采纳) +OrganizationPattern=16 |
| Q2 组织模式边界 | `entity-types.json`、`cq-registry.json` | 两者并存 + 判别规则 |
| Q3 指导性谓词/假设发布 | `predicates.json`、`gates.md` | 入 P0，仅 advisory |
| Q4 生命周期×成熟度 | `state-machines.md` §3.1 | Published 需 K≥1 |
| Q5 预算数值与分配 | `budget.md` §1 | 60/60/60/400k/12 |
| Q6 委派计量口径 | `budget.md` §6、ADR-0006 | 调用数 + unknown + 字符闸 |
| Q7 停止判据 | `budget.md` §7 | 核心裁决 |
| Q8 N/A 授权 | `coverage.md` §3 | spec 所有者 + ≤10% |
| Q9 评测统计 | `acceptance-matrix.md` §6 | n=73/35/30 |
| Q10 来源独立性 | `evidence.schema.json`、`authority.md` | independence_group + 阈值 |
| Q11 审核通道与权限 | `authority.md` | 真人通道 + 只升级 |
| Q12 剩余子集/staging | `state-machines.md` | 禁止跨 run 晋升 |

## 4. 与 v0.2 的显式偏离

| v0.2 条款 | 本目录 | 理由 |
|---|---|---|
| 03 §2 claim JSON 无类型专属字段 | claim 增 `statistical_basis`/`normative_basis` | DR-A03 |
| 03 §2 object 只允许 entity_id | 允许 literal/range/set | DR-A04 |
| 03 §3 只有整体 `valid_time` | Scope 保持整体窗口；Claim 增 `lifecycle.effective_from/to`；检索参数拆双时间 | DR-A06/A02 |
| 03 §6 状态「只是概念，以 05 为准」 | 本目录 `state-machines.md` 为准（05 无该表） | DR-A05/B05 |
| 04 §2 全局预算 40/40/40/200k/2 | 改为 60/60/60/400k/12 + 分配向量 | DR-C01（Q5） |
| 04 §7「连续 2 轮无实质新增」 | 给出可判定定义 | DR-C02（Q7） |
| 04 §9 not_applicable「须有理由」 | 授权主体 + reason 枚举 + 上限 + spec 修订 | DR-C03（Q8） |
| 05 §1 `allowedTools` | 改为 `presetId`；禁止 fork 承载角色 | DR-M16、compat K1 |
| 05 §2 mermaid 11 节点 | 表驱动 14 状态 28 迁移 | DR-B01 |
| 05 §6「单发布者或 SQLite 事务锁」 | 必须是 `BEGIN IMMEDIATE` + 指针 CAS | DR-B07 |
| 05 §9「可选宿主 workflow」 | 不采纳为权威 | DR-C6、ADR-0002 |
| 05 §10 store | 插件自持 `node:sqlite` | ADR-0004 |
| 07 §2 39 项 | 保留编号，Then 改为可查询断言 + 新增 88 项 | DR-C05/C23 |
| 07 §5 阈值 | 预注册样本量与统计判据 | DR-C04（Q9） |
| examples C06/C07/C08 的「综合/泛化」 | 改为 claim_type + derivation.method + scope 三列 | DR-A27 |

## 5. 如何验证（P1 退出前必须全绿）

```bash
# 1) JSON 语法与 $ref 可解析
node --input-type=module -e '
  import {readFileSync} from "node:fs";
  for (const f of process.argv.slice(1)) JSON.parse(readFileSync(f,"utf8"));
  console.log("json ok")' spec/v1/schemas/*.json spec/v1/ontology/*.json spec/v1/contracts/*.json spec/v1/fixtures/*/*.json

# 2) migration 在空库执行
node --input-type=module -e '
  import {readFileSync} from "node:fs";
  import {DatabaseSync} from "node:sqlite";
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync("spec/v1/migrations/001_init.sql","utf8"));
  console.log(db.prepare("PRAGMA user_version").get());'

# 3) 谓词 inverse 闭合（L0 的静态版本）
node --input-type=module -e '
  import {readFileSync} from "node:fs";
  const reg=JSON.parse(readFileSync("spec/v1/ontology/predicates.json","utf8"));
  const byId=new Map(reg.predicates.map(p=>[p.id,p]));
  let bad=0;
  for (const p of reg.predicates) {
    const inv=byId.get(p.inverse);
    if(!inv){console.log("MISSING",p.id,p.inverse);bad++}
    else if(inv.inverse!==p.id){console.log("ASYM",p.id,p.inverse,inv.inverse);bad++}
  }
  console.log(bad===0?"inverse ok":"inverse broken: "+bad);'
```

## 6. 变更流程

1. 任何对 `schemas/`、`ontology/`、`state-machines.md` 的修改都必须附：受影响 release 的兼容性说明（`contracts/versioning-and-artifacts.md` §1）、`user_version` 是否递增、需要重验的测试 ID。
2. 新增谓词/类型：必须走 `OntologyChangeProposal`（`design-review.md` §7 已登记），由人工批准后 `registry_version + 1`。
3. 破坏性变更（删字段/改语义）：需要 ADR + 用户确认；不得由 Agent 独立提交。
### Registry 1.3.0 兼容性

既有的 has_statistical_value 扩展到 OrganizationUnit，逆向投影同步。分部统计保存分部身份、原文表行、单位、期间和分母。新建 Workspace 使用 1.3.0。既有 Workspace 与 Release 按记录的 1.2.0 解释，编译拒绝其 OrganizationUnit 统计候选。本次无 DDL 改动，user_version 维持 7。重验 pred-inverse-closure、pred-no-wildcard-domain、pred-statistical-available、L0-ONT-2 和 Factory 分部统计的归属与版本回归。

## 7. 已知缺口（P1 内部待办，不阻塞 L0，但必须在 P2 前关闭或登记）

来源：`spec-build` 实现 L0/fixture 时发现的 schema 与契约不一致（已复核）。

| # | 缺口 | 影响 | 处置 |
|---|---|---|---|
| G-1 | `expression.template_id` 无权威模板 registry（`claim.schema.json` 只校验形状） | 「受约束结构化文本」在 P01 只能返回 `unknown` | P1 末补 `ontology/template-registry.json`（建议先注册 `management_pattern@0.1` 的 8 槽） |
| G-2 | 无任何 `status=active` 谓词的 `allowed_claim_types` 含 `statistical` | 统计类主张在 MVP 内无合法谓词（DR-A40） | 需在 `Metric` 启用（Q1/P1 域）时同时注册 `has_metric_value`，或明确 P0 不做统计主张 |
| G-3 | `derivation.method` 无 `induction`/`analogy`（按 DR-A07 一律 `method=inference` + `inference_type`） | C08「行业泛化」在 fixture 中以 `synthesis` 建模 | 保留现设计；在 `state-machines.md` 与 fixture 注释里说明「induction 属于 `Inference.inference_type`」 |
| G-4 | `budget_allocation` 原仅 4 计数项 | Σ≤全局 只能覆盖 4 项 | **已修**：schema 扩为 7 项必填（与 `contracts/budget.md` §2 一致） |
| G-5 | `denominator_hash` 在 `hashes.md` 与 `coverage.md` 定义不一致 | 跨 run 覆盖度不可比 | **已修**：统一为 `applicable_required` 分母 |
| G-6 | 范围扩张算子只存在于 L0 与 fixture | G4 无契约依据 | **已修**：并入 `contracts/gates.md` §5 |
| G-7 | migration 含 `publish_guard` 等实现支撑表（41 张表 > 原 05 §10 表组） | 与 v0.2 表组清单不一致 | 视为实现细节，已在 `001_init.sql` 表→schema 映射注释中标注；`migrations/README.md` 为权威 |

另：`tests/L0-schema-evidence.md` §7 列出的 4 项未验证已由 `spec-build` 的实测补齐（文件型库 WAL/busy_timeout、patch/release/research 实例校验、固定校验器版本与 `FormatChecker`）。

模板登记表 1.1.0 增加供应商评估、培训课程、技术事件及披露归因等受约束表达，既有 management_pattern 保持原版本与语义。P01 校验显式模板版本、必填槽、列枚举和站点范围。这是候选阶段的增量表达，无 DDL 变更，user_version 仍为 7。重验 template-registry、L0-ONT-1、P01 模板形状及 Factory 报告边界和展望模态。

模板登记表 1.2.0 增加具名职务的报告列示，证据锚点分别覆盖原始职务行、同文档身份简介和业务说明。既有模板语义和版本不变。没有 DDL 改动，user_version 维持 7。重验 template-registry、L0-ONT-1 和 Factory 跨页职位、范围及非个体薪酬测试。

模板登记表 1.3.0 增加生产治理披露、供应商要求和培训实践三种结构表达。保留原文主体、用途、报告范围和时态，规范要求仍须人工审核。既有模板版本和 DDL 保持原样，user_version 维持 7。重验 template-registry、L0-ONT-1 及 Factory 主体、范围、披露模态的回归。

模板登记表 1.4.0 增加发行人光伏项目表的指标表达，保留单站点、共同覆盖范围和表内合计。统计的报告年度标识出处。已有模板版本与 SQLite DDL 无变动，`user_version=7`。重验模板登记、Factory 站点范围负例与原件表格坐标复开。

模板登记表 1.5.0 增加发行人定性风险评估表达，保留报告归属、风险类型、明确地点及原文所述情景与时段。已有模板、谓词版本及 DDL 没有变更。重验模板登记和 Factory 评估边界、错年及未获支持的时间映射。

模板登记表 1.6.0 增加原文绑定的运营披露表达，覆盖作业事件、管理实践、技术能力和岗位活动。主体、动作与对象须来自同一段连续原文，另行复核语义和范围。旧模板、谓词版本及 DDL 保持兼容。重验叙述编译的引文、时点与范围负例。

模板登记表 1.7.0 增加发行人培训事项、实绩与目标对照两种表达。原文适用范围、专项范围和相对指标基期必须分别绑定，政策要求与权利仍走原有人审路径。旧模板、谓词及 DDL 沿用原版。重验培训左右栏、专项报告范围、水耗复核及指标基期。

模板登记表 1.8.0 增加经业务范围核查的圈层图标签关系。截图、原页和范围文字沿同一快照绑定，保留发布前视觉复核。没有变更谓词或 DDL。重验模板登记、跨页范围负例、原图及范围文字复开。

模板登记表 1.9.0 为运营披露增加可选母体限定，用于将明确计数组件拆分为独立事实。1.10.0 新增同一高管表中的具名个人专长。1.11.0 为运营披露增加可选 qualification，保存原句明示的条件或归因；归因仍须人工审核。关系证据区分角色、个人专长与组织归属，保留旧模板及谓词版本，未改 DDL。重验组织方向、具名高管列和同范围冲突回放。
