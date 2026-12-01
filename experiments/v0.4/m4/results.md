# M4 四组实跑与盲评记录

四组均提交一页组织简报和七个留出题，已核对输出所引的文档编号和物理页均在其实际可用材料中。该项校验确认可复开位置；事实语义、适用性与顾问价值的评价另见解盲结果。初步建议是试行跨厂协调集中、厂内排产留厂，先确定急单和调整权限，走可撤回试点。[一页决策简报](decision-brief.md)。匿名盲评包在本地保存。

| 组 | 实际运行 | 在线耗时 | 模型用量 |
|---|---|---:|---:|
| A 通用深度研究 | 真实搜索 6 次，受控下载成功 4 份、失败 2 份；按获得的公开原件作答 | 113.1 秒 | 2 次，46,532 Token |
| B 普通文档 RAG | 同六份原件，块级 BM25 检索 | 29.6 秒 | 1 次，17,685 Token |
| C Industry Knowledge Engine | 同六份原件，冻结 r3，先过 Scope 与证据充分性判定；7 题内正式复用 0 条 | 31.0 秒 | 1 次，22,512 Token |
| D 零编译原页取证 | 同六份原件，词面检索和物理页定位 | 20.0 秒 | 1 次，18,771 Token |

B/C/D 同模型、语料权限与两次模型调用上限，如实采用不同检索策略。A 是实际通用检索、抓取与综合工作流。其公开发现材料不同，耗时纳入原始搜集时间。各组实测时延只描述本次。人工评阅工时及货币费用暂无数据。[机器验收及账本](execution-summary.json)

首轮 B 的输出被简报引用列表和标识格式校验拦截。将所有组的题目编号、决策编号和简报可综合各题已展示页面的规则明确后，用相同题目、模型和材料重跑四组。逐题引用范围继续按各题实际材料检查。A 重跑沿用首轮真实发现的原件，未重复搜索。首轮用量与格式失败单列在执行摘要。[检索与引用负例](retrieval-red.tap) · [检索与引用通过](retrieval-green.tap)

颀中科技是未进入 r3 的留出企业，使用上交所申报稿物理页 133；华润微业务原型对照使用 2024 年报物理页 14、16。其他题覆盖气派、钜芯、通富的范围、迁移、拒答和表面冲突。对六份原件的 8 个判据逐字定位均成功。[题目及评分基准](cases.json) · [原件核对](gold-verification.json) · [留出原件说明](holdout-source.md)

## 复现与盲评

```bash
bash experiments/v0.4/m4/run-study.sh "$IK_M3_DIR" "$IK_PDF_DIR" "$IK_MODEL_PATCH"
bash experiments/v0.4/m4/run-study.sh "$IK_M3_DIR" "$IK_PDF_DIR" "$IK_MODEL_PATCH" "$IK_PILOT_DIR/output/A-discovery.json"
node experiments/v0.4/m4/gold-check.mjs "$IK_PDF_DIR"
node experiments/v0.4/m4/audit.mjs "$IK_FINAL_DIR" "$IK_PILOT_DIR"
node experiments/v0.4/m4/blind-pack.mjs "$IK_FINAL_DIR/output" "$IK_REVIEW_DIR" "$IK_PRIVATE_MAP"
npm run check
```

DSH 0.2.2-rc.5、Node 24.19.0，实际模式为隔离 `ik-poc` 且禁用 HMR。[版本与原件指纹](study.sha256) · [工程检验输出](check.txt)

盲评包内包括随机编号稿件、公共原件核对基准和空评分表。向独立顾问提供盲评包即可，组别映射保留在包外。评阅结束后才解盲并比较质量、严重错误和成本。已收到并保留一份完整评分表。解盲汇总与成本对照见 [盲评结果](blind-score-analysis.md)；客户业务收益尚未验证。

原始提示材料、初轮与最终模型答卷、评分原表和解盲映射均在本地保存。仓库记录运行指纹、方法与脱敏汇总。
