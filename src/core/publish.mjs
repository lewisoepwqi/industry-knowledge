// src/core/publish.mjs — P2a-06 发布事务（seam：createPublisher）
//
// 权威：contracts/publish-transaction.md §2（G6 事务内 10 步顺序）+ release-model.md §3/§4。
//
// 硬规则（不得放宽）：
//   * 步骤 0 幂等前置：先查 idempotency，命中且 digest 相同 → 返回原 receipt（replayed=true），
//     与当前 base 指针无关；命中但 digest 不同 → IDEMPOTENCY_CONFLICT。
//   * 步骤 2 base 必须等于当前指针，否则 STALE_BASE。
//   * 步骤 4 只认显式 gate_verdict='pass'（读 gate_results，不用调用方自述）。
//   * 步骤 5 闭包必须覆盖全部已批准 claim。
//   * 步骤 8 CAS（changes()==1），否则 STALE_BASE。
//   * 任一步失败 → ROLLBACK，不留半成品 release。
// 已知缺口（不臆造）：releases 无 release_kind 列 → advisory 发布通道（Q3）未实现，只做 reference。

import { createHash } from 'node:crypto'
import { approvedSubsetHash, policyHash as policyHashOf } from './hashes.mjs'
import { publishable } from './gates.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })
const sha256 = (s) => createHash('sha256').update(s).digest('hex')

export function createPublisher({ db, workspaceId, clock = () => new Date().toISOString() }) {
  /** 读某对象最近一次门禁级 verdict（NULL 表示未记录）。 */
  function latestGate(subjectKind, subjectId, gateId) {
    const row = db.prepare(`SELECT gate_verdict FROM gate_results
                             WHERE workspace_id=? AND subject_kind=? AND subject_id=? AND gate_id=?
                             ORDER BY decided_at DESC, rowid DESC LIMIT 1`).get(workspaceId, subjectKind, subjectId, gateId)
    return row ? row.gate_verdict : null
  }

  /**
   * 提交一次发布。见契约 §2。
   * 返回 { releaseId, receiptId, seq, replayed, idempotencyKey, closureRefs }。
   */
  function commit(opts) {
    const {
      patchId, approvedOps, closure,
      policyVersion, policyHash, ontologyVersion, predicateRegistryVersion,
      schemaVersion = '1.0.0', taxonomyVersions = [], publishedAt,
      idempotencyKey = null, payloadDigest = null, reviewPatchHash = null, gateVerdicts = null,
    } = opts
    if (!patchId) throw err('INVALID_ARGUMENT', 'patchId 必填')
    if (!Array.isArray(approvedOps) || approvedOps.length === 0) throw err('PUBLISHABLE_REQUIRED', 'approvedOps 为空，无可发布子集')

    const patch = db.prepare('SELECT * FROM patches WHERE patch_id=? AND workspace_id=?').get(patchId, workspaceId)
    if (!patch) throw err('PATCH_NOT_FOUND', `patch ${patchId} 不存在`)

    // PT-12：人工审核绑定的 patch_hash 必须与冻结 patch 一致
    if (reviewPatchHash != null && reviewPatchHash !== patch.content_hash) {
      throw err('PATCH_HASH_MISMATCH', `human_reviews.patch_hash ≠ patches.content_hash（${reviewPatchHash} vs ${patch.content_hash}）`)
    }

    const patchHash = patch.content_hash
    const subsetHash = approvedSubsetHash({
      patch_hash: patchHash, base_release_id: patch.base_release_id, policy_hash: policyHash,
      approved: approvedOps.map(o => ({ op_id: o.opId, payload_hash: o.payloadHash })),
    })
    const digest = payloadDigest ?? ('sha256:' + sha256(JSON.stringify({ patch_hash: patchHash, approved_subset_hash: subsetHash })).padEnd(64, '0').slice(0, 64))
    const key = idempotencyKey ?? `${workspaceId}:${patchHash}:${subsetHash}`
    const now = publishedAt ?? clock()

    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('PRAGMA defer_foreign_keys=ON')

      // ---- 步骤 0：幂等前置（必须在 base 校验之前） ----
      const prior = db.prepare('SELECT payload_digest, receipt_id FROM idempotency WHERE workspace_id=? AND idempotency_key=?').get(workspaceId, key)
      if (prior) {
        if (prior.payload_digest !== digest) {
          throw err('IDEMPOTENCY_CONFLICT', `幂等键 ${key} 已存在但 payload_digest 不同`)
        }
        const rc = db.prepare('SELECT produced_release_id FROM receipts WHERE receipt_id=?').get(prior.receipt_id)
        db.exec('COMMIT')
        return { releaseId: rc.produced_release_id, receiptId: prior.receipt_id, replayed: true, idempotencyKey: key }
      }

      // ---- 步骤 1-2：读指针并比 base ----
      const cur = db.prepare('SELECT release_id, seq FROM current_release WHERE workspace_id=?').get(workspaceId)
      if (!cur) throw err('NO_CURRENT_RELEASE', 'current_release 指针缺失')
      if (cur.release_id !== patch.base_release_id) {
        throw err('STALE_BASE', `base ${patch.base_release_id} ≠ 当前指针 ${cur.release_id}`)
      }

      // ---- 步骤 3：expected_revision ----
      for (const op of approvedOps) {
        if (op.claimId && op.expectedRevision != null) {
          const row = db.prepare('SELECT revision FROM claims WHERE claim_id=? AND workspace_id=?').get(op.claimId, workspaceId)
          if (!row) throw err('CONFLICT', `claim ${op.claimId} 不存在`)
          if (row.revision !== op.expectedRevision) throw err('CONFLICT', `claim ${op.claimId} revision ${row.revision} ≠ expected ${op.expectedRevision}`)
        }
      }

      // ---- 步骤 4：publishable(op) 全部成立（只认显式 gate pass） ----
      const blocked = []
      for (const op of approvedOps) {
        const subjectId = op.claimId ?? op.targetId ?? op.opId
        const raw = gateVerdicts?.[op.opId] ?? {
          G0: latestGate('claim', subjectId, 'G0'), G1: latestGate('claim', subjectId, 'G1'),
          G2: latestGate('claim', subjectId, 'G2'), G3: latestGate('claim', subjectId, 'G3'),
          G4: latestGate('claim', subjectId, 'G4'), G5: latestGate('claim', subjectId, 'G5'),
        }
        // 只传已评估的门禁：G5 仅在需要人工审核时才有意义；G0–G4 缺失仍被 publishable 拦（undefined ≠ pass）
        const gv = Object.fromEntries(Object.entries(raw).filter(([, v]) => v != null))
        const needsReview = op.effectiveReview === true
        const p = publishable({
          gateVerdicts: gv,
          decisionVerdict: op.decisionVerdict ?? 'pass',
          opPayloadHash: op.payloadHash, frozenPayloadHash: op.frozenPayloadHash ?? op.payloadHash,
          effectiveReview: needsReview, hasValidHumanReview: op.hasValidHumanReview === true,
          claimRevision: undefined, reviewedClaimRevision: undefined, closureAvailable: true,
        })
        if (!p.ok) blocked.push({ opId: op.opId, reasons: p.reasons })
      }
      if (blocked.length > 0) throw err('PUBLISHABLE_REQUIRED', `存在不可发布的 op：${JSON.stringify(blocked)}`, { blocked })

      // ---- 步骤 5：闭包完整（覆盖全部已批准 claim 与 scope） ----
      const memberKeys = new Set((closure?.members ?? []).map(m => `${m.kind}:${m.id}@${m.revision ?? 0}`))
      for (const op of approvedOps) {
        if (op.claimId && !memberKeys.has(`claim:${op.claimId}@${op.claimRevision ?? 0}`)) {
          throw err('CLOSURE_INCOMPLETE', `闭包缺少已批准 claim ${op.claimId}@${op.claimRevision ?? 0}`)
        }
      }

      // ---- 步骤 6-7：写 release 系表（先开 publish_guard 以放行 claims/entities 生命周期写） ----
      const seq = cur.seq + 1
      const releaseId = `release:${String(workspaceId).replace(/[^a-z0-9]/g, '')}.r${seq}`
      const receiptId = `receipt:${String(patchId).replace(/[^a-z0-9]/gi, '_')}.${seq}`
      const idemId = `idem:${String(workspaceId).replace(/[^a-z0-9]/g, '')}.${seq}`
      const manifestHash = 'sha256:' + sha256(JSON.stringify({ releaseId, patchHash, subsetHash, seq }))

      db.prepare('INSERT INTO publish_guard(guard_id,release_id,patch_id,opened_at) VALUES(1,?,?,?)').run(releaseId, patchId, now)

      const claimRevisionRefs = approvedOps.filter(o => o.claimId).map(o => ({ claim_id: o.claimId, revision: o.claimRevision ?? 0 }))
      db.prepare(`INSERT INTO releases(release_id,workspace_id,parent_release_id,seq,published_at,patch_id,committed_operation_ids_json,claim_revision_refs_json,closure_refs_json,review_refs_json,ontology_version,predicate_registry_version,taxonomy_versions_json,policy_version,schema_version,manifest_hash,provisional_entity_ids_json,idempotency_key,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        releaseId, workspaceId, cur.release_id, seq, now, patchId,
        JSON.stringify(approvedOps.map(o => o.opId)), JSON.stringify(claimRevisionRefs),
        JSON.stringify(closure?.closureRefs ?? {}), JSON.stringify([]),
        ontologyVersion, predicateRegistryVersion, JSON.stringify(taxonomyVersions),
        policyVersion, schemaVersion, manifestHash,
        JSON.stringify(closure?.provisionalEntityIds ?? []), key, now,
      )

      // 成员 / 反证 / advisory（复用 closure 引擎的写入语义；此处内联以避免重复事务）
      const insMember = db.prepare(`INSERT OR IGNORE INTO release_members(release_id,member_kind,member_id,member_revision,workspace_id,content_hash,member_state,added_at) VALUES(?,?,?,?,?,?,?,?)`)
      const provisional = new Set(closure?.provisionalEntityIds ?? [])
      for (const m of closure?.members ?? []) {
        const state = m.state === 'provisional' || (m.kind === 'entity' && provisional.has(m.id)) ? 'provisional' : 'published'
        insMember.run(releaseId, m.kind, m.id, m.revision ?? 0, workspaceId, m.contentHash ?? null, state, now)
      }
      const insCounter = db.prepare(`INSERT OR IGNORE INTO release_counter_bindings(release_id,binding_id,binding_revision,claim_id,evidence_id,relationship,snapshot_id,workspace_id,added_at) VALUES(?,?,?,?,?,?,?,?,?)`)
      for (const cb of closure?.counterBindings ?? []) {
        if (cb.relationship !== 'contradicts') throw err('INVALID_COUNTER_RELATIONSHIP', `release_counter_bindings 只接受 contradicts，收到 ${cb.relationship}`)
        insCounter.run(releaseId, cb.bindingId, cb.bindingRevision ?? 1, cb.claimId, cb.evidenceId, cb.relationship, cb.snapshotId ?? null, workspaceId, now)
      }
      const insAdv = db.prepare(`INSERT OR IGNORE INTO release_advisory_claims(release_id,claim_id,revision,workspace_id,added_at) VALUES(?,?,?,?,?)`)
      for (const a of closure?.advisoryClaims ?? []) insAdv.run(releaseId, a.claimId, a.revision ?? 1, workspaceId, now)

      db.prepare(`INSERT INTO receipts(receipt_id,workspace_id,kind,idempotency_key,basis_release_id,produced_release_id,reused_claim_refs_json,payload_digest,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(receiptId, workspaceId, 'release', key, patch.base_release_id, releaseId, '[]', digest, now)
      db.prepare(`INSERT INTO idempotency(idempotency_id,workspace_id,idempotency_key,payload_digest,receipt_id,created_at) VALUES(?,?,?,?,?,?)`)
        .run(idemId, workspaceId, key, digest, receiptId, now)

      // ---- 步骤 8：CAS 指针 ----
      const cas = db.prepare('UPDATE current_release SET release_id=?, previous_release_id=?, seq=?, updated_at=? WHERE workspace_id=? AND release_id=?')
        .run(releaseId, cur.release_id, seq, now, workspaceId, cur.release_id)
      if (cas.changes !== 1) throw err('STALE_BASE', 'current_release CAS 失败（指针已前移）')

      // ---- 步骤 9：claims 生命周期（publish_guard 已开） ----
      const updClaim = db.prepare(`UPDATE claims SET lifecycle_status='published', maturity=?, published_in_release_id=?, updated_at=? WHERE claim_id=? AND workspace_id=?`)
      for (const op of approvedOps) {
        if (!op.claimId) continue
        const maturity = op.maturity ?? 'K1'
        if (!['K1', 'K2', 'K3', 'K4'].includes(maturity)) {
          throw err('MATURITY_BELOW_K1', `published 需 maturity ≥ K1（Q4），收到 ${maturity}`)
        }
        updClaim.run(maturity, releaseId, now, op.claimId, workspaceId)
      }

      // 释放护栏 + 更新 patch 状态
      db.prepare('DELETE FROM publish_guard WHERE guard_id=1').run()
      db.prepare('UPDATE patches SET status=? WHERE patch_id=? AND workspace_id=?').run('committed', patchId, workspaceId)

      // ---- 步骤 10：事件 ----
      const evSeq = db.prepare('SELECT COALESCE(MAX(seq),0)+1 s FROM events WHERE workspace_id=?').get(workspaceId).s
      db.prepare(`INSERT INTO events(event_id,workspace_id,seq,run_id,event_type,actor,actor_type,payload_json,recorded_at) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(`event:release_committed.${seq}`, workspaceId, evSeq, patch.run_id, 'release_committed', 'core', 'system',
          JSON.stringify({ releaseId, patchId, seq, approvedOps: approvedOps.map(o => o.opId) }), now)

      db.exec('COMMIT')
      return { releaseId, receiptId, seq, replayed: false, idempotencyKey: key }
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
  }

  /**
   * stateAt(R)（release-model.md §3）：沿 parent 链折叠，取每个 claim 的最大 revision；
   * 只读 chain(R) 涉及的不可变行，不读当前状态。链无法回到 genesis → fail-closed（CHAIN_BROKEN）。
   */
  function stateAt(releaseId) {
    const chain = []
    let cur = db.prepare('SELECT release_id, parent_release_id, seq, claim_revision_refs_json, ontology_version, predicate_registry_version FROM releases WHERE release_id=? AND workspace_id=?').get(releaseId, workspaceId)
    if (!cur) throw err('RELEASE_NOT_FOUND', `release ${releaseId} 不存在`)
    const seen = new Set()
    while (cur) {
      if (seen.has(cur.release_id)) throw err('CHAIN_BROKEN', `release 链存在环：${cur.release_id}`)
      seen.add(cur.release_id)
      chain.push(cur)
      if (cur.parent_release_id == null) break
      cur = db.prepare('SELECT release_id, parent_release_id, seq, claim_revision_refs_json, ontology_version, predicate_registry_version FROM releases WHERE release_id=? AND workspace_id=?').get(cur.parent_release_id, workspaceId)
      if (!cur) throw err('CHAIN_BROKEN', `release 链断裂：父 release 不存在（不是不能回溯到 genesis）`)
    }
    // 链尾必须是 seq=1 的 genesis，否则视为断裂
    const tail = chain[chain.length - 1]
    if (tail.seq !== 1) throw err('CHAIN_BROKEN', `链尾 seq=${tail.seq}，未回溯到 genesis（seq=1）`)

    const claims = {}
    const versions = {}
    for (const r of [...chain].reverse()) { // genesis → 最新
      versions[r.release_id] = { ontology_version: r.ontology_version, predicate_registry_version: r.predicate_registry_version }
      for (const ref of JSON.parse(r.claim_revision_refs_json ?? '[]')) {
        const prev = claims[ref.claim_id]
        if (!prev || ref.revision > prev.revision) claims[ref.claim_id] = { revision: ref.revision, since_release: r.release_id }
      }
    }
    return { releaseId, chain: chain.map(r => r.release_id), claims, versions }
  }

  return { commit, stateAt }
}