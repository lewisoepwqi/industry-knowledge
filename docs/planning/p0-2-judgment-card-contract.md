# P0-2 · 混合式判断卡（Hybrid Judgment Card）最小契约

- 日期：2026-12-03
- 状态：PoC 第一阶段基线契约
- 依据：[AI-native 使用体验设计](ai-native-usage.md) 第 4 节、[P0-1 探针报告](p0-1-dsh-interaction-probe.md)、[common.schema.json](../../spec/v1/schemas/common.schema.json)

---

## 1. 三层职责分工（混合式架构）

```text
[1. DB / Core 层] —— 原子事实与草稿存储
  - 存储已发布 Claim（published）与研究沉淀草稿（pending_review）
  - 提供 retrieval.search({ includePending: true }) 与 /api/ik/claims?includePending=true
       │
       ▼
[2. Agent + render_judgment_card 工具层] —— 综合推理与核心层硬校验
  - Agent 综合多条 Claim / 推理前提 / 缺口，调用 render_judgment_card 工具
  - 工具 execute() 在核心层做硬校验：核对 claimId 存在性、锁定状态上限（防越权升级）、拦截空证据断言
  - 通过后返回标准化的 JudgmentCard JSON（供 tool.call.toolview 渲染）
       │
       ▼
[3. UI 薄投影层] —— 对话卡片 + 右栏验原文 + 面板浏览
  - ToolView（tool.call.toolview）：渲染 L1 判断卡；点“出处”开右栏，点“去补”调 inputActions.setDraft + submit
  - ClaimTab（右栏）：渲染 L2/L3 原文片段、高亮、物理复开校验、审核/待审标记
  - Panel（主面板）：浏览已核与待审沉淀知识
```

---

## 2. IR 状态 → 展示状态映射表

核心层将 [common.schema.json](../../spec/v1/schemas/common.schema.json) 中的三个正交维度 `(lifecycle_status, maturity, derivation.method)` 确定性映射为 PoC 展示状态（`JudgmentStatus`）：

| 展示状态 (`status`) | 界面标签（zh / en） | IR 映射条件 | 允许的表述 | 禁止的表述 |
|---|---|---|---|---|
| `verified` | 已核验 / Verified | 所有支撑 Claim 均为 `published`，且至少 1 条 `maturity` ∈ `{K2, K3, K4}`，且非纯推理 | "是 / 为"（可写进交付） | — |
| `pending_review` | 待人工确认 / Pending Review | 支撑 Claim 中包含 `lifecycle_status = 'pending_review'` 或 `maturity = 'K1'`（尚无更高成熟度），或研究刚沉淀的草稿 | "初步判断 / 研究草稿显示" | 断言为已确认事实 |
| `disputed` | 存在相反证据 / Disputed | 任一支撑 Claim 的 `lifecycle_status` ∈ `{disputed, conflicted}`，或存在明确冲突绑定 | "两种说法并存" | 单方面选边 |
| `inference_only` | 推理，非事实 / Inference Only | `derivation.method = 'inference'`（跨企业归纳等），或无直接原文证据、仅基于前提推演 | "据此推断 / 样本显示" | 当作直接披露事实 |
| `gap` | 证据不足 / Gap | 无可用 `supportingClaims` 且无合法 `inferencePremises` | "目前缺少……建议去补" | 编造结论 |

> 注：`stale`（可能已过时）在契约枚举中保留，留待第二阶段版本对比与时效校验落地。

---

## 3. `render_judgment_card` 工具契约（JSON Schema）

### 3.1 工具输入 Schema（Agent 调用参数）

```json
{
  "type": "object",
  "required": ["question", "conclusion", "status", "scope"],
  "additionalProperties": false,
  "properties": {
    "question": {
      "type": "string",
      "minLength": 1,
      "maxLength": 500,
      "description": "用户当前提问或追问的核心问题"
    },
    "conclusion": {
      "type": "string",
      "minLength": 1,
      "maxLength": 1000,
      "description": "一句话判断；status=gap 时诚实说明缺口，不得编造结论"
    },
    "status": {
      "type": "string",
      "enum": ["verified", "pending_review", "disputed", "inference_only", "gap", "stale"]
    },
    "scope": {
      "type": "object",
      "required": ["summary"],
      "additionalProperties": false,
      "properties": {
        "summary": {
          "type": "string",
          "description": "适用范围一句话，如：封测行业 · A 企业（2024 年报）"
        },
        "entities": {
          "type": "array",
          "items": { "type": "string" }
        },
        "timeRange": { "type": "string" },
        "sampleSize": { "type": ["integer", "null"], "minimum": 0 },
        "notApplicableNote": {
          "type": "string",
          "description": "明确不适用边界或未知范围说明"
        }
      }
    },
    "supportingClaims": {
      "type": "array",
      "default": [],
      "items": {
        "type": "object",
        "required": ["claimId"],
        "additionalProperties": false,
        "properties": {
          "claimId": { "type": "string" },
          "role": { "type": "string", "enum": ["primary", "context"] }
        }
      }
    },
    "inferencePremises": {
      "type": "array",
      "default": [],
      "items": { "type": "string" },
      "description": "推理所依赖的前提 claimId 列表"
    },
    "limitations": {
      "type": "array",
      "default": [],
      "items": { "type": "string" }
    },
    "gaps": {
      "type": "array",
      "default": [],
      "items": {
        "type": "object",
        "required": ["description"],
        "additionalProperties": false,
        "properties": {
          "description": { "type": "string" },
          "suggestedPrompt": {
            "type": "string",
            "description": "点击“去补”时注入对话框的研究请求文案"
          }
        }
      }
    },
    "nextAction": {
      "type": "string",
      "enum": ["verify_source", "fill_gap", "reuse", "none"],
      "default": "verify_source"
    }
  }
}
```

### 3.2 工具输出契约（核心校验后返回给 `tool.call.toolview`）

工具 `execute()` 在核心校验通过后，由服务端权威补全每条引用 Claim 的真实状态与证据数（不信任模型手填的证据数），返回结构：

```json
{
  "type": "object",
  "required": ["cardVersion", "question", "conclusion", "status", "scope", "evidenceSummary", "claims", "gaps", "nextAction"],
  "properties": {
    "cardVersion": { "const": "1.0" },
    "question": { "type": "string" },
    "conclusion": { "type": "string" },
    "status": { "type": "string", "enum": ["verified", "pending_review", "disputed", "inference_only", "gap", "stale"] },
    "statusDowngradedFrom": { "type": ["string", "null"] },
    "scope": { "type": "object" },
    "evidenceSummary": {
      "type": "object",
      "required": ["totalBindings", "verifiedQuotes"],
      "properties": {
        "totalBindings": { "type": "integer" },
        "verifiedQuotes": { "type": "integer" }
      }
    },
    "claims": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["claimId", "releaseId", "lifecycleStatus", "statement", "evidenceCount"],
        "properties": {
          "claimId": { "type": "string" },
          "releaseId": { "type": ["string", "null"] },
          "lifecycleStatus": { "type": "string" },
          "statement": { "type": "string" },
          "evidenceCount": { "type": "integer" }
        }
      }
    },
    "limitations": { "type": "array", "items": { "type": "string" } },
    "gaps": { "type": "array" },
    "nextAction": { "type": "string" }
  }
}
```

---

## 4. 核心层硬校验规则（防幻觉与防越权升级）

`render_judgment_card` 的 `execute()` 必须按以下规则做校验：

1. **引用存在性校验（Fail-closed）**：
   - `supportingClaims` 与 `inferencePremises` 中的每一个 `claimId` 必须在当前 active release（`published`）或可见草稿（`pending_review`）中真实存在；
   - 若出现不存在或已废弃（`rejected`/`deprecated`）的 `claimId`，工具直接抛错 `UNKNOWN_CLAIM_REF`（返回错误提示让 Agent 自我修正重查，禁止渲染假卡片）。
2. **状态上限钳制（Anti-Upgrade Guard）**：
   - 计算所有引用 Claim 的真实最低成熟度状态 `computedMinStatus`；
   - 若模型传入 `status = 'verified'`，但引用中存在 `pending_review` 或无证据支撑的条目，**禁止直接放行**：要么自动降级为 `pending_review`（并在 `statusDowngradedFrom` 记录原值），要么在违反“无证据不可标已核”时返回 `INVALID_STATUS_UPGRADE` 让 Agent 重写保守结论；
   - 若 `supportingClaims` 为空且 `inferencePremises` 非空，`status` 强制为 `inference_only`；
   - 若 `supportingClaims` 与 `inferencePremises` 均为空，`status` 强制为 `gap`（若模型试图传入 `verified`/`pending_review`，直接返回 `MISSING_EVIDENCE_FOR_STATUS`）。
3. **前端安全兜底**：
   - `ToolView` 若收到 `isError: true` 或未知格式 JSON，绝不抛异常，回退到简洁错误提示行或纯文本摘要。

---

## 5. 待审内容可见性契约（指导 P2-1）

为了保证 `spec/v1` 既有严格测试不被破坏，同时满足 PoC 阶段“研究沉淀立即可复用”：

- **默认严格模式不变**：`retrieval.search({ query })` 默认仍只返回 `published`（保持现有 `p2a-07-retrieval.test.mjs` 等全量通过）。
- **显式开启待审可见**：
  - `retrieval.search({ query, includePending: true })`：在保留 active release 已发布 Claim 的基础上，额外检索 SQLite `claims` + `claim_revisions` 中 `lifecycle_status = 'pending_review'` 的最新修订；
  - 返回条目新增 `lifecycleStatus: 'published' | 'pending_review'`、`statement`、`derivationMethod` 与 `scopeSummary`；
  - `/api/ik/claims?includePending=true` 同步支持返回 `pending_review` 列表，供主面板 [KnowledgeTab.jsx](../../src/client/KnowledgeTab.jsx) 筛选与展示，并供右栏 [ClaimTab.jsx](../../src/client/claimTab.jsx) 直接打开单条待审 Claim 核验原文。

---

## 6. 四类典型输出样例（供前端与契约测试使用）

### 样例 1：已核事实（`verified`）

```json
{
  "cardVersion": "1.0",
  "question": "A 封测厂的生产计划归谁管？",
  "conclusion": "A 封测厂的生产计划职能设在资材部下设的计划科。",
  "status": "verified",
  "statusDowngradedFrom": null,
  "scope": {
    "summary": "A 封测厂 · 2024 年报披露",
    "entities": ["A 封测厂"],
    "timeRange": "2024",
    "sampleSize": 1,
    "notApplicableNote": "仅针对 A 封测厂 2024 口径，不直接代表同行。"
  },
  "evidenceSummary": { "totalBindings": 2, "verifiedQuotes": 2 },
  "claims": [
    {
      "claimId": "claim:a-plan-dept",
      "releaseId": "release:r3",
      "lifecycleStatus": "published",
      "statement": "A 封测厂资材部下设生产计划科，负责排产与物料齐套。",
      "evidenceCount": 2
    }
  ],
  "limitations": [],
  "gaps": [
    {
      "description": "尚未披露计划科的具体汇报层级与绩效考核指标。",
      "suggestedPrompt": "请研究 A 封测厂生产计划科的汇报关系与绩效指标，给出计划预览。"
    }
  ],
  "nextAction": "verify_source"
}
```

### 样例 2：待审沉淀草稿（`pending_review`）

```json
{
  "cardVersion": "1.0",
  "question": "B 封测厂 2024 年的计划组织架构是什么？",
  "conclusion": "初步研究显示，B 封测厂设立了独立的计划运营中心直属制造副总裁（待人工确认）。",
  "status": "pending_review",
  "statusDowngradedFrom": null,
  "scope": {
    "summary": "B 封测厂 · 2024 公开披露（研究草稿）",
    "entities": ["B 封测厂"],
    "timeRange": "2024",
    "sampleSize": 1,
    "notApplicableNote": "本条来自近期对话研究沉淀，尚未经领域专家最终签字。"
  },
  "evidenceSummary": { "totalBindings": 1, "verifiedQuotes": 1 },
  "claims": [
    {
      "claimId": "claim:b-plan-center-draft",
      "releaseId": null,
      "lifecycleStatus": "pending_review",
      "statement": "B 封测厂设有独立计划运营中心，向制造副总裁汇报。",
      "evidenceCount": 1
    }
  ],
  "limitations": ["仅依据单一年度披露，尚未核对最新季报变更。"],
  "gaps": [],
  "nextAction": "verify_source"
}
```

### 样例 3：仅推理（`inference_only`）

```json
{
  "cardVersion": "1.0",
  "question": "同类中型封测代工厂普遍采用哪种计划设置？",
  "conclusion": "据此推断，中型封测厂更常见独立计划部或挂靠运营中心，但目前样本量有限。",
  "status": "inference_only",
  "statusDowngradedFrom": null,
  "scope": {
    "summary": "跨企业归纳 · 仅覆盖 3 家样本（2023–2024）",
    "entities": ["A 封测厂", "B 封测厂", "C 封测厂"],
    "timeRange": "2023–2024",
    "sampleSize": 3,
    "notApplicableNote": "属于跨企业归纳推理，不可直接作为未覆盖企业的事实依据。"
  },
  "evidenceSummary": { "totalBindings": 3, "verifiedQuotes": 3 },
  "claims": [
    {
      "claimId": "claim:a-plan-dept",
      "releaseId": "release:r3",
      "lifecycleStatus": "published",
      "statement": "A 封测厂计划科挂靠资材部。",
      "evidenceCount": 2
    }
  ],
  "limitations": ["样本仅 3 家，缺乏一线大厂数据。"],
  "gaps": [
    {
      "description": "缺少 D、E 两家头部封测厂的组织架构样本。",
      "suggestedPrompt": "请补充研究 D、E 两家封测厂的生产计划组织设置，给出计划预览。"
    }
  ],
  "nextAction": "fill_gap"
}
```

### 样例 4：诚实缺口（`gap`）

```json
{
  "cardVersion": "1.0",
  "question": "C 封测厂外包排产系统的供应商是谁？",
  "conclusion": "当前知识库中没有关于 C 封测厂排产系统供应商的披露证据，无法给出判断。",
  "status": "gap",
  "statusDowngradedFrom": null,
  "scope": {
    "summary": "C 封测厂 · 范围未覆盖",
    "entities": ["C 封测厂"],
    "timeRange": "未知",
    "sampleSize": 0,
    "notApplicableNote": "已检索全部已核与待审条目，均未提及排产系统供应商。"
  },
  "evidenceSummary": { "totalBindings": 0, "verifiedQuotes": 0 },
  "claims": [],
  "limitations": [],
  "gaps": [
    {
      "description": "缺少 C 封测厂信息化/MES/APS 供应商披露信息。",
      "suggestedPrompt": "请研究 C 封测厂的排产/APS 系统供应商信息，给出计划预览。"
    }
  ],
  "nextAction": "fill_gap"
}
```
