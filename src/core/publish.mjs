// src/core/publish.mjs — P2a-06/P2a.1 发布事务（seam：createPublisher）
//
// 权威：contracts/publish-transaction.md §2（G6 事务内 10 步顺序）+ release-model.md §3/§4
//       + contracts/gates.md §3（publishable 公式）+ contracts/closure.md §3/§5。
//
// P2a.1 信任边界（CC-01..CC-06，2026-12-01）：
//   * 调用方只能选择 op 子集与幂等键；不得提供门禁结论、审核布尔值、版本、闭包成员。
//   * 门禁只认与 (claim revision, payload_hash, dependency_hash, policy_hash, base_release_id)
//     完全绑定的 gate_results 行；任一字段缺失或不符 → 不放行。
//   * 闭包由核心用 createClosureEngine 计算；成员必须真实存在；contradicts 只进发布历史。
//   * 高风险（policy/verifier/reuse）必须命中五元组绑定的人工审核；受信 channel 默认为空
//     （真人通道验证前 fail-closed）。
//   * patch 必须冻结/已验证；content_hash 必须可由 patch_ops 复算。
//
// 已知缺口（不臆造）：releases 无 release_kind 列 → advisory 发布通道（Q3）未实现；
// 本文件只做 reference 发布，release_advisory_claims 恒为空，advisory claim 不得进入
// release_members 的 published 部分。

import { createHash } from 'node:crypto'
import { patchHash as patchHashOf, approvedSubsetHash, H } from './hashes.mjs'
import { publishable, policyRequiresReview, isExpansion } from './gates.mjs'
import { createClosureEngine, buildClosureRefs } from './closure.mjs'
import { createReleaseView } from './release-view.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })
const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const json = (s, fallback = {}) => { try { return JSON.parse(s ?? '') ?? fallback } catch { return fallback } }

const ALLOWED_COMMIT_KEYS = new Set(['patchId', 'approvedOpIds', 'idempotencyKey'])
const CLAIM_GATES = ['G0', 'G1', 'G2', 'G3', 'G4']

export function createPublisher({
  db, workspaceId, clock = () => new Date().toISOString(),
  trustedReviewChannels = [],
  acceptedIdentityAssurance = ['verified_human'],
  closure = () => [],
}) {
  const trustedChannels = new Set(trustedReviewChannels)
  const acceptedAssurance = new Set(acceptedIdentityAssurance)
  const closures = createClosureEngine({ db, workspaceId, clock })

  function getPatch(patchId) {
    const patch = db.prepare('SELECT * FROM patches WHERE patch_id=? AND workspace_id=?').get(patchId, workspaceId)
    if (!patch) throw err('PATCH_NOT_FOUND', `patch ${patchId} 不存在`)
    const ops = db.prepare('SELECT * FROM patch_ops WHERE patch_id=? AND workspace_id=? ORDER BY op_index').all(patchId, workspaceId)
    return { patch, ops }
  }

  function recomputePatchHash(patch, ops) {
    return patchHashOf({
      patch_id: patch.patch_id,
      base_release_id: patch.base_release_id,
      schema_version: patch.schema_version,
      ontology_version: patch.ontology_version,
      predicate_registry_version: patch.predicate_registry_version,
      policy_hash: patch.policy_hash,
      release_kind: 'reference',
      operations: ops.map(o => ({
        op_id: o.op_id, kind: o.kind, target_id: o.target_id,
        expected_revision: o.expected_revision, payload_hash: o.payload_hash,
        depends_on_op_ids: json(o.depends_on_op_ids_json, []),
      })),
      dependencies: [],
    })
  }

  function assertPatchUsable(patch, ops) {
    if (!['frozen', 'verified'].includes(patch.status)) {
      throw err('PATCH_NOT_FROZEN', `patch ${patch.patch_id} 状态 ${patch.status}，只有 frozen/verified 可提交`)
    }
    if (!patch.policy_hash) throw err('POLICY_HASH_MISSING', `patch ${patch.patch_id} 缺 policy_hash（不得用调用方自述值代替）`)
    const expected = recomputePatchHash(patch, ops)
    if (expected !== patch.content_hash) {
      throw err('PATCH_HASH_MISMATCH', `patch ${patch.patch_id} content_hash=${patch.content_hash} ≠ 复算 ${expected}`)
    }
  }

  /** 读 claim revision 事实；闭包与门禁都只从这里取。 */
  function loadClaim(claimId, revision) {
    const claim = db.prepare('SELECT * FROM claims WHERE claim_id=? AND workspace_id=?').get(claimId, workspaceId)
    if (!claim) return null
    if (revision == null) revision = claim.revision
    const rev = db.prepare('SELECT * FROM claim_revisions WHERE claim_id=? AND revision=? AND workspace_id=?').get(claimId, revision, workspaceId)
    if (!rev) return null
    const bindings = db.prepare(`SELECT eb.*, e.snapshot_id FROM evidence_bindings eb
                                   LEFT JOIN evidence e ON e.evidence_id = eb.evidence_id
                                  WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
                                  ORDER BY eb.binding_id, eb.revision`).all(workspaceId, claimId, revision)
    return {
      claim_id: claim.claim_id,
      revision: rev.revision,
      claim_type: rev.claim_type,
      polarity: rev.polarity,
      modality: rev.modality,
      causal_claim: rev.causal_claim === 1,
      scope_id: rev.scope_id,
      scope_revision: 0,
      scope: scopeOf(rev.scope_id),
      expression: json(rev.expression_json),
      derivation: json(rev.derivation_json),
      lifecycle: json(rev.lifecycle_json),
      evidence_bindings: bindings.map(b => ({
        binding_id: b.binding_id, revision: b.revision, evidence_id: b.evidence_id,
        relationship: b.relationship, directness: b.directness, scope_match: b.scope_match,
        snapshot_id: b.snapshot_id ?? null, snapshot_revision: 0, evidence_revision: 0,
      })),
      ontology_version: rev.ontology_version,
      predicate_registry_version: rev.predicate_registry_version,
      dependency_hash: rev.dependency_hash,
      _row: rev,
      _claim: claim,
    }
  }

  function scopeOf(scopeId) {
    const row = db.prepare('SELECT dimensions_json, valid_time_json FROM scopes WHERE scope_id=? AND workspace_id=?').get(scopeId, workspaceId)
    if (!row) return null
    const d = json(row.dimensions_json, {})
    return { dimensions: d.dimensions ?? d, valid_time: json(row.valid_time_json) }
  }

  /** 节点可用性（closure.md §4）：缺失/未 admitted/ provisional 一律不可用。 */
  function availability(node) {
    if (!node || !node.kind) return false
    switch (node.kind) {
      case 'claim': return !!loadClaim(node.id, node.revision ?? 0)
      case 'scope': return !!db.prepare('SELECT 1 FROM scopes WHERE scope_id=? AND workspace_id=?').get(node.id, workspaceId)
      case 'entity': {
        const e = db.prepare('SELECT status FROM entities WHERE entity_id=? AND workspace_id=?').get(node.id, workspaceId)
        return !!e && e.status !== 'discarded' && e.status !== 'provisional'
      }
      case 'evidence': {
        const e = db.prepare('SELECT status FROM evidence WHERE evidence_id=? AND workspace_id=?').get(node.id, workspaceId)
        return !!e && e.status === 'admitted'
      }
      case 'binding': return !!db.prepare('SELECT 1 FROM evidence_bindings WHERE binding_id=? AND revision=? AND workspace_id=?').get(node.id, node.revision ?? 0, workspaceId)
      case 'snapshot': return !!db.prepare('SELECT 1 FROM snapshots WHERE snapshot_id=? AND workspace_id=?').get(node.id, workspaceId)
      case 'inference': return !!db.prepare('SELECT 1 FROM inferences WHERE inference_id=? AND workspace_id=?').get(node.id, workspaceId)
      case 'predicate':
      case 'taxonomy_concept': return true // registry 版本由 G1 校验；此处不伪造缺失
      default: return false
    }
  }

  /** 闭包成员必须真实存在（不能只做字符串比对）。 */
  function verifyMembersExist(members) {
    for (const m of members) {
      if (!availability(m)) throw err('CLOSURE_MEMBER_NOT_FOUND', `闭包成员不可用：${m.kind}:${m.id}@${m.revision ?? 0}`)
    }
  }

  function counterBindingsOf(seeds) {
    const out = []
    for (const s of seeds) {
      const rows = db.prepare(`SELECT eb.binding_id, eb.revision, eb.claim_id, eb.evidence_id, eb.relationship, e.snapshot_id
                                 FROM evidence_bindings eb LEFT JOIN evidence e ON e.evidence_id = eb.evidence_id
                                WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=? AND eb.relationship='contradicts'`).all(workspaceId, s.claimId, s.revision)
      for (const r of rows) out.push({
        bindingId: r.binding_id, bindingRevision: r.revision, claimId: r.claim_id,
        evidenceId: r.evidence_id, relationship: 'contradicts', snapshotId: r.snapshot_id ?? null,
      })
    }
    return out
  }

  function sourceOriginOf(claim) {
    const rows = db.prepare(`SELECT s.origin FROM evidence_bindings eb
                               JOIN evidence e ON e.evidence_id = eb.evidence_id
                               JOIN snapshots sn ON sn.snapshot_id = e.snapshot_id
                               JOIN sources s ON s.source_id = sn.source_id
                              WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?`).all(workspaceId, claim.claim_id, claim.revision)
    return rows.some(r => r.origin === 'project_internal') ? 'project_internal' : 'public'
  }

  function expansionOf(claim) {
    const d = claim.derivation ?? {}
    if (d.method === 'direct_extraction' || !Array.isArray(d.premises) || d.premises.length === 0) return false
    const premises = d.premises.map(p => loadClaim(p.claim_id, p.revision ?? 1)).filter(Boolean)
    if (premises.length === 0) return false
    return isExpansion(claim.scope ?? { dimensions: {} }, premises.map(p => p.scope ?? { dimensions: {} }), closure).expansion
  }

  function boundVerificationDecision(op, patch) {
    return db.prepare(`SELECT vd.verdict, vd.human_review_required
                         FROM verification_decisions vd
                         JOIN verifications v ON v.report_id = vd.report_id
                        WHERE v.workspace_id=? AND v.patch_id=? AND v.patch_hash=? AND vd.op_id=?
                        ORDER BY v.checked_at DESC, vd.rowid DESC LIMIT 1`)
      .get(workspaceId, patch.patch_id, patch.content_hash, op.op_id) ?? null
  }

  function reviewRequirement(op, claim, patch) {
    const reasons = []
    const p = policyRequiresReview({
      claimType: claim.claim_type,
      causalClaim: claim.causal_claim,
      derivationMethod: claim.derivation?.method ?? 'direct_extraction',
      scopeExpansion: expansionOf(claim),
      sourceOrigin: sourceOriginOf(claim),
    })
    reasons.push(...p.reasons)
    const dec = boundVerificationDecision(op, patch)
    if (dec?.human_review_required === 1) reasons.push('verifier_flagged_human')
    return { required: reasons.length > 0, reasons, decisionVerdict: dec?.verdict ?? 'pass' }
  }

  function findValidReview(op, patch, claimBinding) {
    const now = clock()
    const assurance = [...acceptedAssurance]
    if (assurance.length === 0) return null
    const placeholders = assurance.map(() => '?').join(',')
    const rows = db.prepare(`SELECT * FROM human_reviews
                              WHERE workspace_id=? AND patch_id=? AND patch_hash=? AND base_release_id=?
                                AND decision IN ('approve','approve_with_conditions')
                                AND policy_hash=? AND dependency_hash=?
                                AND identity_assurance IN (${placeholders})
                                AND reviewed_at<=? AND (expires_at IS NULL OR expires_at>?)
                              ORDER BY reviewed_at DESC, rowid DESC`).all(
      workspaceId, patch.patch_id, patch.content_hash, patch.base_release_id,
      patch.policy_hash, claimBinding.dependencyHash, ...assurance, now, now,
    )
    for (const r of rows) {
      const approved = json(r.approved_op_ids_json, [])
      if (!approved.includes(op.op_id)) continue
      if (!trustedChannels.has(r.channel)) continue
      return { reviewId: r.review_id, channel: r.channel }
    }
    return null
  }

  function boundGate(claimId, gateId, b) {
    if (!b.payloadHash || !b.dependencyHash || !b.policyHash || !b.baseReleaseId || b.claimRevision == null) return null
    const row = db.prepare(`SELECT gate_verdict FROM gate_results
                             WHERE workspace_id=? AND subject_kind='claim' AND subject_id=? AND gate_id=?
                               AND subject_revision=? AND payload_hash=? AND dependency_hash=?
                               AND policy_hash=? AND base_release_id=?
                             ORDER BY decided_at DESC, rowid DESC LIMIT 1`).get(
      workspaceId, claimId, gateId, b.claimRevision, b.payloadHash, b.dependencyHash, b.policyHash, b.baseReleaseId,
    )
    return row ? row.gate_verdict : null
  }

  const SUPPORTED_OP_KINDS = new Set(['propose_claim_revision', 'add_entity', 'propose_deprecation'])

  function validateSelectedOps(patch, allOps, approvedOpIds) {
    if (!Array.isArray(approvedOpIds) || approvedOpIds.length === 0) throw err('PUBLISHABLE_REQUIRED', 'approvedOpIds 为空，无可发布子集')
    if (new Set(approvedOpIds).size !== approvedOpIds.length) throw err('INVALID_ARGUMENT', 'approvedOpIds 含重复项')
    const byId = new Map(allOps.map(o => [o.op_id, o]))
    const selected = approvedOpIds.map(id => {
      const op = byId.get(id)
      if (!op) throw err('INVALID_ARGUMENT', `op ${id} 不属于 patch ${patch.patch_id}`)
      if (!SUPPORTED_OP_KINDS.has(op.kind)) throw err('UNSUPPORTED_OP_KIND', `不支持的 op kind: ${op.kind}`)
      return op
    })
    return selected
  }

  function prepareOps(patch, ops) {
    const claimOps = []
    const entityPromotions = new Map() // entityId -> revision
    const deprecations = []
    for (const op of ops) {
      if (op.kind === 'add_entity') {
        const ent = db.prepare('SELECT entity_id, status, current_revision FROM entities WHERE entity_id=? AND workspace_id=?')
          .get(op.target_id, workspaceId)
        if (!ent) throw err('ENTITY_NOT_FOUND', `实体 ${op.target_id} 不存在`)
        if (op.expected_revision != null && ent.current_revision !== op.expected_revision) {
          throw err('CONFLICT', `entity ${op.target_id} revision ${ent.current_revision} ≠ expected ${op.expected_revision}`)
        }
        if (!['provisional', 'published'].includes(ent.status)) {
          throw err('INVALID_LIFECYCLE', `entity ${op.target_id} 状态 ${ent.status}，不可发布`)
        }
        if (ent.status === 'provisional') entityPromotions.set(ent.entity_id, ent.current_revision)
        continue
      }

      if (op.expected_revision == null) throw err('INVALID_ARGUMENT', `op ${op.op_id} 缺 expected_revision（不得退化为 0）`)
      const claim = loadClaim(op.target_id, op.expected_revision)
      if (!claim) throw err('CONFLICT', `claim ${op.target_id}@${op.expected_revision} 不存在`)
      if (claim._claim.revision !== op.expected_revision) {
        throw err('CONFLICT', `claim ${op.target_id} revision ${claim._claim.revision} ≠ expected ${op.expected_revision}`)
      }

      if (op.kind === 'propose_deprecation') {
        if (claim._claim.lifecycle_status !== 'published') {
          throw err('INVALID_LIFECYCLE', `propose_deprecation 仅支持 published claim，当前为 ${claim._claim.lifecycle_status}`)
        }
        deprecations.push({ op, claim })
        continue
      }

      if (claim._claim.release_kind === 'advisory') {
        throw err('ADVISORY_NOT_ALLOWED_IN_REFERENCE', `claim ${op.target_id} 为 advisory，不得进入 reference release`)
      }
      if (!['verified', 'pending_review'].includes(claim._claim.lifecycle_status)) {
        throw err('INVALID_LIFECYCLE', `claim ${op.target_id} 状态 ${claim._claim.lifecycle_status}，不可发布`)
      }
      if (!claim.dependency_hash) throw err('MISSING_DEPENDENCY_HASH', `claim ${op.target_id}@${op.expected_revision} 缺 dependency_hash`)
      const binding = {
        claimRevision: op.expected_revision,
        payloadHash: op.payload_hash,
        dependencyHash: claim.dependency_hash,
        policyHash: patch.policy_hash,
        baseReleaseId: patch.base_release_id,
      }
      claimOps.push({ op, claim, binding })
    }
    return { claimOps, entityPromotions, deprecations, patch }
  }

  function checkPublishable(prepared) {
    const blocked = []
    const usedReviews = []
    let humanReviewNeeded = false
    for (const { op, claim, binding } of prepared.claimOps) {
      const verdicts = {}
      for (const g of CLAIM_GATES) verdicts[g] = boundGate(claim.claim_id, g, binding)
      const need = reviewRequirement(op, claim, prepared.patch)
      if (need.required) humanReviewNeeded = true
      const review = need.required ? findValidReview(op, prepared.patch, binding) : null
      if (review) usedReviews.push(review.reviewId)
      const p = publishable({
        gateVerdicts: verdicts,
        decisionVerdict: need.decisionVerdict,
        opPayloadHash: binding.payloadHash,
        frozenPayloadHash: binding.payloadHash,
        effectiveReview: need.required,
        hasValidHumanReview: !!review,
        claimRevision: claim.revision,
        reviewedClaimRevision: review ? claim.revision : null,
        closureAvailable: true,
      })
      if (!p.ok) blocked.push({ opId: op.op_id, reasons: p.reasons })
    }
    return { blocked, usedReviews, humanReviewNeeded }
  }

  function computeClosure(prepared) {
    const { claimOps, entityPromotions } = prepared
    if (claimOps.length === 0) return { members: [], removed: [] }
    const seeds = claimOps.map(({ claim }) => ({ claimId: claim.claim_id, revision: claim.revision }))
    const seedKeys = new Set(seeds.map(s => `${s.claimId}@${s.revision}`))
    const avail = (node) => {
      if (node?.kind === 'entity' && entityPromotions.has(node.id)) return true
      if (node?.kind !== 'claim') return availability(node)
      const key = `${node.id}@${node.revision ?? 0}`
      if (seedKeys.has(key)) return !!loadClaim(node.id, node.revision)
      const c = db.prepare('SELECT lifecycle_status FROM claims WHERE claim_id=? AND workspace_id=?').get(node.id, workspaceId)
      return c?.lifecycle_status === 'published' && !!loadClaim(node.id, node.revision)
    }
    const result = closures.computeValidityClosure({
      seeds,
      getClaim: (id, revision) => loadClaim(id, revision),
      availability: avail,
    })
    const present = new Set(result.members.filter(m => m.kind === 'claim').map(m => `${m.id}@${m.revision ?? 0}`))
    for (const s of seeds) {
      if (!present.has(`${s.claimId}@${s.revision}`)) {
        const removed = result.removed.find(r => r.kind === 'claim' && r.id === s.claimId)
        throw err('CLOSURE_SEED_UNAVAILABLE', `已批准 claim ${s.claimId}@${s.revision} 不在有效性闭包内：${removed?.reason ?? 'unknown'}`)
      }
    }
    for (const m of result.members) {
      if (m.kind === 'entity' && entityPromotions.has(m.id)) continue
      if (!availability(m)) throw err('CLOSURE_MEMBER_NOT_FOUND', `闭包成员不可用：${m.kind}:${m.id}@${m.revision ?? 0}`)
    }
    const provisional = result.members.filter(
      m => m.kind === 'entity' && !entityPromotions.has(m.id) &&
        db.prepare('SELECT status FROM entities WHERE entity_id=?').get(m.id)?.status === 'provisional',
    )
    if (provisional.length > 0) throw err('PROVISIONAL_ENTITY_IN_PUBLISHED_CLAIM', `闭包含 provisional 实体：${provisional.map(m => m.id).join(',')}`)
    return result
  }

  /**
   * 提交一次发布。见契约 §2。
   * @param {{patchId:string, approvedOpIds:string[], idempotencyKey?:string}} opts
   */
  function commit(opts = {}) {
    for (const k of Object.keys(opts)) {
      if (!ALLOWED_COMMIT_KEYS.has(k)) throw err('INVALID_ARGUMENT', `commit() 不接受字段 ${k}：门禁/审核/版本/闭包只能由核心从 DB 读取`)
    }
    const { patchId, approvedOpIds, idempotencyKey = null } = opts
    if (!patchId) throw err('INVALID_ARGUMENT', 'patchId 必填')

    const { patch, ops: allOps } = getPatch(patchId)
    const ops = validateSelectedOps(patch, allOps, approvedOpIds)

    const subsetHash = approvedSubsetHash({
      patch_hash: patch.content_hash,
      base_release_id: patch.base_release_id,
      policy_hash: patch.policy_hash,
      approved: ops.map(o => ({ op_id: o.op_id, payload_hash: o.payload_hash })),
    })
    const digest = H('receipt', { patch_hash: patch.content_hash, approved_subset_hash: subsetHash })
    const key = idempotencyKey ?? `${workspaceId}:${patch.content_hash}:${subsetHash}`
    const now = clock()

    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('PRAGMA defer_foreign_keys=ON')

      // ---- 步骤 0：幂等前置（必须先于 base 校验） ----
      const prior = db.prepare('SELECT payload_digest, receipt_id FROM idempotency WHERE workspace_id=? AND idempotency_key=?').get(workspaceId, key)
      if (prior) {
        if (prior.payload_digest !== digest) throw err('IDEMPOTENCY_CONFLICT', `幂等键 ${key} 已存在但 payload_digest 不同`)
        const rc = db.prepare('SELECT produced_release_id FROM receipts WHERE receipt_id=?').get(prior.receipt_id)
        db.exec('COMMIT')
        return { releaseId: rc.produced_release_id, receiptId: prior.receipt_id, replayed: true, idempotencyKey: key }
      }

      // ---- 幂等未命中后才校验 patch 状态/哈希（重放必须早于 committed 检查） ----
      assertPatchUsable(patch, allOps)

      // ---- 步骤 1-2：指针与 base ----
      const cur = db.prepare('SELECT release_id, seq FROM current_release WHERE workspace_id=?').get(workspaceId)
      if (!cur) throw err('NO_CURRENT_RELEASE', 'current_release 指针缺失')
      if (cur.release_id !== patch.base_release_id) throw err('STALE_BASE', `base ${patch.base_release_id} ≠ 当前指针 ${cur.release_id}`)

      // ---- 步骤 3-4：版本、门禁、审核（全部从 DB 事实） ----
      const prepared = prepareOps(patch, ops)
      const { blocked, usedReviews } = checkPublishable(prepared)
      if (blocked.length > 0) throw err('PUBLISHABLE_REQUIRED', `存在不可发布的 op：${JSON.stringify(blocked)}`, { blocked })

      // ---- 步骤 5：真实有效性闭包 ----
      const closureRes = computeClosure(prepared)
      const counterBindings = counterBindingsOf(prepared.claimOps.map(({ claim }) => ({ claimId: claim.claim_id, revision: claim.revision })))

      // ---- 步骤 6-7：写 release 系表 ----
      const seq = db.prepare('SELECT MAX(seq) AS last FROM releases WHERE workspace_id=?').get(workspaceId).last + 1
      const releaseId = `release:${String(workspaceId).replace(/[^a-z0-9]/g, '')}.r${seq}`
      const receiptId = `receipt:${String(patchId).replace(/[^a-z0-9]/gi, '_')}.${seq}`
      const idemId = `idem:${String(workspaceId).replace(/[^a-z0-9]/g, '')}.${seq}`
      const claimRevisionRefs = prepared.claimOps.map(({ claim }) => ({ claim_id: claim.claim_id, revision: claim.revision }))
      const closureRefs = buildClosureRefs(closureRes.members, counterBindings)
      const manifestHash = H('manifest', { release_id: releaseId, patch_hash: patch.content_hash, subset_hash: subsetHash, seq, closure_refs: closureRefs })

      db.prepare('INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,?,?,?)').run(releaseId, patchId, now)
      db.prepare(`INSERT INTO releases(release_id,workspace_id,parent_release_id,seq,published_at,patch_id,committed_operation_ids_json,claim_revision_refs_json,closure_refs_json,review_refs_json,ontology_version,predicate_registry_version,taxonomy_versions_json,policy_version,schema_version,manifest_hash,provisional_entity_ids_json,idempotency_key,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        releaseId, workspaceId, cur.release_id, seq, now, patchId,
        JSON.stringify(ops.map(o => o.op_id)), JSON.stringify(claimRevisionRefs),
        JSON.stringify(closureRefs), JSON.stringify(usedReviews),
        patch.ontology_version, patch.predicate_registry_version, JSON.stringify([]),
        patch.policy_version, '1.0.0', manifestHash, JSON.stringify([]), key, now,
      )

      const insMember = db.prepare(`INSERT OR IGNORE INTO release_members(release_id,member_kind,member_id,member_revision,workspace_id,content_hash,member_state,added_at) VALUES(?,?,?,?,?,?,?,?)`)
      for (const m of closureRes.members) {
        insMember.run(releaseId, m.kind, m.id, m.revision ?? 0, workspaceId, m.contentHash ?? null, m.state === 'provisional' ? 'provisional' : 'published', now)
      }
      for (const [entityId, entRev] of prepared.entityPromotions) {
        insMember.run(releaseId, 'entity', entityId, entRev, workspaceId, null, 'published', now)
      }
      const insCounter = db.prepare(`INSERT OR IGNORE INTO release_counter_bindings(release_id,binding_id,binding_revision,claim_id,evidence_id,relationship,snapshot_id,workspace_id,added_at) VALUES(?,?,?,?,?,?,?,?,?)`)
      for (const cb of counterBindings) {
        insCounter.run(releaseId, cb.bindingId, cb.bindingRevision, cb.claimId, cb.evidenceId, cb.relationship, cb.snapshotId, workspaceId, now)
      }

      db.prepare(`INSERT INTO receipts(receipt_id,workspace_id,kind,idempotency_key,basis_release_id,produced_release_id,reused_claim_refs_json,payload_digest,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(receiptId, workspaceId, 'release', key, patch.base_release_id, releaseId, '[]', digest, now)
      db.prepare(`INSERT INTO idempotency(idempotency_id,workspace_id,idempotency_key,payload_digest,receipt_id,created_at) VALUES(?,?,?,?,?,?)`)
        .run(idemId, workspaceId, key, digest, receiptId, now)

      // ---- 步骤 8：CAS 指针 ----
      const cas = db.prepare('UPDATE current_release SET release_id=?, previous_release_id=?, seq=?, updated_at=? WHERE workspace_id=? AND release_id=?')
        .run(releaseId, cur.release_id, seq, now, workspaceId, cur.release_id)
      if (cas.changes !== 1) throw err('STALE_BASE', 'current_release CAS 失败（指针已前移）')

      // ---- 步骤 9：claims & entities 生命周期（带 revision CAS） ----
      const updEnt = db.prepare(`UPDATE entities SET status='published', published_in_release_id=?, updated_at=?
                                  WHERE entity_id=? AND workspace_id=? AND status='provisional'`)
      for (const [entityId] of prepared.entityPromotions) {
        const u = updEnt.run(releaseId, now, entityId, workspaceId)
        if (u.changes !== 1) throw err('CONFLICT', `entity ${entityId} 晋升 CAS 失败`)
      }

      const updClaim = db.prepare(`UPDATE claims SET lifecycle_status='published', maturity=?, published_in_release_id=?, updated_at=?
                                    WHERE claim_id=? AND workspace_id=? AND revision=? AND lifecycle_status IN ('verified','pending_review')`)
      for (const { claim } of prepared.claimOps) {
        if (!['K1', 'K2', 'K3', 'K4'].includes(claim._claim.maturity)) {
          throw err('MATURITY_BELOW_K1', `published 需 maturity ≥ K1，收到 ${claim._claim.maturity}`)
        }
        const upd = updClaim.run(claim._claim.maturity, releaseId, now, claim.claim_id, workspaceId, claim.revision)
        if (upd.changes !== 1) throw err('CONFLICT', `claim ${claim.claim_id}@${claim.revision} 生命周期 CAS 失败`)
        db.prepare(`INSERT INTO release_lifecycle_changes(release_id,claim_id,revision,lifecycle_status,changed_at) VALUES(?,?,?,?,?)`)
          .run(releaseId, claim.claim_id, claim.revision, 'published', now)
      }

      const depClaim = db.prepare(`UPDATE claims SET lifecycle_status='deprecated', updated_at=?
                                    WHERE claim_id=? AND workspace_id=? AND revision=? AND lifecycle_status='published'`)
      for (const { claim } of prepared.deprecations) {
        const upd = depClaim.run(now, claim.claim_id, workspaceId, claim.revision)
        if (upd.changes !== 1) throw err('CONFLICT', `claim ${claim.claim_id}@${claim.revision} 弃用 CAS 失败`)
        db.prepare(`INSERT INTO release_lifecycle_changes(release_id,claim_id,revision,lifecycle_status,changed_at) VALUES(?,?,?,?,?)`)
          .run(releaseId, claim.claim_id, claim.revision, 'deprecated', now)
      }

      db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()
      db.prepare('UPDATE patches SET status=? WHERE patch_id=? AND workspace_id=?').run('committed', patchId, workspaceId)

      // ---- 步骤 10：事件 ----
      const evSeq = db.prepare('SELECT COALESCE(MAX(seq),0)+1 s FROM events WHERE workspace_id=?').get(workspaceId).s
      db.prepare(`INSERT INTO events(event_id,workspace_id,seq,run_id,event_type,actor,actor_type,payload_json,recorded_at) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(`event:release_committed.${seq}`, workspaceId, evSeq, patch.run_id, 'release_committed', 'core', 'system',
          JSON.stringify({ releaseId, patchId, seq, approvedOps: ops.map(o => o.op_id) }), now)

      db.exec('COMMIT')
      return { releaseId, receiptId, seq, replayed: false, idempotencyKey: key }
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
  }

  /**
   * stateAt(R)（release-model.md §3）：完整 release 视图，见 src/core/release-view.mjs。
   * 只读 chain(R) 的不可变行；不读 current_release / claims 当前状态。
   */
  function preview({ patchId, approvedOpIds }) {
    const { patch, ops: allOps } = getPatch(patchId)
    const ops = validateSelectedOps(patch, allOps, approvedOpIds)
    assertPatchUsable(patch, allOps)
    const pointer = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (pointer?.release_id !== patch.base_release_id) throw err('STALE_BASE', '当前发布指针已经变化')
    const prepared = prepareOps(patch, ops)
    const checked = checkPublishable(prepared)
    if (checked.blocked.length === 0) computeClosure(prepared)
    return {
      humanReviewNeeded: checked.humanReviewNeeded,
      publishable: checked.blocked.length === 0 && prepared.claimOps.length > 0,
      blocked: checked.blocked,
    }
  }

  function stateAt(releaseId) {
    return createReleaseView({ db, workspaceId }).stateAt(releaseId)
  }

  return { commit, preview, stateAt }
}
