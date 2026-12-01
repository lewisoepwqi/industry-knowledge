# ADR-0006：委派模式下的用量计量口径

- 状态：proposed（依赖 Q6 确认）
- 相关：DR-B08、DR-C06；`compatibility.md` K5

## 背景
04:34 要求「预算计量不可由模型估算代替运行计数」。但推荐架构（Core + DSH 子 Agent）下，Core 只能拿到子 Agent 的最终结构化结果，看不到其内部逐次模型调用；`token-meter` 是上下文压力快照而非计费。

## 决定（建议默认 = Q6(a)）
1. `model_calls` 按**委派次数**计（一次 `execute` = 1），并作为硬上限。
2. tokens：provider 回传 usage 时按实际结算；否则记 `unknown`，并以 `max_chars = tokens × 4` 的字符上限作为硬闸。
3. `metrics.budget_mode` 必须声明 `counted` / `counted_with_unknown_usage` / `delegated_estimate`；`delegated_estimate` 参与的成本对比在 L4 标为「不可比」。
4. 禁止用模型自报 token 数替代运行计数。

## 备选与否决
- (b) 放弃独立 loop、改为单次结构化调用：会削弱 Compiler 的多轮融合能力，且与 ED03 冲突。
- (c) 拦截宿主 LLM 调用点：0.2.2-rc.5 无可用的稳定 seam，若未来提供可 supersede 本 ADR。

## 后果
- `max_input_output_tokens` 从「精确预算」降级为「近似上限 + 事后披露」，评测报告必须标注。
- 成本类指标的可比性由 `budget_mode` 显式暴露，避免伪造「C 更便宜」的结论。
