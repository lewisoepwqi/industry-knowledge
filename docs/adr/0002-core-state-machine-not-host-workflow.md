# ADR-0002：状态机、预算与发布由 Core 自持，宿主 workflow 不承载权威

- 状态：accepted
- 相关：`compatibility.md` C6/K7；DR-B01、DR-M02；原 05 §9「可选 workflow」

## 背景
05 §9 提出「若宿主原生工作流支持所需语义，可用于执行 DAG」。P0 核实：`ctx.workflowEngine` 的语义是**模型撰写脚本编排子 Agent**；`stopReason` 是封闭三值（completed/cancelled/error）；运行状态不持久化；取消时立即中止托管进程且无总时长 deadline。

## 决定
1. Run/Unit 状态机、预算账本、门禁、发布事务**全部在 Core 的 SQLite 中**，由代码驱动。
2. 宿主 workflow **不得**承载状态、预算或发布；最多用于单个 Unit 内的探索性 fan-out，且其结果必须重新写入 Core 的 artifact。
3. run deadline 由 Core 自持定时器与调用级 `AbortSignal` 实现。

## 后果
- 状态可恢复、可断言（WF03/WF04/AT-20）。
- 放弃宿主 workflow 的便利性；需要自建 DAG 调度器（P2）。
- 若未来宿主提供持久化 + 门禁语义的工作流，可重新评估（记为本 ADR 的 supersede 条件）。
