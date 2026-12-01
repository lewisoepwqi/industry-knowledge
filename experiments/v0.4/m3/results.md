# M3 连续知识积累与复用验收

在同一隔离 SQLite 库上依次完成 T1、T2 和 T3，起始发布为 `r2`。共冻结 5 个必答槽。T2、T3 各有一次补证，在两组使用同一原件、模型和预算的前提下增加证据上下文，保留首轮结果。工作区权限为公开披露试点、本地保存原件。未改动 M2 发布库。

## 三个任务

| 任务 | 实际结果 | 证据与局限 |
|---|---|---|
| T1 历史事实 | 检索命中钜芯、气派的旧知识。因已有 Scope 维度未知，预编译组和混合组均无权威复用。混合组转原文并回答两槽。按需组给出了主要事实，但在气派一槽额外声称「顶层并列」，属于审阅发现的超证据表述。 | [T1 原始输出](T1-result.json) |
| T2 新披露 | 首次节选缺少章节与发行人上下文，混合 Verifier 拒绝。补证后混合草案成立，按需组在该重跑中超时。初次发布核验仍退回，随后经 R09 编译修复绑定同一原件的封面和章节，独立 Verifier 放行。新增气派 2026 年计划部存在性事实，生成 `r3`。 | [初次对照](T2-result.json) · [补证对照](T2-context-result.json) · [退回意见](T2-blocked-verification.json) · [核验通过](T2-repaired-verification.json) · [增量回执](T2-release.json) |
| T3 适用性与审批权 | 两组均确认 2026 年气派量产流程涉及计划部，也均拒绝认定插单或改排产最终审批人。首次节选遗漏订单承接句，两组将其报为缺证。补入该句及通富封面后，两组均区分合作意向审核、订单承接和生产周期管理。 | [首轮](T3-result.json) · [补证后](T3-context-result.json) |

同一发行人的两期气派披露是不同的原件、同一来源家族，均支持各自时点的计划部存在性。历史 `r2` 保留 2 条主张，`r3` 有 3 条；旧版本查询看不到增量，按日期查询互斥，2025 年第 36 页和 2026 年第 42 页均可复开。气派早期合作意向审批与量产订单承接涉及不同动作，通富生产周期管理也未确立上述审批权。试点验证了时点隔离、表面冲突消解和缺证拒答。样本中未观察到新旧披露对同一事实的实质矛盾。[来源核对](primary-source-notes.md) · [历史与日期审计](history.json) · [DSH Web 原始追溯](r3-trace.json)

## 策略、质量与成本

按最终同问题的配对运行审阅原始输出。拒答按回答文本核对；当前草案结构会把带引用的「不能确定」记录为 finding，单独看 `gaps` 数组会高估正面回答。

| 策略 | 充分复用 | 质量观察 | 累计在线耗时 | Token |
|---|---:|---|---:|---:|
| A 按需原文研究 | 不适用 | T1 有一次附带的过度断言，T2 补证运行超时，T3 补证后区分分工并拒绝指认审批人 | 147.8 秒 | ≥44,290，超时部分未知 |
| B 仅预编译知识 | 0/5 | 有相关发布主张，严格适用与充分性没有通过。四个可回答的事实槽未答出，审批权限槽安全拒答 | 20 毫秒 | 0 |
| C 混合 | 0/5 | 每个任务都转入原文补缺。T1 回答两槽，T2 补证后得到可固化事实，T3 补证后正确拒绝审批权归属 | 100.2 秒 | 41,926 |

在线总量包含失败和补证重跑，分母仍为 5。本地准备与解析合计约 8.36 秒，三组共用原件。T2 正式审查两次共用 6,650 Token，模型调用分别耗时 2.74 秒和 11.17 秒。成功修复的编译和发布分别耗时 390 毫秒和 432 毫秒。首次退回编译的耗时、M2 既有知识的历史建设成本、人工工时、货币成本均缺测。R09 维修与首次退回均纳入已测模型用量。[分项账本](cost.json)

两种包含预编译的策略权威采纳均为零，误采纳率未定义。B 的低开销伴随更低的可回答覆盖，C 未减少本批按需模型调用。因此这批样本无法观察到知识固化的盈亏平衡点，也无法证明简单检索在相同质量下持续占优。当前已发布事实的价值已验证为版本化保存和证据追溯。有效复用、跨企业迁移与咨询价值仍需后续证据。

## 复现

基线由 M2 `reference.sqlite` 以 `VACUUM INTO` 复制，内容寻址 blob 随库复制。每次运行固定 DSH 0.2.2-rc.5、Node 24.19.0、百炼模型配置和代码，禁用 HMR。比较组使用 [初始固定包](pinned-package.sha256)；发布修复单独固定 [修复包](pinned-repair.sha256)。两份 Qipai 和 Tongfu 原件地址及锚点见 [原件说明](primary-source-notes.md)。

```bash
node experiments/v0.4/m3/stage-task.mjs "$M3" "$M3/input" T1 "$M3/T1"
bash experiments/v0.4/m3/run-case.sh "$M3/T1/task.json" "$M3/model.patch.yml" "$M3/pinned-package"
node experiments/v0.4/m3/stage-task.mjs "$M3" "$M3/input" T2 "$M3/T2"
bash experiments/v0.4/m3/run-case.sh "$M3/T2/task.json" "$M3/model.patch.yml" "$M3/pinned-package"
node experiments/v0.4/m3/stage-task.mjs "$M3" "$M3/input" T2 "$M3/T2-context" context
bash experiments/v0.4/m3/run-case.sh "$M3/T2-context/task.json" "$M3/model.patch.yml" "$M3/pinned-package"
bash experiments/v0.4/m3/promote.sh "$M3/T2-context/promotion.json" "$M3/model.patch.yml" "$M3/pinned-package" "$M3/T2-context"
bash experiments/v0.4/m3/promote.sh "$M3/T2-repair/promotion.json" "$M3/model.patch.yml" "$M3/pinned-repair" "$M3/T2-repair" "$BLOCKED_INPUT_DIGEST"
node experiments/v0.4/m3/audit.mjs "$M3" "$M3/T2-repair/release.json"
node experiments/v0.4/m3/stage-task.mjs "$M3" "$M3/input" T3 "$M3/T3"
bash experiments/v0.4/m3/run-case.sh "$M3/T3/task.json" "$M3/model.patch.yml" "$M3/pinned-package"
node experiments/v0.4/m3/stage-task.mjs "$M3" "$M3/input" T3 "$M3/T3-context" context
bash experiments/v0.4/m3/run-case.sh "$M3/T3-context/task.json" "$M3/model.patch.yml" "$M3/pinned-package"
node experiments/v0.4/m3/cost.mjs "$M3"
npm run check
```

脚本输出的隔离路径写入各任务的 `dsh-path`，供成本脚本定位原始记录。补证对照脚本因按需组超时返回非零，结果仍完整保存在该隔离运行目录。首次晋升收到阻断决定，修复使用绑定的阻断摘要，并由 R09 授权一次重编译。修复的定义、已发布候选和模型结果均已保存。[修复定义](T2-repair-promotion.json) · [原始候选](T2-published-candidate.json) · [检验输出](check.txt)
