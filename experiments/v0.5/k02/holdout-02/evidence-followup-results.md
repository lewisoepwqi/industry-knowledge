# K02 证据、版面和图示配对验证

对照用第二留出中的已见页面定位失败。每组使用同一原件、模型与任务提示，各跑一次。数据不作为独立盲测成绩。记录原件和输入哈希、模型回执及分子分母。

| 对照 | 自动输入 | 增补输入 | 观察 |
|---|---|---|---|
| UTAC 第 29 页集团排放 | 三处必要证据均已自动找到，3/3 | 无缺项，输入字节相同 | 复用上次 10/10 当年数据的真实回归，未重复调用模型 |
| UTAC 第 40 页洪水风险 | 事先选定的证据有 2/3 | 加入第 37 页，证据达到 3/3 | 模型在缺口说明中复述沿海、河流、山洪三类风险的不同适用范围。两组均无结构化目标提议和候选 |
| JCET 第 43 页节能与光伏 | 平铺文本，0 条编译候选 | 同一输入加上 46 个有坐标的文本块，3 条编译候选 | 两组都读出了宿迁每月节电约 21,000 kWh，带坐标组还把同页 18.1029 百万元识别为公司项目投资。3 条候选均为组织归属，32 条冻结标签的实际命中仍为 0 |
| Globetronics 第 23 页创新生态图 | 原图文字层给出同一组标签，0/3 圈层可核对 | 同一提示与标签加上人工选定的原页图块，模型读出 3/3 圈层 | 依原图引线复开核心、中层、外圈三种关系。图块发现和写入正式编译候选尚未验证 |

洪水对照复开了评估覆盖地点和情景定义。当前登记表没有启用以 Risk 为客体的关系。原文中的风险需要保留“定性评估认为”、地点、情景及时间范围。将风险改写成已发生事件会改变原意。后续可先在草稿保留原话和条件，正式表达的变更仍走登记流程。[范围证据与模型回执](evidence-pair-results.json)

版面对照验证了坐标有助于区分并排内容，未证明只是把坐标附给模型就能恢复表格事实。本轮使用本机 Poppler，未执行 Docling 对照。已复开 JCET 第 43 页的独立金额框、宿迁节电叙述，以及同一行的光伏发电量和预计减碳量。后两项出现在跨多个法人共用的单元格，必须保留共同对象及各自表头，避免将总量分别赋给每家法人。下一项可固定下游抽取器，比较当前坐标块与显式行列、合并格和单位绑定。[模型版面对照](layout-pair-results.json)

图示发现的三种关系属于图内位置与引线含义。原件哈希、页码、图块坐标和引线位置可复开。人工先选出了图块，模型用图块复读关系。还需提议图元之间的关系并绑定两端证据，才能进入正式候选；颜色和连线本身不证明法定隶属或因果。[图形及坐标复开记录](positioned-evidence-probe.json)

这些结果积累进[证据手册](../evidence-validation-playbook.md)。发布门禁仍按 K02 协议执行。

## 待核草稿与合并单元格回归

待核草稿现在作为独立字段保存在编译回执中。草稿保留主张、主体、条件、模态、原件指纹、页码和引文指纹。程序按已存在的引文和上下文位置逐段核对，模型写的说明只能作为待核内容。草稿不会进入主张候选或发布流程。UTAC 第 40 页真实重跑提出 8 条草稿，6 条的引文通过核对并从原件重新打开，2 条无法复开而退回。留下的包括三个洪水类型及其适用地点和三项前瞻风险说明。正常编译入口固定真实模型提议重放，归档 5 条只依赖目标页引文的草稿，重复运行复用编译产物。已见页中的引文复开独立于语义审批。[真实运行与正常入口回放](utac-evidence-draft-regression.json)

JCET 第 43 页的已知表格试跑同时使用真实表格边线和 PDF 文字位置，恢复 6 组数值、18 个单元格与各自表头。两组数值分别与三个、两个主体共同绑定。三个主体共同对应的三个原值是 12 MW、1,175.6 万 kWh/年和预计 8,229 吨二氧化碳当量/年。表格的总计另外标出，保持空主体列表。表格区域和列位置由人工给定，暂未接入正式编译候选。[位置与表头记录](jcet-merged-table-regression.json) · [合并格复现脚本](../probe-merged-table.py)

## 独立复核与合并表格接入

正常编译以独立角色逐条检查草稿的主体、范围与语气，并验证复核引用。草稿裁决与正式候选核验分开归档。初次模型给出 4 条占位理由，严格验证会拒收这类答案。随后固定同一组草稿，DeepSeek 严格复核超时；用已配置的 Qwen 以相同严格规则复核，得到 1 条获支持、3 条证据不足。后者包括主体未被引用和部分时段的原文依据缺失。四条仍保留草稿身份。生产入口重放验证了保存、独立复核与恢复。

在 PDF 已授权并可复开的正常入口，程序按表头定位有边线的光伏表，从物理页重建单元格范围，保存单位、表头、主体和数值框。长电科技第 43 页的真实编译保留了 18 个数值单元格、两组共享范围，退回 3 个共享数值的提议，正式候选为 0。正常入口重放另外验证，向一个法人分配共享的 12 MW 会被退回。检查覆盖当前可识别的带线光伏表，其他表型仍需各自回归。[真跑及复核](draft-review-and-table-integration.json) · [正常入口表格回放](jcet-table-compiler-replay.json)

固定第二留出批已有的模型提议，用当前代码在 8 份原件的 21 个成功页离线回放。候选总数从 12 条增加至 22 条，新增 10 条均来自已知的 UTAC 当年排放表。该批用于开发回归。候选数量只能说明供给仍不足，不能替代逐条语义计分。[多文档回放](current-compiler-replay.json)

受站点边界证据支持的长电科技光伏表现可进入候选层。原件复开、独立开发评阅均为 18 条。独立评阅发现年度发电和含在建项目的合计存在 6 条模态风险，按同一批模型提议重放修正并复核，18 条分别对应 18 个唯一旧标签，严重错误为零。报告年份仅标识出处。[真实候选与最终回放](jcet-photovoltaic-candidate-regression.json) · [最终独立评阅](jcet-photovoltaic-independent-review.json)

## 定性风险进入候选层

UTAC 第 40 页现在自动取得风险原文、同一报告的评估场址范围，以及发行人的封测行业依据。真实编译产出 6 条风险候选。独立复核逐条匹配 6 项旧标签，18 处原文引用可复开，严重错误为 0。尚缺资产价值下降与运营、供应链及收入影响两项。评估和预测保留可能语气。报告年度标识出处，未给风险指定实际发生期。[真实回归](utac-risk-candidate-regression.json) · [独立复核](utac-risk-independent-review.json)

已见第二批 21 个成功页在固定过去模型提议下回放，当前代码产生 46 条候选，原为 12 条。第三批尚无编译输出。新版盲跑输入在固定上下文时记录编译源码、领域范围和 PDF 文本工具版本，运行前会校验并拒绝不同版本。已用过时哈希的已见页验证在创建模型调用账本之前退回。

## 同页叙述与图形定位

叙述补充路径可用 `research.groundedNarratives` 启用。程序从已授权 PDF 物理页提取带坐标的文本块。模型只读目标页的文本块，程序绑定连贯引文，另行核对主体、事实、时态和业务范围。固定同一批模型提议复查 Globetronics 第 23 页，平铺文本能绑定 0 条，按坐标保留版面后能绑定 1 条。

Globetronics 第 23 页和长电科技第 55 页的坐标文本实跑提出 16 条叙述，6 条通过机器事实与范围检查，所有引文可按原件及坐标复开。独立开发评阅只有 3 条完整正确，1 条唯一新增匹配旧标签。其余缺少研发重点限定、市场对齐对象或具名指代。修订后用同一批模型输出回放，退回独立评阅判定不完整的 3 条，保留 3 条；一条原文带作用归因，继续标注人工审核。正确但重复或旧标签之外的条目继续单列。[叙述实跑](grounded-text-and-diagram-regression.json) · [独立语义复核](grounded-narrative-independent-review.json) · [修订回放](grounded-narrative-final-replay.json)

配置已有视觉模型并启用 `research.diagramRelations` 时，可从当前物理页自动定位有引线的同心圈层示意图。同区域文字层用于校对完整标签，引线关系由独立角色复读。Globetronics 第 23 页的真实试跑自动定位图块并获得 3/3 圈层对应，原件页和裁图哈希均可复开。试验对象为已见同心圈层图；图形证据进入待复核字段，未进入正式候选。[图形原件回执](grounded-text-and-diagram-regression.json)

## 培训双栏与年度实绩对照

UTAC 第 70 页自动分开并排培训栏并取得相邻页的生产场址范围，9 条候选逐条命中旧标签。入职告知权利和维修人员必修内容仍标记人工检查。Unisem 第 152 页保留 4 条实绩与目标对照及 9 条环境管理披露，逐条命中旧标签。独立复核后，将认证及审核限制为生产场址；排放、能源和水耗强度沿同一报告的专项表明示 FY2020 基线，并限定排放指标为范围 1 和 2。两页最终 22 条全部命中旧标签。旧批 21 页固定提议回放的候选量从最初 12 条增至 68 条。第三批未启动编译。[真实运行和修订检查](reported-panels-regression.json) · [独立复核](reported-panels-independent-review.json)

Unisem 页的自由提取在真实运行中超时，但确定性候选保留。修订后的正常编译入口用已授权原件回放模拟超时，仍将保留的 13 条候选交独立核验，并继续记录提取错误。该回放只验证接线与恢复，检查未补足的自由提取能力继续记缺测。

## 发行人指代与圈层图候选

已见的 Unisem 第 66 页、Globetronics 第 23 页和长电科技第 55 页进行了真实运行。对原文指代，以同一原件明示的封测业务说明绑定发行人，同时保留准确定位框。模型提议 51 条，5 条通过证据绑定与独立模型核查。人工替代独立评阅确认五项均为原文支持的独立事实，三项完整匹配旧标签，两项只覆盖复合标签的一部分，严重错误为 0。

固定提议重放里，46 条退回中 27 条缺主体归属、17 条缺业务范围、2 条缺原文限定。补查简称声明与同一文本块中先行词后，实际可交核查的条目从 5 增至 7。长电科技用原来的提议重新调用核验，两个条目获得支持；独立评阅发现一项重复、另一项包含多个事实，严格新增匹配仍为 0。拆分复合披露和核对语义重复是下一步可测的损失点。[指代评阅](report-attribution-independent-review.json) · [归因回放](grounded-attribution-refusals.json) · [段内指代复核](antecedent-independent-review.json)

Globetronics 第 23 页新增 3 条圈层候选。定位、标签复读与业务范围分别核查，范围引文在同一物理页的创新章节，另外复开原图及裁剪位置。独立评阅确认逐条唯一匹配三项旧标签，未发现组织隶属推断或严重错误。候选须走已有视觉复核方可用于发布。[图形候选回归](figure-scope-candidate-regression.json) · [独立评阅](figure-scope-independent-review.json)

## 复合披露拆分与组织关系证据

具有明确母体和数量的清单按组件拆分，保留原文的共同动作、母体、括号内限定和例示。独立核验以短序号绑定冻结候选，避免模型抄写长哈希造成整批拒收。已见 JCET 第 55 页用同一批模型提议真跑，拆分的国家工程实验室和国家级平台均保留研发体系限定，整批 4 条正确。独立评阅扣除与同次已有候选重叠的事实后匹配 2 条唯一旧标签，相对前轮确实新增 1 条。[拆分复核](counted-disclosure-independent-review.json)

组织归属和岗位要求改为另取明确的两端关系原文，审计或资源流向、任命日期及个人专长不能替代。按历史提议重放 21 页，旧独立评阅标出的 4 项严重错误均被拦下。另用准确类型恢复两条报告中的子公司关系和中韩研发中心合计；Hana 第 238 页分开列示三个岗位和个人专长，首次任命日期留在引文，不用于为每个岗位设任期。Hana 四项与 JCET 研发中心一项经独立复核逐条匹配 5 条旧标签，原文可复开，无严重错误。全批固定提议的原始候选数从此前 68 条调整为 66 条，未重算全批语义精确率或召回率。[结构回放](structural-replay.json) · [真实候选](atomic-structural-live-regression.json) · [恢复类型复核](typed-recovery-independent-review.json)

## 旧批整批开发真跑

对已解盲的 8 份、22 页原件重新执行同一轮文本编译，用旧的 175 条冻结基准计分。运行关闭可选的坐标叙述和图形路径，用于定位常规文本编译的损失。输出先封存，再由两个评分分组重开原件并审核全部 64 条。候选事实、实体归一、关系和证据复开各为 64/64，范围 63/64，严重错误 0。全范围召回 61/175（34.86%），其中叙述 23/108、表格 38/64、图形 0/3。未取发布样本。模型账本有 23 次调用，4 次 token 用量缺测。四页自由提取超时，两页完整失败，两页保留确定性候选。这是旧批开发回归。[运行回执](live-cohort-development-run.json) · [独立计分](live-cohort-development-score.json)

114 条漏项中，41 条出现在提取超时的页，73 条出现在返回输出的页。优先用 Unisem 第 66 页验证局部提取恢复，同时保留其他页的原文范围、技术动作表达和表格列覆盖问题。[按页漏项](live-cohort-development-misses.json)

长电科技第 55 页专利部的常规职责有原文支持，旧输出把报告年份当作该职责的适用时间。新规则要求能重开的同句证据支持事实及时间，缺证时保留事实和未知时间，进入既有人工范围复核。用同一次真实模型输出重放，原候选由 2024 改为时点未知。[时间规则回放](relation-time-scope-replay.json)

## 按文字块抽取及复开

在原有完整页校验之前，可为密集 PDF 启用 `research.segmentedExtraction`。模型逐段提取，每段记录独立调用，前后成功的段落可在中间或末尾一段超时时保留。预算耗尽或调用须对账时停止继续派发，记录已尝试数。确定性表格和其他类型仍用完整页处理一次。

以 Unisem 第 66 页已见资料对照。整页抽取此前超时。拆成三段后，同模型两段返回，第三段超时。该次保留 1 条待核草稿、0 条候选。复查原模型输出发现其余 8 条草稿的引文全部可以在同一物理页的单个坐标文字块复开，整页平铺阅读顺序在引文中插入了其他栏的内容。复开规则改为先查原页文本，再查同页且带哈希与坐标的单个文字块。对 9 条固定提议重放后 9/9 可从原 PDF 复开。仍须独立判断主体、范围和语气，并有可用的知识表达，草稿身份与发布门禁保持原样。该对照验证了引文损失的原因，尚未提高全范围候选召回。[配对回执](unisem-segmented-extraction-regression.json)

## 已复开经营草稿的映射

Unisem 第 66 页的 9 条冻结草稿由独立评阅回到原件核对。9 条陈述有据，5 条单独完整对应旧标签，3 条存在结果拆分或场所组合差异，1 条是基准外事实。映射器生成 8 个提议。固定这批提议和模型，自动范围查找有 4 条通过证据绑定，开发用参考证据组有 7 条。两次独立模型核验各留下 4 条候选，两组候选身份相同。另一次较早的核验仅留下 2 条，模型核验存在运行间波动。

最终两组分别由独立评分角色依据原件复核。4/4 条候选陈述正确，严重错误 0。渐进式生产转移和提高两处设施利用率这两条完整命中 A10 和 A03，迁移事实保留工艺认证的支持条件并标注人工归因审核。成都三期的自动化和工艺布局两条分别有据，但 A14 和 A15 各要求两个场所共同具有该属性，未计完整命中。新增路径使用原件、草稿、类型映射和独立核验；未重新计分整批。本次比较固定了提议，不能据此估算所有未被提议的事实。[冻结草稿裁决](unisem-fixed-draft-reference.json) · [调用及逐条回放](unisem-fixed-draft-mapping.json) · [最终独立评分](unisem-mapped-candidate-review.json)

## 共同主体按属性编译

同一句原文以两个具名设施为并列主体，并列披露装备和设计属性。固定此前 8 条模型提议，将同一属性的两份提议恢复为原句的共同主体，交独立核验。范围引文可从同一 PDF 的右栏复开。分别对应、动作属于不同分句和单方提议的负例保持原有主体。

Unisem 第 66 页自动补证组得到 5 个唯一完整匹配，原为 2 个。保留渐进迁移和利用率两项，新增共同自动化、共同工艺布局和达到利用率条件时预期改善集团效率与质量三项。最后一条来自既有原句指代与右栏范围复开。开发用参考证据组为 2 个唯一匹配。两组候选严重错误均为 0。固定长电科技历史提议后，第 43 页保留 18 个候选并挡住三项单厂分摊，第 55 页返回 2 个候选。[固定输入回执](shared-subject-fixed-proposals.json) · [独立评分](shared-subject-independent-review.json)

## 22 页文本、表格与图形统一开发回归

8 份原件、22 页整批运行并封存，启用按段提取、坐标叙述和图形关系。独立评分覆盖 59 项候选，事实、身份、关系、证据和范围各 59/59，候选严重错误 0。唯一匹配 56/175（32.00%），叙述 25/108、表格 28/64、图形 3/3。相比旧文本基线新增 5 条，失去 10 条。新增为 Unisem 迁移事实、长电专利部职能和 Globetronics 三条图形关系。UTAC 当年范围 3 排放表因自由提取超时漏掉 10 条。运行共 101 条模型调用账本记录，已知 708,745 token，9 条用量缺测，耗时约 17 分 43 秒。原基线对应为 23 次、305,142 个已知 token、4 条缺测、约 7 分 25 秒。两轮配置不同。[完整计分及增减](unified-development-shared-subject-score.json) · [封存后逐条裁决](unified-development-shared-subject-review.json)

对 UTAC 的修复直接读取准入引文中的当年数值列，沿用同一原件的表头、清单、期间、报告边界、业务和单位核对。原模型超时条件的离线回放恢复了与旧批独立评阅相同身份的 10 条候选；移除报告边界的反例保留失证结果。此项修复晚于封存，须在后续运行验证。[超时修复回放](emissions-deadline-replay.json)

## UTAC 第 29 页超时修复真实运行验证

在隔离实跑目录复用已授权原件与修复后代码对 UTAC 第 29 页执行真实编译（耗时 130.2 秒，4 次模型调用，其中 3 次已知用量共 10,769 token，1 次用量缺测）。本次运行实际触发自由抽取 `DEADLINE_EXCEEDED` 且叙述阶段返回 `INVALID_SCHEMA`，但确定性范围 3 排放表编译完整保留了全部 10 条候选，其候选 ID 顺序与离线回放及旧批独立评阅结果 10/10 完全一致。[真实运行验证](emissions-live-verification.json)

## 整页与分块叙述提取对照及独立盲评

在 Unisem 第 66 页与长电科技第 55 页上以同一配置对比整页（`whole`）与分块（`sections`）叙述提取（总耗时 478.1 秒，18 次模型调用，其中 17 次已知用量共 100,675 token）。`whole` 组两页均为 0 提议、0 候选（Unisem 第 66 页 `INVALID_SCHEMA`，长电科技第 55 页 `DEADLINE_EXCEEDED`）。`sections` 组 Unisem 第 66 页提出 8 条、留下 2 条候选（1 段 `INVALID_SCHEMA`），长电科技第 55 页提出 20 条、留下 1 条候选（1 段 `INVALID_SCHEMA`）。[对照实跑回执](whole-vs-sections-comparison.json)

独立盲评逐条核对 47 条 `include` 基准（Unisem 第 66 页 26 条、长电科技第 55 页 21 条）、28 条提议与 3 条候选：3 条候选全部事实准确且无严重错误，各自唯一匹配 1 条基准（Unisem 2/26、长电 1/21）；28 条提议全部有原文支持，去重后覆盖 21 条唯一基准（Unisem 6/26、长电 15/21），但有 18 条在提议至候选之间丢失。已定位三项核心损失瓶颈：
1. `INVALID_SCHEMA` 根因：`extraction` schema 在 `localDrafts` 为空时仍无条件暴露 `draftIndex`，模型误将 `texts` 索引填入 `draftIndex` 被 `schemaValidate` 拒收（导致 `whole` Unisem 与 `sections` 两段共 3 次调用失败）；
2. `business_scope` 拒收（12/28）：分块原句缺少显式封测范围词时未能稳定回查同报告范围锚点；
3. `missing_qualification` 拒收（9/28）：正常陈述或缺少限定字段的提议在绑定阶段被集中拦截。[独立盲评](whole-vs-sections-independent-review.json)

## 叙述 Schema 与绑定修复后的固定提议确定性回放

已修复 [factory-grounded-narrative.mjs](../../../src/core/factory-grounded-narrative.mjs) 中的三项缺陷：无 `localDrafts` 时不再在 `outputSchema` 暴露 `draftIndex`；`qualificationOpens` 按分号拆分并支持大小写与空白归一化（非原文注释仍拒收），同时在主提示中明示仅填写原文逐字限定；补强发行人研发/工程/成本管理活动识别、非发行人主体同文本块范围锚点与无草稿 `lookupScope` 透传。已补充 4 组正反例单测。[单测文件](../../../spec/v1/tests/p3a/factory.test.mjs)

在 `whole` vs `sections` 冻结的 28 条 `sections` 提议上执行零网络/零外部模型调用的确定性绑定回放（本地 stub verifier 仅用于统计绑定通过数，不替代真实独立模型核验）：
- Unisem 第 66 页通过绑定从 **2 条增至 4 条**（`business_scope` 4→3，`missing_qualification` 2→1），通过绑定提议覆盖的唯一基准引用由 3 个增至 5 个；
- 长电科技第 55 页通过绑定从 **3 条增至 7 条**（`business_scope` 8→6，`missing_qualification` 7→5），通过绑定提议覆盖的唯一基准引用由 1 个增至 6 个。[确定性绑定回放](narrative-binding-fix-replay.json)

## 修复后两页 `sections` 真实运行验证与独立盲评

以修复后的代码在 Unisem 第 66 页与长电科技第 55 页执行真实 `sections` 分段抽取与独立核验（总计 10 次模型调用，已知用量共 57,755 token）：
- **Schema 与限定拦截归零**：8/8 段抽取全部成功返回（`INVALID_SCHEMA` 由 2/8 降至 **0/8**），`missing_qualification` 拒收由 9 条降至 **0 条**。
- **Unisem 第 66 页**（26 条基准）：提出 16 条（16/16 原文支持，覆盖 **10/26** 唯一基准）→ 通过绑定 7 条 → 独立核验留下 **6 条候选**；独立盲评确认 **6/6 事实、身份、关系、证据与范围全对，0 严重错误，唯一匹配 5/26 基准**（较修复前 `8aH5Q8` 的 2/26 净增 3 条，找回 `a:66:A02`、`a:66:A10`、`a:66:A14`、`a:66:A15`、`b:66:A18`）。
- **长电科技 第 55 页**（21 条基准）：提出 24 条（24/24 原文支持，覆盖 **18/21** 唯一基准，85.7%）→ 展开 26 条 → 通过绑定 **12 条**（修复前为 3 条）；但单次独立核验 12 条触发 `DEADLINE_EXCEEDED`（100s 超时），导致本页最终候选为 0。下一步需将独立核验按批拆分（如每批 ≤6 条）避免超时，再重跑旧批 22 页。[实跑验证](sections-live-fix-verification.json) · [独立盲评](sections-live-fix-independent-review.json)

## 独立核验分批与原生分段抽取实跑验证（长电科技第 55 页）

在 [factory-grounded-narrative.mjs](../../../src/core/factory-grounded-narrative.mjs) 新增原生 `segmentedExtraction` 分段抽取（按 ≤1800 字符分组，单段可恢复错误不影响其余段）及独立核验分批执行（`VERIFY_BATCH_SIZE = 5`，单批可恢复错误隔离），并增补 2 组单测。

使用仓库原生代码对长电科技第 55 页执行真实运行（8 次模型调用，已知用量共 50,469 token，耗时 341.2 秒，**0 超时、0 Schema 错误**）：提出 20 条、展开 22 条、通过绑定 12 条，分 3 批独立核验（5+5+2）后保留 **6 条候选**。独立盲评确认 **6/6 事实、身份、关系、证据与范围全对，0 严重错误，唯一匹配 6/21 基准**（`b:55:A06`、`b:55:A07`、`b:55:A08`、`a:55:A14`、`b:55:A17`、`b:55:A20`）。两页开发实跑合计从修复前 `8aH5Q8` 的 3/47 唯一命中提升至 **11/47**（12/12 精确，0 严重错误）。[长电实跑验证](jcet-p55-batched-verify-live.json) · [独立盲评](jcet-p55-batched-verify-review.json)

## 22 页统一配置重跑与全量独立盲评（分批核验版）

以修复后的代码在全部 8 份原件、22 页上再次执行统一开发回归（启用 `segmentedExtraction`、`groundedNarratives`、`diagramRelations` 与范围 3 超时兜底），产出 **83 条候选**并封存（共 122 次模型调用，已知用量 788,975 token，9 次缺测，耗时 1,330.7 秒）。

三组独立盲评全量覆盖 83 条候选（`coverageComplete: true`），`score-reviewed.mjs` 独立计分结果：
- **全范围唯一命中**：**74 / 175（42.29%）**，较上一轮统一跑批（56/175）**净增 18 条、丢失 0 条**；较历史文本基线（61/175）**净增 13 条、丢失 0 条**。
- **按介质拆分**：叙述 **32/108（29.63%）**、表格 **39/64（60.94%）**、图形 **3/3（100%）**。
- **候选精确率与严重错误**：事实 `83/83`（100%）、关系 `83/83`（100%）、证据复开 `83/83`（100%）、身份 `82/83`（98.80%）、适用范围 `82/83`（98.80%）、**严重错误 `0`**。第三批仍保持隔离未启动。[统一计分](unified-development-batched-narrative-score.json) · [封存后逐条裁决](unified-development-batched-narrative-review.json)

## Spike 2：通用 `DocumentProfile` 与 `bind()` 职责瘦身（零特化 Globetronics p23 实测）

按调研方案新增通用文档档案模块 [factory-document-profile.mjs](../../../src/core/factory-document-profile.mjs)，并在 [factory-grounded-narrative.mjs](../../../src/core/factory-grounded-narrative.mjs) 中接入文档级别名/业务档案/边界，移除发行人分支静态 `workingActivity` 前置拦截（全部由独立核验器裁决）。新增 2 组单测，全套 `npm run check`（277/277）通过。

在**零特化规则**的 `globetronics.pdf` 第 23 页执行实测（6 次调用，已知用量 45,968 token）：
- `extractDocumentProfile` 成功抽出 `GLOBETRONICS`、`Globetronics Technology Bhd.`、`GTRONIC`、封测主营业务与子公司结构，通过绑定的提议由此前 `wzPfuk` 的 **1 条增至 8 条**。
- 独立核验最终保留 **1 条候选**（0 严重错误），原因已精确定位：`docProfile.businessActivities` 截取的片段未连同公司全称或报告标识，导致核验器在核查 `We` / `the Group` 时判 `attribution` 依据不足（6/8 被拒）；同时 12,000 字符上限在页 6 后截断，未能覆盖第 11 页的 `GTB` 定义。下一步仅需让 `attribution` 组合公司标识引文并优化档案选页预算（跳过超长目录页）。[泛化实测](spike2-globetronics-p23-generalization.json) · [独立盲评](spike2-globetronics-p23-review.json)

### Spike 2 复测结果与解析层阻塞定位

优化 `selectProfilePages`（目录页截断至 600 字）与核验器联合报告标识后，重跑 `globetronics.pdf` 第 23 页（4 次调用，已知用量 23,694 token）：`part 0` 分段抽取触发 `DEADLINE_EXCEEDED`，且第 11 页 `GTB` 定义位于 1,200 字截断之后未进入 `aliases`；`part 1` 提出的 12 条因 `attribution`（8）、`business_scope`（3）与 `quote_not_reopened`（1）全部未通过绑定，最终候选为 0。该结果进一步印证仅靠文本切分无法解决双栏/长页 `pdftotext` 解析噪声与超时问题，接下来立即推进 Spike 1（Docling 版面与二维表格网格实测）。[复测回执](spike2-globetronics-p23-generalization.json) · [盲评记录](spike2-globetronics-p23-review.json)

## Spike 3：Docling 适配器与通用表格编译器 `GenericTableCompiler` 实测

新建纯 JS 模块 [factory-docling-adapter.mjs](../../../src/core/factory-docling-adapter.mjs) 与零单表正则的 [factory-generic-table.mjs](../../../src/core/factory-generic-table.mjs)（按行/字符预算分批抽取 + 数值/单元格/年份物理防伪 + 分批独立核验），增补 3 组单测。

使用 Spike 1 离线导出的 Docling 二维网格，在 **零单表正则** 下对 `utac.pdf` 第 29 页与 `jcet.pdf` 第 55 页执行真实编译（10 次调用，已知用量 43,420 token，**0 超时、0 Schema 错误**）：
- **`utac.pdf` 第 29 页**：提出 20 条（同时覆盖 2024 与 2025 双列），通过绑定 12 条，核验保留 **5 条候选**；独立盲评确认 **5/5 事实、身份、关系、证据与范围全对，0 严重错误，唯一匹配 5/5 基准**（包含此前特化解析器全部漏掉的 3 条 2024 比较年度数据 `a:29:A11`、`a:29:A13`、`a:29:A15`）。
- **`jcet.pdf` 第 55 页**：提出 15 条，通过绑定 8 条，核验保留 **3 条候选**；独立盲评确认 **3/3 全对、0 严重错误**，彻底消除跨栏文字穿插。[实跑回执](spike3-generic-table-live.json) · [独立盲评](spike3-generic-table-review.json)

## 三原语端到端集成实测与独立盲评（`utac p29` + `jcet p55` + `globetronics p23`）

将 Docling 适配器、`DocumentProfile` 与 `GenericTableCompiler` 集成至 [factory-compiler.mjs](../../../src/core/factory-compiler.mjs)（`compileFactoryInputs` 支持 `doclingDoc`、`documentProfile` 与 `skipLegacyFreeExtraction`），新增 2 组集成单测并通过全套 `npm run check`（283/283）。

在 3 张代表页（共 71 条 `include` 基准）执行端到端集成实跑（29 次调用，已知用量 155,536 token，**0 超时、0 Schema 错误**），独立盲评确认 **44/44 候选事实、身份、关系、证据与范围全部准确，0 严重错误**，唯一命中从上一轮 22 页跑批中的 **17/71（含 3 条图形，纯图文 14/71）跃升至 35/71（49.30%，纯图文净增 +21 条）**：
- **`utac.pdf` 第 29 页**（零特化表格）：`GenericTableCompiler` 20/20 全部通过，唯一命中 **20/30**（较此前 10/30 翻倍，完整覆盖 `2024` 与 `2025` 双年度全部 20 项 Scope 3 数据 `a:29:A11`–`A30`）；
- **`jcet.pdf` 第 55 页**：叙述 16 + 表格 6 共 22 条全部准确，唯一命中 **13/21（61.9%）**（较此前 3/21 净增 10 条）；
- **`globetronics.pdf` 第 23 页**（零特化纯文本）：唯一命中 **2/20**（未启图形通道；第 11 页 `GTB` 定义仍因档案选页截断未进入，导致 14 条 `We`/`the Group` 提议被 `attribution` 拦截）。[集成实跑回执](integrated-3page-validation-live.json) · [独立盲评](integrated-3page-validation-review.json)

## `DocumentProfile` 跨页简称与版面空白通用修复（`globetronics.pdf` p23 复测）

在 [factory-document-profile.mjs](../../../src/core/factory-document-profile.mjs) 完成 100% 通用化修复（零报告/公司特化规则），并通过 `285/285` 单测：
1. **版面空白压缩**：`compactLayoutText` 折叠 `pdftotext -layout` 多栏填充空格，取消 `trimmed.length > 5000` 对正文页的目录误判；收紧字符预算（`MAX_CHARS_PER_PAGE = 900`、`MAX_PROFILE_CHARS = 11500`）以保持单次调用稳定不超时。
2. **全篇跨页简称收集与复合括号展开**：`collectAliasDefinitionSnippets` 基于发行人特征词扫描全篇括号/简称定义片段；`expandParentheticalAliases` 对已物理复开的引文自动拆解同一括号内的多项引号简称（如 `("GTB" or "the Group")` 中的 `GTB`）。
3. **跨页业务范围片段补充**：`collectScopeBusinessSnippets` 在前 25 页补充命中 `targetScope` 且含经营主体线索的原文片段（如 p2、p13、p17）。

在 `globetronics.pdf` 第 23 页执行实测（8 次调用，已知用量 58,948 token，**0 超时、0 Schema 错误**）：
- `docProfile.aliases` 完整抽出 `GTB@p11`、`GTB@p17`、`GTB@p34`、`GLOBETRONICS@p12` 等 10 项别名，且 `businessActivities` 覆盖第 2 页与第 13 页的先进封装/测试业务原文。
- `narrativeStages` 绑定通过数从 **2** 跃升至 **12**（`attribution` 拒收由 14 降至 8），最终核验保留 **7 条候选**（此前为 2 条）。
- **独立盲评**：**5/7 全维度准确、0 严重错误**（其余 2 条事实/身份/关系/证据均准确，仅因在金标中分别裁决为集团级 `background` 与 `unresolved` 而未计入），第 23 页唯一 `include` 金标命中由 **2/20 翻倍至 4/20**（未启图形通道）。[修复实跑回执](profile-alias-fix-globetronics-p23-live.json) · [独立盲评](profile-alias-fix-globetronics-p23-review.json)

## Holdout-02 全量 22 页三原语 + 图形通道集成重跑（`skipLegacyFreeExtraction: true`）

使用离线 Docling 批量导出 Holdout-02 全部 22 页 JSON，连同 `DocumentProfile`（8 份 PDF 全部成功提取，0 报错）、`GenericTableCompiler` 与 `figure`/`diagramRelations` 通道执行全量 22 页集成重跑（`197` 次模型调用，`194` 次已知用量共 `938,022` tokens，**22 页 0 页面级错误**，共产出 **161 条**候选；第三批保持隔离）：

- **3 组独立盲评汇总**：
  - 唯一基准命中：**51/175 (29.14%)**（`narrative` 17/108、`table` 31/64、`figure` 3/3），对比上一轮 22 页基线 `74/175 (42.29%)` 下降 23 条。
  - 全维度精确率：**127/161**（`fact` 155、`identity` 149、`relation` 145、`evidence` 161、`scope` 131），**严重错误 20 项**（其余 20 页均为 0 严重错误，全部集中于 2 张财务附注表）。
  - 分文件命中：`utac.pdf` **23/47**（`0` 严重错误，第 40 页气候风险表 `a:40:A01`–`A08` 完整命中）、`jcet.pdf` **13/62**（`0` 严重错误）、`globetronics.pdf` **7/20**（第 23 页升至 `7/20`、`0` 严重错误；第 73 页出现 `14` 项严重错误）、`unisem.pdf` **6/40**（第 223 页出现 `6` 项严重错误）、`hana.pdf` **2/5**（`0` 严重错误）、`shinko.pdf` **0/1**（`0` 严重错误）。
- **根因诊断**：
  1. **20 项严重错误全部来自 2 张财务附注表**：`globetronics.pdf:73` 固定资产附注表因 Docling 多级表头失配把 `Total` 行数字当成 `columnHeaders` 导致指标倒置（14 项）；`unisem.pdf:223` 递延税项附注表在同一张表内堆叠 `Group` 与 `Company` 两段同名行，表编译器未携带分段子标题导致 `Company` 行归属为 `Unisem`（6 项）。
  2. **召回下降主因**：`skipLegacyFreeExtraction: true` 关闭了旧确定性表/草稿编译链（如 `jcet.pdf:43` 由 18 条降至 4 条、`jcet.pdf:7` 降至 0、`unisem.pdf` 叙述与表格召回下降）。[22 页实跑回执](unified-development-three-primitives-live.json) · [22 页独立盲评](unified-development-three-primitives-review.json) · [22 页计分](unified-development-three-primitives-score.json)

## 通用表护栏与 3 页召回修复验证（`jcet:43`、`unisem:152`、`utac:70`）

完成两项通用结构护栏（[factory-docling-adapter.mjs](../../../src/core/factory-docling-adapter.mjs) 表内分段子标题 `sectionHeader` 传播；[factory-generic-table.mjs](../../../src/core/factory-generic-table.mjs) `hasCorruptedNumericHeaders` + `isExcludedFinancialTable` 拦截并离线验证全部 22 页 Docling JSON）与两项通用召回修复（通用表支持冒号/竖线分隔引文分段复开；[factory-grounded-narrative.mjs](../../../src/core/factory-grounded-narrative.mjs) 支持隐式发行人培训条目与 ESG 绩效高亮并保留 `externalLeadingSubject` 拦截），通过 `288/288` 单测。

在 3 张主要失分代表页（`jcet.pdf:43`、`unisem.pdf:152`、`utac.pdf:70`）执行实时编译（23 次调用，22 次已知用量共 `139,614` tokens，`0` 严重错误）：
- **`jcet.pdf:43`**：通用表 `quote_not_reopened` 拒收由 **18 降至 0**，`anchored` 由 **9 升至 22**（`batch 3` 核验触发 `DEADLINE_EXCEEDED`），最终产出 **11 条**候选（含叙述 4 + 表格 7），唯一金标命中由 **4 翻倍至 8**。
- **`unisem.pdf:152`**：产出 **3 条**候选，唯一金标命中由 **1 升至 2**。
- **`utac.pdf:70`**：叙述抽取提出 **8 条**且全部通过绑定（`anchored: 8`），但在独立核验阶段被拒收（`supported: 0`）。
- **独立盲评**：**13/14 全维度准确、0 严重错误**，唯一金标命中由此前 **5 升至 10**（`jcet:43` 8 条 + `unisem:152` 2 条）。[3 页召回修复回执](recall-fix-3page-live.json) · [独立盲评](recall-fix-3page-review.json)

## Holdout-02 全量 22 页三原语集成重跑 v2（含通用表护栏与召回修复）

应用 `utac.pdf:70` 核验日志定位的两处通用提示词校准（保留冒号引导培训条目结构；明确核验器在 `DocumentProfile` 主营业务已匹配封测时放行自身运营/EHS/ESG 实践）后，使用全部通用原语对 Holdout-02 22 页重新执行全量集成验证（`133` 次模型调用，`130` 次已知用量共 `617,779` tokens，产出 **118 条**候选，22 页 `0` 页面级错误；`globetronics:73`、`unisem:223`、`hana:172` 均已确定性跳过）：

- **3 组独立盲评汇总**：
  - 唯一基准命中：**72/175 (41.14%)**（较 v1 `51/175` 净增 **+21 条**），其中纯叙事 `34/108`（超越上一轮统一基线 `32/108`）、表格 `38/64`、图形 `0/3`（本轮 `globetronics:23` 图形通道未产出 3 条圈层图）。
  - 分文件命中：`utac.pdf` **31/47**（含第 29 页全量 Scope 3 与第 40 页气候风险）、`jcet.pdf` **19/62**、`unisem.pdf` **11/40**、`globetronics.pdf` **9/20**（`0` 严重错误）、`hana.pdf` **2/5**（`0` 严重错误）。
  - **严重错误**：由 v1 的 `20` 项降至 **`8` 项**，精确集中于 3 类可通用解决的结构问题：`inari.pdf:180` 员工期权激励（ESOS）表（`4` 项，属股权激励表非封测经营）、`jcet.pdf:43` 光伏表 `row_span=3` 合并单元格归属单厂（`2` 项）、`unisem:66` 与 `utac:29` 叙事 `object` 遗漏主指标词（各 `1` 项）。[v2 实跑回执](unified-development-three-primitives-v2-live.json) · [v2 独立盲评](unified-development-three-primitives-v2-review.json) · [v2 计分](unified-development-three-primitives-v2-score.json)

## 零严重错误专项修复与 4 页验证（`inari:180`、`jcet:43`、`unisem:66`、`utac:29`）

针对 v2 的 3 类严重错误实施纯通用修复并通过 `289/289` 单测及 22 页 Docling 离线复核：
1. [factory-generic-table.mjs](../../../src/core/factory-generic-table.mjs)：`isExcludedFinancialTable` 补充股权激励（`employees' share option scheme` / `esos`）与审计费表拦截，新增 `merged_row_subject_incomplete` 拦截单厂归属的垂直合并单元格数值。
2. [factory-docling-adapter.mjs](../../../src/core/factory-docling-adapter.mjs)：`doclingToTableGrids` 为垂直合并单元格自动聚合全部跨越行主体 `mergedRowHeaders`。
3. [factory-grounded-narrative.mjs](../../../src/core/factory-grounded-narrative.mjs)：`bind()` 拦截发行人空洞系动词叙述（`incomplete_spans`）。

在 `inari:180`、`jcet:43`、`unisem:66`、`utac:29` 执行 4 页实时验证（34 次调用，已知用量 `198,569` tokens，`0` 超时）：
- `inari.pdf:180` 两张 ESOS 表确定性跳过（`0` 候选、`0` 严重错误）；`unisem.pdf:66` 产出 `10` 条候选（`7` 唯一命中、`0` 严重错误）；`jcet.pdf:43` 光伏表 `mergedRowHeaders` 准确匹配三厂合并 `a:43:A23`–`A24`（`11` 唯一命中、`0` 表格严重错误）；`utac.pdf:29` 表格 `20/20` 全对（`21` 唯一命中）。
- 独立盲评在 51 条候选中确认 **`44/51` 全维度准确、唯一命中 `39` 条**；仅余 `7` 条叙述（`utac:29` 4 条、`jcet:43` 3 条）因模型把原句指标主语（如 `Scope 1 emissions`、`self-generated photovoltaic power`）替换为公司名并搭配 `increased by`/`reached`/`totaled`/`covers` 等动词导致指标词丢失。随后已将 `bind()` 护栏扩展至 `bareMetricOrPassiveAction` 并同步更新核验器提示词与单测拦截全部 `7/7` 用例。[4 页实跑回执](zero-errors-4page-live.json) · [4 页独立盲评](zero-errors-4page-review.json)

## Holdout-02 全量 22 页三原语集成重跑 v3（**0 严重错误**）

应用 `bareMetricOrPassiveAction` 护栏与全部通用表/文档档案/图文通道，对 Holdout-02 全量 22 页执行 v3 集成重跑（`133` 次模型调用，`132` 次已知用量共 `566,237` tokens，`22` 页 `0` 页面级错误，产出 **91 条**候选；`globetronics` 等财务/ESOS 表均已跳过）：
- **3 组独立盲评汇总**：
  - **严重错误：`0` 项**（`fact` **`91/91` (100%)**、`evidence` **`91/91` (100%)**、`identity` `87/91`、`relation` `87/91`、`scope` `73/91`，全维度准确 `67/91`）。
  - **唯一金标命中**：**`61/175 (34.86%)`**，其中表格 **`40/64`**（创 Holdout-02 历史新高，超越统一基线 `39/64`）、图形 **`3/3` (100%)**、叙述 `18/108`（因本轮 `globetronics` `DocumentProfile` 出现 1 次超时 `usageUnknown: 1` 且 `bareMetricOrPassiveAction` 拦截了部分未保留指标主语的叙述提议）。
  - **分文件命中**：`utac.pdf` **`25/47`**（`0` 严重错误）、`jcet.pdf` **`22/62`**（`0` 严重错误）、`unisem.pdf` **`10/40`**（`0` 严重错误）、`globetronics.pdf` **`3/20`**（`0` 严重错误）、`hana.pdf` **`1/5`**（`0` 严重错误）。[v3 实跑回执](unified-development-three-primitives-v3-live.json) · [v3 独立盲评](unified-development-three-primitives-v3-review.json) · [v3 计分](unified-development-three-primitives-v3-score.json)
