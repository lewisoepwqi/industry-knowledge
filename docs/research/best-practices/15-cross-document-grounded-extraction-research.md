# 跨文档泛化、可溯源的企业报告 PDF 事实抽取：业界一手调研与架构重构方案

- 调研时间：2026-12-02（Asia/Shanghai）
- 调研原则：仅采信一手来源（官方 GitHub 仓库/源码、官方技术报告、arXiv / ACL Anthology 原论文、官方 API 文档），不采信二手博客或营销材料。

---

## 一、 问题重述与当前架构诊断

### 1.1 现状与瓶颈数据
在 Holdout-02（8 份半导体封测年报/ESG PDF、22 个抽样页、175 条 `include` 基准）最新统一重跑中，全范围唯一命中从 56/175（32.00%）提升至 **74/175（42.29%）**，精确率 83/83 事实全对、0 严重错误，但仍存在 **101 条漏项**，其中 96 条集中在 6 个页面（Unisem p66 漏 21、UTAC p29 漏 20、JCET p55 漏 18、Globetronics p23 漏 16、JCET p43 漏 12、JCET p7 漏 9）。

对仓库现有 33 个 `src/core/factory-*.mjs`（共 4,074 行）与漏项明细的审计表明，漏项并非“缺某条单页正则”，而是四个系统性架构问题：

1. **一表一文件的特化补丁膨胀**：现有十余个特化表格/模块（如 `factory-reported-emissions.mjs`、`factory-executive-roster.mjs`、`factory-risk-assessment.mjs`、`factory-reported-performance.mjs` 等）贡献了本轮 74 条命中中的 55+ 条。换一份新报告的表格排版或增加比较年度列，特化解析器即失效。
2. **静态词表与固定句式前置枪毙**：
   - `factory-operating-profile.mjs` 仅匹配 4 条固定英文句式，导致换用简称或不同表述（如 Globetronics 使用 `GTB`）时，归因与范围链整体断裂（本轮 Globetronics p23 共 16 条提议，9 条被 `attribution` 拦截）；
   - `factory-grounded-narrative.mjs` 使用静态 `workingActivity` 词表与 `matchesFactoryScope` 在送交独立核验前拦截提议，本轮 22 页共 **42 条真实提议被 `business_scope` / `attribution` 提前拦死**。
3. **新旧两套抽取路径并行冲突**：旧 `compileFactoryEvidence` 自由抽取路径在本轮仍有 **8/22 页**触发 `DEADLINE_EXCEEDED`，并与新路径互相触发 `draft_mismatch`。
4. **底层文本解析多栏穿插**：`pdftotext -layout` 将多栏或并列表格单元拼在同一文本行，导致 JCET p55（`quote_not_reopened: 4` + 跨行错配）与 Globetronics p23（`quote_not_reopened: 3`）无法从原文复开。

---

## 二、 三大问题线的业界一手最佳实践

### 2.1 通用 PDF 版面与复杂表格解析（Layout & Table-to-Grid）

| 方案 / 一手来源 | 多栏阅读顺序与防穿插机制 | 复杂表格（合并格/跨行表头）表示 | 本地离线 / Node.js 工程代价与边界 |
|---|---|---|---|
| **IBM Docling**<br>[docling-project/docling](https://github.com/docling-project/docling)<br>[docling-project/docling-core](https://github.com/docling-project/docling-core)<br>[Docling Technical Report (arXiv:2408.09869)](https://arxiv.org/abs/2408.09869)<br>[TableFormer (arXiv:2203.01017)](https://arxiv.org/abs/2203.01017)<br>[OTSL (arXiv:2305.03393)](https://arxiv.org/abs/2305.03393)<br>[docling.rs](https://github.com/docling-project/docling.rs) | 区分 `ContentLayer.BODY` 与 `ContentLayer.FURNITURE`（默认 `iterate_items()` 自动剥离页眉页脚）；`ReadingOrderPredictor` 基于空间位置与关系图对版面框重排；每个元素保留 `prov`（`page_no`、`bbox`、`charspan`）。 | `TableFormer` 使用 5-token 语法 **OTSL** 预测结构，结合检测到的单元格 `bbox` 直接空间匹配原生 PDF 底层文本坐标（免 OCR），输出 `TableData`（`row_span`/`col_span`/`column_header`/`row_header`）；PubTabNet 复杂表 TEDS 95%。 | Python Sidecar 需本地 `artifacts_path`（约 1–2 GB 权重），**CPU 部署须显式安装 CPU-only PyTorch（防默认 CUDA wheel 膨胀 6 GB+）**，推荐 `pypdfium2` 后端并关闭重型 OCR；官方另有 Rust + ONNX + `napi-rs` 原生 Node 绑定 **`docling.rs`**。 |
| **OpenDataLab MinerU & OmniDocBench**<br>[opendatalab/MinerU](https://github.com/opendatalab/MinerU)<br>[MinerU (arXiv:2409.18839)](https://arxiv.org/abs/2409.18839)<br>[OmniDocBench (arXiv:2412.07626)](https://arxiv.org/abs/2412.07626) | `DocLayout-YOLO` 检出版面区域，配合基于 LayoutLMv3 的 `LayoutReader` 或几何 `XY-cut` 恢复阅读顺序并剥离页眉/页脚/脚注。 | 通过 `RapidTable`（ONNX SLANet）、`TableMaster` / `StructEqTable` 还原 `rowspan`/`colspan` HTML 表格，新版支持跨页表合并；`OmniDocBench` 用 TEDS 与阅读顺序距离综合评测。 | `Basic` 模式剥离 VLM，支持纯 CPU + ONNX Runtime；`Standard/Advanced` 需 GPU/MPS。 |
| **Azure AI Document Intelligence**<br>[Layout Model Docs](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/prebuilt/layout)<br>[Analyze Document Schema](https://learn.microsoft.com/en-us/rest/api/aiservices/document-models/analyze-document) | `paragraphs` 带语义 `role`（`title`/`sectionHeading`/`pageHeader`/`pageFooter`/`footnote`）；顶层 `content` 按页内阅读顺序线性拼接，所有块用 `spans` + `boundingRegions` 回指原件。 | `DocumentTableCell` 用 `kind` 明确区分 `columnHeader`、`rowHeader`、`stubHead`、`description`、`content`，配合 `rowSpan`/`columnSpan` 彻底消除跨行表头歧义。 | 云端托管 API，**不满足纯本地离线约束**，但其 Schema 设计是业内参考标杆。 |
| **pdfplumber / PyMuPDF**<br>[PyMuPDF `find_tables`](https://pymupdf.readthedocs.io/en/latest/page.html#Page.find_tables)<br>[jsvine/pdfplumber](https://github.com/jsvine/pdfplumber) | 无全局多栏阅读顺序模型与页眉/页脚角色识别，需人工裁剪区域（`crop`/`clip`）。 | 纯几何矢量交点（`lines`）或文本投影空白（`text`）。无框线表、背景色块表、非对称合并格及多行折行极易错列/拆行。 | 零模型权重、毫秒级；但作为通用表格层在无框线复杂 ESG/年报上精度边界明显。 |

**共识结论**：业内解决多栏穿插与异构表格的通用方案，是用**轻量版面检测 + 阅读顺序重排 + 表格结构模型（OTSL/SLANet）预测网格并回填原生 PDF 文本坐标**，而非在混乱的平铺文本上写单表正则。

---

### 2.2 可溯源抽取与“物理防伪 / 语义核验”分层

| 成果 / 一手来源 | 物理层（确定性）与语义层（模型）如何解耦 | 对静态关键词前置拦截的立场 | 长文档分段与分批核验共识 |
|---|---|---|---|
| **Google LangExtract**<br>[google/langextract](https://github.com/google/langextract) | 模型只输出实体文本与属性，**不让模型预测偏移量**；外部 `WordAligner`（`resolver.py`）先精确子序列匹配，再回退 LCS 模糊对齐（阈值 `0.75`），产出 `CharInterval` 与 `AlignmentStatus`；无区间则直接判定未锚定。 | 不做前置关键词过滤；靠对齐状态过滤幻觉。 | 按句子边界 `max_char_buffer` 切分；支持多轮 `extraction_passes` 并以 **first-pass wins** 合并去重。 |
| **Anthropic Citations API**<br>[Citations Docs](https://docs.anthropic.com/en/docs/build-with-claude/citations) | 强制区分 `char_location`、`page_location`、`content_block_location` 指针；`cited_text` 由服务端按指针从输入原件直接切片回填（不计输出 token），协议层杜绝伪造引文。 | — | 以独立内容块为寻址单元，避免整篇文本混杂引用。 |
| **LlamaExtract / NuExtract / Instructor**<br>[LlamaExtract Citations](https://docs.cloud.llamaindex.ai/llamaextract/examples/extract_data_with_citations)<br>[numindai/nuextract](https://github.com/numindai/nuextract)<br>[567-labs/instructor](https://github.com/567-labs/instructor) | `LlamaExtract` 将抽取字段与 `field_metadata`（页码、逐字原文、归一化 `bbox`）分离；`Instructor` 用 Pydantic validator + `validation_context` 注入外部规则/原文，失败时带 `ValidationError` 触发 `reask` 局部重试。 | Schema 验证放在抽取之后（`reask`），不在抽取前用词表截断候选。 | `NuExtract` 采用滑动窗口（`window_size=4000, overlap=128`）传递 `### Current:` 状态，解析损坏时回退 `prev`。 |
| **EDC (EMNLP 2024)**<br>[arXiv:2404.03868](https://arxiv.org/abs/2404.03868)<br>[clear-nus/edc](https://github.com/clear-nus/edc) | **Extract → Define → Canonicalize** 三阶段解耦：先开放抽取，再生成关系定义，最后映射到规范 Schema。 | 实证表明前置硬约束或静态白名单导致召回坍塌；应在后置阶段做规范化对齐。 | 配合 Schema Retriever 解决大 Schema 上下文溢出。 |
| **FActScore (EMNLP 2023) & FEVEROUS (2021)**<br>[arXiv:2305.14251](https://arxiv.org/abs/2305.14251)<br>[arXiv:2106.05707](https://arxiv.org/abs/2106.05707) | 复合文本拆解为**原子事实（Atomic Facts）**，与跨段落/表格单元格证据共同送入独立事实验证器。 | — | 按原子事实 + 局部物理锚定证据分批独立核验，防止整页混杂稀释注意力。 |
| **Statements (ACL 2024) & Table-Text Alignment (EMNLP 2025) & Relevant Is Not Enough (ACL 2026)**<br>[arXiv:2406.19102](https://arxiv.org/abs/2406.19102)<br>[Findings EMNLP 2025](https://aclanthology.org/2025.findings-emnlp.135/)<br>[FinNLP 2026](https://aclanthology.org/2026.finnlp-1.32/) | 异构 ESG 表格先转域无关树状 `Statements`；验证要求**单元格级可解释对齐**；财经验证强调“相关性 ≠ 裁决充分性”（需时间有效、来源可信、口径完整）。 | 反对用表面词重叠判断证据有效性；应在核验器中做时间与口径充分性裁决。 | 表格先结构化为单元格级/行级独立命题，再逐条核验。 |

---

### 2.3 企业报告跨页指代、实体别名、报告边界与防过拟合评测

1. **跨页指代与实体规范化**：
   - **DocRED / Re-DocRED**（[ACL 2019](https://aclanthology.org/P19-1074/) · [EMNLP 2022](https://aclanthology.org/2022.emnlp-main.580/)）：先将文档内同一实体的全称、缩写、代词聚为**实体簇（Entity Cluster）**，再在实体簇层面预测跨句/跨页关系。
   - **Microsoft GraphRAG / LightRAG / KGGen**（[arXiv:2404.16130](https://arxiv.org/abs/2404.16130) · [arXiv:2410.05779](https://arxiv.org/abs/2410.05779) · [arXiv:2502.09956](https://arxiv.org/abs/2502.09956)）：通过 `summarize_descriptions` 跨分块聚合实体描述，再以迭代 LLM 聚类（`KGGen` 的 `generate → aggregate → cluster`）合并 `IBM` / `International Business Machines` 等缩写别名节点，**不依赖单文档缩写正则**。
2. **报告边界与比较年度列**：
   - **Scope3Trace (2026)**（[arXiv:2607.17122](https://arxiv.org/abs/2607.17122) · [Scope3Trace Repo](https://github.com/cruiseresearchgroup/Scope3Trace)）：针对可持续报告排放边界，采用**组织级与厂区级双层证据锚定 + 规则-LLM 混合校验**，将报告边界声明作为全局约束注入局部抽取。
   - **TAT-QA (ACL 2021) & SustainableQA (2025)**（[ACL 2021](https://aclanthology.org/2021.acl-long.254/) · [arXiv:2508.03000](https://arxiv.org/abs/2508.03000)）：在解析表格时显式保留**多级行列头（比较年度列）与量级单位（scale）**，或采用 **table-to-paragraph** 把每个单元格连同行/列表头与单位转写为独立语义陈述后再送抽取与核验。
3. **防过拟合评测与切分协议**：
   - **按公司/主体严格隔离（Company-Disjoint Split）**：参考 **FinanceBench**（[arXiv:2311.11944](https://arxiv.org/abs/2311.11944)）与 **DocFinQA**（[arXiv:2401.06915](https://arxiv.org/abs/2401.06915)），严禁按分块或问题随机划分，必须按报告主体隔离——确保测试公司、版式与简称习惯在调优阶段**完全未见**。
   - **全文档端到端评测 + 假阴性审计（ESGBench / Re-DocRED）**：输入完整原件而非预裁剪片段；同时评估检索召回、原文 span 复开与数值/范围准确率，并审计基准集漏标（如 Re-DocRED 发现大量假阴性会扭曲调优方向）。

---

## 三、 面向本项目的根源重构方案（Adopt / Build / Defer）

| 层级 | 决策 | 具体方案 | 替代 / 淘汰的现有脆弱逻辑 |
|---|---|---|---|
| **1. 版面与表格解析层** | **Adopt（先做离线 Spike）** | 评估 **`Docling`（Python CPU-only + `pypdfium2` + 本地 `artifacts_path`，关闭 OCR）** 或 **`docling.rs`（Node.js ONNX 原生绑定）**，将任意 PDF 页解析为统一 `DoclingDocument`：<br>- 正文按 `BODY` 阅读顺序输出带 `bbox` 段落块（消除多栏穿插）；<br>- 表格输出带 `row_span`/`col_span`/`column_header`/`row_header` 的二维网格。 | 淘汰手工列空白切分、消除 `pdftotext -layout` 多栏穿插导致的 `quote_not_reopened` 与跨行错配。 |
| **2. 文档级身份与范围档案（`DocumentProfile`）** | **Build（通用一次抽取）** | 每份 PDF 导入/首次编译时执行**一次通用档案抽取**（覆盖封面、目录、About this Report、Reporting Scope/Boundary 页面），产出带原件页码与 `bbox`/原文锚点的结构化档案：<br>- `aliases`：发行人全称 + 法定简称/别名（如 `GTB`、`the Company`）；<br>- `businessActivities`：主营业务/封测范围原句列表；<br>- `reportingBoundaries`：纳入边界的子公司/厂区及比较年度口径。 | **彻底淘汰** `factory-operating-profile.mjs` 中的 4 条硬编码英文句式正则与 `printedIssuerAliases` 单一括号正则。 |
| **3. 通用表格编译器（`GenericTableCompiler`）** | **Build（借鉴 TAT-QA + SustainableQA + Table-Text Alignment）** | 基于 Docling 还原的二维表格网格，由程序确定性生成每个数据格的**完整上下文切片**（行头路径 + 列头路径含比较年度 + 表标题 + 单位/脚注 + 原件格坐标），交模型批量抽取为原子陈述，再由程序做数值/单位/原件坐标逐字复开校验，最后送分批独立核验。 | 逐步收编并淘汰 `factory-reported-emissions.mjs`、`factory-executive-roster.mjs`、`factory-risk-assessment.mjs`、`factory-reported-performance.mjs` 等 10+ 单表特化模块。 |
| **4. 物理防伪与语义核验分层** | **Build（重构 `bind()` 与核验器）** | - **物理防伪归代码**（`LangExtract` 范式）：`bind()` 只校验原件哈希、归一化区间复开（先精确匹配再受控词级对齐）、显式时间非推断、模态保真；**移除 `workingActivity` 静态词表与硬规则 `business_scope` 前置枪毙**。<br>- **语义与范围裁决归独立核验器**：将 `quote + 同段上下文 + DocumentProfile` 打包，按 ≤5 条分批送独立核验器裁决“主体归属是否成立”与“是否属于目标封测业务范围”。<br>- **停用旧自由抽取路径**：关闭频繁超时且与新路径冲突的旧 `compileFactoryEvidence` 自由模型调用。 | 消除 42 条 `business_scope` / `attribution` 提前误杀、`draft_mismatch` 与 8/22 页的旧路径超时。 |
| **5. 暂缓项** | **Defer** | 暂不引入云端解析 API（如 Azure Document Intelligence）以维持本地离线可复现；暂不启动重型 VLM 全页识图（仅保留已有同心圆图路径）。 | — |

---

## 四、 防过拟合验证方案与落地顺序

在触碰 Holdout-03（第三批盲测）之前，严格遵循 **Company-Disjoint（公司主体隔离）** 原则，在 Holdout-02 内部执行以下分步验证：

### 4.1 调优集 vs 零特化验证集切分
- **调优集（2 份报告）**：`unisem.pdf` + `jcet.pdf`（仅允许在这 2 份报告上调试通用 Prompt、网格序列化与 `DocumentProfile` 结构）。
- **零特化验证集（其余 6 份报告）**：`globetronics.pdf`、`utac.pdf`、`hana.pdf`、`shinko.pdf`、`inari.pdf`、`tonghsing.pdf`——**严禁为这 6 份报告编写任何特化正则、简称词表或单表规则**。

### 4.2 建议落地顺序与可证伪验收门禁
1. **Spike 1 — 解析层对照（Docling CPU-only vs `pdftotext`）**：
   - 在 `jcet.pdf` p55、`globetronics.pdf` p23、`utac.pdf` p29 上验证 Docling（`pypdfium2` + 离线 `artifacts_path`，无 OCR）或 `docling.rs` 能否：
     1. 消除多栏穿插（`quote_not_reopened` 降至 0）；
     2. 正确还原 `row_span`/`col_span` 与比较年度列表头；
     3. 单页 CPU 耗时控制在可接受范围（目标 ≤10s/页）且零网络依赖。
2. **Spike 2 — 通用 `DocumentProfile` + `bind()` 职责瘦身**：
   - 先在调优集（Unisem p66 + JCET p55）开发，随后直接盲跑零特化验证集中的 `globetronics.pdf` p23（当前 4/20，9 条被 `attribution` 拦截）与 `utac.pdf` p29/70。
   - **通过标准**：`globetronics.pdf` p23 在**零特化代码**下召回显著提升（目标 ≥12/20），且两集候选精确率 ≥90%、**严重错误 = 0**。
3. **Spike 3 — `GenericTableCompiler`**：
   - 在二维网格上验证能否无特化规则覆盖 `utac.pdf` p29 全部表项（包括比较年度列）、`jcet.pdf` p55 研发平台表与 `hana.pdf` p238 高管表。
4. **全量 Holdout-02 回归 → Holdout-03 正式盲跑**：
   - 仅当 Holdout-02 零特化验证集表现稳定达标后，再冻结编译器与配置启动 Holdout-03（268 条基准，验收线 ≥215/268 即 80%，严重错误 = 0）。

### 4.3 风险登记
- **风险 1（CPU 依赖体积与运行速度）**：Docling 若误装 CUDA PyTorch 会膨胀 6 GB+；若 `docling.rs`（Node 原生 ONNX）或 CPU-only Docling 在无 GPU 机器上过慢，需提前在本地实测单页耗时并设超时保护。
- **风险 2（放宽 `bind()` 前置拦截后的核验负担与精确率）**：取消 `workingActivity` 前置拦截后，进入独立核验器的提议数会增加约 1.5–2 倍，必须依赖已验证的**分批独立核验（≤5 条/批）**与明确的 `DocumentProfile` 边界证据，严守 `seriousError = 0` 红线。
