// P2a.1 测试夹具：用「DB 事实」构造发布前置条件（patch_ops / 绑定门禁 / 审核）。
// 纪律：测试不得再向 commit() 传门禁结论、审核布尔值或闭包成员。
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../../../../src/core/store.mjs'
import { patchHash } from '../../../../src/core/hashes.mjs'

export const T0 = '2026-12-01T00:00:00Z'
export const WS = 'workspace:p2a1'
export const TASK = 'task:p2a1'
export const RUN = 'run:p2a1'

export const sha = (s) => 'sha256:' + createHash('sha256').update(String(s)).digest('hex')

export function setup({ workspaceId = WS, taskId = TASK, runId = RUN } = {}) {
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId, taskId, runId, now: T0, spec: { budget_json: '{}' } })
  return { db, close, workspaceId, taskId, runId }
}

export function addScope(db, scopeId = 'scope:s1', dimensions = {}, { workspaceId = WS } = {}) {
  db.prepare(`INSERT INTO scopes(scope_id,workspace_id,dimensions_json,conditions_json,valid_time_json,scope_hash,recorded_at) VALUES(?,?,?,?,?,?,?)`)
    .run(scopeId, workspaceId, JSON.stringify({ dimensions }), '{}', '{}', sha(scopeId), T0)
  return scopeId
}

export function addClaim(db, claimId, {
  workspaceId = WS, revision = 1, lifecycle = 'verified', claimType = 'descriptive', polarity = 'positive',
  causal = false, derivationMethod = 'direct_extraction', derivation = {}, expression = { text: '生产计划 排产 交付' },
  scopeId = 'scope:s1', maturity = 'K2', dependencyHash = sha(`dep:${claimId}:${revision}`), publishedInReleaseId = null,
} = {}) {
  const basis = claimType === 'normative' ? JSON.stringify({ basis: 'fixture' }) : null
  db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,causal_claim,created_at,updated_at,lifecycle_status,maturity,published_in_release_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(claimId, workspaceId, revision, claimType, polarity, 'actual', scopeId, derivationMethod, causal ? 1 : 0, T0, T0, lifecycle, maturity, publishedInReleaseId)
  for (let r = 1; r <= revision; r++) {
    const dep = r === revision ? dependencyHash : sha(`dep:${claimId}:${r}`)
    db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,causal_claim,derivation_json,lifecycle_json,normative_basis_json,content_hash,ontology_version,predicate_registry_version,dependency_hash,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(claimId, r, workspaceId, claimType, JSON.stringify(expression), polarity, 'actual', scopeId, causal ? 1 : 0,
        JSON.stringify(derivation), '{}', basis, sha(`${claimId}:${r}`), '1.0.0', '1.2.0', dep, T0)
  }
  return { claimId, revision, dependencyHash }
}

export function addEntity(db, entityId, { status = 'published', workspaceId = WS, entityType = 'Industry', canonicalName = entityId } = {}) {
  db.prepare(`INSERT OR IGNORE INTO entity_type_registry(type_id,registry_version,domain_group,label_zh,status,mvp_enabled,snapshot_at) VALUES(?,?,?,?,?,?,?)`)
    .run(entityType, '1.0.0', 'industry', entityType, 'active', 1, T0)
  db.prepare(`INSERT INTO entities(entity_id,workspace_id,entity_type,entity_type_registry_version,canonical_name,created_at,updated_at,status,current_revision,published_in_release_id) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(entityId, workspaceId, entityType, '1.0.0', canonicalName, T0, T0, status, 1, status === 'published' ? 'release:genesis' : null)
  return entityId
}

export function addEvidenceBundle(db, {
  workspaceId = WS, suffix = '1', origin = 'public', status = 'admitted',
} = {}) {
  const sourceId = `src:${suffix}`, snapshotId = `snap:${suffix}`, evidenceId = `ev:${suffix}`
  const rights = JSON.stringify({ access_level: origin === 'public' ? 'public' : 'restricted', use_scope: 'redistributable', retention: 'full_text' })
  db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
    .run(sourceId, workspaceId, `fam:${suffix}`, origin, 'primary', rights, T0)
  db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(snapshotId, workspaceId, sourceId, T0, sha(`body:${suffix}`), 'text/plain', 'fixture', '1.0.0', `snapshots/${suffix}`, rights)
  db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,extraction_method,research_run_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(evidenceId, workspaceId, snapshotId, 'text', '{}', sha(`quote:${suffix}`), 'quote', 'manual', RUN, status, T0)
  return { sourceId, snapshotId, evidenceId }
}

export function addBinding(db, {
  workspaceId = WS, bindingId, claimId, claimRevision = 1, evidenceId,
  relationship = 'supports', directness = 'direct',
} = {}) {
  db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,relationship,directness,scope_match,assessed_at,recorded_at,independent_support) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(bindingId, 1, workspaceId, claimId, claimRevision, evidenceId, relationship, directness, 'exact', T0, T0, 1)
  return { bindingId, revision: 1 }
}

export function addPatch(db, {
  workspaceId = WS, patchId, baseReleaseId = 'release:genesis', policyHash = sha('policy'),
  policyVersion = 'p1', status = 'verified', ops = [], ontologyVersion = '1.0.0',
  predicateRegistryVersion = '1.2.0', contentHash = null,
} = {}) {
  const opRows = ops.map((o, i) => ({
    opId: o.opId, index: o.index ?? i, kind: o.kind ?? 'propose_claim_revision',
    targetId: o.targetId, expectedRevision: o.expectedRevision === undefined ? 1 : o.expectedRevision,
    payloadHash: o.payloadHash ?? sha(`payload:${o.opId}`), payloadJson: o.payloadJson ?? {},
    dependsOn: o.dependsOn ?? [],
  }))
  const computed = patchHash({
    patch_id: patchId, base_release_id: baseReleaseId, schema_version: '1.0.0',
    ontology_version: ontologyVersion, predicate_registry_version: predicateRegistryVersion,
    policy_hash: policyHash, release_kind: 'reference',
    operations: opRows.map(o => ({
      op_id: o.opId, kind: o.kind, target_id: o.targetId, expected_revision: o.expectedRevision,
      payload_hash: o.payloadHash, depends_on_op_ids: o.dependsOn,
    })),
    dependencies: [],
  })
  db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,policy_version,policy_hash,created_at,content_hash,status) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(patchId, workspaceId, RUN, baseReleaseId, ontologyVersion, predicateRegistryVersion, policyVersion, policyHash, T0, contentHash ?? computed, status)
  for (const o of opRows) {
    db.prepare(`INSERT INTO patch_ops(op_id,patch_id,op_index,workspace_id,kind,target_id,expected_revision,payload_json,payload_hash,depends_on_op_ids_json,risk_class) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run(o.opId, patchId, o.index, workspaceId, o.kind, o.targetId, o.expectedRevision,
        JSON.stringify(o.payloadJson), o.payloadHash, JSON.stringify(o.dependsOn), 'low')
  }
  return { patchId, patchHash: contentHash ?? computed, policyHash, ops: opRows }
}

/** 记录与 patch/claim 事实完全绑定的 G0–G4（可选 G5）。 */
export function recordBoundGates(gates, {
  claimId, revision, payloadHash, dependencyHash, policyHash, baseReleaseId,
  policyVersion = 'p1', verdicts = {}, stage = 'S06',
} = {}) {
  for (const g of ['G0', 'G1', 'G2', 'G3', 'G4']) {
    const v = verdicts[g] ?? 'pass'
    gates.evaluateGate({
      runId: RUN, stage, gateId: g, subjectKind: 'claim', subjectId: claimId,
      subjectRevision: revision, policyVersion, policyHash,
      payloadHash, dependencyHash, baseReleaseId,
      checks: [{ check_id: 'bound', status: v === 'pass' ? 'pass' : 'fail' }],
      primaryReasonCode: v === 'pass' ? null : 'unsupported_claim',
    })
  }
  if (verdicts.G5 !== undefined) {
    gates.evaluateGate({
      runId: RUN, stage: 'S07', gateId: 'G5', subjectKind: 'claim', subjectId: claimId,
      subjectRevision: revision, policyVersion, policyHash,
      payloadHash, dependencyHash, baseReleaseId,
      checks: [{ check_id: 'review_policy', status: verdicts.G5 === 'pass' ? 'pass' : 'fail' }],
      primaryReasonCode: verdicts.G5 === 'pass' ? null : 'needs_human_review',
    })
  }
}

/** 为 patch 的所有 op 记录正确绑定门禁。 */
export function gateAll(gates, patch, claims, { verdictsByOp = {} } = {}) {
  for (const op of patch.ops) {
    const c = claims[op.targetId]
    if (!c) continue
    recordBoundGates(gates, {
      claimId: op.targetId, revision: op.expectedRevision,
      payloadHash: op.payloadHash, dependencyHash: c.dependencyHash,
      policyHash: patch.policyHash, baseReleaseId: 'release:genesis',
      verdicts: verdictsByOp[op.opId] ?? {},
    })
  }
}

export function addReview(db, {
  workspaceId = WS, reviewId = 'review:1', patchId, patchHash: ph, baseReleaseId = 'release:genesis',
  decision = 'approve', opIds = [], policyHash = sha('policy'), dependencyHash = null,
  channel = 'cli_command', identityAssurance = 'verified_human', reviewedAt = T0, expiresAt = null,
} = {}) {
  db.prepare(`INSERT INTO human_reviews(review_id,workspace_id,patch_id,patch_hash,base_release_id,decision,reviewer_id,channel,identity_assurance,policy_hash,policy_version,dependency_hash,approved_op_ids_json,reviewed_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(reviewId, workspaceId, patchId, ph, baseReleaseId, decision, 'human:1', channel, identityAssurance, policyHash, 'p1', dependencyHash, JSON.stringify(opIds), reviewedAt, expiresAt)
  return reviewId
}
