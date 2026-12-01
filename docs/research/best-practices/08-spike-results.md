# 本轮实际观测

全部实验都运行过可隔离的子问题。它们支撑下表的局部裁决，尚不足以宣布六个端到端对照完成。[独立 Reviewer 复跑、排名扰动与异议](02-project-dossiers/independent-review.md)

|实验|运行的输入、真实结果|可以裁决 / 尚未验证|
|---|---|---|
|SP01|EXP1 两单元 12 条 evidence → 157 triples；扩展后 12/12 完整往返，删除私有字段后 0/12，3 条引文有编辑省略。 [输出](spikes/knowledge/results.txt)|该映射需保存扩展字段。未验证整个 IR、第三方互操作、原文锚点或跨格式 hash 等价。|
|SP02|11 条候选、15 bindings；GraphRAG 指定聚合函数忽略附加方向列。编码入 description 后文本可区分。KAG 标量映射交换输入顺序会改变冲突赢家；本地变更绑定方向触发 hash 回归。 [输出](spikes/knowledge/results.txt)|该适配不能保全审核语义。上游可改 schema；未实测完整抽取质量、更新费或总成本。|
|SP03|STORM 回放的四轮上限，与本地饱和门槛在连续无新增时分别为 4、2 轮；注入结束语时 STORM 完成 1 轮，本地门槛仍未满足。 [三种场景及输入](spikes/methods/output.json)|停止条件不同。真实多视角发现率、三角色净收益、在线搜索成本仍未测。|
|SP04|通富披露物理页 5 的两行，默认文本 0/2，layout、raw 均 2/2。KOS 的 Inspector 得到两个目标行，同时生成空表头和污染总计。合成中文组织图 3 节点 2 边，纯文本为 0 字，探针标人工复核。 [Poppler](spikes/retrieval/SP04.txt) · [Inspector](spikes/retrieval/SP04-kos.txt) · [合成图](spikes/retrieval/SP04-scan.txt)|行内命中不能验收整张表。没有真实扫描件标注、图边恢复精度、复杂解析器横向时延或 KOS 整库实跑。|
|SP05|LangGraph 与 SQLite checkpointer 三个进程间恢复。暂停、批准、重开：写入尝试 1→2→2 次，唯一业务效果 1→1→1。Core 的本地恢复/发布/审核绑定 22/22。 [实际状态](spikes/runtime/checkpoint.jsonl) · [测试输出](spikes/runtime/core-test.txt)|checkpoint 能恢复，外部幂等仍由业务实现。未测试远端确认丢失、真实审核身份或 Temporal/DSH 等条件接管。|
|SP06|3 道开发题：采购职责两种词法方案首位相同，同义排产题均漏正确证据，跨业迁移题仍命中。FTS5 加企业过滤令跨业题变为空，也未找回排产题。Reviewer 反转输入使并列项变位。 [词法](spikes/retrieval/SP06.txt) · [BM25](spikes/retrieval/SP06-bm25.txt)|可否决“命中即足答”；未对完整向量 RAG、重排或已发布库独立盲评，不能宣布混合方案优胜。|

额外发现：零采纳/零尝试下 H04 仍可返回 supported；另一反例只有 1 条被采纳且它是错的，函数以 100 次尝试为分母，报告 1%。固定版本 DeepEval 的计分方法在零 verdict 时给 1。均属计分反例，不能估计系统的实际错误率。[本地指标](spikes/runtime/audit.json) · [评审库源码指纹与输出](spikes/runtime/judges.jsonl)

## 复现索引

从仓库根执行 sha256sum -c docs/research/best-practices/corpus/SHA256SUMS。SP01/02 的固定 commit、源文件与 run.sh 参数见[知识档案](02-project-dossiers/knowledge.md)；SP03 的 clone 及 replay 命令见[研究档案](02-project-dossiers/methods.md)。SP04/06 的路径、系统 Poppler 和 Knowledge OS 本地依赖见[解析档案](02-project-dossiers/parsing-retrieval.md)。SP05 环境和命令见[运行时档案](02-project-dossiers/runtime.md)。

附加审计可运行 node docs/research/best-practices/spikes/runtime/audit.mjs。用于评分库的临时 Python 环境中安装 ragas==0.2.15 和 deepeval==2.9.7（仅查包，可使用 --no-deps），再运行 python docs/research/best-practices/spikes/runtime/judges.py。控制流探针、源码级抽查和真实在线模型运行的证据等级不同。所有新增调研工件均不依赖商业模型凭证。用户确认暂无可用于本轮的脱敏咨询资料。
