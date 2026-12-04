// src/core/research-planner.mjs — W9 多视角研究规划器（借鉴 STORM Persona + 咨询六视角事实包）
//
// 目标：避免单一关键词扁平检索；按行业 playbook 自动生成多角色核查问题树与边界防误区提醒。

const RESEARCH_PLAYBOOKS = Object.freeze({
  biotech_pre_ipo: {
    id: 'biotech_pre_ipo',
    label: '生物医药 / 跨境 Pre-IPO',
    perspectives: [
      {
        role: '治理与资本市场顾问',
        focus: '发行主体、上市路径（18A/FPI）、跨境备案双条件与股权/合资权利',
        questionTemplate: q => `围绕「${q}」：拟上市主体、股权控制链、主要经营地与境外上市备案/交易所规则边界是什么？`,
      },
      {
        role: '财务与资金内控顾问',
        focus: '现金跑道、合同承诺/预付/应计桥接、研发核算口径与合并边界',
        questionTemplate: q => `围绕「${q}」：同类企业研发费用归集、临床外包预提与现金流预测口径如何区分？`,
      },
      {
        role: '研发、临床与质量（GxP）专家',
        focus: '适应症分层、临床终点可比性、CMC/可比性、COI/COC 与申办方监督',
        questionTemplate: q => `围绕「${q}」：关键监管节点（IND/BLA/孤儿药）、制造与质量放行边界有哪些常见误读？`,
      },
      {
        role: 'IP 与跨境数据合规顾问',
        focus: 'IP 权利链/DEMPE、个人隐私/人类遗传资源/美国数据规则与系统验证（CSV/Part 11）',
        questionTemplate: q => `围绕「${q}」：核心 IP 权属与双向跨境数据访问涉及哪些现行官方法规与版本变更？`,
      },
    ],
    boundaryChecks: [
      '区分「孤儿药资格/IND 获准」与「商业上市许可」',
      '区分「付款现金流」「会计费用」与「合同未履约承诺」',
      '区分「UAT 业务验收」与「GxP/CSV 受控系统验证」',
      '核验外部规则现行版本与废止状态，不以二手摘要替代官方正文',
    ],
  },
  manufacturing_process_governance: {
    id: 'manufacturing_process_governance',
    label: '制造业流程体系与端到端治理',
    perspectives: [
      {
        role: '流程架构师',
        focus: 'L1–L4 层级语义、端到端主线（IPD/LTC/ITR/ITSM）与源条目映射',
        questionTemplate: q => `围绕「${q}」：标杆企业如何划分管理域归属与端到端价值流，避免按部门/SKU 复制流程？`,
      },
      {
        role: '产供销与制造运营顾问',
        focus: '多工序/批次追溯、模具设备产能约束、插单重承诺与试制库存处置',
        questionTemplate: q => `围绕「${q}」：制造约束如何联动订单承诺、物料质量状态与跨基地技术转移？`,
      },
      {
        role: '财务信用与风控顾问',
        focus: '交易变体（配套/替换/外销/寄售）、信用双检查与物账款质闭环',
        questionTemplate: q => `围绕「${q}」：信用放行、合同结算事件与售后理赔扣款如何防止物账款质脱节？`,
      },
      {
        role: '业务-IT 与数据语义顾问',
        focus: '对象唯一 ID、状态机语义一致性、发布运维接收与主数据治理',
        questionTemplate: q => `围绕「${q}」：多系统（ERP/MES/PLM/CRM）间对象状态与权威数据源如何对齐？`,
      },
    ],
    boundaryChecks: [
      '区分「外部灯塔/标杆结果」与「流程咨询可单独承诺的收益」',
      '区分「结构目录校验」「设计认可」「真实运行验证」与「合同验收」',
      '保留原始架构编号与来源页码，不静默覆盖或删除同码异义记录',
    ],
  },
  general_benchmark: {
    id: 'general_benchmark',
    label: '通用行业机制与同行对标',
    perspectives: [
      {
        role: '行业机制研究员',
        focus: '商业模式驱动、价值链约束与可比同行口径',
        questionTemplate: q => `围绕「${q}」：行业核心经营机制与可比企业的业务模式差异是什么？`,
      },
      {
        role: '组织与流程治理顾问',
        focus: '组织定位、汇报关系、关键决策门禁与例外控制',
        questionTemplate: q => `围绕「${q}」：可比企业在组织职能设置、关键控制点与权责边界上的公开实践有哪些？`,
      },
      {
        role: '规则与风险复核员',
        focus: '现行监管/准则约束、公开披露盲区与反例边界',
        questionTemplate: q => `围绕「${q}」：哪些结论受限于公开披露口径，必须留待客户原件或访谈补证？`,
      },
    ],
    boundaryChecks: [
      '区分「企业事实」「外部规则」与「顾问方法假设」',
      '同源转述不增加独立证据权重',
      '单企业案例不得外推为全行业通行结论',
    ],
  },
})

function inferPlaybook(question = '', scopeHint = '') {
  const text = `${question} ${scopeHint}`.toLowerCase()
  if (/(biotech|car-t|cgt|gmp|gcp|18a|fda|nmpa|临床|管线|生物医药|免疫|人遗|ipo)/i.test(text)) {
    return 'biotech_pre_ipo'
  }
  if (/(ipd|ltc|itr|itsm|l1|l4|流程体系|流程治理|轮胎|制造|排产|mes|供应链|三包)/i.test(text)) {
    return 'manufacturing_process_governance'
  }
  return 'general_benchmark'
}

export function buildResearchPlan({ question, scopeHint = '', playbook = null } = {}) {
  const q = String(question ?? '').trim()
  const key = playbook && RESEARCH_PLAYBOOKS[playbook] ? playbook : inferPlaybook(q, scopeHint)
  const spec = RESEARCH_PLAYBOOKS[key]
  return {
    playbook: spec.id,
    playbookLabel: spec.label,
    perspectives: spec.perspectives.map((p, idx) => ({
      slotId: `plan-p-${idx + 1}`,
      role: p.role,
      focus: p.focus,
      subQuestion: p.questionTemplate(q),
    })),
    suggestedBoundaryChecks: [...spec.boundaryChecks],
  }
}
