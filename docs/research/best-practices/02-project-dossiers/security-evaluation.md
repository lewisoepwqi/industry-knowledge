# R08 权限边界和 R09 评测

## R08 防御审计

|依据与类型|当前代码的对应点|可验证的目标|
|---|---|---|
|OWASP SSRF Cheat Sheet、MCP 安全最佳实践（O，活文档）|fetch.mjs 的 allowlist 默认空，空时跳过域名过滤。验证初始 URL 后调用注入的 transport；此层没有重定向、解析后地址、响应字节上限的保证。search/fetch 与顾问只读角色不同。|将唯一出站权交给受限 broker，明确允许源、协议、解析/跳转目的与流量限额。无配置时拒绝。用模拟 transport 核对允许/拒绝策略，并单独审阅实际部署的网络策略。|
|OWASP LLM01:2025、capability 原则（O）|输入含 PDF、网页与历史摘要。role-guard 可拒绝越权工具调用；提示文本、工具名和模型的自我声明都不能授予数据库/联网权限。|研究进程只得特定快照与草案工作区句柄。发布进程按 patch revision、可信身份和 review receipt 授权。把外部文本标为数据，模型输出必须走确定性验证。|
|gVisor 安全模型（O，架构参考）|历史探针区分工具可见、调用层拒绝和 OS 隔离。orchestrator.networkIsolated 是调用方传入的披露字段。解析器依赖本地子进程。|用只读输入、受限临时目录、无外网、CPU/内存/时间上限运行复杂解析。先使用部署已有隔离设施；新 sandbox 涉及兼容与启动成本。以部署证据记录实际隔离级别。|
|MCP 授权及 credential audience（O）|importer 校验本地路径和用途，fetch 的 rightsSnapshot 可为空。日志中可包含完整 URL、错误文本。|调用方只取得所需权限；调用模型、导出图谱和取原文分别判权。凭证由 broker 注入，禁止进入提示/trace/快照。保存最少的来源标识并清除 URL 中敏感参数。|
|OpenTelemetry GenAI 语义约定（O，按版本 pin）|agent-executor 的 unknown usage 是业务状态；budget/recovery 在失败后保守结算。|run/unit/callKey 与 trace/span 关联，记录 provider/model、时延、结束原因、已知 token 与未知比例。未知计量字段省略，另存未知原因。提示和原文默认关闭采集。抽样 trace 不承担发布审计。|

这里复查了本仓代码和已有探针报告，没有运行针对网络目标的测试。OWASP/MCP/OTel 是控制或遥测规范，未嵌入其代码；无运行包、commit、依赖树或性能分数。上线验证须覆盖部署后的出站配置、主机文件权限、可信审批人和脱敏日志。采纳控制要求不等于采纳整个实现。

[OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [MCP 安全约定](https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices) · [提示注入](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) · [gVisor 安全模型](https://gvisor.dev/docs/architecture_guide/security/) · [GenAI 语义约定](https://opentelemetry.io/docs/specs/semconv/gen-ai/)

## R09 评测与咨询知识

|对象与身份|数据结构、方法与局限|采用方式与成本|
|---|---|---|
|SciFact，EMNLP 2020，论文版；FEVER，NAACL 2018，论文版|前者由科学 claim、摘要、理由句及支持方向组成；后者从百科衍生陈述，提供证据集合和支持/反驳/资料不足标签。二者可拆开证据检索与核验错误。科学摘要或百科上的分数都不衡量企业之间的机制迁移。|借用样本结构，分别测给定证据判定和全库召回再判定。未下载语料或引入数据依赖。论文及数据分别授权，若复用原语料需按快照核对。|
|Ragas 0.2.15 / DeepEval 2.9.7，两个固定 wheel 的 LICENSE 均为 Apache-2.0；tag 核对见文末|实际核对 Ragas _faithfulness.py 的判定数为零时返回 NaN；DeepEval faithfulness.py::_calculate_score 在零 verdict 时返回 1；本轮从源码独立执行后者。二者将回答拆解并利用模型判断上下文支持，受陈述抽取、judge 提示与版本影响。|适配为诊断项，显式记录抽取数、未决、空回答和拒答理由。固定评审模型、提示与抽样，按人工标注作校准。单一自动分值不得审核咨询机制。|
|APQC Process Classification Framework，官方框架导航；未取得版本化可再分发文件|过程类别与层次可作导航、同义术语对齐；分类的存在无法证明某企业采用某个部门结构。未获得实施许可或本地评测。|只引用来源和映射建议。若做内容导入，须固定行业版、PCF ID、版本和商用授权，评估每版人工维护 crosswalk 的工时。|
|O*NET 数据库 31.0，下载数据产品，无源码 commit；除明示例外，CC BY 4.0|职业、任务、活动、技能和职业代码可连接岗位研究。美国职业调查与中国封测企业实际岗位分工有地理、时间和粒度差异。|适配为取证提示与外部词表，保留署名和修改记录，按例外条目核授权；用 EXP1 unit02 看能否引导更好的问题。不能用词表填补企业实际汇报关系。|
|案例推理与行业参考模型|把来源案例、情境差异、可迁移约束、适配结果和复盘分开。APQC 流程、O*NET 岗位与 GB/T 行业代码是不同轴。单企业样本不能构成行业覆盖。|参考模型采用 D07 版本化视图。让顾问分别评估照搬、适配和拒用三个选项的理由；错误采纳比无命中更危险。|

[原始 SciFact](https://aclanthology.org/2020.emnlp-main.609/) · [FEVER](https://aclanthology.org/N18-1074/) · [RAGAs 论文](https://aclanthology.org/2024.eacl-demo.16/) · [DeepEval 指标](https://deepeval.com/docs/metrics-faithfulness) · [APQC 框架](https://www.apqc.org/process-frameworks) · [O*NET 数据条款](https://www.onetcenter.org/license_db.html) · [固定发行包源码指纹和观测](../spikes/runtime/judges.jsonl)

## 拆开可复现性与业务效度

先按发行人、来源家族与时间切分，隔离训练/示例与最终盲题。固定同一批可访问原件。用来源独立性、物理页/引文命中、反证识别、scope 错配、充分性错误和正确弃答衡量知识质量。对管理问题额外盲评建议是否会改变选择、下一步访谈是否能推翻假设、顾问实际采用的段落及返工分钟。两名领域顾问独立评分，保留分歧及裁决；按问题配对报告差值和分母，样本少时逐案展示。冻结输出后才开金标，所有组包含相同审核工时，fixture 仅做回归。

H04 的“误采纳率”建议按错误采纳 / 全部采纳，另报错误 / 尝试、采纳 / 尝试、覆盖 / 可回答及拒答 / 不可回答；分母为零是未定义。未知成本不能得出降本。若提升仅来自更短回答或更多弃答，不能认定 H05。预注册任务含一次同业复用、一次跨业负迁移及一题信息不足，本轮均未完成顾问盲评。

### 评分器源码补核

SciFact 基线取 commit 68b98a56d93e0f9da0d2aab4e6c3294699a0f72e，代码 Apache-2.0、claim 标注 CC BY 4.0、摘要 ODC-By 1.0。verisci/evaluate/lib/metrics.py 分开评价文档标签与理由，verisci/inference 下有 oracle 与实际 selector，可以定位“已给证据仍判错”的损失。FEVER 基线 72abdead388e100b656600a2ff5223b642aabf4d，代码 Apache-2.0；src/retrieval/sentence.py 与 src/scripts/score.py 分隔检索与评分。两个历史依赖栈均未安装、未把作者数据带进咨询语料。该拆分可用于标出错在没找到、定位不完整还是决策错误。[SciFact 评分与分项许可](https://github.com/allenai/scifact/tree/68b98a56d93e0f9da0d2aab4e6c3294699a0f72e) · [FEVER 源码](https://github.com/sheffieldnlp/fever-baselines/tree/72abdead388e100b656600a2ff5223b642aabf4d)

Ragas 的 Git 标签 v0.2.15 指向 cf49a5c8a2d2bd8bad40a791174058c05b247dee；DeepEval 未查得与 2.9.7 同名的 tag，以本文提供的 wheel 版本及源码 SHA-256 为锚。两者均未运行完整 judge 模型。
