# K02 Holdout-03 当前代码重跑封存输出：独立只读质量评阅

- 日期：2026-12-04
- 运行目录：`/tmp/opencode/k02-holdout03-rerun-20261204-historical-method`
- 封存输出 SHA-256：`e202c39c3ab7e80d32e890fc7b6317cca82731711ca61c72cc1a4a10efe151c3`
- 金标 SHA-256：`3208389f63f517af10603865aaa39e4561f1d8021970931f3b7800549810f27e`
- 评阅范围：封存输出中的全部 **67 条候选**；`compiled.json` 的 17 页结果与封存页逐对象一致。
- 方法：逐条读取候选，使用 `pdftotext -layout` 和 120dpi 页面渲染复开指定 PDF 物理页；封存后才读取金标，仅用于匹配，不调参、不回写。

## 汇总

| 指标 | 数量 | 比例 |
|---|---:|---:|
| 候选总数 | 67 | 100% |
| 严重错误 | 12 | 17.9% |
| 全维度准确（事实/主体/关系/范围/证据复开） | 50 | 74.6% |
| 证据复开 | 67 | 100.0% |
| 主体/关系/范围三项准确 | 52 | 77.6% |
| 唯一金标命中 | 32 | 47.8% |

另有 38 条至少命中1条 include 金标，其中 6 条命中多条，故不计唯一命中；29 条无正确 include 命中。

### 分层

| 层 | 候选 | 严重错误 | 全维度准确 | 证据复开 | 主体/关系/范围准确 | 唯一金标命中 |
|---|---:|---:|---:|---:|---:|---:|
| table | 67 | 12 | 50 | 67 | 52 | 32 |
| narrative | 0 | 0 | 0 | 0 | 0 | 0 |
| figure | 0 | 0 | 0 | 0 | 0 | 0 |

本次 67 条候选全部为 `table`；`narrative` 与 `figure` 分母为0，不计算比例。

## Cohu 第44页 ETIMEDOUT（单独记录）

封存页 `cohu.pdf:44` 的错误为 `spawnSync pdfimages ETIMEDOUT`，候选数为0。该页有4条 include 金标，但本次不对其运行结果、召回或准确率作任何推断；不计入上述67条候选分母。

## 严重错误明细

| # | 位置 | 严重类型 | 裁决理由 |
|---:|---|---|---|
| 16 | besi.pdf:p43 | 数值/方向错误 | 原表 82% 位于 % 2025/2024 列，是 2025 值 1,315 相对 2024 值 1,604 的表示值（约下降18%），不是同比增加/变化 82%。候选的 Year-over-year change 造成方向性误读。 |
| 21 | besi.pdf:p43 | 数值/方向错误 | 原表 97% 是 624/643 的 2025/2024 表示值（约下降3%），不是同比变化 97%。候选关系名造成方向性误读。 |
| 25 | cohu.pdf:p61 | 范围边界错误 | 销售阈值原文同时要求 >2% 年营收且发生概率 ≥75%；候选归一化陈述只保留 2%，遗漏概率条件，单独阅读会把不完整阈值当作完整定义。 |
| 26 | cohu.pdf:p61 | 范围边界错误 | 成本阈值原文同时要求 >2% 年运营开支且发生概率 ≥75%；候选归一化陈述只保留 2%，遗漏概率条件，单独阅读会把不完整阈值当作完整定义。 |
| 35 | kyec.pdf:p139 | 主体/范围错误 | 消除过度工时位于 Suppliers 目标组行；候选归为 KYEC 自身的人权关注事项，丢失供应商及其供应商范围。 |
| 36 | kyec.pdf:p139 | 主体/范围错误 | Annually 是 Suppliers 行“消除过度工时”的审核频次；候选归为 KYEC 自身审核频次，主体与范围均错。 |
| 38 | kyec.pdf:p139 | 主体/范围错误 | More concerned 是 Suppliers 行“消除过度工时”的风险水平；候选归为 KYEC 一般风险水平，丢失供应商和具体议题限定。 |
| 44 | kyec.pdf:p139 | 主体/范围错误 | 该机制位于 Suppliers 行“Corporal Punishment and Disciplinary Actions”；候选归为 KYEC 一般机制，丢失供应商和具体议题范围。 |
| 45 | kyec.pdf:p139 | 主体/范围错误 | 废水排放行的 Target 是 Local community residents；候选归为 KYEC 自身一般人权关注事项，丢失社区目标组，构成主体/范围错误。 |
| 48 | kyec.pdf:p139 | 数值/关系错误 | Low 后的 1. 2. 3. 来自相邻 Mitigation and Remedial Measures 列，不是风险等级的一部分；且未绑定废水/废弃物议题，造成数值与关系污染。 |
| 56 | kyec.pdf:p139 | 数值/关系错误 | Low 后的 1. 2. 3. 4. 来自相邻废弃物措施列，不是风险等级的一部分；候选把列串扰带入风险值。 |
| 60 | kyec.pdf:p139 | 数值/关系错误 | 中 后的 1. 2. 3. 来自相邻噪声措施列，不是风险等级的一部分；且候选丢失 Local community residents 目标组，造成数值与范围错误。 |

## 主要质量问题

1. **Besi 第43页比率方向误读**：`% 2025/2024` 是表示值而非变化率。82% 对应约下降18%，97% 对应约下降3%；候选16、21写成 year-over-year change。
2. **Cohu 第61页阈值条件丢失**：销售/成本 2% 阈值都必须同时满足 ≥75% 发生概率；候选25、26的归一化陈述遗漏该条件。
3. **KYEC 第139页合并单元格上下文丢失**：供应商行的议题、审核频次和风险被归为 KYEC 自身；社区行的废水议题被归为 KYEC 一般议题。候选35、36、38、44、45受影响。
4. **KYEC 第139页列串扰**：风险值后的 `1. 2. 3.` / `1. 2. 3. 4.` 来自相邻措施列，不是风险等级；候选48、56、60受影响。
5. **歧义但非严重**：候选46、47、59没有绑定具体议题，同一文本在废水、废弃物、噪声行重复，关系与范围不可唯一确定。
6. **准确但离靶**：KYEC 第152页6条 GRI 索引元数据可在页内复开，但金标无对应 include 事实；另有多条背景/非纳入信息。

## 全部67条裁决表

图例：维度顺序为“事实/主体/关系/范围/复开”，1=正确，0=错误；金标仅列正确 include 命中。

| # | 位置 | 裁决 | 严重 | 维度 | 正确金标命中 |
|---:|---|---|---:|---|---|
| 1 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A12 |
| 2 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A11 |
| 3 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A14 |
| 4 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A13 |
| 5 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A15 |
| 6 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A16, b:8:A06 |
| 7 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A19 |
| 8 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A18 |
| 9 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A21 |
| 10 | besi.pdf:p8 | accept | 否 | 1/1/1/1/1 | a:8:A20 |
| 11 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A12 |
| 12 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A13 |
| 13 | besi.pdf:p43 | accurate_off_target | 否 | 1/1/0/1/1 | — |
| 14 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A25 |
| 15 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A26 |
| 16 | besi.pdf:p43 | reject_severe | 是 | 0/1/0/1/1 | — |
| 17 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A28 |
| 18 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A29 |
| 19 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A40 |
| 20 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A41 |
| 21 | besi.pdf:p43 | reject_severe | 是 | 0/1/0/1/1 | — |
| 22 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A43 |
| 23 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A44 |
| 24 | besi.pdf:p43 | accept | 否 | 1/1/1/1/1 | a:43:A50 |
| 25 | cohu.pdf:p61 | reject_severe | 是 | 0/1/0/0/1 | — |
| 26 | cohu.pdf:p61 | reject_severe | 是 | 0/1/0/0/1 | — |
| 27 | cohu.pdf:p61 | accept | 否 | 1/1/1/1/1 | a:61:A04, a:61:A05 |
| 28 | cohu.pdf:p61 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 29 | cohu.pdf:p61 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 30 | formfactor.pdf:p41 | accept | 否 | 1/1/1/1/1 | a:41:A01 |
| 31 | formfactor.pdf:p41 | accept | 否 | 1/1/1/1/1 | a:41:A02 |
| 32 | formfactor.pdf:p41 | accept | 否 | 1/1/1/1/1 | a:41:A03 |
| 33 | formfactor.pdf:p41 | accept | 否 | 1/1/1/1/1 | a:41:A04 |
| 34 | formfactor.pdf:p41 | accept | 否 | 1/1/1/1/1 | a:41:A05 |
| 35 | kyec.pdf:p139 | reject_severe | 是 | 0/0/1/0/1 | — |
| 36 | kyec.pdf:p139 | reject_severe | 是 | 0/0/1/0/1 | — |
| 37 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A08 |
| 38 | kyec.pdf:p139 | reject_severe | 是 | 0/0/1/0/1 | — |
| 39 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | b:139:A04 |
| 40 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | — |
| 41 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A03 |
| 42 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A07 |
| 43 | kyec.pdf:p139 | accept_with_minor_repair | 否 | 0/1/1/1/1 | a:139:A09, a:139:A10, a:139:A11 |
| 44 | kyec.pdf:p139 | reject_severe | 是 | 0/0/1/0/1 | — |
| 45 | kyec.pdf:p139 | reject_severe | 是 | 0/0/1/0/1 | — |
| 46 | kyec.pdf:p139 | reject_ambiguous | 否 | 1/1/0/0/1 | — |
| 47 | kyec.pdf:p139 | reject_ambiguous | 否 | 1/1/0/0/1 | — |
| 48 | kyec.pdf:p139 | reject_severe | 是 | 0/1/0/0/1 | — |
| 49 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A16, a:139:A17, a:139:A18 |
| 50 | kyec.pdf:p139 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 51 | kyec.pdf:p139 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 52 | kyec.pdf:p139 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 53 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A31 |
| 54 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A30 |
| 55 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A32 |
| 56 | kyec.pdf:p139 | reject_severe | 是 | 0/1/1/1/1 | — |
| 57 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A19, a:139:A20, a:139:A21, a:139:A22 |
| 58 | kyec.pdf:p139 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 59 | kyec.pdf:p139 | reject_ambiguous | 否 | 1/1/0/0/1 | — |
| 60 | kyec.pdf:p139 | reject_severe | 是 | 0/1/1/0/1 | — |
| 61 | kyec.pdf:p139 | accept | 否 | 1/1/1/1/1 | a:139:A23, a:139:A24, a:139:A25 |
| 62 | kyec.pdf:p152 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 63 | kyec.pdf:p152 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 64 | kyec.pdf:p152 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 65 | kyec.pdf:p152 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 66 | kyec.pdf:p152 | accurate_off_target | 否 | 1/1/1/1/1 | — |
| 67 | kyec.pdf:p152 | accurate_off_target | 否 | 1/1/1/1/1 | — |

完整逐条理由、锚点、错误分类和金标匹配见运行目录 `independent-review.json`。
