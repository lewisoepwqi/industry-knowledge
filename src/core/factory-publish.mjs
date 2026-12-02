import { H, patchHash as computePatchHash, scopeHash as computeScopeHash } from './hashes.mjs'
import { createGateRunner } from './gates.mjs'
import { createPublisher } from './publish.mjs'

export function publishFactoryCandidates({
  db,
  workspaceId,
  runId,
  baseReleaseId = null,
  candidates = [],
  decisions = [],
  idempotencyKey,
  clock = () => new Date().toISOString(),
  allowUnresolvedTime = false,
  industryId = 'industry:semiconductor-packaging-test',
}) {
  if (!workspaceId || !runId || !idempotencyKey) {
    throw Object.assign(new Error('workspaceId, runId 与 idempotencyKey 必填'), { code: 'INVALID_ARGUMENT' })
  }

  const prior = db.prepare('SELECT payload_digest, receipt_id FROM idempotency WHERE workspace_id=? AND idempotency_key=?')
    .get(workspaceId, idempotencyKey)
  if (prior) {
    const rc = db.prepare('SELECT produced_release_id FROM receipts WHERE receipt_id=? AND workspace_id=?')
      .get(prior.receipt_id, workspaceId)
    return {
      published: true,
      replayed: true,
      releaseId: rc?.produced_release_id ?? null,
      receiptId: prior.receipt_id,
      publishedClaimIds: [],
      publishedEntityIds: [],
      skipped: [],
    }
  }

  const ws = db.prepare('SELECT ontology_version, predicate_registry_version, schema_version FROM workspaces WHERE workspace_id=?')
    .get(workspaceId)
  if (!ws) throw Object.assign(new Error(`workspace ${workspaceId} 不存在`), { code: 'WORKSPACE_NOT_FOUND' })
  const currentRel = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
  const resolvedBaseReleaseId = baseReleaseId ?? currentRel?.release_id ?? 'release:genesis'
  const ontologyVersion = ws.ontology_version || '1.0.0'
  const predicateRegistryVersion = ws.predicate_registry_version || '1.3.0'
  const schemaVersion = ws.schema_version || '1.0.0'
  const policyVersion = 'p1'
  const policyHash = H('factory_policy', { policyVersion })
  const now = clock()

  const decisionById = new Map(decisions.map(d => [d.id, d]))
  const skipped = []
  const eligible = []

  const evStmt = db.prepare(`SELECT evidence_id, status, requires_visual_review
    FROM evidence WHERE workspace_id=? AND research_run_id=? AND evidence_id=?`)

  for (const candidate of candidates) {
    const decision = decisionById.get(candidate.id)
    if (!decision || decision.outcome !== 'supported') {
      skipped.push({ id: candidate.id, reason: decision?.outcome ? `decision_${decision.outcome}` : 'missing_decision' })
      continue
    }
    if (candidate.humanReviewRequired || candidate.causalClaim) {
      skipped.push({ id: candidate.id, reason: 'human_review_required' })
      continue
    }
    if (candidate.claimType === 'normative') {
      skipped.push({ id: candidate.id, reason: 'normative_claim_excluded' })
      continue
    }
    if (!allowUnresolvedTime && decision.scopeReviewRequired) {
      skipped.push({ id: candidate.id, reason: 'unresolved_time_requires_review' })
      continue
    }
    const evIds = Array.isArray(candidate.evidenceIds) ? candidate.evidenceIds : []
    if (!evIds.length) {
      skipped.push({ id: candidate.id, reason: 'missing_evidence_ids' })
      continue
    }
    const evRows = evIds.map(id => evStmt.get(workspaceId, runId, id))
    if (evRows.some(r => !r || r.requires_visual_review !== 0)) {
      skipped.push({ id: candidate.id, reason: 'unadmittable_evidence' })
      continue
    }
    eligible.push(candidate)
  }

  eligible.sort((a, b) => a.id.localeCompare(b.id))
  if (!eligible.length) {
    return {
      published: false,
      replayed: false,
      releaseId: null,
      publishedClaimIds: [],
      publishedEntityIds: [],
      skipped,
    }
  }

  const ops = []
  const publishedClaimIds = []
  const publishedEntityIds = []
  const seenEntities = new Set()
  const admitEvidence = db.prepare("UPDATE evidence SET status='admitted' WHERE workspace_id=? AND evidence_id=? AND status='candidate'")
  const checkEntity = db.prepare('SELECT entity_id, status, current_revision FROM entities WHERE entity_id=? AND workspace_id=?')
  const insertEntityType = db.prepare(`INSERT OR IGNORE INTO entity_type_registry
    (type_id, registry_version, domain_group, label_zh, status, mvp_enabled, snapshot_at)
    VALUES (?, ?, ?, ?, 'active', 1, ?)`)
  const insertEntity = db.prepare(`INSERT INTO entities
    (entity_id, workspace_id, entity_type, entity_type_registry_version, canonical_name, created_at, updated_at, status, current_revision, published_in_release_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'provisional', 1, NULL)`)
  const insertScope = db.prepare(`INSERT OR IGNORE INTO scopes
    (scope_id, workspace_id, dimensions_json, conditions_json, valid_time_json, scope_hash, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
  const checkClaim = db.prepare('SELECT claim_id FROM claims WHERE claim_id=? AND workspace_id=?')
  const insertClaim = db.prepare(`INSERT INTO claims
    (claim_id, workspace_id, revision, claim_type, polarity, modality, scope_id, derivation_method, causal_claim, created_at, updated_at, lifecycle_status, maturity, published_in_release_id)
    VALUES (?, ?, 1, ?, ?, ?, ?, 'direct_extraction', 0, ?, ?, 'verified', 'K1', NULL)`)
  const insertClaimRev = db.prepare(`INSERT INTO claim_revisions
    (claim_id, revision, workspace_id, claim_type, expression_json, polarity, modality, scope_id, causal_claim, derivation_json, lifecycle_json, normative_basis_json, content_hash, ontology_version, predicate_registry_version, dependency_hash, recorded_at)
    VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0, ?, '{}', NULL, ?, ?, ?, ?, ?)`)
  const insertBinding = db.prepare(`INSERT OR IGNORE INTO evidence_bindings
    (binding_id, revision, workspace_id, claim_id, claim_revision, evidence_id, relationship, directness, scope_match, assessed_at, recorded_at, independent_support)
    VALUES (?, 1, ?, ?, 1, ?, 'supports', 'direct', 'exact', ?, ?, 1)`)

  const claimRecords = []
  const opSalt = H('factory_op_salt', { runId, idempotencyKey }).slice(7, 15)
  let opIndex = 0

  for (const candidate of eligible) {
    for (const evId of candidate.evidenceIds) admitEvidence.run(workspaceId, evId)

    const ent = candidate.enterprise
    if (ent?.entity_id && !seenEntities.has(ent.entity_id)) {
      seenEntities.add(ent.entity_id)
      const existingEnt = checkEntity.get(ent.entity_id, workspaceId)
      if (!existingEnt) {
        const entType = ent.entity_type || 'Enterprise'
        insertEntityType.run(entType, ontologyVersion, 'organization', entType, now)
        insertEntity.run(ent.entity_id, workspaceId, entType, ontologyVersion, ent.name || ent.entity_id, now, now)
        const payload = { entityId: ent.entity_id, entityType: entType, canonicalName: ent.name || ent.entity_id }
        ops.push({
          opId: `op:ent:${opSalt}:${opIndex}`,
          index: opIndex++,
          kind: 'add_entity',
          targetId: ent.entity_id,
          expectedRevision: 1,
          payloadJson: payload,
          payloadHash: H('factory_entity_op', payload),
          dependsOn: [],
        })
        publishedEntityIds.push(ent.entity_id)
      }
    }

    const reportedTime = candidate.scope?.reportedTime ?? null
    const sampleFrame = candidate.scope?.sampleFrame ?? null
    const scopeDimensions = {
      enterprise: { status: 'specified', values: [ent.entity_id] },
      industry: { status: 'specified', values: [industryId] },
      ...(sampleFrame ? { sample_frame: { status: 'specified', values: [sampleFrame] } } : {}),
    }
    const validTime = reportedTime
      ? { status: 'specified', valid_from: String(reportedTime), valid_to: String(reportedTime) }
      : { status: 'unknown' }
    const scopeId = 'scope:factory.' + H('factory_scope', [ent.entity_id, industryId, reportedTime, sampleFrame]).slice(7)
    const scopeHash = computeScopeHash({ scope_id: scopeId, dimensions: scopeDimensions, valid_time: validTime })
    insertScope.run(scopeId, workspaceId, JSON.stringify({ dimensions: scopeDimensions }), '{}', JSON.stringify(validTime), scopeHash, now)

    const existingClaim = checkClaim.get(candidate.id, workspaceId)
    const claimType = candidate.claimType || 'descriptive'
    const polarity = candidate.polarity || 'positive'
    const modality = candidate.modality || 'actual'
    const expression = {
      ...(candidate.expression || {}),
      statements: candidate.statements || [],
      ...(candidate.expression?.slots?.slot_id ? {} : {}),
    }
    const derivation = { method: 'direct_extraction', research_run_id: runId }
    const depHash = H('factory_dependency', { evidenceIds: [...candidate.evidenceIds].sort(), scopeId })
    const claimContentHash = H('factory_claim_rev', { expression, polarity, modality, scopeId, derivation })

    if (!existingClaim) {
      insertClaim.run(candidate.id, workspaceId, claimType, polarity, modality, scopeId, now, now)
      insertClaimRev.run(
        candidate.id, workspaceId, claimType, JSON.stringify(expression), polarity, modality,
        scopeId, JSON.stringify(derivation), claimContentHash, ontologyVersion, predicateRegistryVersion, depHash, now,
      )
      for (const evId of candidate.evidenceIds) {
        const bindingId = 'bind:factory.' + H('factory_binding', [candidate.id, evId]).slice(7)
        insertBinding.run(bindingId, workspaceId, candidate.id, evId, now, now)
      }
    }

    const opPayload = { claimId: candidate.id, revision: 1, scopeId, evidenceIds: [...candidate.evidenceIds].sort() }
    const payloadHash = H('factory_claim_op', opPayload)
    ops.push({
      opId: `op:claim:${opSalt}:${opIndex}`,
      index: opIndex++,
      kind: 'propose_claim_revision',
      targetId: candidate.id,
      expectedRevision: 1,
      payloadJson: opPayload,
      payloadHash,
      dependsOn: [],
    })
    claimRecords.push({ claimId: candidate.id, revision: 1, payloadHash, dependencyHash: depHash })
    publishedClaimIds.push(candidate.id)
  }

  const patchId = 'patch:factory.' + H('factory_patch', { runId, idempotencyKey, opIds: ops.map(o => o.opId) }).slice(7)
  const pHash = computePatchHash({
    patch_id: patchId,
    base_release_id: resolvedBaseReleaseId,
    schema_version: schemaVersion,
    ontology_version: ontologyVersion,
    predicate_registry_version: predicateRegistryVersion,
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

  db.prepare(`INSERT OR IGNORE INTO patches
    (patch_id, workspace_id, run_id, base_release_id, ontology_version, predicate_registry_version, policy_version, policy_hash, created_at, content_hash, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')`)
    .run(patchId, workspaceId, runId, resolvedBaseReleaseId, ontologyVersion, predicateRegistryVersion, policyVersion, policyHash, now, pHash)

  const insertOp = db.prepare(`INSERT OR IGNORE INTO patch_ops
    (op_id, patch_id, op_index, workspace_id, kind, target_id, expected_revision, payload_json, payload_hash, depends_on_op_ids_json, risk_class)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'low')`)
  for (const o of ops) {
    insertOp.run(o.opId, patchId, o.index, workspaceId, o.kind, o.targetId, o.expectedRevision, JSON.stringify(o.payloadJson), o.payloadHash, JSON.stringify(o.dependsOn))
  }

  const gates = createGateRunner({ db, workspaceId, clock: () => now })
  for (const rec of claimRecords) {
    for (const gateId of ['G0', 'G1', 'G2', 'G3', 'G4']) {
      gates.evaluateGate({
        runId,
        stage: 'S06',
        gateId,
        subjectKind: 'claim',
        subjectId: rec.claimId,
        subjectRevision: rec.revision,
        policyVersion,
        policyHash,
        payloadHash: rec.payloadHash,
        dependencyHash: rec.dependencyHash,
        baseReleaseId: resolvedBaseReleaseId,
        checks: [{ check_id: 'factory_verified', status: 'pass' }],
        primaryReasonCode: null,
      })
    }
  }

  const publisher = createPublisher({ db, workspaceId, clock: () => now })
  const receipt = publisher.commit({
    patchId,
    approvedOpIds: ops.map(o => o.opId),
    idempotencyKey,
  })

  return {
    published: true,
    replayed: receipt.replayed,
    releaseId: receipt.releaseId,
    receiptId: receipt.receiptId,
    patchId,
    publishedClaimIds,
    publishedEntityIds,
    skipped,
    receipt,
  }
}
