# ADR-0005：预算改为「分配向量 + 三层闸门」，停止判据可判定化

- 状态：proposed（依赖 Q5/Q7 确认）
- 相关：DR-C01/C02、DR-B08、DR-M11/M13

## 背景
04 的 Task 全局预算（40/40/40/200k/2）与 Unit 默认预算（4 轮/12 搜索/12 获取/8 资料/2 返修）在 4 Unit 满额时必然冲突（48>40；verifier 轮次 4–12>2）。停止语义「连续 2 轮无实质新增证据」无可判定定义；`stop_reason` 实为 8 项却按 7 项分类。

## 决定
1. S03 必须产出 `budget_allocation` 向量，逐计数项满足 `Σ_unit ≤ 全局` 且每 Unit ≥ 最小可行值；Unit 默认值降为上限。
2. 三层并发闸门：workspace 4 / run 2 / unit 1。
3. 停止由核心裁决：`stalled` = 连续 2 轮 slot 状态不变且新增 binding 全为同源或 contextualizes；`strategiesAttempted` = 每个 source_strategy 至少一条 search_log。
4. `stop_reason` 三分类（知识结局/预算与依赖/运行终止）与 Run 终态、`outcome` 显式映射（`state-machines.md` §4）。

## 后果
- 预算冲突从「必然发生」变为「S03 拒绝」。
- 需要 Core 维护 round log 与 source_strategy 记录。
- 若 Q5 选择维持原数值，则必须同时接受「4 Unit 时只能降配」的规则，否则冲突无法消除。
