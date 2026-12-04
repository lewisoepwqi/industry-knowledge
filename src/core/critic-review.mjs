// src/core/critic-review.mjs — W9 对抗式 Critic 复核引擎（只读、确定性）
//
// 职责：
//   在候选 findings 进入人工审核前（或入库后）执行四维对抗检查，输出 criticNotes 辅助真人审阅，
//   降低人类专家盲从 AI 结论的风险：
//     1. 接地性：URL 可达与原文引文匹配；
//     2. 证据纪律：同源转述折叠、废止规则拦截、仅索引入口拦截；
//     3. 概念误用与过度外推：检测无边界全称断言及高频咨询概念混淆；
//     4. 冲突检测：与知识库已有主张做结构化矛盾扫描。

import { evaluateEvidenceDiscipline } from './gates.mjs'
import { classifyFindings } from './research-sediment.mjs'

const OVERGENERALIZATION_RE = /(所有企业|全行业都|一律|必然|绝对|全球领先|确定不用备案|保证上市|100%\s*合规)/
const CONCEPT_MISUSE_RULES = [
  {
    code: 'misuse_orphan_approval',
    re: /孤儿药.*(?:已获批上市|可以商业销售|证明疗效)/,
    message: '疑似混淆「孤儿药资格认定」与「药品上市许可/疗效证明」',
  },
  {
    code: 'misuse_payment_expense',
    re: /(?:累计付款|已支付金额).*(?:等于|即代表|等同于).*(?:研发费用|会计成本)/,
    message: '疑似混淆「现金付款」「会计费用」与「合同承诺」',
  },
  {
    code: 'misuse_uat_csv',
    re: /(?:UAT|用户验收测试).*(?:等同于|代替|证明完成).*(?:GxP|CSV|Part\s*11)/i,
    message: '疑似混淆「业务 UAT」与「GxP/CSV 受控系统验证」',
  },
  {
    code: 'misuse_benchmark_promise',
    re: /(?:米其林|标杆|灯塔工厂).*(?:因此|所以|必然).*(?:本项目|客户).*(?:达到|实现|缩至)/,
    message: '疑似将外部案例指标直接外推为本项目承诺结果',
  },
]

export function runCriticReview({
  db = null,
  workspaceId = null,
  findings = [],
  verifiedSnapshots = null,
} = {}) {
  const list = Array.isArray(findings) ? findings : []
  const findingsReport = []
  const criticNotes = []
  let hasBlocking = false
  let hasAttention = false

  // 1. 逐条检查接地性、证据纪律、概念误用与过度外推
  for (const [idx, item] of list.entries()) {
    const issues = []
    const snap = Array.isArray(verifiedSnapshots) ? verifiedSnapshots[idx] : null
    if (snap) {
      if (snap.fetchStatus && snap.fetchStatus !== 'fetched') {
        issues.push({
          severity: 'attention',
          code: 'source_unverified_fetch',
          message: `来源抓取状态为 ${snap.fetchStatus}，需人工打开原文核对`,
        })
      } else if (snap.verified === false) {
        issues.push({
          severity: 'blocking',
          code: 'quote_mismatch',
          message: '引文未能在已抓取原文中精确匹配，存在截断或幻觉风险',
        })
      }
    }

    const disc = evaluateEvidenceDiscipline([item])
    if (!disc.ok) {
      for (const issue of disc.issues) {
        issues.push({ severity: 'blocking', code: issue.code, message: issue.message })
      }
    }

    const statement = String(item?.statement ?? '')
    const overMatch = statement.match(OVERGENERALIZATION_RE)
    if (overMatch) {
      issues.push({
        severity: 'attention',
        code: 'overgeneralization',
        message: `陈述包含强绝对/全称措辞「${overMatch[0]}」，请核对适用范围与样本边界`,
      })
    }

    for (const rule of CONCEPT_MISUSE_RULES) {
      if (rule.re.test(statement)) {
        issues.push({ severity: 'blocking', code: rule.code, message: rule.message })
      }
    }

    if (issues.some(i => i.severity === 'blocking')) hasBlocking = true
    else if (issues.length > 0) hasAttention = true

    findingsReport.push({ index: idx, statement, issues })
    for (const issue of issues) {
      criticNotes.push({ index: idx, ...issue })
    }
  }

  // 2. 跨条同源转述检查
  const batchDisc = evaluateEvidenceDiscipline(list)
  if (batchDisc.duplicateLineageIds.length > 0) {
    hasAttention = true
    criticNotes.push({
      index: null,
      severity: 'attention',
      code: 'source_dependency',
      message: `批次内存在同源转述链（${batchDisc.duplicateLineageIds.join(', ')}），实际独立来源数仅 ${batchDisc.independentSourceCount}`,
    })
  }

  // 3. 结构化冲突扫描（若提供 db 与 workspaceId）
  const detectedConflicts = []
  if (db && workspaceId && list.length > 0) {
    const classified = classifyFindings({ db, workspaceId, findings: list })
    for (const [idx, entry] of classified.items.entries()) {
      if (entry.kind === 'contradiction') {
        hasAttention = true
        const matchIds = entry.matches.map(m => m.claimId).filter(Boolean)
        detectedConflicts.push({
          index: idx,
          statement: entry.finding.statement,
          subject: entry.structure.subject,
          predicate: entry.structure.predicate,
          value: entry.structure.value,
          period: entry.structure.period,
          conflictingClaimIds: matchIds,
        })
        criticNotes.push({
          index: idx,
          severity: 'attention',
          code: 'unresolved_conflict',
          message: `与已有主张（${matchIds.join(', ') || '同批次条目'}）在同一主体/维度/期间下数值或口径冲突`,
        })
      }
    }
  }

  const verdict = hasBlocking ? 'blocked' : hasAttention ? 'needs_human_attention' : 'pass'
  return {
    ok: !hasBlocking,
    verdict,
    independentSourceCount: batchDisc.independentSourceCount,
    findingsReport,
    criticNotes,
    detectedConflicts,
  }
}
