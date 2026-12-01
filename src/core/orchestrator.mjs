// src/core/orchestrator.mjs — P3a-07 / P3a-08 / P3a-11 / P3a-12 最小端到端编排与回滚
//
// 职责：
//   * 生成带诚实披露（network_isolated / role_isolation / human_review_channel / budget_mode）的 run report；
//   * 指针回滚 rollbackPointer：不删除任何历史 release 行，仅单事务回退 current_release 并记审计事件。

import { createReleaseView } from './release-view.mjs'
import { computeFourCoverages } from './coverage-v3.mjs'
import { appendEvent } from './store.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

export function createOrchestrator({
  db,
  workspaceId,
  workspaceDir = null,
  closure = () => [],
  trustedReviewChannels = [],
  networkIsolated = false,
  roleIsolationMode = 'guard_allowlist_call_layer',
  clock = () => new Date().toISOString(),
}) {
  const releaseView = createReleaseView({ db, workspaceId })

  function buildRunReport({
    runId,
    releaseId = null,
    slots = [],
    scope = null,
    budgetMode = 'counted_with_unknown_usage',
  } = {}) {
    if (!runId) throw err('INVALID_ARGUMENT', 'runId 必填')
    const run = db.prepare('SELECT run_id, state, task_id, spec_revision, base_release_id, started_at FROM runs WHERE run_id=? AND workspace_id=?')
      .get(runId, workspaceId)
    if (!run) throw err('RUN_NOT_FOUND', `run ${runId} 不存在`)

    const releaseState = releaseId ? releaseView.stateAt(releaseId) : null
    const coverages = computeFourCoverages({ db, workspaceId, releaseId, slots, scope, closure })

    return {
      runId: run.run_id,
      state: run.state,
      taskId: run.task_id,
      specRevision: run.spec_revision,
      baseReleaseId: run.base_release_id,
      releaseId,
      publishedClaimsCount: releaseState
        ? Object.values(releaseState.claims).filter(c => c.lifecycle_status === 'published').length
        : 0,
      coverages,
      disclosures: {
        network_isolated: Boolean(networkIsolated),
        role_isolation: roleIsolationMode,
        human_review_channel: trustedReviewChannels.length > 0 ? 'trusted_configured' : 'unverified_fail_closed',
        budget_mode: budgetMode,
      },
      generatedAt: clock(),
    }
  }

  function rollbackPointer({ targetReleaseId, actor = 'admin', reason = 'manual_rollback' } = {}) {
    if (!targetReleaseId) throw err('INVALID_ARGUMENT', 'targetReleaseId 必填')
    const target = db.prepare('SELECT release_id, seq FROM releases WHERE release_id=? AND workspace_id=?')
      .get(targetReleaseId, workspaceId)
    if (!target) throw err('RELEASE_NOT_FOUND', `目标 release ${targetReleaseId} 不存在`)

    const now = clock()
    db.exec('BEGIN IMMEDIATE')
    try {
      const cur = db.prepare('SELECT release_id, seq FROM current_release WHERE workspace_id=?').get(workspaceId)
      if (!cur) throw err('NO_CURRENT_RELEASE', 'current_release 指针缺失')
      db.prepare('UPDATE current_release SET release_id=?, previous_release_id=?, seq=?, updated_at=? WHERE workspace_id=?')
        .run(target.release_id, cur.release_id, target.seq, now, workspaceId)
      appendEvent(db, {
        workspaceId,
        eventType: 'release_pointer_rolled_back',
        actor,
        actorType: 'human',
        payload: { fromReleaseId: cur.release_id, toReleaseId: target.release_id, reason },
        now,
      })
      db.exec('COMMIT')
      return { fromReleaseId: cur.release_id, toReleaseId: target.release_id, seq: target.seq }
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
  }

  return { buildRunReport, rollbackPointer }
}
