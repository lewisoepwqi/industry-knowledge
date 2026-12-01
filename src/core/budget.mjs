// src/core/budget.mjs — P2a-03 预算账本（seam：createBudgetLedger）
//
// 权威：contracts/budget.md §3（预留/结算/三层额度/超预留/unknown）+ Q5/Q6/Q7 裁决（adr/0009）。
// 账本表：budget_ledger_v2（P1.1 三层）。001 的 budget_ledger 为 legacy，本模块不使用。
//
// 三条硬规则（不得放宽）：
//   1. committed_total = Σ max(reserved, coalesce(settled,0))；超发判定用它，不用 settled_total。
//   2. 允许 settled > reserved；超层额度 → 记 budget_overdraft 事件 + 停止派发，但不回滚已完成工作。
//   3. unknown 用量按 reserved 保守计入，并在 usage() 的 budget_mode 中披露。
//
// 三层额度：run / unit 由迁移 004 的触发器在 DB 层强制（commit_total 口径）；
//          workspace 层在 spec 中无权威额度来源 → 由调用方经 policy 传入 workspaceLimits，
//          本模块在应用层校验；未传则不校验 workspace 层（已在迁移 004 注释与本文件登记为缺口）。
// 纪律：所有写操作在 BEGIN IMMEDIATE 单事务内完成（DR-M13 原子校验）。

import { appendEvent } from './store.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

// subject → 限额键（run 层/unit 层/policy 层共用命名）
const LIMIT_KEY = {
  search: 'search_calls',
  fetch: 'fetch_attempts',
  agent_invocation: 'agent_invocations',
  llm_call: 'model_calls', // 由模型流入口在每次派发前预留
  token: 'tokens',
  verifier_round: 'verifier_rounds',
  cost: 'cost',
}

const RUN_LIMIT_FIELD = {
  search_calls: 'max_search_calls',
  fetch_attempts: 'max_fetch_attempts',
  agent_invocations: 'max_agent_invocations',
  model_calls: 'max_model_calls',
  tokens: 'max_input_output_tokens',
  verifier_rounds: 'max_verifier_rounds',
  cost: 'max_cost',
}

const UNIT_LIMIT_FIELD = {
  search_calls: 'search_calls',
  fetch_attempts: 'fetch_attempts',
  agent_invocations: 'agent_invocations',
  tokens: 'tokens',
  verifier_rounds: 'verifier_rounds',
}


/**
 * 独立可复用的「超期预留回收」（P2a-08 recovery 与 createBudgetLedger.reapExpired 共用）。
 * reserved 且 expires_at<=now → expired_unknown，settled=reserved（保守），usage_known=0，并记事件。
 */
export function reapExpiredLedgerRows(db, { workspaceId, now }) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const rows = db.prepare(`SELECT ledger_id, run_id, unit_id, subject, reserved_amount FROM budget_ledger_v2
                              WHERE workspace_id=? AND status='reserved' AND expires_at IS NOT NULL AND expires_at <= ?`).all(workspaceId, now)
    for (const r of rows) {
      db.prepare(`UPDATE budget_ledger_v2 SET status='expired_unknown', settled_amount=reserved_amount, settled_at=?, usage_known=0 WHERE ledger_id=?`)
        .run(now, r.ledger_id)
      db.prepare(`INSERT INTO events(event_id,workspace_id,seq,run_id,unit_id,event_type,actor,actor_type,payload_json,recorded_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?)`).run(
        `event:expired_unknown.${r.ledger_id.replace(/[:.]/g, '_')}`, workspaceId,
        db.prepare('SELECT COALESCE(MAX(seq),0)+1 s FROM events WHERE workspace_id=?').get(workspaceId).s,
        r.run_id, r.unit_id, 'budget_expired_unknown', 'core', 'system',
        JSON.stringify({ ledgerId: r.ledger_id, subject: r.subject, settled: r.reserved_amount }), now,
      )
    }
    db.exec('COMMIT')
    return rows.length
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
    throw e
  }
}

export function createBudgetLedger({ db, workspaceId, clock = () => new Date().toISOString() }) {
  /** 读 run 层额度（含 token/agent_invocations 的 json_extract 回退）。 */
  function runLimits(runId) {
    const row = db.prepare(`
      SELECT l.max_search_calls, l.max_fetch_attempts, l.max_model_calls, l.max_verifier_rounds,
             json_extract(rs.budget_json,'$.max_input_output_tokens') AS max_input_output_tokens,
             json_extract(rs.budget_json,'$.max_agent_invocations')  AS max_agent_invocations,
             json_extract(rs.budget_json,'$.max_cost')               AS max_cost
        FROM v_run_budget_limits l
        JOIN runs r ON r.run_id = l.run_id
        JOIN research_specs rs ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision
       WHERE l.run_id = ?`).get(runId)
    if (!row) throw err('RUN_NOT_FOUND', `run ${runId} 无预算限额（spec 未冻结？）`)
    return {
      search_calls: row.max_search_calls,
      fetch_attempts: row.max_fetch_attempts,
      // agent_invocation 的硬闸是 max_agent_invocations（Q6 §3.1），缺省回退 max_model_calls
      agent_invocations: row.max_agent_invocations ?? row.max_model_calls,
      model_calls: row.max_model_calls,
      tokens: row.max_input_output_tokens,
      verifier_rounds: row.max_verifier_rounds,
      cost: row.max_cost,
    }
  }

  /** 读 unit 层额度（units.budget_allocation_json）。 */
  function unitLimits(unitId) {
    const row = db.prepare('SELECT budget_allocation_json FROM units WHERE unit_id=?').get(unitId)
    if (!row) throw err('UNIT_NOT_FOUND', `unit ${unitId} 不存在`)
    const a = JSON.parse(row.budget_allocation_json || '{}')
    return {
      search_calls: a.search_calls, fetch_attempts: a.fetch_attempts,
      agent_invocations: a.agent_invocations, tokens: a.tokens, verifier_rounds: a.verifier_rounds,
    }
  }

  /** 某层某科目的 committed_total（Σ max(reserved, settled)）。 */
  function committed({ runId, level, subject, unitId = null }) {
    const row = db.prepare(`
      SELECT COALESCE(SUM(MAX(reserved_amount, COALESCE(settled_amount,0))),0) AS t
        FROM budget_ledger_v2
       WHERE run_id=? AND subject=? AND level=?
         AND (? IS NULL OR unit_id = ?)`).get(runId, subject, level, unitId, unitId)
    return row.t
  }

  /**
   * 预留（调用前）。三层原子校验；失败抛 BUDGET_EXHAUSTED（不发起调用）。
   * 同 call_key 重放：返回原行 replayed=true，不重复预留（BG-05）。
   */
  function reserve(opts) {
    const {
      runId, unitId = null, stage, attempt = 1, level = 'run', subject,
      amount, callKey = null, usageKnown = true, ttlMs = 900000, workspaceLimits = null,
    } = opts
    if (!runId || !subject || amount == null) throw err('INVALID_ARGUMENT', 'runId/subject/amount 必填')
    if (!Number.isInteger(amount) || amount < 0) throw err('INVALID_ARGUMENT', 'amount 必须是非负整数')
    if (!['workspace', 'run', 'unit'].includes(level)) throw err('INVALID_ARGUMENT', `非法 level ${level}`)

    const now = clock()
    db.exec('BEGIN IMMEDIATE')
    try {
      // ① 幂等：同 call_key 直接返回原行（崩溃后重放不得重复预留）
      if (callKey) {
        const ex = db.prepare('SELECT ledger_id, status FROM budget_ledger_v2 WHERE workspace_id=? AND call_key=?').get(workspaceId, callKey)
        if (ex) { db.exec('COMMIT'); return { ledgerId: ex.ledger_id, replayed: true, status: ex.status } }
      }

      // ② 三层额度校验（run + unit + workspace；workspace 仅在调用方提供限额时校验）
      const keys = LIMIT_KEY[subject]
      if (keys) {
        const checks = []
        const runL = runLimits(runId)
        if (runL[keys] != null) checks.push({ layer: 'run', limit: runL[keys], used: committed({ runId, level: 'run', subject }) })
        if (unitId && level === 'unit') {
          const uL = unitLimits(unitId)
          if (uL[keys] != null) checks.push({ layer: 'unit', limit: uL[keys], used: committed({ runId, level: 'unit', subject, unitId }) })
        }
        if (workspaceLimits && workspaceLimits[keys] != null) {
          const used = db.prepare(`SELECT COALESCE(SUM(MAX(reserved_amount, COALESCE(settled_amount,0))),0) t
                                     FROM budget_ledger_v2 WHERE workspace_id=? AND subject=? AND level='workspace'`)
            .get(workspaceId, subject).t
          checks.push({ layer: 'workspace', limit: workspaceLimits[keys], used })
        }
        for (const c of checks) {
          if (c.used + amount > c.limit) {
            throw err('BUDGET_EXHAUSTED', `BUDGET_EXHAUSTED: ${c.layer} 层 subject=${subject} 额度不足（已用 ${c.used} + 本次 ${amount} > ${c.limit}）`, { layer: c.layer, subject, used: c.used, limit: c.limit })
          }
        }
      }

      // ③ 写预留行（DB 触发器再做一次超发兜底）
      const seq = db.prepare('SELECT COALESCE(MAX(rowid),0)+1 AS s FROM budget_ledger_v2').get().s
      const ledgerId = `ledger:${runId.replace('run:', '')}.${subject}.${level}.${seq}`
      const expiresAt = new Date(Date.parse(now) + ttlMs).toISOString()
      db.prepare(`INSERT INTO budget_ledger_v2(ledger_id,workspace_id,run_id,unit_id,stage,attempt,level,subject,reserved_amount,usage_known,status,reserved_at,expires_at,call_key)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(ledgerId, workspaceId, runId, unitId, stage ?? null, attempt, level, subject, amount, usageKnown ? 1 : 0, 'reserved', now, expiresAt, callKey)
      db.exec('COMMIT')
      return { ledgerId, replayed: false, status: 'reserved', expiresAt }
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
  }

  /**
   * 结算（返回后）。允许 actual > reserved；若超该层额度 → budget_overdraft 事件 + stopDispatch=true，
   * 但保留已完成工作（行仍为 settled）。
   */
  function settle({ ledgerId, actualAmount, usageKnown = true, modelReceipt = null }) {
    if (actualAmount != null && (!Number.isInteger(actualAmount) || actualAmount < 0)) {
      throw err('INVALID_ARGUMENT', 'actualAmount 必须是非负整数')
    }
    const now = clock()
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = db.prepare('SELECT * FROM budget_ledger_v2 WHERE ledger_id=? AND workspace_id=?').get(ledgerId, workspaceId)
      if (!row) throw err('LEDGER_NOT_FOUND', `ledger ${ledgerId} 不存在`)
      if (row.status !== 'reserved') throw err('INVALID_STATE', `ledger ${ledgerId} 状态为 ${row.status}，不可结算`)
      const settled = actualAmount ?? row.reserved_amount
      const known = usageKnown ? 1 : 0
      db.prepare('UPDATE budget_ledger_v2 SET settled_amount=?, status=?, settled_at=?, usage_known=? WHERE ledger_id=?')
        .run(settled, 'settled', now, known, ledgerId)

      if (modelReceipt && row.subject === 'llm_call') {
        appendEvent(db, {
          workspaceId, runId: row.run_id, unitId: row.unit_id, eventType: 'model_dispatch_receipt', actor: 'core',
          payload: { ...modelReceipt, ledgerId, callKey: row.call_key, usageKnown }, now,
        })
      }

      // 超发检测：用 committed_total（max(reserved,settled)）
      let overdraft = false, layer = null, limit = null, used = null
      const keys = LIMIT_KEY[row.subject]
      if (keys) {
        const runL = runLimits(row.run_id)
        const candidates = []
        if (runL[keys] != null) candidates.push({ layer: 'run', limit: runL[keys] })
        if (row.unit_id && row.level === 'unit') {
          const uL = unitLimits(row.unit_id)
          if (uL[keys] != null) candidates.push({ layer: 'unit', limit: uL[keys] })
        }
        for (const c of candidates) {
          const u = committed({ runId: row.run_id, level: c.layer, subject: row.subject, unitId: c.layer === 'unit' ? row.unit_id : null })
          if (u > c.limit) { overdraft = true; layer = c.layer; limit = c.limit; used = u; break }
        }
      }
      if (overdraft) {
        db.prepare(`INSERT INTO events(event_id,workspace_id,seq,run_id,unit_id,event_type,actor,actor_type,payload_json,recorded_at)
                    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(
          `event:budget_overdraft.${ledgerId.replace(/[:.]/g, '_')}`, workspaceId,
          db.prepare('SELECT COALESCE(MAX(seq),0)+1 s FROM events WHERE workspace_id=?').get(workspaceId).s,
          row.run_id, row.unit_id, 'budget_overdraft', 'core', 'system',
          JSON.stringify({ ledgerId, subject: row.subject, layer, limit, committedTotal: used }), now,
        )
      }
      db.exec('COMMIT')
      return { overdraft, stopDispatch: overdraft, committedTotal: used, layer, limit }
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
  }

  /**
   * 崩溃回收：reserved 且 expires_at 已过 → expired_unknown，settled=reserved（保守），usage_known=0。
   * 返回处理行数。
   */
  function reapExpired({ now = clock() } = {}) {
    return reapExpiredLedgerRows(db, { workspaceId, now })
  }

  /** 用量汇总：按 subject×level 聚合 + budget_mode 披露（Q6：agent_invocations 与 llm_calls 分列）。 */
  function usage({ runId }) {
    const rows = db.prepare(`SELECT subject, level,
        SUM(reserved_amount) AS granted_total,
        SUM(MAX(reserved_amount, COALESCE(settled_amount,0))) AS committed_total,
        SUM(CASE WHEN status='reserved' THEN reserved_amount ELSE 0 END) AS outstanding,
        SUM(CASE WHEN status='settled' THEN settled_amount ELSE 0 END) AS settled_total,
        SUM(CASE WHEN usage_known=0 THEN 1 ELSE 0 END) AS unknown_rows,
        COUNT(*) AS ledger_rows
      FROM budget_ledger_v2 WHERE workspace_id=? AND run_id=? GROUP BY subject, level ORDER BY level, subject`).all(workspaceId, runId)
    const subjects = rows.map(r => ({
      subject: r.subject, level: r.level,
      granted_total: r.granted_total, committed_total: r.committed_total,
      outstanding: r.outstanding, settled_total: r.settled_total,
      unknown_rows: r.unknown_rows, ledger_rows: r.ledger_rows,
    }))
    const unknownFields = []
    for (const s of subjects) if (s.unknown_rows > 0) unknownFields.push(`${s.level}.${s.subject}`)
    const hasUnknown = unknownFields.length > 0
    const models = subjects.filter(s => s.subject === 'llm_call')
    const agentInvocations = subjects.filter(s => s.subject === 'agent_invocation').reduce((sum, s) => sum + s.granted_total, 0)
    const modelUsageKnown = (models.length > 0 || agentInvocations === 0) && models.every(s => s.unknown_rows === 0)
    return {
      subjects,
      agent_invocations: agentInvocations,
      llm_calls_or_unknown: !modelUsageKnown
        ? 'unknown'
        : models.reduce((sum, s) => sum + s.granted_total, 0),
      llm_usage_known: modelUsageKnown,
      budget_mode: hasUnknown ? 'counted_with_unknown_usage' : 'counted',
      unknown_fields: unknownFields,
    }
  }

  return { reserve, settle, reapExpired, usage }
}