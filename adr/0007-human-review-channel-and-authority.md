# ADR-0007：人工审核只经真人通道；Agent 无 commit 能力

- 状态：proposed（依赖 Q11 确认）
- 相关：DR-M15、DR-C12、WF10、DSH02

## 背景
`knowledge_review` 被定义为「人工授权入口」，但单进程插件没有天然的「人类」判别；规格只说「从宿主或核心授权上下文取得」，最省事的实现就是读取模型传入的 role 参数 —— 这会让任何 Agent 自批自己的 patch。

## 决定
1. 人工决定只能来自：`ctx.userQuestions.ask()`（推荐，结果入会话日志）或 `ctx.approval.request()`（fail-closed、审计成对）；离线降级为本地 CLI 子命令并写 `human_reviews.channel=cli_command`。
2. 核心按 `capability token {role, run_id, patch_hash, expires_at}` 复核；工具 schema 中不得存在任何授权字段。
3. `effective_review = policy_required OR verifier_flagged OR reuse_invalid`，**只升级不降级**。
4. 内部 publisher 不对外暴露 commit/publish 工具；提交只能由状态机在 G6 通过后调用。

## 后果
- WF10/AT-18 可断言：伪造 `role=human` 不产生 `human_reviews` 行。
- headless/CI 环境必须显式配置离线通道，否则 run 停在 `awaiting_review`。
