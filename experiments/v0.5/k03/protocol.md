# K03 同一 Workspace 持续积累

启动条件为 K02 留出评测通过，且同一版本完成 K01 行业包发布。固定代码、谓词版本、模型、预算及初始 Release，保留对应 SQLite 与原件。连续组从 K01 的 Release 开始，空库对照对每个请求用独立 genesis，也按相同许可和预算执行。

| 顺序 | 研究主题 | 核对的状态差异 |
|---|---|---|
| 1 | 封测产品导入的客户验证、试产与量产流程 | 正确识别已发布事实和原件，在同范围内补证，保留无法证明的实际活动先后。 |
| 2 | 另一家封测企业的产品工程和量产测试岗位职责 | 复用确为同一概念的实体，区分不同企业的岗位实例，跟踪一项从行业包发起的缺口。 |
| 3 | 同一发行人一份更新期披露的流程或岗位变化 | 验证相容时段的并存、实质冲突的退回、旧版本复开和参考模型视图变化。 |

每轮冻结任务、原件哈希、运行基线及可复用标注。连续组和空库组分别保存实际调用与失败次数、候选及独立裁决、Release 回执，并对同键重放核查新增主张、证据、绑定和发布差量为零。涉及同源转载的证据按同一来源家族计数。真实材料找不到同范围实质矛盾时，用显式标记的回放负例检验拒绝覆盖；单列回放结果，不计入真实冲突能力。

最终按批准计划报告正确复用／可复用标注、误复用／全部复用、净增、修订、支持证据补充、争议、缺口闭合、版本回放、运行恢复、人工分钟和单位产出成本。金额缺测时保留账本状态及已知 token 数。

## 跨版本核对工具

`node experiments/v0.5/k03/stage-round.mjs <SQLite> <冻结任务.json>` 同时登记新任务、研究规范和运行记录。任务包含 `mode`、`workspaceId`、`taskId`、`runId`、`basisReleaseId`、`request`、`questions`、`budget`，以及已冻结的模型配置、范围和政策。`versions` 记录本体、谓词和发布政策版本，空库组必填并用于创建 genesis。连续组的后续任务还需要 `previousRunId`，当前发布必须与上一轮完成后取得的版本一致。空库组使用独立 SQLite 和 `release:genesis`。重复提交相同输入返回登记回执，修改输入或基线会被拒绝。V0.4 历史库副本已验证从 r3 接续登记及重放，发布没有增加。空库起点与 r3 的三项版本一致。[历史登记回执](v04-next-round-staging.json)

`node experiments/v0.5/k03/audit-release.mjs <SQLite> <Workspace> <基线Release> <目标Release>` 从不可变发布链比较主张、实体、证据、原件快照、绑定、适用范围和推理变化。新增证据绑定按既有主张和原件来源家族归类。已存在的支持引文因重新评级产生新版本时，不计为补充新证据。共享来源家族不重复计为独立支持来源。工具可用相同起止版本核对零增量，并拒绝从较新版本逆向计算增量。

开发回归使用已存在的 V0.4 M3 发布链，验证从 r2 到 r3 新增一条主张和一个绑定，r3 到自身的变化为零。真实 K03 仍使用 K01 正式发布的行业包作为根基。[V0.4 历史回归回执](v04-audit-baseline.json)

`node experiments/v0.5/k03/audit-run.mjs <SQLite> <Workspace> <基线Release> <按序运行ID ...>` 进一步核对连续运行是否完成、是否实际从上一轮发布继续、发布差量是否由该轮运行写入，以及覆盖报告的版本关系。报告每轮证据积累差量、待补问题、搜索和模型账本、已知 token 与缺测次数。它拒绝未完成运行或错序基线。用 V0.4 genesis→r2→r3 的两个实际运行回归，均能重建先后依赖和缺口回执。[历史回归](v04-continuity-audit.json)

配对回执工具使用 `node experiments/v0.5/k03/audit-pairs.mjs <研究运行清单.json>`。清单包含 `continuous: {database, workspaceId, baseline}` 以及按序 `rounds: [{id, continuousRunId, isolated: {database, workspaceId, runId}}]`。连续组使用前一轮输出。每个空库组从独立、没有既有发布证据或旧运行的 genesis 起步。核对数据库记录中的研究需求、范围、问题、许可、审核策略、预算与模型配置。用量未知时以空值标记 token 差额。配对工具开发测试覆盖条件一致、共享工作区被拒、预算不同被拒和谓词版本不同被拒，正式三轮等待 K01 发布基线。

`node experiments/v0.5/k03/audit-replay.mjs <SQLite> <Workspace> <幂等键> [首次捕获.json]` 捕获同一工作区主张、修订、对象、证据、绑定和发布成员的行数及内容哈希。第二次捕获可与首次比较相同幂等回执、当前发布指针和零资源变化。对已存在的 V0.4 r3 发布在隔离库真实重调 Publisher，返回原回执且这些资产逐表无变化。无变更复用路径也用现有检索入口加了回归。[历史发布重放](v04-idempotency-audit.json)

`node experiments/v0.5/k03/audit-reuse.mjs <SQLite> <Workspace> <冻结复用标注.json>` 核对已经完成的运行。标注含 `{runId, basisReleaseId, expectedReuse:[{slotId,claimId,revision}]}`。以冻结基线中的确切已发布版本与覆盖回执计算正确复用、错配和漏用，另外报告新发布引用和无法从版本链核对的引用。无最终覆盖回执或运行未完成时保持缺测。测试已覆盖一次真实 SQLite 发布后的覆盖回执、相同问题错配、未复用和非基线引用。

跨版本核对另列新增或修订三元组明确引用的既有实体 ID 及前后修订。在 V0.4 r2→r3 的历史发布中，新一期组织主张复用了同一企业与计划部门两个实体。模板自由文本中的名称不据此自动判为复用。语义正确性仍须和独立金标核对。[版本审计证据](v04-audit-baseline.json)

`node experiments/v0.5/k03/audit-entity-reuse.mjs <SQLite> <Workspace> <冻结标注.json>` 评估新增或修订三元组的实体复用。标注为 `{fromReleaseId,toReleaseId,expectedReuse:[{claimId,claimRevision,role,entityId,basisRevision}]}`，每个主张的同一主体或客体只标一个身份。审核同时核对冻结基线版本和实际引用，输出正确、错配和漏用。V0.4 历史数据 2/2 身份复用可由工具识别，替换另一家企业同名职能部门的反例会被记为错配。[历史实体计分](v04-entity-reuse-audit.json)

受控同范围冲突回归使用与已发布主张相同的内容和范围、相反极性。录入待解决的 G3 检查后，实际 Publisher 拒绝提交，发布指针和旧发布视图均不变。该结果验证提交保护，属于回放负例，真实材料的矛盾识别仍单独验收。
