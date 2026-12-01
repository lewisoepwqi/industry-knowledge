// src/core/recovery.mjs — P2a-08 崩溃恢复扫描（seam：createRecovery.scan）
//
// 权威：contracts/publish-transaction.md §4（崩溃点判据）+ versioning-and-artifacts.md §6（DR-M18）。
// 规则：
//   1. runs.state 与最后一条事件不一致 → AUDIT_GAP（只报告，不改状态）。
//   2. state=committing：以 releases 行存在性为唯一判据（存在→已提交；不存在→按 STALE_BASE/重试）。
//   3. budget_ledger_v2 中 reserved 且已超期 → expired_unknown（settled=reserved，usage_known=0，保守）。
//   4. artifact_blobs 无引用且超期 → GC 候选（只报告，不删除）。
// 纪律：扫描不猜测业务状态、不写「已将 X 修复」之外的任何状态；所有修复动作可审计（事件）。

import { reapExpiredLedgerRows } from './budget.mjs'

export function createRecovery({ db, workspaceId, clock = () => new Date().toISOString() }) {
  const TERMINAL = ['completed', 'canceled', 'failed']

  /**
   * @param {{now?: string, graceDays?: number}} opts
   * @returns {{runs: Array, budgetReaped: number, gcCandidates: Array}}
   */
  function scan({ now = clock(), graceDays = 7 } = {}) {
    const runs = db.prepare('SELECT run_id, state, started_at, resume_target_state FROM runs WHERE workspace_id=?').all(workspaceId)
    const report = []
    for (const run of runs) {
      // 1) 状态 vs 最后事件
      const last = db.prepare(`SELECT event_type, payload_json FROM events
                                WHERE workspace_id=? AND run_id=?
                                ORDER BY seq DESC LIMIT 1`).get(workspaceId, run.run_id)
      let auditGap = false
      if (last) {
        try {
          const p = JSON.parse(last.payload_json ?? '{}')
          if (p.to && p.to !== run.state) auditGap = true
        } catch { auditGap = true }
      } else if (run.state !== 'created') {
        auditGap = true // 已前进但无任何事件
      }

      // 2) committing 判定
      let committingVerdict = null
      let action = null
      if (run.state === 'committing') {
        // 契约 §4：以 releases 行存在性为唯一判据（该 run 的 patch 已产出 release → 已提交）
        const rel = db.prepare(`SELECT count(*) n FROM releases rel
                                 JOIN patches p ON p.patch_id = rel.patch_id
                                WHERE rel.workspace_id=? AND p.run_id=? AND rel.seq > 1`).get(workspaceId, run.run_id).n
        if (rel > 0) { committingVerdict = 'committed'; action = 'none' }
        else { committingVerdict = 'not_committed'; action = 'retry_or_stale_base' }
      } else if (TERMINAL.includes(run.state)) {
        action = 'terminal_no_action'
      } else {
        action = 'continue_from_state'
      }

      report.push({ runId: run.run_id, state: run.state, lastEvent: last?.event_type ?? null, auditGap, committingVerdict, action })
    }

    // 3) 预算回收
    const budgetReaped = reapExpiredLedgerRows(db, { workspaceId, now })

    // 4) 孤儿 blob（只报告）
    const graceMs = graceDays * 86400000
    const nowMs = Date.parse(now)
    const gcCandidates = []
    for (const b of db.prepare('SELECT blob_id, content_hash, storage_ref, byte_size, created_at FROM artifact_blobs').all()) {
      const refStage = db.prepare('SELECT count(*) n FROM stage_artifacts WHERE blob_id=?').get(b.blob_id).n
      const refSnap = db.prepare('SELECT count(*) n FROM snapshots WHERE storage_ref=?').get(b.storage_ref).n
      if (refStage + refSnap === 0 && nowMs - Date.parse(b.created_at) > graceMs) {
        gcCandidates.push({ blobId: b.blob_id, contentHash: b.content_hash, storageRef: b.storage_ref, byteSize: b.byte_size, createdAt: b.created_at })
      }
    }

    const agentDispatchesToReconcile = db.prepare(`
      SELECT l.ledger_id AS ledgerId, l.run_id AS runId, l.call_key AS callKey,
             l.status, l.reserved_at AS reservedAt
        FROM budget_ledger_v2 l
       WHERE l.workspace_id=? AND l.subject='agent_invocation'
         AND (l.status IN ('reserved', 'expired_unknown') OR EXISTS (
           SELECT 1 FROM events e WHERE e.workspace_id=l.workspace_id AND e.run_id=l.run_id
             AND e.event_type='agent_invocation_result_unknown'
             AND json_extract(e.payload_json, '$.ledgerId')=l.ledger_id
         ))
       ORDER BY l.reserved_at, l.ledger_id
    `).all(workspaceId)

    const modelDispatchesToReconcile = db.prepare(`
      SELECT l.ledger_id AS ledgerId, l.run_id AS runId, l.call_key AS callKey,
             l.status, l.reserved_at AS reservedAt,
             json_extract(e.payload_json,'$.sessionId') AS sessionId,
             json_extract(e.payload_json,'$.provider') AS provider,
             json_extract(e.payload_json,'$.providerRequestId') AS providerRequestId,
             json_extract(e.payload_json,'$.providerResponseId') AS providerResponseId
        FROM budget_ledger_v2 l
        LEFT JOIN events e ON e.workspace_id=l.workspace_id AND e.run_id=l.run_id
          AND e.event_type='model_dispatch_receipt' AND json_extract(e.payload_json,'$.ledgerId')=l.ledger_id
       WHERE l.workspace_id=? AND l.subject='llm_call' AND l.usage_known=0
       ORDER BY l.reserved_at, l.ledger_id
    `).all(workspaceId)

    const outboundDispatchesToReconcile = db.prepare(`
      SELECT ledger_id AS ledgerId, run_id AS runId, subject, call_key AS callKey, status,
             reserved_at AS reservedAt
        FROM budget_ledger_v2
       WHERE workspace_id=? AND subject IN ('search','fetch')
         AND (status IN ('reserved','expired_unknown') OR usage_known=0)
       ORDER BY reserved_at, ledger_id
    `).all(workspaceId)

    return { runs: report, budgetReaped, gcCandidates, agentDispatchesToReconcile,
      modelDispatchesToReconcile, outboundDispatchesToReconcile }
  }

  return { scan }
}
