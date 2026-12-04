// src/core/human-review.mjs — Stage 2 S2-2 人工审核签字与发布闭环（遵循 ADR-0007）
//
// 纪律：
//   * 本模块由本地 CLI 或带 session principal 的 Web Remote 调用，严禁注册为 Agent Tool；
//   * approve 走完整的 patch + G0-G4 门禁 + human_reviews + createPublisher.commit() 事务，生成不可变 release；
//   * reject 在 publish_guard 事务内将 pending_review 置为 rejected 并记录审计事件。

import { randomUUID } from 'node:crypto'
import { H, patchHash as computePatchHash } from './hashes.mjs'
import { createGateRunner } from './gates.mjs'
import { createPublisher } from './publish.mjs'
import { appendEvent } from './store.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

export function decideHumanReview({
  db,
  workspaceId,
  claimIds,
  decision,
  reviewer = 'human',
  reviewerRole = 'consultant',
  note = '',
  channel = 'host_approval',
  authMethod = 'session_principal',
  identityAssurance = 'unverified',
  clock = () => new Date().toISOString(),
}) {
  if (!['approve', 'reject'].includes(decision)) {
    throw err('INVALID_ARGUMENT', `decision 必须为 approve 或 reject，收到 ${decision}`)
  }
  if (!['unverified', 'verified_human', 'agent_capable_channel'].includes(identityAssurance)) {
    throw err('INVALID_ARGUMENT', `未知的 identityAssurance: ${identityAssurance}`)
  }
  if (identityAssurance === 'verified_human' && authMethod !== 'local_operator') {
    throw err('HUMAN_CHANNEL_REQUIRED', 'verified_human 只能由本地交互式操作员通道产生；Agent 可调用的会话或 Remote 不能自证真人')
  }
  if (!Array.isArray(claimIds) || claimIds.length === 0) {
    throw err('INVALID_ARGUMENT', 'claimIds 不能为空')
  }
  const uniqueIds = [...new Set(claimIds.filter(Boolean))]
  const now = clock()
  const uid = () => randomUUID().replace(/-/g, '').slice(0, 12)

  const claimStmt = db.prepare('SELECT * FROM claims WHERE workspace_id=? AND claim_id=?')
  const revStmt = db.prepare('SELECT * FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=?')
  const bindStmt = db.prepare('SELECT binding_id, evidence_id FROM evidence_bindings WHERE workspace_id=? AND claim_id=? AND claim_revision=?')

  const targets = uniqueIds.map(claimId => {
    const claim = claimStmt.get(workspaceId, claimId)
    if (!claim || claim.lifecycle_status !== 'pending_review') {
      throw err('INVALID_REVIEW_TARGET', `claim ${claimId} 不存在或当前状态不是 pending_review`)
    }
    const rev = revStmt.get(workspaceId, claimId, claim.revision)
    if (!rev) throw err('INVALID_REVIEW_TARGET', `claim ${claimId}@${claim.revision} 修订记录缺失`)
    const bindings = bindStmt.all(workspaceId, claimId, claim.revision)
    return { claim, rev, bindings }
  })

  if (decision === 'reject') {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,?,?,?)')
        .run('review:reject', `patch:reject.${uid()}`, now)
      const upd = db.prepare(`UPDATE claims SET lifecycle_status='rejected', updated_at=? WHERE workspace_id=? AND claim_id=? AND lifecycle_status='pending_review'`)
      for (const { claim } of targets) {
        upd.run(now, workspaceId, claim.claim_id)
      }
      db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()
      appendEvent(db, {
        workspaceId,
        eventType: 'human_review_rejected',
        actor: reviewer,
        actorType: 'human',
        payload: { claimIds: uniqueIds, channel, authMethod, identityAssurance, note },
        now,
      })
      db.exec('COMMIT')
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* ignore */ }
      throw e
    }
    return { decision: 'reject', rejectedClaimIds: uniqueIds }
  }

  // decision === 'approve'
  for (const { claim, bindings } of targets) {
    if (bindings.length === 0) {
      throw err('MISSING_EVIDENCE_FOR_STATUS', `claim ${claim.claim_id} 缺少证据绑定，不能签字发布`)
    }
  }

  const ws = db.prepare('SELECT ontology_version, predicate_registry_version, schema_version FROM workspaces WHERE workspace_id=?').get(workspaceId)
  if (!ws) throw err('WORKSPACE_NOT_FOUND', `workspace ${workspaceId} 不存在`)
  const curRel = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
  const baseReleaseId = curRel?.release_id ?? 'release:genesis'
  const runId = targets[0].rev.created_by_run_id
    || db.prepare('SELECT run_id FROM runs WHERE workspace_id=? ORDER BY started_at DESC LIMIT 1').get(workspaceId)?.run_id
    || 'run:genesis'

  const policyVersion = 'p1'
  const policyHash = H('human_review_policy', { policyVersion })
  const opSalt = uid()
  const patchId = `patch:review.${opSalt}`
  const idempotencyKey = `idem:review.${opSalt}`

  const entityTargets = new Map()
  const scopeStmt = db.prepare('SELECT dimensions_json FROM scopes WHERE workspace_id=? AND scope_id=?')
  for (const { claim, rev } of targets) {
    const ids = new Set()
    for (const row of [scopeStmt.get(workspaceId, claim.scope_id)]) {
      if (!row?.dimensions_json) continue
      try {
        const dimensions = JSON.parse(row.dimensions_json)?.dimensions ?? JSON.parse(row.dimensions_json)
        for (const dimension of Object.values(dimensions ?? {})) {
          for (const value of dimension?.values ?? []) ids.add(value)
        }
      } catch { /* ignore malformed legacy scope */ }
    }
    try {
      const issuer = JSON.parse(rev.expression_json || '{}')?.slots?.issuer
      if (issuer) ids.add(issuer)
    } catch { /* ignore malformed legacy expression */ }
    for (const entityId of ids) {
      if (entityTargets.has(entityId)) continue
      const entity = db.prepare('SELECT entity_id, entity_type, canonical_name, status, current_revision FROM entities WHERE workspace_id=? AND entity_id=?')
        .get(workspaceId, entityId)
        ?? db.prepare('SELECT entity_id, entity_type, canonical_name, status, current_revision FROM entities WHERE workspace_id=? AND canonical_name=? LIMIT 1')
          .get(workspaceId, entityId)
      if (entity && entity.status === 'provisional') entityTargets.set(entity.entity_id, entity)
    }
  }
  const entityOps = [...entityTargets.values()].map((entity, index) => {
    const payload = { entityId: entity.entity_id, entityType: entity.entity_type, canonicalName: entity.canonical_name }
    return {
      opId: `op:rev-ent:${opSalt}:${index}`,
      index,
      kind: 'add_entity',
      targetId: entity.entity_id,
      expectedRevision: entity.current_revision,
      payloadJson: payload,
      payloadHash: H('review_entity_op', payload),
      dependencyHash: null,
      dependsOn: [],
    }
  })
  const claimOps = targets.map(({ claim, rev, bindings }, index) => {
    const opPayload = {
      claimId: claim.claim_id,
      revision: claim.revision,
      scopeId: claim.scope_id,
      evidenceIds: bindings.map(b => b.evidence_id).sort(),
    }
    const payloadHash = H('review_claim_op', opPayload)
    const depHash = rev.dependency_hash || claim.latest_dependency_hash || H('review_dep', opPayload)
    return {
      opId: `op:rev:${opSalt}:${index}`,
      index: entityOps.length + index,
      kind: 'propose_claim_revision',
      targetId: claim.claim_id,
      expectedRevision: claim.revision,
      payloadJson: opPayload,
      payloadHash,
      dependencyHash: depHash,
      dependsOn: [],
    }
  })
  const ops = [...entityOps, ...claimOps]

  const pHash = computePatchHash({
    patch_id: patchId,
    base_release_id: baseReleaseId,
    schema_version: ws.schema_version || '1.0.0',
    ontology_version: ws.ontology_version || '1.0.0',
    predicate_registry_version: ws.predicate_registry_version || '1.3.0',
    policy_hash: policyHash,
    release_kind: 'reference',
    operations: ops.map(o => ({
      op_id: o.opId,
      kind: o.kind,
      target_id: o.targetId,
      expected_revision: o.expectedRevision,
      payload_hash: o.payloadHash,
      depends_on_op_ids: o.dependsOn,
    })),
    dependencies: [],
  })

  db.prepare(`INSERT INTO patches
    (patch_id, workspace_id, run_id, base_release_id, ontology_version, predicate_registry_version, policy_version, policy_hash, created_at, content_hash, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')`)
    .run(patchId, workspaceId, runId, baseReleaseId, ws.ontology_version || '1.0.0', ws.predicate_registry_version || '1.3.0', policyVersion, policyHash, now, pHash)

  const insertOp = db.prepare(`INSERT INTO patch_ops
    (op_id, patch_id, op_index, workspace_id, kind, target_id, expected_revision, payload_json, payload_hash, depends_on_op_ids_json, risk_class)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'low')`)
  for (const o of ops) {
    insertOp.run(o.opId, patchId, o.index, workspaceId, o.kind, o.targetId, o.expectedRevision, JSON.stringify(o.payloadJson), o.payloadHash, JSON.stringify(o.dependsOn))
  }

  const gates = createGateRunner({ db, workspaceId, clock: () => now })
  const reviewStmt = db.prepare(`INSERT INTO human_reviews
    (review_id, workspace_id, patch_id, patch_hash, base_release_id, decision, conditions_json, reviewer_id, reviewer_role, channel, auth_method, identity_assurance, policy_hash, policy_version, dependency_hash, approved_op_ids_json, rationale, reviewed_at)
    VALUES (?, ?, ?, ?, ?, 'approve', '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

  for (const o of claimOps) {
    for (const gateId of ['G0', 'G1', 'G2', 'G3', 'G4']) {
      gates.evaluateGate({
        runId,
        stage: 'S06',
        gateId,
        subjectKind: 'claim',
        subjectId: o.targetId,
        subjectRevision: o.expectedRevision,
        policyVersion,
        policyHash,
        payloadHash: o.payloadHash,
        dependencyHash: o.dependencyHash,
        baseReleaseId,
        checks: [{ check_id: identityAssurance === 'verified_human' ? 'human_review_verified' : 'human_review_present', status: 'pass' }],
        primaryReasonCode: null,
      })
    }
    reviewStmt.run(
      `rev:${uid()}`, workspaceId, patchId, pHash, baseReleaseId,
      reviewer, reviewerRole, channel, authMethod, identityAssurance, policyHash, policyVersion, o.dependencyHash,
      JSON.stringify([o.opId]), note || (identityAssurance === 'verified_human' ? 'Approved via human review channel' : 'Approved via web UI by session principal'), now,
    )
  }

  // 人工审核签字后，将 K0/K1 提升为 K3（人工专家审核）
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,?,?,?)')
      .run(baseReleaseId, patchId, now)
    const updMat = db.prepare(`UPDATE claims SET maturity='K3', updated_at=? WHERE workspace_id=? AND claim_id=? AND maturity IN ('K0','K1')`)
    for (const { claim } of targets) {
      updMat.run(now, workspaceId, claim.claim_id)
    }
    db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()
    db.exec('COMMIT')
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    throw e
  }

  const publisher = createPublisher({
    db,
    workspaceId,
    clock: () => now,
    trustedReviewChannels: [channel],
    acceptedIdentityAssurance: identityAssurance === 'agent_capable_channel' ? ['agent_capable_channel'] : ['verified_human'],
  })
  const receipt = publisher.commit({
    patchId,
    approvedOpIds: ops.map(o => o.opId),
    idempotencyKey,
  })

  appendEvent(db, {
    workspaceId,
    runId,
    eventType: 'human_review_approved',
    actor: reviewer,
    actorType: 'human',
    payload: { claimIds: uniqueIds, releaseId: receipt.releaseId, channel, note },
    now,
  })

  return {
    decision: 'approve',
    releaseId: receipt.releaseId,
    publishedClaimIds: uniqueIds,
  }
}
