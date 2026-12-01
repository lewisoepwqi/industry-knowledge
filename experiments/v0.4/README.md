# V0.4 M0–M2 实施记录

隔离实验的工作目录由 `bash experiments/v0.4/run-dsh-probes.sh <fresh-staged-reference.json> [model.patch.yml]` 生成。脚本只复制实验所需的插件和迁移、生成两个配置覆盖层，并保留运行目录。

基线 Git 提交 `870062620a596fb6a3b4223049d491b33ec1310b`，实施含工作区未提交改动。运行使用 Node v24.19.0、SQLite 3.53.3、Poppler 24.02.0、DSH 0.2.2-rc.5。DSH 读取独立 `DSH_HOME` 的 `ik-poc`。运行前复制插件代码和迁移，禁用 HMR，见 [指纹](pinned-files.sha256)。

## M0 可信基线

| 命令 | 结果与工件 |
|---|---|
| `npm run check` | [完整输出](m0/check.txt)，规格验证、回归测试、机制探针及 EXP2 离线实物复核。 |
| `node --test --test-name-pattern='M0 false reuse' spec/v1/tests/p3a/exp3-consulting-reuse.test.mjs` | [修复前](m0/metrics-red.tap) · [修复后](m0/metrics-green.tap)。100 次机会、1 次误采纳得到 100%；零采纳无误采纳率。 |
| `node --test spec/v1/tests/p2a1/cc-11-research-reuse.test.mjs spec/v1/tests/p3a/exp2-coverage-pack.test.mjs` | [词面误复用修复前](m0/reuse-red.tap) · [修复后](m0/reuse-green.tap) · [历史绑定修复前](m0/release-binding-red.tap) · [修复后](m0/release-binding-green.tap)。公开视图按发布时绑定读取，当前与快照权限都须允许。权限收回后查询/导出不引用该证据，原版本绑定保留。 |
| `node --test spec/v1/tests/p3a/plugin-entry.test.mjs` | [修复前](m0/readonly-red.tap) · [修复后](m0/readonly-green.tap)。版本不兼容时拒绝查询，不迁移。 |
| `node --test --test-name-pattern='M0 fetch|P3a-11|M0 a terminal|M0 an unacknowledged' spec/v1/tests/p3a/p3a-providers.test.mjs` | [抓取修复前](m0/fetch-red.tap) · [修复后](m0/fetch-green.tap) · [回滚再发布修复前](m0/rollback-red.tap) · [修复后](m0/rollback-green.tap) · [启动超时修复前](m0/agent-start-red.txt) · [终态故障与超时修复后](m0/provider-final.tap)。 |
| `node experiments/v0.4/m0/restart-probe.mjs` | [原始输出](m0/restart.json)。本地子进程在模拟远端调用入口被 SIGKILL；重开 SQLite 后列出过期未知预留，同一调用键的重放触发 `AGENT_RECONCILIATION_REQUIRED`，新发调用为 0。远端结果和计费仍待与真实服务对账。 |
| `DSH_HOME="$IK_DSH" timeout 24s dsh --profile ik-poc --patch "$IK_DSH/run.patch.yml" --patch "$IK_DSH/research.patch.yml" --host 127.0.0.1 --port 0 --no-open` | [Web 日志](m0/dsh-web.txt) · [角色执行原始结果](m0/dsh-role-after.json)。真实 Web 进程的工具执行管线中，宿主 marker 执行一次，四个 preset 均拒绝可见但未授权的 marker，以及通用文件读取。初次 [探针注册失败](m0/dsh-web-first.txt) 和 [Consulting 挂载失败](m0/dsh-role-before.json) 已纠正。 |

指标计算分别使用采纳/尝试、误采纳/实际采纳、充分复用槽/必答槽、正确拒答/应拒答、错误自信/已评答案。成本按初次处理、审核、维护和复用记录分钟，并保留 Token、货币和总金额字段。缺测值保持未知。H04 综合结果仅供历史对照。

抓取实现使用默认拒绝、域名白名单、仅公网 IPv4、固定校验后的连接地址、禁止重定向、流式字节限制及总超时。对气派 PDF 的 [直接受控 HTTPS 请求](m0/fetch-live.json) 在本环境超时。Search 的结果允许列表只约束候选 URL，Search API 出站适配和部署级网络隔离待实测。已有来源须用显式权限确认共享查询及导出，历史缺权限的来源按受限处理。

## M1 两份真实原件已暂存

```bash
mkdir -p /tmp/ik-v04-sources
curl -fSs --max-time 25 -o /tmp/ik-v04-sources/juxin.pdf https://pdf.dfcfw.com/pdf/H2_AN202412111641258264_1.pdf
curl -fSs --max-time 25 -o /tmp/ik-v04-sources/qipai.pdf https://static.cninfo.com.cn/finalpage/2025-11-20/1224814606.PDF
node tools/v04-stage-reference.mjs /tmp/ik-v04-sources /tmp/ik-v04-reference-replay
```

[暂存输出](m1/staged-reference.json) 保存原件 URL、披露期次、原件/解析/短引文哈希、PDF 物理页及原件 blob 相对路径。原文件保存在运行目录，按 `local_copy` 使用。钜芯 2024 年公开转让说明书物理第 67 页，部门职责表第 4 行，支持资材部下设计划科。气派 2025 年募集说明书物理第 36 页，采购模式章节，支持该文件列有计划部。尝试了上交所 2021 年招股说明书下载，返回的内容由 `file` 识别为 HTML，因此改用巨潮的 2025 年原件。两份披露均未确立独立汇报权限。气派的文件也未确立组织层级。

暂存库的 Evidence 状态为 `candidate`。独立核验和现行门禁通过后才能进入 Reference Release。实际 DSH Web 的 `knowledge_search` 在 genesis 返回空列表，验证了草案不可检索。正式发布后的检索与证据重开仍待验收。

## M2 最小按需研究链

`node --test spec/v1/tests/p3a/research-runner.test.mjs` 的 [修复前](m2/runner-red.tap) 和 [通过输出](m2/runner-green.tap) 验证冻结的槽、已有证据引用、独立执行 Verifier、探索问题和草案边界。

真实运行使用同一个 Web 命令，[暂存库运行状态](m2/staged-run-state.json) 保存 Evidence、发布历史与调用账本。`run.patch.yml` 挂载 `dsh-probe.mjs` 并把宿主查询指向 M1 暂存库，`research.patch.yml` 通过 [隔离探针](m2/dsh-research-probe.mjs) 从同一库的 ResearchSpec 加载冻结问题并通过 AgentExecutor 启动研究者。首次返回 [INVALID_SCHEMA](m2/dsh-research-before.json)。纠正提供方终态分类后的 [返回](m2/dsh-research-after.json) 与 [DSH 子会话原始事件](m2/dsh-research-session.jsonl) 确认子会话缺 provider/model。该隔离环境没有配置对应的凭证环境变量。Verifier 未被调用，暂无实际模型草案、发布或成本数据。

两条试点的验收状态分别为持续知识资产已暂存、咨询决策简报待独立盲评。阶段复核条件尚未满足，M3–M4 未开始。


## 统一入口与模型配置

宿主工具 `industry_knowledge` 提供 `search`、`trace`、`gaps`、`import` 和 `research`。试点导入和研究要求配置中授权且仍在 DSH 注册表中的活动会话。导入仅匹配配置清单中的来源 ID，逐字复验引文并保存候选证据。研究从该运行读取问题、预算和许可的公开证据，首次运行固定输入；按角色持久化结果，恢复时重用已保存的步骤。来源权限撤回后拒绝回放旧草案。已发起而缺结果的调用继续要求对账。正式发布仍由独立核验与现有门禁控制。

[入口负例](m2/tool-red.tap) · [导入负例](m2/import-red.tap) · [通过输出](m2/tool-green.tap) · [续作完整验证](m2/check-after-entry.txt) · [真实统一入口结果](m2/dsh-unified-entry.json) · [固定版本](m2/pinned-entry-files.sha256)。实际导入产出候选，同键重放阻止重复派发。模型路由已加载，DSH 原始终态为 `MISSING_CREDENTIAL`。[子会话终态](m2/dsh-model-turn-end.jsonl)

本机现有 Web 路由为 `ali-bailian / deepseek-v4.1-flash-1017`，使用 `ALI_BAILIAN_API_KEY`。复跑脚本的第二个参数接收仅含路由和默认模型的 DSH overlay。可从本机 Web profile 提取这两个配置块。启动时由当前终端提供密钥。脚本使用新建隔离目录，并把模型配置传给探针创建的父会话，以便冷启动子会话继承所选路由。

```bash
ik_run=$(mktemp -d /tmp/ik-v04.XXXXXX)
awk '
  /^- id:/ { keep = ($3 == "llm-pi-ai" || $3 == "agent-default-model") }
  keep { print }
' "$HOME/.dsh/profiles/web/cordis.patch.yml" > "$ik_run/model.patch.yml"
node tools/v04-stage-reference.mjs /tmp/ik-v04-sources "$ik_run/staged" > "$ik_run/reference.json"
read -rsp 'ALI_BAILIAN_API_KEY: ' ALI_BAILIAN_API_KEY
printf '\n'
export ALI_BAILIAN_API_KEY
bash experiments/v0.4/run-dsh-probes.sh "$ik_run/reference.json" "$ik_run/model.patch.yml"
unset ALI_BAILIAN_API_KEY
```


后续有凭证运行 `/tmp/ik-v04-dsh.RB8HlJ` 确认实际模型响应，Researcher 的 `structured_output` 被角色 guard 拒绝，导致外层返回普通失败。[实际失败事件](m2/live-research-capture-failure.jsonl) · [负例](m2/structured-guard-red.tap) · [修复](m2/structured-guard-green.tap) · [真实 DSH 执行验证](m2/structured-guard-dsh.json)。权限限 Researcher 和 Verifier 的调用者 scope，通用文件读取、越权探针及全局同名工具依旧拒绝。该进程已结束，下一次带凭证实验须使用新暂存运行，以免重放已记账的失败调用。


## 带凭证验收结果

使用现有 DSH 凭证存储中对应百炼路由的凭证，向隔离子进程提供该环境变量。用户原命令引用了上一终端的空变量，改用上次运行保存的非密钥模型 overlay 后成功复跑。

- [首次真实成功](m2/real-draft-first.json) · [原始用量摘要](m2/live-turn-usage-first.json)。Researcher 一条、Verifier 四条带用量的模型消息。Verifier 尝试了角色 guard 会拒绝的宿主工具。该次共 5 条带模型用量的消息，超过名义 4 次模型调用预算。调用账本只约束 Agent 激活次数，模型调用硬预算仍未验收。
- [角色收紧后真实成功](m2/real-draft.json) · [实际角色入口](m2/real-draft-roles.json) · [固定版本](m2/pinned-real-draft.sha256) · [会话用量和原始文件指纹](m2/live-turn-usage.json)。第二次 Researcher 和 Verifier 各提交一次结构化结果，两条草案保存，同键重放返回同一草案。DSH 会话报告合计 6,097 token，货币成本仍未知。
- [原件复核](m1/real-draft-source-recheck.json)。用保存的原始 PDF 重新解析、定位和逐字核对，两条证据的原件、解析和短引文哈希全部一致。正式发布门禁和证据追溯仍待串接。


## M1 首个 Reference Release 验收

使用已带凭证完成的暂存运行作为输入。先把两个事实编译为当前注册表的 `part_of` 与 `has_organization_unit` 三元组，Scope 限定各自企业与披露日。期间发现检索原先未读取 Scope 的有效时间，已补上并通过晚于披露日的反例。[候选与 Schema 校验](m1/reference-candidates/candidates.json) · [时间范围负例](m1/temporal-scope-red.tap) · [通过记录](m1/reference-compiler-green.tap)

```bash
node tools/v04-compile-reference.mjs "$IK_STAGE_RECORD" "$IK_NEW_CANDIDATES_DIR"
DSH_HOME="$IK_VERIFY_PROFILE" dsh --profile ik-poc --patch "$IK_VERIFY_PROFILE/verify.patch.yml" --patch "$IK_VERIFY_PROFILE/model.patch.yml" --host 127.0.0.1 --port 0 --no-open
node tools/v04-publish-reference.mjs "$IK_STAGE_RECORD" "$IK_NEW_CANDIDATES_DIR/candidates.json" "$IK_VERIFY_PROFILE/verification.json"
DSH_HOME="$IK_VERIFY_PROFILE" dsh --profile ik-poc --patch "$IK_VERIFY_PROFILE/web-probe.patch.yml" --host 127.0.0.1 --port 0 --no-open
```

使用 [独立核验探针](m1/reference-verifier.mjs) 从已固定版本的 DSH 运行挂载 Verifier。精确输入摘要、模型调用事件和核验报告落在同一工作库；发布前重新校验原件、权限、带时点的 Scope 与 Schema。气派只发布「披露列有计划部」；核验理由中的层级措辞未进入主张。正式发布只在试点数据内完成，遵循原有 Publisher 事务。[独立核验输出](m1/reference-candidate-review.json) · [篡改摘要负例](m1/reference-publish-tamper.txt) · [发布回执](m1/reference-release.json) · [同键复跑](m1/reference-release-replay.json)

[真实 DSH Web 探针](m1/reference-web-probe.mjs) 使用正式工具执行接口验证 `search` 和 `trace`。两条主张均绑定 `release:workspacereferencev04.r2` 并返回物理页 67、36；按返回的三个哈希复开本地保存的原件并逐字验证。两条主张的 G0–G4 各 5 项均通过，SQLite 外键检查为空。[Web 结果](m1/reference-web-trace.json) · [发布与复开审计](m1/reference-release-audit.json) · [固定版本](m1/pinned-reference-release.sha256) · [218 项回归与检查](m1/reference-check.txt)

下一验收点为 M0 模型调用硬预算、真实出站与远端对账，以及 M2 统一持久化研究流程的状态机串接。正式咨询价值仍须后续对照和独立顾问盲评。


## M0 后续真实验收

在 DSH `llm/stream` 适配器边界按运行关联子会话 ID，每次派发前使用 SQLite 账本预留一次 `llm_call`。Agent 激活额度独立计量。已关闭的子会话拒绝迟到流，同键调用进入核对。此验收范围是冻结的 DSH 本地 spawn / 百炼 Responses 路径。安装的 DSH pi-ai 适配器关闭了内部 SDK 重试。

- 上限 1 的真实用例中只有 Researcher 产生模型用量，Verifier 的第一次模型请求触发 `BUDGET_EXHAUSTED`，相关会话没有带用量的模型消息。上限 2 的独立用例中两次均正常结算并保存草案，同键重放原草案。[上限 1](m0/budget-cap-one-live.json) · [上限 2](m0/budget-cap-two-live.json) · [核对脚本](m0/model-budget-audit.mjs) · [红绿测试](m0/model-budget-green.tap)
- `node experiments/v0.4/m0/egress-probe.mjs` 直接使用 Fetch Provider 下载两份披露并入库，同时验证空白名单、回环地址、解析到私网的域名、响应大小、超时及重定向。[抓取工件](m0/egress-provider-live.json)
- 隔离 Web 挂载现有 DSH DeepSeek 官方搜索适配器，固定查询域和一个实际搜索预算。越权域名零派发，许可查询派发一次，返回 10 条许可域内候选，同输入走缓存。搜索结果仍是候选资料。[探针](m0/search-live-probe.mjs) · [结果](m0/search-provider-live.json)
- 回收检查列出未知模型、抓取及搜索请求；同键不会再派发。成功模型流原子记录百炼响应 ID 与 Token。尝试对这两个响应执行只读 GET，均返回 HTTP 400。当前 DSH 适配器发送 `store: false`；百炼文档规定只有已存储响应可回查。远端历史核对仍须使用可访问的服务方记录，未知结果保持待对账。[实际回查](m0/model-remote-reconcile.json) · [百炼获取响应文档](https://help.aliyun.com/zh/model-studio/retrieve-a-response)
- `npm run check` 通过 221 项测试、18 项规格检查、22 个机制探针与 110 项原件检查。[完整输出](m0/m0-followthrough-check.txt)

M1 首个 Reference Release 已通过追溯。M2 的正式研究状态机与持久化固化链尚待整合；上述验收未启动 M3–M4。

## M2 正式状态机与中断验收

对新暂存库设置 `IK_RESEARCH_WORKFLOW=reference` 并运行真实 DSH 研究探针。状态机从 R01 到 R06，保留冻结输入、缺口、单元计划和研究输出。编译工具以 `--freeze` 绑定精确候选并执行 R07。独立核验探针采用 `workflow: true`，仅核验当前冻结候选，结果持久化到同一库。

```bash
IK_RESEARCH_WORKFLOW=reference bash experiments/v0.4/run-dsh-probes.sh "$IK_STAGE_RECORD" "$IK_MODEL_PATCH"
node tools/v04-compile-reference.mjs "$IK_STAGE_RECORD" "$IK_COMPILED" --freeze
DSH_HOME="$IK_VERIFY_PROFILE" dsh --profile ik-poc --patch "$IK_VERIFY_PROFILE/verify.patch.yml" --patch "$IK_MODEL_PATCH" --host 127.0.0.1 --port 0 --no-open
node tools/v04-publish-reference.mjs "$IK_STAGE_RECORD" "$IK_COMPILED/candidates.json" "$IK_VERIFY_PROFILE/verification.json" --prepare-only
node tools/v04-publish-reference.mjs "$IK_STAGE_RECORD" "$IK_COMPILED/candidates.json" "$IK_VERIFY_PROFILE/verification.json"
```

`--prepare-only` 按真实门禁预检进入 R11/committing。恢复演练在该点由独立 Node 子进程执行标准 `Publisher.commit`，返回后立刻 SIGKILL（退出 -9），在另一个进程打开数据库并通过 `createRecovery.scan()` 判定已提交。第一次恢复继续 R19/R22，第二次重放仍返回原回执。数据库仅有一份业务发布、一份回执和一份覆盖报告。两条事实在隔离 Web 的正式入口均可追溯，覆盖仍按相同的 Scope 和充分性口径保持 0/2。

[候选草案](m2/formal-workflow-draft.json) · [精确核验](m2/formal-workflow-verification.json) · [提交前状态](m2/formal-workflow-ready.json) · [重开恢复快照](m2/formal-workflow-crash-recovery.json) · [恢复完成](m2/formal-workflow-completed.json) · [再次重放](m2/formal-workflow-replayed.json) · [数据库审计](m2/formal-workflow-audit.json) · [实际 Web 追溯](m2/formal-workflow-web-trace.json) · [固定运行版本](m2/pinned-formal-dsh.sha256) · [本地 CLI 版本](m2/formal-cli-version.sha256) · [222 项回归](m2/workflow-check.txt)

[M0–M2 阶段复核](stage-review.md)记录了 M3 的进入条件。

[M3 连续知识积累及策略对照](m3/results.md)记录三项实际任务、增量 r3、真实成本分项及适用性和审批权缺口。

[M4 咨询四组实跑、简报与盲评材料](m4/results.md)已归档，收到的一份完整评分表已完成 [解盲分析](m4/blind-score-analysis.md)。
