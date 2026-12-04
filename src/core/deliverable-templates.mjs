// src/core/deliverable-templates.mjs — W10 三类咨询交付物标准模板编排器
import { exportDrl, listBoundaryCards, listConflicts } from './methodology.mjs'
import { queryEntityGraph } from './entity-graph.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

const DELIVERABLE_TEMPLATES = Object.freeze({
  knowledge_handbook: {
    id: 'knowledge_handbook',
    label: '行业与专业知识手册（第三册风格）',
    description: '包含核心已核实知识主张、概念边界/反误区矩阵与适用条件声明。',
  },
  diagnostic_analysis: {
    id: 'diagnostic_analysis',
    label: '对标诊断与重点难点分析（第一册风格）',
    description: '包含事实基线、实体关系底图、口径冲突台账与对外转化禁区提醒。',
  },
  interview_drl_pack: {
    id: 'interview_drl_pack',
    label: '首轮访谈与资料核验包（DRL）',
    description: '由未关闭冲突台账与研究缺口自动生成资料请求清单与访谈核验问题。',
  },
})

function loadClaims(db, workspaceId, claimIds = null) {
  if (Array.isArray(claimIds) && claimIds.length > 0) {
    const ph = claimIds.map(() => '?').join(',')
    return db.prepare(`
      SELECT c.claim_id, c.lifecycle_status, c.revision, cr.expression_json
        FROM claims c JOIN claim_revisions cr ON cr.claim_id=c.claim_id AND cr.revision=c.revision
       WHERE c.workspace_id=? AND c.claim_id IN (${ph})
    `).all(workspaceId, ...claimIds)
  }
  return db.prepare(`
    SELECT c.claim_id, c.lifecycle_status, c.revision, cr.expression_json
      FROM claims c JOIN claim_revisions cr ON cr.claim_id=c.claim_id AND cr.revision=c.revision
     WHERE c.workspace_id=? AND c.lifecycle_status='published'
     ORDER BY c.updated_at DESC LIMIT 50
  `).all(workspaceId)
}

function claimText(row) {
  try {
    const expr = JSON.parse(row.expression_json || '{}')
    return expr.text || expr.statements?.[0] || row.claim_id
  } catch {
    return row.claim_id
  }
}

export function composeDeliverableFromTemplate({
  db,
  workspaceId,
  templateId,
  title,
  subtitle = '',
  claimIds = null,
}) {
  if (!DELIVERABLE_TEMPLATES[templateId]) {
    throw err('INVALID_ARGUMENT', `未知模板: ${templateId}`)
  }
  const heading = String(title || DELIVERABLE_TEMPLATES[templateId].label).trim()
  const claims = loadClaims(db, workspaceId, claimIds)
  const citedClaimIds = claims.map(c => c.claim_id)
  const boundaries = listBoundaryCards({ db, workspaceId })
  const conflicts = listConflicts({ db, workspaceId, status: 'open' })
  const graph = queryEntityGraph({ db, workspaceId, includePending: false })
  const drl = exportDrl({ db, workspaceId, format: 'markdown' })

  const lines = [`# ${heading}`, '']
  if (subtitle) lines.push(`> ${subtitle}`, '')

  if (templateId === 'knowledge_handbook') {
    lines.push('## 01 核心事实与规则基线', '')
    lines.push('> 结论：本手册仅汇集带原文证据的主张与专业边界，不替代律师、审计师、税务师或 QA 专业意见。', '')
    if (claims.length === 0) {
      lines.push('- 暂无已发布主张，请先完成研究与人工审核。', '')
    } else {
      for (const c of claims) {
        lines.push(`- **[${c.claim_id}]** ${claimText(c)}`)
      }
      lines.push('')
    }
    lines.push('## 02 概念边界与常见误区（应当理解为 / 不能理解为）', '')
    if (boundaries.length === 0) {
      lines.push('- 暂未登记边界知识卡。', '')
    } else {
      lines.push('| 概念 | 应当理解为 | 不能理解为 | 适用条件 | 专业签认角色 |')
      lines.push('|---|---|---|---|---|')
      for (const b of boundaries) {
        lines.push(`| ${b.concept} | ${b.shouldUnderstandAs} | ${b.mustNotUnderstandAs} | ${b.applicableCondition ?? '—'} | ${b.requiredSignoffRole ?? '—'} |`)
      }
      lines.push('')
    }
  } else if (templateId === 'diagnostic_analysis') {
    lines.push('## 01 事实基线与证据引用', '')
    lines.push('> 结论：以下基线均源自可定位证据；未核实口径已列入冲突台账，需由对应专业人士复核确认。', '')
    for (const c of claims) {
      lines.push(`- **[${c.claim_id}]** ${claimText(c)}`)
    }
    lines.push('')
    lines.push('## 02 实体与业务关系底图', '')
    if (graph.edges.length > 0) {
      lines.push('```mermaid', graph.mermaid, '```', '')
    } else {
      lines.push('- 暂未建立实体关系边。', '')
    }
    lines.push('## 03 口径冲突与待决台账', '')
    if (conflicts.length === 0) {
      lines.push('- 当前无未关闭口径冲突。', '')
    } else {
      lines.push('| 主题 | 口径A | 口径B | 所需原始资料 | 责任/复核角色 |')
      lines.push('|---|---|---|---|---|')
      for (const cf of conflicts) {
        lines.push(`| ${cf.topic} | ${cf.sideASummary} | ${cf.sideBSummary} | ${(cf.requiredArtifacts || []).join('；') || '待定'} | ${cf.ownerRole ?? '待定'} |`)
      }
      lines.push('')
    }
  } else {
    lines.push(drl.markdown, '')
  }

  return {
    templateId,
    title: heading,
    markdown: lines.join('\n'),
    claimIds: citedClaimIds,
    counts: {
      claims: claims.length,
      boundaries: boundaries.length,
      openConflicts: conflicts.length,
      graphEdges: graph.edges.length,
    },
  }
}
