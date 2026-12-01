# R05 文档定位与 R07 知识复用

## 解析器取证

|版本与身份|实现、测试与失效边界|接入判断与验证|
|---|---|---|
|Poppler 系统包 24.02.0-1ubuntu9.11，分发版权文件列 GPL-2/GPL-3 等条款，发行包未给上游 commit|pdftotext 读取文本层；默认、layout、raw 的阅读顺序不同；bbox 可生成物理坐标。双列顺序、图片字、表头继承须另验。SP04 的行内数值联合匹配在默认模式失败|直接复用现有 CLI；保存原始 PDF 哈希、物理页、页内坐标及版本；多次出现的相同短句不自动认定定位。参见 [Poppler 工具源码](https://gitlab.freedesktop.org/poppler/poppler/-/blob/master/utils/pdftotext.cc)|
|Docling 2.155.0，MIT，4335cd36|standard_pdf_pipeline、docling-core 文档对象、docling-parse，加 OCR 和表结构识别；仓库 tests/data 含 JSON/Markdown/文本 ground truth，同一内容导出 Markdown 会丢部分结构。模型权重许可须单查，冷启动及语言模型成本待量|仅适配候选。对跨页表评单元格与列头，对扫描页评 bbox 和中文逐字一致，记录 CPU 内存/模型版本。[固定源码](https://github.com/docling-project/docling/tree/4335cd36b13d927a3d3bc71d6b08e351251e6ff4) · [官方架构](https://docling-project.github.io/docling/concepts/architecture/)|
|MinerU 4.2.3，097de7f6，MinerU Open Source License|mineru/backend/analysis/pdf/pipeline.py，docvortex、mineru-vl-utils、llama-cpp 等依赖。tests/unittest 有旋转表头与 issue5669 的原生表格回归用例。许可证含商业阈值及在线服务署名条款，需核对使用方式及模型权重|隔离本地运行候选。官方表格能力描述未证明能完整恢复本行业图片组织层级；按边的方向和置信度独立评估。[固定版本、许可与测试](https://github.com/opendatalab/MinerU/tree/097de7f63f54722c9b805ee1c9a14a0c5b02e078)|
|GROBID 0.9.2-SNAPSHOT，9777fcc2，Apache-2.0|级联分割/标记模型将学术 PDF 转 TEI，可返回部分元素坐标；Java 服务、模型与 PDF 提取依赖；官方按 PMC、bioRxiv 等做端到端评测，适配对象为论文引文、摘要和段落|论文资料通道备选。迁移到募集说明书需自建领域标注；TEI 坐标覆盖度须单测，不能由参考文献 F1 推断。 [项目版本](https://github.com/grobidOrg/grobid/tree/9777fcc29454d38f258d6bff957c3bd80c720504) · [官方实验](https://grobid.readthedocs.io/en/latest/End-to-end-evaluation/)|
|Trafilatura，f2345ea7；文档版本 2.4.0，官方标注 Apache-2.0|HTML 经 lxml 正文抽取，支持保留表格及回退提取；core.py 输出结构化文本。裁剪侧栏可能同时裁掉脚注，动态加载/分页正文需要先证明快照完整。官方抽取评测不覆盖本地转载去重|仅在已抓取的 HTML 上运行，保留 DOM 快照与正文映射，不启用内置网络发现；与 EXP1 s1 截断记录作拒收用例。[固定源码](https://github.com/adbar/trafilatura/tree/f2345ea79039820140c667c5e842856544f9b011) · [官方文档](https://trafilatura.readthedocs.io/en/latest/)|
|公司 Knowledge OS 0.2.11，5a41630eed6ef873eabb86f6fb6bbdacb8fe3f9b，内部仓，无已核验跨产品分发许可|本机 ../knowledge_os/apps/server/src/worker/hybridPdf.ts 按物理页合并文本/OCR CleanLine，分来源保留 backend、bbox；pdfTables.ts 用 pdf-inspector 查表，表头空格或行无法与文本连续对账则弃结构，超过 100 MiB 跳过该分析。tests/worker 有 hybridPdfMerge、pdfTablesMemoryGate 与 garbledPdfFallback 等测试。此处审源码，未运行整个系统|优先询证本地接口导出 sourceSpan、backend、表行和未解析原因。复用部署服务需确认访问授权、网络和保留策略；复制 worker 牵涉 OCR、切片、运行时二进制，成本高于只读转换 API。|

## 证据定位与可用性

快照保存字节哈希，定位保存物理页（1 起）、版面 bbox、表头路径与行标识、原文及归一化规则；印刷页码独立记录。保存失败类型与图像区域，供人工定位。合并单元格错配、跨页重复表头、截图估算的上下级、重复脚注等单列盲验。导出片段需继承原始资料用途、权限与期限，不能因脱敏自动获得再分发授权。

## 检索、结构化查询与成本

本仓 src/core/search-match.mjs 对 CJK 二元组/短段与 ASCII token 匹配；retrieval.mjs 根据 release 和 workspace 解析主张，过滤 provisional、advisory 和不兼容 scope，unknown 不计覆盖。精确企业、别名和时间过滤应在排序前收窄候选。特别复核历史查询的 entityInfo：它按最新实体版本取别名，历史 release 的查询排序可能随之后命名变化；需历史对照验证。

[BEIR](https://arxiv.org/abs/2104.08663) 的跨数据集评测使 BM25 成为必要基线；神经重排更贵，领域迁移效果不一。相同权限候选上比较 BM25、向量、两路排名融合、前 k 重排，再通过 release 的前提链给出可审查的结构化答案。RRF 只用名次融合；相似段落、相同实体及词面同现均不能证明适用性或因果。稀疏层可用 SQLite FTS5 的 BM25；中文分词、trigram 短词查询须实测。[SQLite FTS5](https://sqlite.org/fts5.html) · [RRF 原论文](https://doi.org/10.1145/1571941.1572114)

同一查询分三次判定：相关段落是否召回；实体、时间、业务前提是否匹配；能否覆盖回答所需陈述、反例与限制。拒答率与错误自信率按题种分别报告。对已发布重复问题，预编译可节省多次核验成本；稀有问法只检索并显示临时证据，复用上升再编译。记录预编译固定成本 F、每次复用维护成本 M、按需成本 A；仅在 A>M 且预期复用次数超过 F/(A-M) 时有成本优势，加入过期、权限撤回和重编译成本后复算。上述为待估模型。

## 本地复现

在仓库根目录运行 `python3 docs/research/best-practices/spikes/retrieval/probe.py` 和 `node docs/research/best-practices/spikes/retrieval/query.mjs`。输入与哈希见 ../corpus。SP04 对一份 164 页中文数字 PDF 同页两行，默认 0/2、layout 和 raw 各 2/2；指标只检查行名与两数的顺序，不能证明 bbox 或表结构正确。SP06 在相同 EXP1 证据集合上比较原文与拼入绑定候选主张的词法排序，均零网络/零模型。采购问题两臂首条均 e1，同义问法“哪些因素影响排产”均漏生产计划依据 e2，跨行业问题两臂均有命中。这里隔离 ranking 组件，未运行产品 release 过滤、生成、向量或重排；输出含候选主张，不可作为已发布答案。该实验拒绝用相关性代理充分性，无依据宣称混合方案已经优胜。

同一 PDF 页还实跑 Knowledge OS 当前安装的 @firecrawl/pdf-inspector 1.12.0（MIT），命令 `node docs/research/best-practices/spikes/retrieval/kos-table.cjs ../knowledge_os experiments/exp2/run-001/sources/*.pdf`。两个目标行均正确，但额外生成两个空表头，脚注混入总计行；实际输出见 SP04-kos.txt。按 isStructurallySound 的空表头判断，服务将放弃这张表的结构。该结论分别来自后端实跑与服务源码，未声称跑过完整入库流程。表级验收应同时检查结构与上下文污染。

SP04 的图像负对照由 `python3 docs/research/best-practices/spikes/retrieval/scan.py` 生成临时扫描 PDF（Pillow、本机 Noto CJK）。中文组织图含 3 个部门、2 条连接，pdftotext 实际返回 0 个非空白字符。本机没有 tesseract CLI；探针的空页规则触发人工复核。输出 SP04-scan.txt 的接受边数是探针的保守策略，不是 OCR 准确率或产品已实现自动升级的证明。样本是合成对照，实际扫描噪声、文字识别与关系推断仍待盲验。

SP06 增补 `python3 docs/research/best-practices/spikes/retrieval/bm25.py`，SQLite FTS5 3.45.1 对同一 evidence 原文使用中文二元组、OR 查询及 BM25 排序，两臂唯一变量为 exact enterprise 过滤。采购问题过滤前后均首中 e1；排产问题过滤后从 e3 变为空集，仍漏 e2；不存在的汽车目标企业从两条命中变为零。scope 取 EXP1 candidate 与 evidence 的已知绑定，未绑定证据在严格过滤下也会消失。此处人工给定企业，尚未测实体解析、开放 scope 或跨行业可迁移性。逐题输出在 SP06-bm25.txt。
