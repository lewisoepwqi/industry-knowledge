// Publish the explicitly verified subset of this pilot's reference candidates.
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { openStore } from '../src/core/store.mjs'
import { H, opPayloadHash, patchHash, dependencyHash } from '../src/core/hashes.mjs'
import { createArtifactStore } from '../src/core/artifact-store.mjs'
import { createGateRunner } from '../src/core/gates.mjs'
import { createReferenceWorkflow } from '../src/core/reference-workflow.mjs'
import { createPublisher } from '../src/core/publish.mjs'

const [stagePath, candidatesPath, verificationPath, flag] = process.argv.slice(2)
if (!stagePath || !candidatesPath || !verificationPath) {
  throw new Error('Usage: node tools/v04-publish-reference.mjs <stage.json> <candidates.json> <verification.json> [--prepare-only]')
}
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const json = JSON.stringify
const stage = read(stagePath)
const compiled = read(candidatesPath)
const review = read(verificationPath)
const { workspaceDir, workspaceId, runId } = stage
const digest = H('reference_verification_input', compiled.candidates)
if (review.workspaceId !== workspaceId || review.runId !== runId || review.inputDigest !== digest ||
    !review.model?.provider || !review.model?.model) throw new Error('核验报告未绑定本次候选')

let slotBindings
const scratch = mkdtempSync(join(tmpdir(), 'ik-reference-recheck-'))
try {
  const compiler = fileURLToPath(new URL('./v04-compile-reference.mjs', import.meta.url))
  execFileSync(process.execPath, [compiler, stagePath, join(scratch, 'compiled')])
  const fresh = read(join(scratch, 'compiled', 'candidates.json'))
  slotBindings = fresh.slotBindings
  if (fresh.basis !== compiled.basis || H('reference_verification_input', fresh.candidates) !== digest) {
    throw new Error('候选与当前授权、来源或原件复核不一致')
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}

const decisions = new Map(review.decisions.map(decision => [decision.claimId, decision]))
const approved = compiled.candidates.filter(({ claim }) => {
  const decision = decisions.get(claim.claim_id)
  return decision?.semantic === 'pass' && decision.scope === 'pass' && typeof decision.rationale === 'string' &&
    decision.rationale.trim() && claim.claim_type === 'descriptive' && claim.causal_claim === false &&
    claim.derivation.method === 'direct_extraction' && claim.derivation.premises.length === 0
})
if (approved.length === 0) throw new Error('没有通过语义和时点核验的低风险候选')

const { db, close } = openStore(join(workspaceDir, 'reference.sqlite'))
try {
  const run = db.prepare(`
    SELECT r.state, r.base_release_id, w.ontology_version, w.predicate_registry_version
      FROM runs r JOIN workspaces w ON w.workspace_id=r.workspace_id
     WHERE r.run_id=? AND r.workspace_id=?
  `).get(runId, workspaceId)
  if (!run) throw new Error('运行不存在')
  const workflow = run.state !== 'created' ? createReferenceWorkflow({ db, workspaceId, workspaceDir, runId }) : null
  workflow?.checkCandidate(digest)
  if (flag === '--prepare-only' && !workflow) throw new Error('Prepare-only requires the reference workflow')
  const callKey = `reference-verification:${runId}:${digest}`
  const verifierCallKey = `${callKey}#1`
  const reportArtifactId = `art:${callKey}`
  const persisted = db.prepare('SELECT 1 FROM stage_artifacts WHERE artifact_id=? AND workspace_id=? AND run_id=?')
    .get(reportArtifactId, workspaceId, runId)
  if (!persisted) throw new Error('缺少可信 DSH 核验结果工件')
  const store = createArtifactStore({ db, workspaceId, runId, workspaceDir })
  if (JSON.stringify(JSON.parse(store.getArtifact(reportArtifactId).payload)) !== JSON.stringify(review)) {
    throw new Error('核验报告与持久化结果不同')
  }
  const verifierCall = db.prepare(`
    SELECT ledger_id FROM budget_ledger_v2 WHERE workspace_id=? AND run_id=? AND call_key=? AND status='settled'
  `).get(workspaceId, runId, verifierCallKey)
  const invocation = db.prepare(`
    SELECT event_id FROM events WHERE workspace_id=? AND run_id=? AND event_type='agent_invocation_recorded'
      AND json_extract(payload_json,'$.role')='verifier'
      AND json_extract(payload_json,'$.callKey')=?
    ORDER BY seq DESC LIMIT 1
  `).get(workspaceId, runId, callKey)
  if (!verifierCall || !invocation) throw new Error('缺少已绑定核验调用与结果记录')

  const version = '1.0.0'
  const policyVersion = 'policy:reference-v04-disclosure'
  const policyHash = H('policy', { version: policyVersion, source: 'public', scope: 'enterprise_disclosure_date', gates: ['G0','G1','G2','G3','G4'] })
  const patchId = 'patch:reference-v04.' + digest.slice(7, 23)
  const now = new Date().toISOString()
  const entities = [...new Map(approved.flatMap(c => c.entities).map(entity => [entity.entity_id, entity])).values()]
  const op = (index, kind, id, payload) => ({
    op_id: `op:reference-v04.${digest.slice(7, 23)}.${index}`, kind, target_id: id, expected_revision: 1,
    payload, payload_hash: opPayloadHash(payload), depends_on_op_ids: [],
  })
  const entityOps = entities.map((entity, index) => op(index, 'add_entity', entity.entity_id, entity))
  const claimOps = approved.map((c, index) => op(entities.length + index, 'propose_claim_revision', c.claim.claim_id, c))
  for (const entity of entities) {
    const existing = db.prepare('SELECT entity_type,canonical_name,current_revision FROM entities WHERE entity_id=? AND workspace_id=?')
      .get(entity.entity_id, workspaceId)
    if (existing && (existing.entity_type !== entity.entity_type || existing.canonical_name !== entity.name || existing.current_revision !== 1)) {
      throw new Error('实体身份或 revision 与候选不一致')
    }
  }
  const ops = [...entityOps, ...claimOps]
  const hash = patchHash({
    patch_id: patchId, base_release_id: run.base_release_id, schema_version: version,
    ontology_version: run.ontology_version, predicate_registry_version: run.predicate_registry_version,
    policy_hash: policyHash, release_kind: 'reference', operations: ops,
  })
  const prior = db.prepare('SELECT content_hash FROM patches WHERE patch_id=? AND workspace_id=?').get(patchId, workspaceId)
  if (prior && prior.content_hash !== hash) throw new Error('已有同 ID 的 patch 内容不同')
  if (!prior) {
    const pointer = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (pointer?.release_id !== run.base_release_id) throw new Error('当前 release 已变化，须重新核验')
    const entityRegistry = JSON.parse(readFileSync(new URL('../spec/v1/ontology/entity-types.json', import.meta.url), 'utf8'))
    if (entityRegistry.registry_version !== run.ontology_version) throw new Error('实体注册表版本不匹配')
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const entity of entities) {
        const type = entityRegistry.types.find(item => item.id === entity.entity_type)
        if (type?.status !== 'active' || !type.mvp_enabled) throw new Error('实体类型未启用')
        db.prepare(`INSERT OR IGNORE INTO entity_type_registry(type_id,registry_version,domain_group,label_zh,status,mvp_enabled,snapshot_at)
          VALUES(?,?,?,?,?,1,?)`).run(type.id, run.ontology_version, type.domain_group, type.label_zh, type.status, now)
        db.prepare(`INSERT OR IGNORE INTO entities(entity_id,workspace_id,entity_type,entity_type_registry_version,canonical_name,current_revision,created_at,updated_at)
          VALUES(?,?,?,?,?,1,?,?)`).run(entity.entity_id, workspaceId, entity.entity_type, run.ontology_version, entity.name, now, now)
        db.prepare(`INSERT OR IGNORE INTO entity_revisions(entity_id,revision,workspace_id,entity_type,canonical_name,ontology_version,recorded_at,created_by_run_id)
          VALUES(?,1,?,?,?,?,?,?)`).run(entity.entity_id, workspaceId, entity.entity_type, entity.name, run.ontology_version, now, runId)
      }
      db.prepare(`INSERT INTO patches(patch_id,workspace_id,run_id,base_release_id,ontology_version,predicate_registry_version,
        policy_version,policy_hash,status,created_at,frozen_at,content_hash) VALUES(?,?,?,?,?,?,?,?,'verified',?,?,?)`)
        .run(patchId, workspaceId, runId, run.base_release_id, run.ontology_version, run.predicate_registry_version,
          policyVersion, policyHash, now, now, hash)
      for (const [index, operation] of ops.entries()) {
        db.prepare(`INSERT INTO patch_ops(op_id,patch_id,op_index,workspace_id,kind,target_id,expected_revision,payload_json,payload_hash,risk_class)
          VALUES(?,?,?,?,?,?,?,?,?,'low')`).run(operation.op_id, patchId, index, workspaceId, operation.kind, operation.target_id,
          operation.expected_revision, json(operation.payload), operation.payload_hash)
      }
      const reportId = 'verification:reference-v04.' + digest.slice(7, 23)
      db.prepare(`INSERT INTO verifications(report_id,workspace_id,patch_id,patch_hash,base_release_id,policy_version,
        policy_hash,verifier_run_id,model_id,checked_at,report_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(reportId, workspaceId, patchId, hash, run.base_release_id, policyVersion, policyHash,
          invocation.event_id, `${review.model.provider}/${review.model.model}`, now, json(review))
      const gates = createGateRunner({ db, workspaceId, clock: () => now })
      for (const operation of claimOps) {
        const { claim, scope, evidence } = operation.payload
        const binding = {
          binding_id: 'binding:' + claim.claim_id.slice(6), revision: 1, evidence_id: evidence.evidenceId,
          relationship: 'supports', directness: 'direct', scope_match: 'exact', snapshot_content_hash: evidence.parsedHash,
        }
        const dep = dependencyHash({ ...claim, scope, evidence_bindings: [binding],
          ontology_version: run.ontology_version, predicate_registry_version: run.predicate_registry_version })
        const lifecycle = { ...claim.lifecycle, status: 'verified', maturity: 'K1' }
        db.prepare(`INSERT INTO scopes(scope_id,workspace_id,scope_kind,dimensions_json,conditions_json,valid_time_json,
          exclusions_json,scope_hash,recorded_at,recorded_by_run_id) VALUES(?,?,?,?,?,?,?,?,?,?)`)
          .run(scope.scope_id, workspaceId, scope.scope_kind, json(scope.dimensions), json(scope.conditions),
            json(scope.valid_time), json(scope.exclusions), claim.scope_hash, now, runId)
        db.prepare(`INSERT INTO claims(claim_id,workspace_id,revision,claim_type,polarity,modality,scope_id,derivation_method,
          causal_claim,created_at,updated_at,lifecycle_status,maturity) VALUES(?,?,1,'descriptive','positive','actual',?,
          'direct_extraction',0,?,?,'verified','K1')`).run(claim.claim_id, workspaceId, scope.scope_id, now, now)
        db.prepare(`INSERT INTO claim_revisions(claim_id,revision,workspace_id,claim_type,expression_json,polarity,modality,scope_id,
          causal_claim,derivation_json,lifecycle_json,content_hash,ontology_version,predicate_registry_version,dependency_hash,recorded_at)
          VALUES(?,1,?,'descriptive',?,'positive','actual',?,0,?,?,?,?,?,?,?)`).run(claim.claim_id, workspaceId,
          json(claim.expression), scope.scope_id, json(claim.derivation), json(lifecycle), H('claim_ir', claim),
          run.ontology_version, run.predicate_registry_version, dep, now)
        const admitted = db.prepare(`UPDATE evidence SET status='admitted', admitted_at=COALESCE(admitted_at,?)
          WHERE workspace_id=? AND evidence_id=? AND snapshot_id=? AND status IN ('candidate','admitted')`)
          .run(now, workspaceId, evidence.evidenceId, evidence.snapshotId)
        if (admitted.changes !== 1) throw new Error('待发布证据已变化')
        db.prepare(`INSERT INTO evidence_bindings(binding_id,revision,workspace_id,claim_id,claim_revision,evidence_id,
          relationship,directness,scope_match,assessed_at,recorded_at,independent_support)
          VALUES(?,1,?,?,1,?,'supports','direct','exact',?,?,1)`).run(binding.binding_id, workspaceId, claim.claim_id, evidence.evidenceId, now, now)
        const checks = ['explicit_public_quotation_rights', 'current_registry_and_schema', 'original_parsed_and_quote_hash',
          'independent_semantic_verdict', 'independent_scope_and_counterevidence_verdict']
        for (const [index, check] of checks.entries()) {
          gates.evaluateGate({ runId, stage: index < 3 ? 'S05' : 'S06', gateId: `G${index}`,
            subjectKind: 'claim', subjectId: claim.claim_id, subjectRevision: 1,
            policyVersion, policyHash, evaluatorRunId: index < 3 ? null : invocation.event_id,
            payloadHash: operation.payload_hash, dependencyHash: dep, baseReleaseId: run.base_release_id,
            checks: [{ check_id: check, status: 'pass' }] })
        }
        db.prepare(`INSERT INTO verification_decisions(decision_id,report_id,op_id,target_id,claim_id,revision,
          verdict,checks_json,rationale,evidence_binding_ids_json,dependency_hash)
          VALUES(?,?,?,?,?,1,'pass',?,?,?,?)`).run(`decision:${operation.op_id}`, reportId, operation.op_id, claim.claim_id,
          claim.claim_id, json(checks), decisions.get(claim.claim_id).rationale, json([binding.binding_id]), dep)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const publisher = createPublisher({ db, workspaceId })
  const approvedOpIds = ops.map(operation => operation.op_id)
  workflow?.prepareCommit({ digest, patchId, approvedOpIds, publisher })
  if (flag === '--prepare-only') {
    console.log(JSON.stringify({ patchId, approvedOpIds, state: workflow.state() }, null, 2))
  } else {
    const committed = publisher.commit({ patchId, approvedOpIds })
    const assessment = workflow?.recordPublication({
      patchId, releaseId: committed.releaseId, receiptId: committed.receiptId,
      slotClaims: slotBindings.filter(binding => approved.some(c => c.claim.claim_id === binding.claimId)),
    })
    console.log(JSON.stringify({ ...committed, patchId, patchHash: hash, verifierInvocationEvent: invocation.event_id,
      claimIds: approved.map(c => c.claim.claim_id), ...assessment }, null, 2))
  }
} finally {
  close()
}
