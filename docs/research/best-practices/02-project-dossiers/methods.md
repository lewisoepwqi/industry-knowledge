# R03 深度研究系统与 R04 方法档案

取样以可重查的版本为准。下文的“源码”指已检查固定提交，“作者实验”指原作者的评测，“本地实验”只涵盖 SP03 离线回放。三者回答的问题不同。

## Stanford STORM 与 Co-STORM

**源码**　`knowledge-storm 1.1.0`，`e80d9bbea7362141a479940dabb751c1f244e4b6`，两种系统同仓、MIT。`requirements.txt` 固定 DSPy 2.4.9、LiteLLM 1.59.3 和 NumPy 1.26.4，同时包含 sentence-transformers、Wikipedia、Qdrant 适配和网页提取器。安装整包会把两套引擎及多种检索后端的 Python 依赖带到 Node 插件之外。固定版本中有运行示例，`git ls-files | rg 'test|eval'` 未匹配到测试或评测路径。论文评测另计。[打包声明](https://github.com/stanford-oval/storm/blob/e80d9bbea7362141a479940dabb751c1f244e4b6/setup.py) · [依赖](https://github.com/stanford-oval/storm/blob/e80d9bbea7362141a479940dabb751c1f244e4b6/requirements.txt) · [许可证](https://github.com/stanford-oval/storm/blob/e80d9bbea7362141a479940dabb751c1f244e4b6/LICENSE)

STORM 的对象是长文写作前的调查。persona 生成器参考相关主题，多个提问者并行与检索型专家对话。`ConvSimulator.forward` 把问题、答案、检索式与结果保存在 `DialogueTurn`，遇空问题、特定致谢前缀或轮次上限退出。作者在 FreshWiki 上评大纲，并让有经验的维基编辑评文章，发现覆盖广度和结构收益，也记录来源偏见传递、错误关联事实。这些指标没有测量组织建议在目标企业的迁移效果。适配价值在 S03 生成竞争问题、S04 暴露遗漏的来源类别，直接部署其写作与引用层仍需另建快照、独立来源组及 Claim 准入。[提问与轮次源码](https://github.com/stanford-oval/storm/blob/e80d9bbea7362141a479940dabb751c1f244e4b6/knowledge_storm/storm_wiki/modules/knowledge_curation.py) · [NAACL 原论文](https://aclanthology.org/2024.naacl-long.347/)

Co-STORM 服务于用户在陌生主题上提出更好的问题。`DiscourseManager` 在专家、主持人和人类发言之间协调，`CoStormRunner.step` 更新回合与知识库。软件把已有对话、未进入讨论的信息及动态组织的知识关联起来。作者构建 WildSeek 研究信息探索，检验参与体验和信息覆盖。用户可在关键轮次改变方向是可借鉴的交互方式；讨论树持久化、多人角色和摘要额外消耗尚无本项目实测。建议仅允许 Lead 将某条意外发现记为带理由的待追问，不改变已冻结的 AnswerSlot 分母。比较用户插入问题后新增的独立来源和被修订的判断。[调度源码](https://github.com/stanford-oval/storm/blob/e80d9bbea7362141a479940dabb751c1f244e4b6/knowledge_storm/collaborative_storm/engine.py) · [Co-STORM 原论文](https://arxiv.org/abs/2408.15232)

## GPT Researcher

**源码**　取样提交 `38bfe6814ef48dd9b8787b5f851a3c18236848ef`，`pyproject.toml` 版本 `0.17.0` 且声明 MIT，根 `LICENSE` 内容为 Apache-2.0。两处记录不一致，复制代码或分发前需要针对具体包、路径和提交查明授权。这是实物检查，不能凭包的元数据裁决许可。[包元数据](https://github.com/assafelovic/gpt-researcher/blob/38bfe6814ef48dd9b8787b5f851a3c18236848ef/pyproject.toml) · [根许可证](https://github.com/assafelovic/gpt-researcher/blob/38bfe6814ef48dd9b8787b5f851a3c18236848ef/LICENSE)

其深度研究模式将研究问题分成 SERP 查询，各子任务生成 learnings/context，按剩余深度和收缩后的宽度递归，限制并发。筛选、上下文管理、写作分模块；LangChain 各子包、模型适配器及抓取通道带来升级、凭证与网络边界的成本。`test_deep_research_empty_results` 模拟查询全部失败，验证没有空目标递归；另有零查询、上下文和引用顺序测试，`evals` 区分报告质量与幻觉。该套件没有建立我们的逐字段证据定位、上海披露文件的原始发布链或角色隔离。可适配“失败即停止该分支，再换文档通道”，替代搜索树整体的收益未知。SP03 应分别记录失败分支、查询去重和新独立证据，用 EXP1 的 `parse_failed` 检验上限所用预算。[实现](https://github.com/assafelovic/gpt-researcher/blob/38bfe6814ef48dd9b8787b5f851a3c18236848ef/gpt_researcher/skills/deep_research.py) · [失败回归测试](https://github.com/assafelovic/gpt-researcher/blob/38bfe6814ef48dd9b8787b5f851a3c18236848ef/tests/skills/test_deep_research_empty_results.py) · [评测入口](https://github.com/assafelovic/gpt-researcher/tree/38bfe6814ef48dd9b8787b5f851a3c18236848ef/evals)

## LangChain Open Deep Research

**源码**　`0.0.16`，`1b7d2e80db9faa586165c60e09096dbbfd483a64`，MIT，LangGraph ≥0.5.4。仓库页面标示已归档。`clarify_with_user` 先澄清，`write_research_brief` 固化意图，supervisor 产生 `ConductResearch` 调用，researcher 子图用工具搜索并压缩研究笔记，末端汇总报告。研究者/主管均有退出条件；主管见完成工具、无调用或超限即结束。压缩摘要若丢失少数反例和引文边界，末端生成无法补回，这是针对当前映射的待测风险。`tests/pairwise_evaluation.py` 与归档的 Deep Research Bench 运行适合研究匿名对比设计。复用 brief 和研究证据分层概念；归档状态意味着采用其整个 supervisor 需要团队自行承担升级和行为回归。[托管状态](https://github.com/langchain-ai/open_deep_research/releases) · [包定义](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/pyproject.toml) · [子图源码](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py) · [评测及输出](https://github.com/langchain-ai/open_deep_research/tree/1b7d2e80db9faa586165c60e09096dbbfd483a64/tests)

## SP03 已执行的最小对照

在仓库根使用 Python 3.10+、Node 运行以下命令。脚本固定上游 Python 文件 SHA-256，直接执行 `ConvSimulator.forward` 的 AST，替换提问器、检索器和 DSPy 返回容器。另一臂导入本仓 `src/core/coverage.mjs` 的 `mayStop/stalled`。没有调用模型或付费搜索。此设计仅隔离两个研究循环的退出语义。

```sh
git clone --depth 1 --branch v1.1.0 https://github.com/stanford-oval/storm.git /tmp/ike-methods-storm
python3 docs/research/best-practices/spikes/methods/replay.py /tmp/ike-methods-storm
```

前两个场景使用 EXP1 unit01 日志中四个实际问题，均假定四轮上限、资料权限相同、来源策略已尝试。查询级新增独立证据数量为脚本控制的输入。第三个边界场景在第二轮注入模型结束语，仍留有待探索证据。全无新增时 STORM 执行 4 轮，本地门槛第 2 轮判饱和；每轮新增时 STORM 执行 4 轮，本地门槛未判饱和；结束语场景 STORM 完成 1 轮，本地门槛未停。独立来源数和查询轮次均为控制变量，不能作为 EXP1 历史饱和时刻估计。上游完整框架及模型质量对照未执行。[脚本](../spikes/methods/replay.py) · [实测 JSON](../spikes/methods/output.json)

另据同次只读回放，unit01 详细查询 4 条而 `unit-report` 汇总 13 次，筛选记录只有第 1 轮 10 条和第 3 轮 1 条，1 条查询带反证标签。全 run 的 `s08-metrics` 记 15 次搜索、10 次抓取，`SUMMARY` 表列 14 次与 9 次。数据粒度、版本与分母不能混用。现有工件不能还原每次请求响应及全量模型成本，无法从历史比较“换框架少花多少”。冻结回放源、每次检索的结果列表和来源组、模型版本与实测用量，再进行方法与角色两个独立消融。[研究记录](../../../../experiments/exp1/run-001/s04-unit01/search-log.jsonl) · [逐项指标](../../../../experiments/exp1/run-001/s08-metrics.json) · [历史摘要](../../../../experiments/exp1/run-001/SUMMARY.md)

R04 各方法的来源版本、产物、限制与适配见[方法论](../03-methodology.md)。
