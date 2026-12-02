# Spike 1 实测报告：Docling（CPU-only 离线模式）版面与二维表格网格

- 测试时间：2026-12-02（Asia/Shanghai）
- 测试环境：Linux x86_64（24 核、29 GiB RAM）、纯离线标准沙盒（无外网）、`/tmp/k02-spike1-docling/` 隔离虚拟环境
- 软件栈：`torch==2.15.0+cpu`、`docling==2.155.0`、`pypdfium2==5.15.2`；配置 `PdfPipelineOptions(artifacts_path=..., do_ocr=False, do_table_structure=True)` + `TableFormerMode.ACCURATE` + `PyPdfiumDocumentBackend`

---

## 一、资源占用与离线可复现性

| 指标 | 实测结果 | 说明 |
|---|---|---|
| Python 虚拟环境磁盘占用 | **1.5 GB** | 显式安装 CPU-only PyTorch，成功规避默认 CUDA wheel 6 GB+ 膨胀 |
| 离线模型权重占用（`layout` + `tableformer`） | **670 MB** | 预下载至本地 `artifacts_path` |
| 断网离线运行验证 | **通过** | 在无网络访问的标准沙盒中直接完成 3 页转换 |

---

## 二、3 张代表页实测结果（对比 `pdftotext -layout`）

| 测试页 | CPU 耗时 | 识别文本块 / 表格 / 图片 | 关键问题解决情况 |
|---|---:|---:|---|
| **`jcet.pdf` 第 55 页** | **10.69 秒** | 9 文本块 / 1 表格 / 0 图 | **彻底消除跨栏穿插**：`Jiangsu Provincial Engineering Technology Research Center` 单元格与相邻 `Approval Authorities` 列的 `"Jiangsu Provincial Department of Science and Technology, and Department of Finance of Jiangsu Province"` 100% 物理分离；叙事段落按阅读顺序无折行混排。 |
| **`globetronics.pdf` 第 23 页** | **0.93 秒** | 36 文本块 / 0 表格 / 3 图 | **彻底消除双栏混排**：`BUSINESS GROWTH AND DIVERSIFICATION`、`Sensor Fusion`、`Specialised Optical Solutions`、`MEMS and System Solutions`、`Advanced Packaging`、`CUSTOMER SATISFACTION` 按正确阅读顺序输出，且自动分离 3 处图像占位。 |
| **`utac.pdf` 第 29 页** | **2.79 秒** | 7 文本块 / 1 表格 / 0 图 | **完整还原比较年度双列**：`Emissions (tCO2e) \| 2024 \| 2025` 表头及 `Scope 3 Emissions`、`Category 1–9` 全部单元格准确进入二维网格，并清晰分离下方 Scope 1/2/3 叙事段落。 |

---

## 三、结论与 Adopt 决策

1. **Adopt（正式纳入下一步管线）**：CPU-only `Docling`（`pypdfium2` + 本地 `artifacts_path` + 关闭重型 OCR）在 24 核机器上单页耗时 **0.93–10.69 秒**，纯离线可复现，直接解决了此前困扰我们数轮的**多栏阅读顺序穿插**与**异构表格二维网格还原**两大根因。
2. **对后续工作的影响**：
   - **Spike 2 遗留的 `globetronics.pdf` p23 问题**：接入 Docling 阅读顺序文本块后，不再需要手写列切分正则即可消除 `quote_not_reopened` 与超长脏块超时；
   - **Spike 3（`GenericTableCompiler`）**：可以直接消费 Docling `TableData`（`num_rows`、`num_cols`、`grid`、`column_header`/`row_header`/`row_span`/`col_span`），用一套通用网格序列化 + 批量抽取 + 物理复开校验替换现有的 10+ 单表特化模块。
3. **工程接入建议**：在项目内通过轻量本地 Python Sidecar（按需批量预解析或单页按缓存哈希转换 PDF 为统一 `DoclingDocument` JSON 缓存），Node.js 核心编译器仅消费标准化后的版面块与二维表格网格，保持核心编译逻辑纯 JS 与确定性测试不依赖 Python 运行时。
