# K02 Holdout-03 回归诊断（2026-12-04）

## 结论

1. **真正可用于隔离代码差异的是 `historical-method` 补跑，不是仓库当前默认盲跑器的首次运行。** 补跑沿用了历史 `blind-probe.mjs` 的 DocumentProfile、Docling、分段抽取、跳过 legacy free extraction、视觉/图示和 4 worker 方法；与历史基线相比，实质抽取代码未变。
2. **没有找到 `b4e76d5..69afb4a` 中能够解释候选数 76→67 或命中上限 63→56 的确定性核心代码回归。** 补跑逐页差异集中在模型提议/独立核验的产出波动，以及若干模型调用超时；视觉抽取代码、PDF 图像抽取代码和 15 秒 `pdfimages` 超时均与历史基线逐字节相同。
3. **仓库当前默认盲跑器的 1 条候选是方法漂移造成的，不能作为当前核心编译器的回归结果。** 它移除了历史 Probe 中的 DocumentProfile/Docling 注入，且没有把 manifest 的 `skipLegacyFreeExtraction=true` 传给编译器，同时改为直接读取 ruled table/text blocks。Docling 表格路径消失，legacy 路径反而启用，输出结构和方法都发生变化。
4. **`cohu.pdf` p44 的 `spawnSync pdfimages ETIMEDOUT` 更符合环境/瞬时资源竞争或本地子进程超时，而不是代码回归。** 同一 PDF、同一页、同一 `pdfimages 24.02.0` 在历史基线和当前默认运行均成功；当前只读复测 `pdfimages -list` 仅需 0.03–0.04 秒。不过，现有代码会让视觉局部超时冒泡并丢弃整页文本/表格结果，这是既有的健壮性缺陷，会放大一次瞬时超时的影响。

本次仅做只读检查、离线统计和文档写入；**未执行模型调用，未修改代码或运行目录**。

## 1. 三次运行的口径

| 项目 | 历史基线 | 当前默认 Probe 首次运行 | 历史方法补跑 |
|---|---|---|---|
| 目录 | `/tmp/ik-v05-k02-holdout03-blind` | `/tmp/opencode/k02-holdout03-rerun-20261204` | `/tmp/opencode/k02-holdout03-rerun-20261204-historical-method` |
| 编译包提交 | `b4e76d5b8dfc5ea58fd4fcaab208982a57ac7e85` | `69afb4af72c8b3fcf9df6a46e80f0167cfc4dde7` | `69afb4af72c8b3fcf9df6a46e80f0167cfc4dde7` |
| Probe | 历史版本 | 仓库当前版本 | 历史版本 + 输入派生校验 |
| 冻结页 SHA-256 | `3b1a857a…537c68c` | 同左 | 同左 |
| Scope SHA-256 | `df00d5dd…c27695` | 同左 | 同左 |
| PDF 工具 | `pdftotext 24.02.0` | 同左 | 同左 |
| 视觉模型 | `qwen4-max` | 同左 | 同左 |
| 并发 worker | 4 | 3 | 4 |
| DocumentProfile | 有 | **无** | 有 |
| Docling 页/表输入 | 有 | **无** | 有 |
| `groundedNarratives` | true | true | true |
| `segmentedExtraction` | true | true | true |
| `skipLegacyFreeExtraction` | true | **未传入，实际为 false** | true |
| `diagramRelations` | true | true | true |
| 直接 ruled table/text blocks | 历史 Probe 不额外构建 | **启用** | 不额外构建 |
| 候选数 | 76 | 1 | 67 |
| 页面级错误 | 0 | 0 | 1 |
| 唯一金标命中 | 63/268 | 未做语义评分；上限 1/268 | 未做语义评分；上限 56/268 |
| 模型调用 | 128 | 105 | 121 |
| 已知 tokens | 557,633 | 647,197 | 584,838 |
| 墙钟耗时 | 376,988 ms | 671,937 ms | 649,306 ms |

### 输入一致性

- 三次运行的 `blind-pages.json` 字节哈希完全一致。
- 历史与补跑的 8 份原件、17 份 Docling JSON 均一致；补跑 `run-inputs.sha256` 已覆盖这些文件。
- `target-scope.mjs`、`input-version.mjs`、`model.patch.yml` 与历史一致。
- manifest 的 `sourceSha256` 从 `42b91fb4…` 变为 `9315aaa2…` 是预期的：它覆盖 `src/` 与 `spec/v1/ontology/`，当前提交确实改变了这些文件；它不是页文本或金标变化。
- 补跑只给历史 Probe 增加了 `assertInputDerivation(...)`，属于校验增强，不改变抽取输入。

因此，**历史方法补跑已经尽可能同口径**。剩余不可控差异是模型非确定性、调用超时和运行环境性能。

## 2. Probe 方法差异及首次运行崩塌的原因

历史 Probe 对每页构建：

```text
documentProfile + doclingDoc + 冻结页文本/上下文
  -> compileFactoryInputs(
       groundedNarratives=true,
       segmentedExtraction=true,
       skipLegacyFreeExtraction=true
     )
  -> visual + diagram
```

仓库当前 Probe 改为：

```text
tableEvidence + groundedTextBlocks + 冻结页文本/上下文
  -> compileFactoryInputs(
       groundedNarratives=true,
       segmentedExtraction=true
       // 未传 skipLegacyFreeExtraction
     )
  -> visual + diagram
```

具体后果：

1. **Docling 表格路径消失。** `factory-compiler.mjs` 只有在 `source.doclingDoc` 存在时才生成 `doclingTables` 并调用 `compileGenericTables`。首次运行所有页面 `tableStages` 都为空；历史基线中 Besi、FormFactor、KYEC 的大量候选来自该路径。
2. **Legacy 自由抽取被意外启用。** manifest 虽写着 `skipLegacyFreeExtraction=true`，当前 Probe 的解构和调用均未传递该值，编译器默认值为 `false`。因此首次运行出现 203 条 `deferred`，其中大量是 legacy 抽取产生的范围拒绝、草稿引文无法复开和归属拒绝。
3. **DocumentProfile 缺失。** profile 会补充发行人的别名、主营业务与报告边界上下文。首次运行 KYEC p139 的叙述阶段出现 5 条 `attribution` 拒绝，Besi p8 也出现 5 条；历史方法补跑恢复了 profile 输入。
4. **文本块来源变化。** 首次运行用 `readFactoryTextBlocks` 的 bbox 文本块替换 Docling 文本块，分段数量、文本切分和可复开引文随之改变。例如 Besi p43、Chipbond p19、Technoprobe p203 均记录了分段调用失败。
5. **并发从 4 降为 3。** 这不会解释候选从 76 降到 1，但使首次运行与历史基线的执行环境不完全一致。

结论：首次运行的 1 条候选是**盲跑器与编译器接口漂移**，不是 `69afb4a` 核心抽取能力下降。该运行应保留为“仓库默认盲跑器不适配历史基准方法”的证据，不参与核心回归结论。

## 3. `b4e76d5..69afb4a` 相关代码变化

### 3.1 核心抽取链路未变

以下文件在两个固定包中 SHA-256 完全一致：

- `src/core/factory-compiler.mjs`
- `src/core/factory-visual-evidence.mjs`
- `src/core/factory-diagram-evidence.mjs`
- `src/core/factory-document-profile.mjs`
- `src/core/factory-docling-adapter.mjs`
- `src/core/factory-generic-table.mjs`
- `src/core/factory-text-blocks.mjs`
- `src/core/factory-ruled-table.mjs`
- `src/providers/parser.mjs`

这覆盖了候选生成、Docling 表格、DocumentProfile、视觉读数、图示关系、PDF 解析和 `pdfimages` 调用。因此，补跑的 76→67 不能归因于这些模块的代码改动。

### 3.2 有变化但不在历史方法补跑路径上产生行为差异的模块

| 模块 | 变化 | 对本次补跑的影响 |
|---|---|---|
| `factory-grounded-narrative.mjs` | 新增 `researchFocus` 及“问题驱动定向抽取”前缀 | 历史 Probe 不传 `researchFocus`，前缀不启用；其余提示词不变 |
| `factory-compile-entry.mjs` | 新增 profile 缓存、`doclingLoader`、`researchFocus`、可调 verifier timeout；digest 增加开关 | 历史 Probe 直接调用 `compileFactoryInputs`，不经过 `runFactoryCompiler` |
| `factory-plan.mjs` | planner timeout/maxUnits 可配置 | 固定页盲跑不做 planner |
| `factory-screen.mjs` | screen timeout 可配置，默认仍为 75 秒 | 固定页盲跑不做 discovery screen |
| `factory-discovery.mjs` | 搜索 provider 可配置 | 固定页盲跑不做检索 |
| `agent-executor.mjs` | retry 次数和默认 timeout 可配置 | 默认仍为 1 次 schema repair、30,000 ms，与历史一致 |
| `factory-publish.mjs`、retrieval、deliverables、HTTP/UI 等 | 新增发布、查询、交付和界面能力 | 不参与候选生成 |

### 3.3 本体激活可能改变提示词，但方向不是减少候选

`predicates.json` 的 `registry_version` 仍为 `1.3.0`，active 谓词从 47 增至 55，新增激活：

- `measured_by` / `measures`
- `mitigates` / `mitigated_by`
- `addresses_problem` / `addressed_by`
- `illustrates_pattern` / `illustrated_by`

这扩大了编译器可接受的谓词集合，理论上可能改变模型选择和核验，但**没有证据表明它导致本次减少**。补跑中消失或新增的候选主要是表格行和叙述行，不是这些新谓词；且核心规范化代码未变。由于模型输出非确定，不能把逐条候选波动直接归因于本体激活。

## 4. 历史方法补跑的 76→67 差异定位

| 页面 | 历史候选 | 补跑候选 | 可观察到的阶段差异 |
|---|---:|---:|---|
| Besi p8 | 5 | 10 | 同一表格提议 16 条；历史核验支持 5，补跑支持 10 |
| Besi p43 | 15 | 14 | 历史表格提议 37、支持 15；补跑提议 42、支持 14 |
| Chipbond p19 | 7 | 0 | 历史叙述提议 10、支持 7；补跑叙述提议直接为 0 |
| Cohu p44 | 1 | 0 | 视觉图像读取超时，整页未进入候选返回 |
| Cohu p61 | 5 | 5 | 数量相同，候选表述/ID 有波动 |
| FormFactor p41 | 10 | 5 | 历史另一张表核验遇 `INVALID_SCHEMA`；补跑该表核验遇 `DEADLINE_EXCEEDED`，仅第一张表 5 条成功 |
| KYEC p139 | 33 | 27 | 历史表格支持 33；补跑第二批次核验 `DEADLINE_EXCEEDED`，首批支持 27 |
| KYEC p152 | 0 | 6 | 补跑表格核验支持 6，历史为 0 |
| 其他页 | 0 | 0 | 无候选差异 |

关键判断：

- **Chipbond p19 是模型提议波动**：输入和代码一致，但历史提议 10 条、补跑 0 条。
- **FormFactor p41、KYEC p139 是核验超时导致的候选损失**：不是没有提议，而是后续批次未完成。
- **Besi p8、p43 是模型核验通过集合波动**：提议数接近，但 supported 数变化。
- **Cohu p44 是本地视觉读取失败**：与模型无关。
- **KYEC p152 是补跑多产出**：说明变化不是单向、系统性的召回退化。

补跑还记录了 FormFactor p3 叙述阶段一次 `DEADLINE_EXCEEDED`，但该页历史与补跑最终都为 0 条，因此不影响候选数。整体墙钟从 376,988 ms 增至 649,306 ms，也说明本次运行的服务/环境响应明显更慢，与多处 100 秒级模型调用超时相符。

## 5. `cohu.pdf` p44 超时诊断

### 事实

- 错误：`ETIMEDOUT: spawnSync pdfimages ETIMEDOUT`。
- 位置：`factory-visual-evidence.mjs` 的 `pdfImages()`，对所有 `pdfimages` 子进程固定 `timeout: 15000`。
- p44 不是损坏或变化过的 PDF：历史与补跑原件 SHA-256 均为 `30c7b1e6…5effe99`。
- p44 有 7 张符合条件的图像，历史运行成功读取 3 张、省略 4 张，并产生 1 条候选；当前默认运行也同样成功读取 3 张。
- 本次只读复测历史与补跑目录中的同一 PDF：

```text
pdfimages -f 44 -l 44 -list <cohu.pdf>
历史目录：elapsed=0.03s, exit=0
补跑目录：elapsed=0.04s, exit=0
```

- 视觉代码和 `pdfimages` 15 秒超时在两个提交间逐字节相同；工具版本均为 Poppler `pdfimages 24.02.0`。

### 判断

- **不是 PDF 内容、页号、代码或工具版本变化导致的确定性超时。**
- 错误信息没有区分 `-list` 还是 `-png` 阶段；两次 `-list` 复测正常，但不足以证明历史失败一定发生在 `-list`。
- 补跑与历史均为 4 worker，且整轮明显变慢，因此**瞬时资源竞争/宿主调度/子进程启动延迟**是首选解释；也不能完全排除当时临时 I/O 压力。
- 当前默认运行使用 3 worker，同一页成功，进一步支持非确定性，但并发数同时变化，不能把它单独当作因果证明。

### 既有健壮性缺陷

`compileFactoryInputs()` 先 `await compileFactoryVisual(...)`，视觉读取异常没有在页级捕获，因而一次 `pdfimages` 超时会让整页失败，已完成的 DocumentProfile 以及本可继续的文本、Docling 表格路径都无法返回。该缺陷在历史版本已存在，不是本次引入，但会放大环境抖动。

## 6. 建议

### 对本次基准结论

1. **以 `historical-method` 的 67 条候选作为当前代码的同口径回归结果**；首次默认 Probe 的 1 条候选仅用于说明盲跑器方法漂移。
2. 在独立评阅完成前，不要表述为“唯一命中从 63 降到 56”。**56/268 只是候选数决定的上限**；实际唯一命中、严重错误、证据复开和准确率仍须按历史评分口径语义评阅。
3. 将补跑标记为“1 页环境/本地超时，若干模型核验超时，产出存在非确定性”，而不是“确认核心代码回归”。

### 最小修复建议（本次未执行）

1. **盲跑器对齐历史方法**：恢复 DocumentProfile 与 Docling JSON 注入，并显式传递 `skipLegacyFreeExtraction: true`；不要用当前默认 Probe 结果做历史对比。若仓库需要长期维护该基准，应把历史 Probe 的输入构造固定为版本化 fixture，而不是依赖默认路径演进。
2. **超时页最小复跑**：在独立新目录中，仅对 Cohu p44 用同一冻结输入、同一历史 Probe、同一编译包和 **1 worker** 重跑。若成功，可作为补充回执，但需披露它不是原整轮运行的一部分。
3. **若需稳定基准**：用历史方法做一次 1–2 worker 全量复跑，保持模型、提示词、profile、Docling 和超时参数不变；不要同时修改视觉降级策略，否则会引入新的方法变量。
4. **生产健壮性修复**：在 `compileFactoryVisual` 的页/图像读取边界捕获 `ETIMEDOUT`，记录视觉错误并允许文本/Docling表格路径继续；这能防止局部视觉失败丢弃整页。该修复不应混入“同口径基准复跑”。
5. **只有重复出现 `pdfimages` 超时才考虑把 15 秒提高到 30–60 秒，或增加一次本地读取重试。** 这属于容错调整，不改变候选语义，但应单独记录，不能与本次 15 秒历史基线静默比较。

## 7. 诊断边界

- 本次没有重新调用模型，也没有执行会写文件的评分器；因此没有新的语义命中数、准确率或严重错误数。
- 候选 ID 含陈述/范围哈希，模型表述变化会造成 ID 变化；不能用 ID 交集大小判断语义召回变化。
- 无法从现有回执确定 Cohu p44 超时究竟发生在 `pdfimages -list` 还是 `-png`；需要后续在该函数对两个调用分别记录阶段和耗时。
- 已知 tokens 均排除了 `usageKnown=false` 的回执：历史补跑有 4 次未知用量，因此 584,838 是已知下界，不是完整实际消耗。
