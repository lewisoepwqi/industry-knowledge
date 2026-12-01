# R01/R02　知识表示、发布与专业图谱构建

## 取证边界

本地基准为 `e54e782f9db88fa6bd835b706d44b19736d210bf`。EXP1 的 `s04-unit*/candidate-claims.jsonl` 是工作记录，包含文本 statement、内联 scope 和局部 ID。正式 Claim 则要求结构化 expression，Inference 需要带 revision 与 dependency_hash 的前提。两者不能直接做字段相等比较。源码取自下列固定 Git 快照，版本取该快照的包声明（可能是开发版），没有把 GitHub 默认分支当作某个稳定发布。文中“规范”指发布者定义，“源码”指读取指定文件，“实测”仅指隔离脚本执行，“推断”是用于决策的外推。候选项目的上游测试是可检查的证据，本研究未运行其整套 CI。

## R01　逐对象核对

| IR 对象 | 可复用的已定义语义 | 必须另行约定及反例 |
|---|---|---|
| Claim | Wikibase statement 的主 snak、qualifiers、references 可表示有来源、有限定的单一主体属性。Nanopub assertion 图可容纳多节点断言 | template 多槽、模态、否定和因果标记必须可机读。少一个限定仍可能形成完全合法、含义却更强的 RDF |
| Scope | SKOS ConceptScheme 管术语、标签、层级和跨表映射 | 行业上位概念不能推出一个子行业观察适用于父行业。维度的 unknown、any、显式排除、有效期和条件谓词必须进本地匹配器；见 `src/core/scope-match.mjs`、`scope-subset.mjs` |
| EvidenceBinding | 可用有身份节点连接 Claim 与 OA Annotation，再用 PROV 记录产生者 | 同证据对不同主张有不同方向；关系、revision、directness、scope_match 和来源独立性必须保留；不能以裸 prov:wasDerivedFrom 重建方向 |
| SourceSnapshot | PROV Entity 与 specializationOf 可在确认语义适配时表达来源版本；OA SpecificResource 可定位特定表示 | 固定字节、引文子集、转写是不同 hash_scope。EXP1 u01.s2 的 content_hash 只涵盖两段引文，不能据此重放整页 |
| Inference | PROV Activity 使用前提 Entity、产生结论；qualifiedUsage 可携带参与角色 | 归纳代表性、反证、假设及类比边界是领域契约；单一派生边不保留多前提共同成立的语义 |
| KnowledgePatch | 用 PROV 记录编译、审查与发布的历史活动 | 针对 base release 的预期修订、审核子集、依赖闭包和幂等提交需要事务。PROV 图可描述已发生的操作，不能仲裁并发写入 |
| Release | nanopub 可将声明、来源、发布信息分图；版本可用 prov:wasRevisionOf 链接 | Release 是可读快照，包括反证、advisory 和完整依赖。逐条内容寻址不会自动给出可见范围、撤回后的历史视图 |
| Hash | 对外部 RDF 数据集可采用 RDFC-1.0 canonical N-Quads，适合比较同构数据集 | 项目按用途分域，对操作子集、审核复用、JSON 精确小数和顺序敏感；互换格式哈希与内部身份应分别计算。先冻结输入/预期向量，禁止一次换算既有 release ID |

规范定义和本地投影规则分别见 [Wikibase 数据模型](https://www.mediawiki.org/wiki/Wikibase/DataModel)、[PROV-O](https://www.w3.org/TR/2013/REC-prov-o-20130430/)、[SKOS](https://www.w3.org/TR/2009/REC-skos-reference-20090818/)、[RDFC-1.0](https://www.w3.org/TR/rdf-canon/)、[本地哈希契约](../../../../spec/v1/contracts/hashes.md)、[发布实现](../../../../src/core/publish.mjs)。

### Wikibase

源码快照 `414ec35c3d7ce4d0dc1ecf51c6ed15ccacfb4045`，master 开发线，extension-repo.json 要求 MediaWiki ≥1.48.0，GPL-2.0-or-later。StatementSerializer 分别序列化主值、qualifier 集、reference 集和三个 rank。ChangeOpStatementRankTest 与 CRUD PatchStatement 的测试针对编辑行为。Wikidata 已使用此模型进行多方编辑。rank 能表达叙述优先级，若拿它代表审核成熟度就混合了两个独立维度。接整套需运行 PHP/MediaWiki、映射本地实体与属性、处理版本同步和授权；直接复用交换词汇及 statement 设计，独立验证同一证据兼有 support 和 contradict 时的往返，暂缓替换 SQLite 发布核心。[扩展要求与许可](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/414ec35c3d7ce4d0dc1ecf51c6ed15ccacfb4045/extension-repo.json) · [序列化实现](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/414ec35c3d7ce4d0dc1ecf51c6ed15ccacfb4045/lib/packages/wikibase/data-model-serialization/src/Serializers/StatementSerializer.php) · [rank 回归](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/414ec35c3d7ce4d0dc1ecf51c6ed15ccacfb4045/repo/tests/phpunit/includes/ChangeOp/ChangeOpStatementRankTest.php)

### Nanopublication

社区 working draft 规定 head、assertion、provenance、publication info 四个命名图。参考 Java 实现 `a48200135a7bb7663341f3cac42051c15b46791c`，POM 1.102.2-SNAPSHOT，MIT，依赖 RDF4J 5.3.2、trustyuri 1.24.1。NanopubImplTest 有缺 context、重复 assertion URI 等拒绝例。可借鉴微型可引用发布物；私有来源派生的条目即便只发 provenance，也可能泄露客户关系。V0.4 有实际互操作消费者时试本地 TriG 文件，加独立 parser、反证明细、manifest 闭包与脱敏检查，再决定适配；公开网络分发需独立授权。未测签名、撤回传播和端到端重放。[规范](https://nanopub.net/guidelines/working_draft/) · [构建与依赖](https://github.com/Nanopublication/nanopub-java/blob/a48200135a7bb7663341f3cac42051c15b46791c/pom.xml) · [结构反例测试](https://github.com/Nanopublication/nanopub-java/blob/a48200135a7bb7663341f3cac42051c15b46791c/src/test/java/org/nanopub/NanopubImplTest.java)

### 四份 W3C 规范

以下版本以 Recommendation 的日期 URI 固定，规范无软件 commit，依据各发布页的文档版权条款；若引入具体处理库，另核对该库包版本和许可证。它们可单独采用，均不要求部署外部图服务。

| 规范/验证证据 | 解决的问题及可借鉴处 | 工程代价、失败模式与下一步 |
|---|---|---|
| [PROV-O，2013-04-30](https://www.w3.org/TR/2013/REC-prov-o-20130430/) · [实现报告](https://www.w3.org/TR/prov-implementations/) | RDF/OWL 的 Entity、Activity、Agent 和 qualified derivation；对接 snapshot、agent activation、Inference、Release | 同源转载计数仍需源族规则。导出一条多前提推理，查询作者、实际输入版本与时间，逆向核对 dependency_hash |
| [SKOS，2009-08-18](https://www.w3.org/TR/2009/REC-skos-reference-20090818/) · [实现报告](https://www.w3.org/2006/07/SWD/SKOS/reference/20090315/implementation.html) | prefLabel/altLabel、broader、exactMatch、closeMatch 可供术语表或跨模型对齐。术语仅近似相同可明确表达 | exactMatch 具传递性，误连后会扩大等价范围；broader 与 broaderTransitive 区分直接与传递关系。用同名异企岗位作拒并测试，运行时不需 OWL reasoner |
| [SHACL，2017-07-20](https://www.w3.org/TR/2017/REC-shacl-20170720/) · [工作组测试](https://w3c.github.io/data-shapes/data-shapes-test-suite/) | shapes graph 对 data graph 做基数、类型、路径约束，返回 focus node、path 等验证信息 | 本地 JSON Schema 已覆盖基础结构，双写真值会漂移。若新增 RDF 入口，用 SHACL 拒绝缺 premise、缺 selector 的图；审批权限、跨发布事务仍在原服务，不将 conformance 解释成事实真实 |
| [Web Annotation，2017-02-23](https://www.w3.org/TR/2017/REC-annotation-model-20170223/) · [工作组实现报告](https://w3c.github.io/test-results/annotation-model/all.html) | Annotation、Body、SpecificResource、TextQuoteSelector 和 TextPositionSelector 表达原文锚点。标准可以描述前后文 | 正文归一化、解析版本、页序与印刷页号、表格单元格坐标需记录。SP01 选择保守映射，只把录入引文作为 textual body；未逐个在原快照解析文本上定位，不自动生成 exact。重复句、截断引文和扫描页需负例 |

### SP01 的实测边界

RDFLib 实际解析 Turtle 后重建 EXP1 两个 unit 的 12 条 evidence（157 triples）。将额外字段逐项放在项目命名空间、用 rdf:JSON 保存值，12/12 对象一致。移除这些扩展后只保留证据 ID、来源快照 ID、引文，0/12 完整；3 条 quote_note 明示后加省略号。本次实验只证明此映射的序列化可逆性及扩展依赖，无法推出原文定位成功、全 IR 无损、OA 无法表达 locator，或 OWL 消费者能理解 JSON。生产采纳条件包括独立实现解码、两版修订、反证、撤回、时态、权限拒绝及相同 hash 的回归。[实验及输出](../spikes/knowledge/results.txt)

## R02　四类构建器各自优化什么

### OpenSPG/KAG

`e162ce1884ae9f5d7357091f18be9d2d722c5834`，KAG_VERSION 0.8.0，Apache-2.0。SupplyChain 示例把行业分类、公司、产品以及金额聚合规则写进领域 schema。SchemaConstraintExtractor 经 SchemaClient 加载领域类型，执行实体抽取、标准名对齐、关系抽取，再加 chunk 节点；schema_free_extractor 提供另一条路径。OpenSPG 解决 schema 与执行图对接，KAG 将构建和基于知识/文本的求解分层。中文场景与本项目契合之处是从已有 ontology 约束输出、回到原片段。[供应链实际规则](https://github.com/OpenSPG/KAG/blob/e162ce1884ae9f5d7357091f18be9d2d722c5834/kag/examples/supplychain/schema/SupplyChain.schema) · [抽取实现](https://github.com/OpenSPG/KAG/blob/e162ce1884ae9f5d7357091f18be9d2d722c5834/kag/builder/component/extractor/schema_constraint_extractor.py) · [KAG 原论文](https://arxiv.org/abs/2409.13731)

SPGAligner.merge 使用类型与 name 归并，标量覆盖，多值分支用集合；如把冲突双方放在同一标量上，事后难以重建反证。SP02 固定源码函数与两个 in-memory schema/record 替身，交换同一绑定的 supports、contradicts 输入顺序，最后一项分别成为唯一值。这是刻意构造的 adapter，不代表所有 KAG pipeline 都会丢反证。该实现可通过为来源、主张、修订、绑定赋独立 ID 来适配，代价包括两套 schema 的演进、Python/knext 与项目服务、LLM 调用、跨库故障恢复。上游 HotpotQA 等任务及 evaluate.py 的 ROUGE-L 衡量回答匹配，不能衡量管理外推；其中 similarity 分支直接返回 0.0，引用指标前应核对具体执行路径。建议作为下一轮外部候选生成器优先对照，同名岗位跨企业、相反结论并存、缺失机关层级均需人工盲评。[归并实现](https://github.com/OpenSPG/KAG/blob/e162ce1884ae9f5d7357091f18be9d2d722c5834/kag/builder/component/aligner/spg_aligner.py) · [评测代码](https://github.com/OpenSPG/KAG/blob/e162ce1884ae9f5d7357091f18be9d2d722c5834/kag/common/benchmarks/evaluate.py)

### Microsoft GraphRAG

`ad2c4f33cbb2c4b981bab7c0be23613c339b7d13`，graphrag 包 3.3.0、MIT。默认 extract_graph 对 text unit 调模型抽取、按标题/类型归并实体，按 source/target 汇总关系描述、text_unit_ids、weight，再过滤孤边；另有 NLP 流程。community reports 供全局问题分层总结，更新路径单列实体和关系。真实模型同时提供 attributes 字典，因此自定义 adapter 能保留额外结构，但默认归并函数只选择命名列。上游 test_groups_by_source_target、过滤悬空关系以及 update 单测明确了预期行为。需要 Python、表格/图和模型层；社区报告、图聚类及重算带来增量失效成本。[抽取与归并](https://github.com/microsoft/graphrag/blob/ad2c4f33cbb2c4b981bab7c0be23613c339b7d13/packages/graphrag/graphrag/index/operations/extract_graph/extract_graph.py) · [默认归并测试](https://github.com/microsoft/graphrag/blob/ad2c4f33cbb2c4b981bab7c0be23613c339b7d13/tests/unit/indexing/operations/test_extract_graph.py) · [增量实现](https://github.com/microsoft/graphrag/blob/ad2c4f33cbb2c4b981bab7c0be23613c339b7d13/packages/graphrag/graphrag/index/update/relationships.py) · [全局检索实验](https://arxiv.org/abs/2404.16130)

SP02 将 11 条 EXP1 候选的 15 个绑定映射为 candidate→evidence 边，保持端点、原文描述和来源不变。将其中一个额外字段 relationship 从 supports 翻为 contradicts，默认归并的表完全相同。把关系显写进 description 后可观察到文本变化。此映射只检验发布前能否自动保护扩展列，未测原生实体抽取精度。对照本仓真实 `dependencyHash` 的单项回归通过，但它使用本仓 fixture，不能声称对 EXP1 已成功编译。可在文档群数量足以支持全局主题时试用其非权威摘要，发布侧必须逆查证据；GraphRAG 只有在同预算、对新增材料重建成本和顾问答案充分性都可接受时才值得集成。[结果](../spikes/knowledge/results.txt) · [本仓哈希实现](../../../../src/core/hashes.mjs)

### Graphiti

`700953e0850d582763017d51e2ed674ff10fbc8a`，graphiti-core 0.32.1，Apache-2.0。增量 episode 可链接实体边，边有 episodes、valid_at、invalid_at、expired_at；分别表示支持该边的输入、世界中的适用时间和系统中失效时间等。resolve_extracted_edges 对候选做去重及时间失效，返回保留和失效的边。测试覆盖按 pair 限制重复边搜索以及反方向同事实的 fast path。需要图 driver 和模型服务；图当前状态与过去某一时点的查询语义需分别对标本仓 release-view 和 scope.valid_time。[边模型](https://github.com/getzep/graphiti/blob/700953e0850d582763017d51e2ed674ff10fbc8a/graphiti_core/edges.py) · [冲突处理](https://github.com/getzep/graphiti/blob/700953e0850d582763017d51e2ed674ff10fbc8a/graphiti_core/utils/maintenance/edge_operations.py) · [测试](https://github.com/getzep/graphiti/blob/700953e0850d582763017d51e2ed674ff10fbc8a/tests/utils/maintenance/test_edge_operations.py)

推断：若两家企业同期采用不同排产方式，不能因为后录入一条就终止先前事实。保留双时间表达与候选冲突对照，Graphiti 在线记忆库暂不作发布权威。试验应有同一企业不同时点、新发现的旧材料、同时成立的不同适用范围、两个来源互相矛盾四种序列，检验乱序到达后对旧答案的影响和每次额外模型调用数。

### LightRAG

`f4fbfd698223e9a7c176d458ddcf1542ac08c84a`，1.5.9，MIT。插入文档后抽取实体/关系，归并图同时维护 chunk 索引，可结合向量召回。operate.py 分别合并节点/边，调用 apply_source_ids_limit；utils.merge_source_ids 将合并字段拆回有序、去重的 chunk ID。回归测试专门防止拼接键无法在 text_chunks 查回，源码将其描述为防未来回归。图边保留部分来源与全量 chunk 跟踪须分开看，边上限不能充当审核闭包。维护成本包括 KV、图、向量及文档状态之间的一致性与模型升级重索引。[归并代码](https://github.com/HKUDS/LightRAG/blob/f4fbfd698223e9a7c176d458ddcf1542ac08c84a/lightrag/operate.py) · [来源 ID 边界测试](https://github.com/HKUDS/LightRAG/blob/f4fbfd698223e9a7c176d458ddcf1542ac08c84a/tests/utils/test_merge_source_ids.py) · [原论文](https://arxiv.org/abs/2410.05779)

作为检索竞争基线，保留稳定 chunk→snapshot 映射，生成的图描述只作召回。下一步分别撤回一个支持源、一个反证源，检查孤儿来源引用和删除后命中；分别报告命中与可引用，避免把正确检索到摘要当作答案充分。未运行其上游服务或测得相对速度。

## 可复现命令与后续裁决

从仓库根执行。临时依赖只需 Python 3.13、rdflib==7.1.4、pandas==2.2.3，Node 需支持 node:test。源码只截取经 SHA-256 校验的原函数 AST，隔离依赖；未启动图服务，未调用模型，未向外发送 EXP1 资料。

```sh
d=docs/research/best-practices/spikes/knowledge
uv venv --python 3.13 /tmp/ike-knowledge-env
uv pip install --python /tmp/ike-knowledge-env/bin/python rdflib==7.1.4 pandas==2.2.3
curl -fLsS https://raw.githubusercontent.com/microsoft/graphrag/ad2c4f33cbb2c4b981bab7c0be23613c339b7d13/packages/graphrag/graphrag/index/operations/extract_graph/extract_graph.py -o /tmp/ike-extract-graph.py
curl -fLsS https://raw.githubusercontent.com/OpenSPG/KAG/e162ce1884ae9f5d7357091f18be9d2d722c5834/kag/builder/component/aligner/spg_aligner.py -o /tmp/ike-spg-aligner.py
PYTHON=/tmp/ike-knowledge-env/bin/python sh "$d/run.sh" /tmp/ike-extract-graph.py /tmp/ike-spg-aligner.py
```

本仓编译角色有工具约束，EXP1 留存候选与审查记录；未发现可用同一批输入独立调用、记录用量的全文→正式 ClaimIR 编译基线。SP02 无法给出“采用 KAG 可节约多少 Compiler 开发”的数值。为得到可以改变裁决的证据，先定义 candidate 输出接口，固定原始文本、模型版本/采样、预算、授权、专家金标准；独立运行当前提示词与候选 builder，评价原文可定位率、跨企业误合并、反证保留率、适用范围扩张、每条获准主张耗时与返工。少量固定样本只适合拦截正确性失败。出版事务和模型生成器可独立替换，先用该接口试验比迁移存储更可逆。[本仓执行边界](../../../../src/providers/agent-executor.mjs) · [EXP1 原始总结](../../../../experiments/exp1/run-001/SUMMARY.md)
