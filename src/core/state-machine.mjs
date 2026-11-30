// src/core/state-machine.mjs — P2a-01 状态机执行器（seam：迁移表 + createRunExecutor/createUnitExecutor）
//
// 唯一权威：spec/v1/state-machines.md（Run §1.2 / Unit §2 / Claim §3.1 / Entity §3.2）。
// 本文件的迁移表是该 markdown 表格的转写；ST-01 测试逐行比对二者一致（单一来源校验）。
// 纪律：所有迁移由核心代码执行——校验 (from,to,guard) → 单事务内「状态 CAS + 事件追加」。
//       Agent 无任何写入口（authority.md）；守卫事实缺失一律 fail-closed（GUARD_FAILED）。
//
// 守卫以「事实键」表达：ctx 必须显式提供每个守卫事实且为真，否则拒绝。
// 这避免用提示词代替权限/门禁（scope-matrix §7 红线）。

import { appendEvent } from './store.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })
const RUN_TERMINAL = ['completed', 'canceled', 'failed']
const UNIT_TERMINAL = ['completed', 'canceled']

// ---------- Run 迁移表（state-machines.md §1.2，R01–R28） ----------
// from='*nonterminal'：任意非终态（不含 committing）；'*nonterminal_incl_committing'：含 committing。
// to='resume_target_state'：动态目标，取 runs.resume_target_state（R24）。
export const RUN_TRANSITIONS = [
  { id: 'R01', from: 'created', to: 'scoping', guards: ['requestAccepted', 'specDraftConstructible'], event: 'run_started', checkpoint: false },
  { id: 'R02', from: 'scoping', to: 'checking_existing', guards: ['specFrozen', 'g0Pass'], event: 'stage_completed', checkpoint: true },
  { id: 'R03', from: 'checking_existing', to: 'planning', guards: ['gapReportProduced', 'hasOpenSlots'], event: 'stage_completed', checkpoint: true },
  { id: 'R04', from: 'checking_existing', to: 'assessing', guards: ['allRequiredCovered', 'noChangeReceiptId'], event: 'stage_completed', checkpoint: true },
  { id: 'R05', from: 'planning', to: 'researching', guards: ['dagAcyclic', 'unitsHaveSlots', 'budgetWithinGlobal', 'g1Pass'], event: 'stage_completed', checkpoint: true },
  { id: 'R06', from: 'researching', to: 'compiling', guards: ['allUnitsTerminated', 'hasCandidateBundle'], event: 'stage_completed', checkpoint: true },
  { id: 'R07', from: 'compiling', to: 'verifying', guards: ['patchFrozen', 'g1Pass', 'g3PrecheckPass'], event: 'patch_proposed', checkpoint: true },
  { id: 'R08', from: 'verifying', to: 'researching', guards: ['hasResearchRepairableIssue', 'verifierRoundsBudgetAvailable'], event: 'verification_completed', checkpoint: true },
  { id: 'R09', from: 'verifying', to: 'compiling', guards: ['hasCompileRepairableIssue', 'budgetAvailable'], event: 'verification_completed', checkpoint: true },
  { id: 'R10', from: 'verifying', to: 'awaiting_review', guards: ['hasEffectiveReviewOp'], event: 'review_requested', checkpoint: true },
  { id: 'R11', from: 'verifying', to: 'committing', guards: ['noHumanReviewNeeded', 'hasPublishableSubset'], event: 'verification_completed', checkpoint: true },
  { id: 'R12', from: 'verifying', to: 'assessing', guards: ['noPublishableSubset', 'noRepairBudget'], event: 'verification_completed', checkpoint: true },
  { id: 'R13', from: 'awaiting_review', to: 'committing', guards: ['hasApprovedOp', 'reviewBoundToCurrentHash', 'reviewNotInvalidated'], event: 'review_recorded', checkpoint: true },
  { id: 'R14', from: 'awaiting_review', to: 'compiling', guards: ['decisionRequestRevision'], event: 'review_recorded', checkpoint: true },
  { id: 'R15', from: 'awaiting_review', to: 'researching', guards: ['decisionRequestRevision', 'routeResearch', 'budgetAvailable'], event: 'review_recorded', checkpoint: true },
  { id: 'R16', from: 'awaiting_review', to: 'verifying', guards: ['attachedEvidence', 'newPatchFrozen'], event: 'patch_proposed', checkpoint: true },
  { id: 'R17', from: 'awaiting_review', to: 'assessing', guards: ['allRejectedOrRoundsExhausted'], event: 'review_recorded', checkpoint: true },
  { id: 'R18', from: 'awaiting_review', to: 'awaiting_review', guards: ['reviewRoundsBelowMax', 'hasUnreviewedOp'], event: 'review_rounded', checkpoint: true },
  { id: 'R19', from: 'committing', to: 'assessing', guards: ['publishTransactionCommitted'], event: 'release_committed', checkpoint: true },
  { id: 'R20', from: 'committing', to: 'compiling', guards: ['staleBase', 'rebaseBelowMax'], event: 'rebase_required', checkpoint: true },
  { id: 'R21', from: 'committing', to: 'awaiting_review', guards: ['staleBase', 'rebaseExhausted'], event: 'rebase_exhausted', checkpoint: true },
  { id: 'R22', from: 'assessing', to: 'completed', guards: ['coverageAndSummaryWritten', 'outcomeDecided'], event: 'run_finished', checkpoint: false },
  { id: 'R23', from: '*nonterminal', to: 'paused', guards: ['atCheckpoint', 'budgetSettled', 'noPendingArtifact', 'notCommitting'], event: 'run_paused', checkpoint: false, recordsResumeTarget: true },
  { id: 'R24', from: 'paused', to: 'resume_target_state', guards: ['policyUnchanged', 'baseChecked', 'sourcesFresh', 'budgetAvailable'], event: 'run_resumed', checkpoint: false },
  { id: 'R25', from: '*nonterminal', to: 'canceled', guards: ['cancelRequested', 'issuedCallsSettled'], event: 'run_canceled', checkpoint: false },
  { id: 'R26', from: 'committing', to: 'canceled', forbidden: true }, // 提交事务不可中断（DR-M22）
  { id: 'R27', from: '*nonterminal_incl_committing', to: 'failed', guards: ['unretryableError'], event: 'run_failed', checkpoint: false },
  { id: 'R28', from: 'paused', to: 'paused', forbidden: true }, // 幂等由 resume 请求合并处理
]

// ---------- Unit 迁移表（§2，U01–U11） ----------
export const UNIT_TRANSITIONS = [
  { id: 'U01', from: 'pending', to: 'ready', guards: ['dependenciesSatisfied'] },
  { id: 'U02', from: 'pending', to: 'blocked', guards: ['dependenciesMissing'] },
  { id: 'U03', from: 'blocked', to: 'ready', guards: ['dependenciesRestored'] },
  { id: 'U04', from: 'blocked', to: 'completed', guards: ['dependencyBlockedToGap'] },
  { id: 'U05', from: 'ready', to: 'running', guards: ['budgetReserved'] },
  { id: 'U06', from: 'running', to: 'completed', guards: ['unitReportSubmitted', 'slotsAssessed'] },
  { id: 'U07', from: 'running', to: 'failed', guards: ['unretryableOrAttemptsExhausted'] },
  { id: 'U08', from: 'running', to: 'blocked', guards: ['dependencyInvalidated'] },
  { id: 'U09', from: 'running', to: 'canceled', guards: ['runCanceled'] },
  { id: 'U10', from: 'failed', to: 'ready', guards: ['retryApproved', 'attemptBelowMax'] },
  { id: 'U11', from: '*', to: '*', forbidden: true }, // 终态出边禁止；重新研究创建新 Run
]

// ---------- Claim 迁移表（§3.1，C01–C17） ----------
// 写入者约束：只有「发布事务」与「依赖失效扫描」两条代码路径可改变 claim 状态（本表仅供这两条路径调用）。
export const CLAIM_TRANSITIONS = [
  { id: 'C01', from: 'candidate', to: 'verifying', guards: ['schemaPass', 'hasBinding'] },
  { id: 'C02', from: 'verifying', to: 'verified', guards: ['verdictPass', 'g2g3g4Pass'] },
  { id: 'C03', from: 'verifying', to: 'needs_evidence', guards: ['verdictNeedsEvidence'] },
  { id: 'C04', from: 'verifying', to: 'rejected', guards: ['verdictReject'] },
  { id: 'C05', from: 'verifying', to: 'disputed', guards: ['verdictDisputed', 'hasContradictsBinding'] },
  { id: 'C06', from: 'verified', to: 'pending_review', guards: ['effectiveReview'] },
  { id: 'C07', from: 'verified', to: 'published', guards: ['maturityK1Plus', 'reviewGatesComplete', 'releaseKindReference', 'publishTransaction'] },
  { id: 'C08', from: 'pending_review', to: 'published', guards: ['humanApprove', 'reviewBoundToDependencyHash', 'publishTransaction'] },
  { id: 'C09', from: 'pending_review', to: 'needs_evidence', guards: ['humanRequestRevision'] },
  { id: 'C10', from: 'pending_review', to: 'rejected', guards: ['humanReject'] },
  { id: 'C11', from: 'needs_evidence', to: 'verifying', guards: ['newPatchNewEvidence'] },
  { id: 'C12', from: 'published', to: 'superseded', guards: ['higherRevisionSameSubjectPredicateScope'] },
  { id: 'C13', from: 'published', to: 'deprecated', guards: ['deprecationApproved'] },
  { id: 'C14', from: ['published', 'verified'], to: 'conflicted', guards: ['dependencyScanConflict'] },
  { id: 'C15', from: 'conflicted', to: 'verifying', guards: ['conflictResolvedNewPatch'] },
  { id: 'C16', from: 'disputed', to: 'verifying', guards: ['humanAdjudicated'] },
  { id: 'C17', from: '*', to: 'candidate', forbidden: true }, // 历史不可变；新版本用新 revision
]

// ---------- Entity 迁移表（§3.2） ----------
export const ENTITY_TRANSITIONS = [
  { id: 'E01', from: 'provisional', to: 'published', guards: ['referencedByPublishedClaim', 'publishTransaction'] },
  { id: 'E02', from: 'published', to: 'deprecated', guards: ['deprecationApproved'] },
  { id: 'E03', from: 'provisional', to: 'discarded', guards: ['neverReferenced', 'patchRejected'] },
]

function runFromMatches(t, state) {
  if (t.from === '*nonterminal') return !RUN_TERMINAL.includes(state) && state !== 'committing'
  if (t.from === '*nonterminal_incl_committing') return !RUN_TERMINAL.includes(state)
  return t.from === state
}

/**
 * Run 状态机执行器。apply 在单事务内完成「守卫校验 + 状态 CAS + 事件追加」。
 * 错误码：INVALID_TRANSITION / FORBIDDEN_TRANSITION / GUARD_FAILED / STALE_STATE。
 */
export function createRunExecutor(db, { workspaceId, clock = () => new Date().toISOString() }) {
  return {
    apply(runId, transitionId, ctx = {}) {
      const t = RUN_TRANSITIONS.find(x => x.id === transitionId)
      if (!t) throw err('INVALID_TRANSITION', `未知迁移 ${transitionId}`)
      if (t.forbidden) throw err('FORBIDDEN_TRANSITION', `${transitionId} 被禁止（${t.from}→${t.to}）`)
      const row = db.prepare('SELECT state, resume_target_state FROM runs WHERE run_id=? AND workspace_id=?').get(runId, workspaceId)
      if (!row) throw err('INVALID_TRANSITION', `run ${runId} 不存在`)
      if (!runFromMatches(t, row.state)) throw err('INVALID_TRANSITION', `${transitionId} 要求 from=${t.from}，当前 ${row.state}`)
      for (const g of t.guards ?? []) {
        if (!ctx[g]) throw err('GUARD_FAILED', `${transitionId} 守卫 ${g} 未满足（fail-closed）`)
      }
      let to = t.to
      if (to === 'resume_target_state') {
        to = row.resume_target_state
        if (!to) throw err('GUARD_FAILED', 'R24 无 resume_target_state 记录')
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        const upd = db.prepare('UPDATE runs SET state=? WHERE run_id=? AND workspace_id=? AND state=?').run(to, runId, workspaceId, row.state)
        if (upd.changes !== 1) throw err('STALE_STATE', `run ${runId} 状态已前移（CAS 失败）`)
        if (t.recordsResumeTarget) {
          db.prepare('UPDATE runs SET resume_target_state=? WHERE run_id=? AND workspace_id=?').run(row.state, runId, workspaceId)
        }
        const ev = appendEvent(db, { workspaceId, eventType: t.event, actor: 'core', actorType: 'system', runId, payload: { transition: transitionId, from: row.state, to }, now: clock() })
        db.exec('COMMIT')
        return { state: to, eventId: ev.eventId, seq: ev.seq }
      } catch (e) {
        try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
        throw e
      }
    },
  }
}

/**
 * Unit 状态机执行器。终态（completed/canceled）出边禁止（U11）。
 */
export function createUnitExecutor(db, { clock = () => new Date().toISOString() }) {
  return {
    apply(unitId, transitionId, ctx = {}) {
      const t = UNIT_TRANSITIONS.find(x => x.id === transitionId)
      if (!t) throw err('INVALID_TRANSITION', `未知迁移 ${transitionId}`)
      if (t.forbidden) throw err('FORBIDDEN_TRANSITION', `${transitionId} 被禁止`)
      const row = db.prepare('SELECT status, run_id, workspace_id FROM units WHERE unit_id=?').get(unitId)
      if (!row) throw err('INVALID_TRANSITION', `unit ${unitId} 不存在`)
      const matches = t.from === '*' ? UNIT_TERMINAL.includes(row.status) : t.from === row.status
      if (!matches) throw err('INVALID_TRANSITION', `${transitionId} 要求 from=${t.from}，当前 ${row.status}`)
      for (const g of t.guards ?? []) {
        if (!ctx[g]) throw err('GUARD_FAILED', `${transitionId} 守卫 ${g} 未满足（fail-closed）`)
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        const upd = db.prepare('UPDATE units SET status=? WHERE unit_id=? AND status=?').run(t.to, unitId, row.status)
        if (upd.changes !== 1) throw err('STALE_STATE', `unit ${unitId} 状态已前移（CAS 失败）`)
        const ev = appendEvent(db, { workspaceId: row.workspace_id, eventType: 'unit_transition', actor: 'core', actorType: 'system', runId: row.run_id, unitId, payload: { transition: transitionId, from: row.status, to: t.to }, now: clock() })
        db.exec('COMMIT')
        return { state: t.to, eventId: ev.eventId, seq: ev.seq }
      } catch (e) {
        try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
        throw e
      }
    },
  }
}
