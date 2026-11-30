# 本地开发 Agent — 完整规格库交接指令

请完整读取本目录 README、01–12、examples 和 archive 中的旧版入口（旧版仅溯源）。以 10-decision-register 已确认的 PD01–PD06 和 D01–D08 为产品基线，04–07 为实施建议基线，发现冲突按 README 优先级处理。目标是在 DeepSeek Harness 上构建独立插件验证行业管理知识生产、验证、复用及持续积累，而非直接开发 KOS 或完整知识平台。

按 SDD + TDD 先完成 P0/P1：

1. 核查真实本地 DSH 版本、源码、插件加载/卸载、工具、独立子 Agent、结构化输出、权限/事件/取消/恢复及可选 workflow。记录实际日志与对应 tag/路径；不盲抄 master、不改宿主。
2. 对全部规格进行独立对抗审查，重点检查领域语义、Claim/Scope/证据绑定、版本依赖、状态机、预算、部分发布、事务、并发重基线、权限逃逸、恶意外部内容、数据权属、检索复用和评测遗漏。逐项记录严重性、证据、影响、修订建议及是否需用户决策。
3. 补齐可执行 JSON Schema、类型、最小 ontology/谓词 registry、SQLite migration、接口、状态转换表、策略、合成 fixture 和验收矩阵。示例不一定与最终 schema 一致，必须统一。不得将未核验示例当行业事实。
4. 制定逐任务 plan、依赖、输入输出、测试、风险与回滚。先 FakeAgentExecutor 和固定资料端到端，故障注入验证门禁/事务/幂等，再接真实 DSH Adapter、搜索 provider。任何角色权限必须由代码/运行环境落实。
5. 不预先开发复杂 UI、图数据库、大规模行业采集、通用平台、KOS 集成。不得未经批准修改已确认产品决策或伪造人工审核。真实行业和 gold set 待业务确认。

第一阶段交付 compatibility.md、design-review.md、spec/、adr/、plan.md、acceptance-matrix.md。报告已确认和未确认接口、blocker、测试证据与假设。提交用户确认后再进入 P2–P5。详细原始指令见 archive/HANDOFF.md。
