# R06 执行、恢复与审核

|候选和版本|实现、测试和已知边界|接入判据|
|---|---|---|
|本机 @deepseek-ai/dsh 0.2.2-rc.5，MIT，npm 包未提供 gitHead|已核 CLI 版本。安装目录 node_modules/@deepseek-ai/dsh-workflow-ptc/src/runtime.ts（SHA256 5c809ca0765c74f7a05fa8e33579fd1b27a22ec44da1712af66ac8f694e686af）管理子工作取消和 dispose；docs/subsystems/workflow.md 的 run result 有三种 stopReason，未发现域审核、跨进程 checkpoint 或总 deadline 契约。Cordis preset 注册与执行隔离有不同生命周期。历史探针及修复见仓库 compatibility.md §12–13，当前未重新呼叫真实模型。|直接复用工具注册、交互、spawn；在 agent-executor 外部保存调用身份、期限和结果。工具可见性和 guard 实际拦截分开测。|
|LangGraph Python 1.0.3，sqlite checkpointer 3.0.0，MIT；发行包为定位锚，对应标签见下文|StateGraph 将节点写入 checkpoint，thread_id 定位恢复；langgraph/types.py 的 interrupt 与 Command 用于暂停/恢复。SqliteSaver 需额外 SQLite 库和序列化协议；环境见 runtime-lock。用真实已安装包、三个独立进程和固定请求回放，节点中断前写操作被执行两次。|适配复杂、长时研究分支时有价值。须为不可重放操作设业务键；另需维护 Python 桥、序列化兼容、审核主体绑定与发布库的一致性。当前单机切片未证实值得引入。|
|Temporal TypeScript SDK @temporalio/workflow 1.13.2，MIT，524b1bcf72b36fbf3148fe5adb0ddbe036293f6d|实际解包 npm；src/workflow.ts 的 scheduleActivityNextHandler 发命令并注册 completion，condition 和 handler 供信号等待；实际 I/O 在 Worker Activity。历史重放与 SDK/worker 版本匹配；超时重试要求外部写入幂等。未启动服务或实测接管延迟。|跨 worker 接管、持久定时器、长时并发成为真实要求时对照；增加服务或托管、命名空间、运维升级以及业务库对账，当前不设第二权威。|
|本地 SQLite v7 + Node 24|state-machine、budget、publish、recovery 与人审绑定分工。22 项已有测试复跑。恢复扫描能报告中间态、回收过期预留，不具备通用任务调度或外部副作用收据。|保留确定性约束，优先补单一正常入口与恢复粒度；缺远端事务凭据时返回 unknown，延后人工对账。|

[source / Temporal](https://github.com/temporalio/sdk-typescript/blob/524b1bcf72b36fbf3148fe5adb0ddbe036293f6d/packages/workflow/src/workflow.ts) · [Activities](https://docs.temporal.io/activities) · [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence) · [独立进程回放](../spikes/runtime/checkpoint.jsonl) · [本地 DSH 历史兼容性](../../../architecture/compatibility.md)

SP05 重现：在临时 Python 3.13 环境安装 spikes/runtime/runtime-lock.txt，运行 python spikes/runtime/checkpoint.py。假审批布尔值仅验证中断控制流，不验证真人身份。Core 对照使用 node --test spec/v1/tests/p2a-08-recovery.test.mjs spec/v1/tests/p2a1/cc-05-review-binding.test.mjs spec/v1/tests/p2a-06-publish.test.mjs。两者未跑相同进程崩溃矩阵，不做耐久性或吞吐排名。

用 git ls-remote --tags 另核对同名版本引用：deepseek-ai/deepseek-harness 的 dsh-v0.2.2-rc.5 为 9c2670d3bce5275e0d1610272958121af87787bb，langchain-ai/langgraph 的 1.0.3 为 0d4ac836e3a943a6a807910001f84a1d11b52776、checkpointsqlite==3.0.0 为 fca3e4513cf585a728a611485ba9db11b318a13c。标签与已安装包的逐文件一致性未全部验证。
