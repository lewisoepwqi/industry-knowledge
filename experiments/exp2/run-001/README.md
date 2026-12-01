# EXP2 run-001 — 通富微电真实 PDF 样本（首个可跑验收）

> 状态：**样本可运行；候选事实未核验、未发布**。本目录只登记通富微电一份披露文件中的一页证据，不构成行业结论。

## 1. 这份样本是什么

EXP1 曾把「通富微电无独立计划部」列为未验证线索：2025 半年报正文动态渲染，未取到全文。本样本改用深交所披露的 **2026 年度向特定对象发行 A 股股票募集说明书（注册稿）**，取到可直接解析的 PDF 全文。

| 项 | 值 |
|---|---|
| 披露平台 | 深圳证券交易所 |
| 披露日期 | 2026-06-05 |
| PDF 页数 | 164 |
| 目标页 | **PDF 第 35 页 = 印刷页 1-1-34** |
| 所在章节 | 四、主要业务模式、产品或服务的主要内容 →（一）公司主要业务模式 → **3、生产模式** |
| 文件大小 | 4,491,913 bytes |
| 文件 SHA-256 | `027af499b7c925cfa4b37561dcc15510d43b2760569632c3ed01dd3a1e48034d` |
| 目标页文本 SHA-256 | `0442ee2b85c1ef448064d62adbcc8e450167fff513cb33d28f1b9862eba8edb5` |
| 解析器 | 本地 `pdftotext -layout` 24.02.0，经 `src/providers/parser.mjs#parsePdfBuffer` |
| 权利 | public / local_copy / full_text（公开披露文件，仅作本地解析验收，不再分发） |

原文（印刷页 1-1-34）关键段落：

> 由于封测企业需针对客户的不同产品安排定制化生产，因此公司主要采用“以销定产”的生产模式。公司建立了一套完整的生产管理体系，公司业务中心负责归集客户封装测试产品的具体需求并制定滚动需求计划；运营中心根据业务中心的计划与各厂区共同制定月生产计划、周生产计划等具体生产安排；生管中心根据交货期要求对生产周期进行管理控制；制造部负责按生产计划进行生产，保证完成生产周期目标；其他部门负责配合制造部，以协助共同完成生产。

分工可拆成四段：

| 单元 | 披露所述职责 |
|---|---|
| 业务中心 | 归集客户封测产品具体需求，制定滚动需求计划 |
| 运营中心 + 各厂区 | 按业务中心计划，共同制定月生产计划、周生产计划等具体安排 |
| 生管中心 | 根据交货期要求，对生产周期进行管理控制 |
| 制造部 | 按生产计划生产，保证完成生产周期目标；其他部门配合 |

## 2. 候选事实（仅适用于通富微电）

| Claim | 内容 | 状态 |
|---|---|---|
| `claim:exp2_001.tongfu.c1` | 采用「以销定产」生产模式 | candidate / K1 |
| `claim:exp2_001.tongfu.c2` | 业务中心归集需求、制定滚动需求计划 | candidate / K1 |
| `claim:exp2_001.tongfu.c3` | 运营中心与各厂区共同制定月/周生产计划 | candidate / K1 |
| `claim:exp2_001.tongfu.c4` | 生管中心按交货期管理生产周期 | candidate / K1 |
| `claim:exp2_001.tongfu.c5` | 制造部执行计划、保证周期目标 | candidate / K1 |
| `claim:exp2_001.tongfu.c6` | 四单元分工的综合陈述 | candidate / K1 |

所有主张的 scope 都是 `scope:exp2_tongfu`（`enterprise=ent:tongfu`、`business_model=代工服务`〔候选归类；原文只写「以销定产」/按客户产品定制，未直接用「代工」一词〕、`valid_from=2026-06-05`）。`limitations` 明确写了单来源、不得外推行业、不得推断汇报线/编制/审批权。

## 3. 明确不主张什么

- **不主张**「通富微电没有独立计划部」——本页没有部门全集，不能证明不存在。
- **不主张**四个单元的汇报关系——文字顺序不是组织架构图。
- **不主张**「生管中心有权批准插单/延期」——原文只说「对生产周期进行管理控制」。
- **不主张**任何行业级规律——单家企业、单份披露、单页证据。

## 4. 留给访谈的问题

**Q-EXP2-TF-01：插单或延期时，谁有权批准改计划？**

该问题在 [interview-questions.md](interview-questions.md) 中登记为 `open`，并附追问、需索取材料与禁止推断清单。对应缺口 `G-EXP2-TF-01`（`insufficient_disclosure`，blocking）。

## 5. 怎么跑

PDF 按本地使用权限保存。需要复验时，从发行人披露获取原件并核对文件哈希，再运行本节命令。[深交所原件](https://disc.static.szse.cn/disc/disk03/finalpage/2026-06-05/b55ed89a-fa89-45b3-a299-4bb39651354a.PDF)

```bash
pdf=experiments/exp2/run-001/sources/tongfu-microelectronics-prospectus-2026-06-05.pdf
mkdir -p "$(dirname "$pdf")"
curl -fS --max-time 30 -o "$pdf" 'https://disc.static.szse.cn/disc/disk03/finalpage/2026-06-05/b55ed89a-fa89-45b3-a299-4bb39651354a.PDF'
printf '%s  %s\n' 027af499b7c925cfa4b37561dcc15510d43b2760569632c3ed01dd3a1e48034d "$pdf" | sha256sum -c
```


```bash
npm run exp2:sample
# 等价于 node tools/exp2-sample-check.mjs
```

脚本离线运行，依次校验：

1. PDF 存在，文件 SHA-256 与登记值一致；
2. `pdftotext` 能解析文本层，页数 164，第 35 页非空；
3. 第 35 页含「3、生产模式」与印刷页码 `1-1-34`；
4. 5 条证据的 `locator.page=35`，`quote_hash` 可复算，`verifyQuote` 逐字匹配；
5. 6 条候选事实均绑定 `ent:tongfu`，且不含插单/延期/审批权的推断；
6. 访谈问题存在且为 `open`，缺口登记存在。

手工复核哈希：

```bash
sha256sum experiments/exp2/run-001/sources/tongfu-microelectronics-prospectus-2026-06-05.pdf
pdftotext -layout -f 35 -l 35 experiments/exp2/run-001/sources/tongfu-microelectronics-prospectus-2026-06-05.pdf -
```

## 6. 首个真实解析验收发现

真实公告 PDF 的文本层会在中文词中间硬换行：

```
...生管中
心根据交货期要求...
```

原 `verifyQuote` 只把换行折成一个空格，导致「生管中心」永远匹配不上。已修正 `src/providers/parser.mjs`：空白两侧均为 CJK 字符/标点时去掉空白，拉丁词之间空格保留；并新增回归测试 `P3a-04: verifyQuote 折叠 CJK 词内换行，但保留拉丁词间空格`。

## 7. 文件

| 文件 | 用途 |
|---|---|
| [sample.json](sample.json) | 样本清单：来源、哈希、页码、验收命令与 guard |
| [snapshots/snap-exp2_001.tongfu.p35.json](snapshots/snap-exp2_001.tongfu.p35.json) | 快照元数据（文件哈希、全文哈希、目标页哈希、解析器） |
| [scope.json](scope.json) | 仅通富微电的 Scope（schema 可校验） |
| [evidence.jsonl](evidence.jsonl) | 5 条逐字证据（第 35 页） |
| [candidate-claims.jsonl](candidate-claims.jsonl) | 6 条候选事实（candidate / K1） |
| [gap-register.json](gap-register.json) | 缺口：审批权、汇报线、岗位、独立来源 |
| [interview-questions.md](interview-questions.md) | 访谈问题 Q-EXP2-TF-01 等 |
| [sources/](sources/) | 深交所原始 PDF（4.5 MB） |

## 8. 下一步

1. 用 Q-EXP2-TF-01 访谈补审批权；取得授权矩阵/组织图前保持 gap。
2. 补第二独立来源（年报、官网、访谈），满足 EXP2「高影响组织结论至少 2 条独立来源」。
3. 把本样本接入 EXP2 多企业对照（钜芯、气派、华润微、长电/华天），检验 H-EXP2-1，不把通富一家的分工当行业模式。
4. 如需发布，走真人审核通道；当前 6 条均为 candidate，不进 release。