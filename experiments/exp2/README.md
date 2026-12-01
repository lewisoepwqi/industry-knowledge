# EXP2 — 行业知识纵向深化（半导体封测 · 生产运营与计划）

> 状态：研究规格已冻结；首个真实 PDF 样本已可运行；尚无 published release。

## 目录

| 文件 | 用途 |
|---|---|
| [research-spec.md](research-spec.md) | EXP2 研究规格（知识链、样本设计、覆盖率、假设检验、验收标准） |
| [research-spec.json](research-spec.json) | 机器可读的 ResearchSpec（slots / budget / review policy） |
| [run-001/](run-001/README.md) | **首个真实样本**：通富微电 2026 年募集说明书第 35 页（印刷页 1-1-34）「生产模式」分工 |

## 首个真实样本

- 来源：深交所披露的《通富微电 2026 年度向特定对象发行 A 股股票募集说明书（注册稿）》，2026-06-05。
- 文件 SHA-256：`027af499b7c925cfa4b37561dcc15510d43b2760569632c3ed01dd3a1e48034d`
- 页码：PDF 第 35 页 = 印刷页 1-1-34。
- 产出：5 条逐字证据 + 6 条仅适用于通富微电的 candidate claim（K1）+ 缺口/访谈问题。
- 验收：

```bash
npm run exp2:sample
# 等价于 node tools/exp2-sample-check.mjs
```

## 边界

- 本样本只证明通富微电一份披露中的分工表述；不证明「没有独立计划部」、不证明汇报线/编制、不证明审批权。
- 「插单或延期时，谁有权批准改计划？」只作为访谈问题（Q-EXP2-TF-01），不得从披露推断。
- 行业级结论需要 EXP2 多企业对照与反例；当前 6 条 claim 均为 candidate，不进 release。