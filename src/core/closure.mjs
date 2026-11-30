// src/core/closure.mjs — P2a-05 依赖闭包（seam：createClosureEngine）
//
// 权威：contracts/closure.md
//   §1.1 两个图：有效性闭包 V（supports/qualifies/contextualizes + 证据/快照/前提/scope/实体/推理/谓词/词表）
//        与发布历史集 H（V ∪ contradicts 绑定 + 其 evidence/snapshot + advisory）——反证不得丢失（III.4）。
//   §3 发布子图 = 最小不动点（迭代到稳定；节点不可用→移除→传播到依赖者）。
//   §4 节点可用判定（由调用方以 availability 回调提供事实，本模块不做业务猜测）。
//   §5 拒绝传播 + provisional 实体。
//   §6 前提环 → CYCLE_IN_CLOSURE，整个 patch 拒绝。
//   §7 产物：release_members / release_counter_bindings / release_advisory_claims；rebuild_view 只读 release 域。
//
// 纪律：contradicts 永不进入 V；不可用即 fail-closed（移除并传播），不得为了让 fixture 通过而放宽。

const err = (code, message) => Object.assign(new Error(message), { code })

export const NODE_KINDS = Object.freeze([
  'entity', 'scope', 'claim', 'evidence', 'snapshot', 'binding', 'inference', 'predicate', 'taxonomy_concept',
])

// 有效性边允许的关系（contradicts 明确排除）
export const VALIDITY_RELATIONSHIPS = Object.freeze(['supports', 'qualifies', 'contextualizes'])

const nodeKey = (n) => `${n.kind}:${n.id}@${n.revision ?? 0}`

/** 从 claim 派生有效性依赖边（closure.md §2）。contradicts 绑定不产生依赖边。 */
export function claimDependencies(c) {
  const deps = []
  if (c.scope_id) deps.push({ kind: 'scope', id: c.scope_id, revision: c.scope_revision ?? 0 })
  for (const p of c.derivation?.premises ?? []) {
    deps.push({ kind: 'claim', id: p.claim_id, revision: p.revision ?? 0 })
  }
  if (c.derivation?.inference_id) deps.push({ kind: 'inference', id: c.derivation.inference_id, revision: c.derivation.inference_revision ?? 0 })
  const pred = c.expression?.triple?.predicate
  if (pred) deps.push({ kind: 'predicate', id: pred, revision: c.predicate_registry_revision ?? 0 })
  for (const entId of entityRefsOf(c.expression)) {
    deps.push({ kind: 'entity', id: entId, revision: c.entity_revisions?.[entId] ?? 0 })
  }
  for (const bd of c.evidence_bindings ?? []) {
    if (!VALIDITY_RELATIONSHIPS.includes(bd.relationship)) continue // contradicts 等不进 V
    deps.push({ kind: 'binding', id: bd.binding_id, revision: bd.revision ?? 1 })
    if (bd.evidence_id) deps.push({ kind: 'evidence', id: bd.evidence_id, revision: bd.evidence_revision ?? 0 })
    if (bd.snapshot_id) deps.push({ kind: 'snapshot', id: bd.snapshot_id, revision: bd.snapshot_revision ?? 0 })
  }
  for (const concept of taxonomyRefsOf(c)) deps.push({ kind: 'taxonomy_concept', id: concept, revision: c.taxonomy_version ?? 0 })
  return deps
}

function entityRefsOf(expression) {
  const out = []
  const collect = (term) => { if (term && typeof term === 'object' && term.entity_id) out.push(term.entity_id) }
  if (expression?.triple) { collect(expression.triple.subject); collect(expression.triple.object) }
  if (expression?.subject) collect(expression.subject)
  if (expression?.object) collect(expression.object)
  return out
}

function taxonomyRefsOf(c) {
  const out = []
  for (const dim of Object.values(c.scope?.dimensions ?? {})) {
    for (const v of dim?.values ?? []) if (typeof v === 'string' && v.includes(':')) out.push(v)
  }
  for (const id of c.expression?.set?.concept_ids ?? []) out.push(id)
  return out
}

export function createClosureEngine({ db, workspaceId, clock = () => new Date().toISOString() }) {
  /**
   * 检测 claim → claim 前提环（closure.md §6）。返回 'CYCLE_IN_CLOSURE' 或 null。
   */
  function detectClaimCycles({ claimIds, getClaim }) {
    const state = new Map() // 0=未访问 1=访问中 2=完成
    const visit = (id, stack) => {
      const st = state.get(id) ?? 0
      if (st === 1) return true
      if (st === 2) return false
      state.set(id, 1)
      const c = getClaim(id)
      for (const p of c?.derivation?.premises ?? []) {
        if (visit(p.claim_id, [...stack, id])) return true
      }
      state.set(id, 2)
      return false
    }
    for (const id of claimIds) if (visit(id, [])) return 'CYCLE_IN_CLOSURE'
    return null
  }

  /**
   * 计算有效性闭包 V（最小不动点，§3）。
   * seeds: [{claimId, revision}]（调用方保证这些 claim 的 op verdict=pass 且 effective_review 已满足）
   * getClaim(claimId, revision) → claim 对象
   * availability(node) → boolean（§4 事实由调用方提供）
   * 返回 { members, removed }；成员为 {kind,id,revision[,state]}。
   */
  function computeValidityClosure({ seeds, getClaim, availability }) {
    const seedIds = seeds.map(s => s.claimId)
    const cycle = detectClaimCycles({ claimIds: seedIds, getClaim: (id) => getClaim(id) })
    if (cycle) throw err('CYCLE_IN_CLOSURE', `前提图存在环，拒绝整个 patch（${cycle}）`)

    const members = new Map() // key → node
    const removed = []
    // 初始种子
    for (const s of seeds) {
      const n = { kind: 'claim', id: s.claimId, revision: s.revision ?? 0 }
      if (availability(n) === false) { removed.push({ ...n, reason: 'seed_unavailable' }); continue }
      members.set(nodeKey(n), n)
    }

    // 迭代到不动点（最多 |nodes| 轮）
    let changed = true
    let guard = 0
    while (changed && guard++ < 1000) {
      changed = false
      const snapshot = [...members.values()]
      for (const m of snapshot) {
        if (m.kind !== 'claim') continue
        const c = getClaim(m.id, m.revision)
        if (!c) { members.delete(nodeKey(m)); removed.push({ ...m, reason: 'claim_not_found' }); changed = true; continue }
        for (const dep of claimDependencies(c)) {
          const ok = availability(dep) !== false
          if (!ok) {
            // 节点不可用 → 移除该 claim，并在后续轮次传播到依赖它的 claim
            members.delete(nodeKey(m))
            removed.push({ ...m, reason: `dependency_unavailable:${dep.kind}:${dep.id}` })
            changed = true
            break
          }
          if (!members.has(nodeKey(dep))) { members.set(nodeKey(dep), dep); changed = true }
        }
      }
    }
    if (guard >= 1000) throw err('CLOSURE_NOT_CONVERGED', '闭包迭代未收敛')
    return { members: [...members.values()], removed }
  }

  /**
   * 写入发布产物（§7）：release_members / release_counter_bindings / release_advisory_claims。
   * closure.members 中 state==='provisional' 的成员写 member_state='provisional'。
   */
  function recordReleaseClosure({ releaseId, closure, counterBindings = [], advisoryClaims = [], provisionalEntityIds = [] }) {
    const now = clock()
    const provisional = new Set(provisionalEntityIds)
    db.exec('BEGIN IMMEDIATE')
    try {
      const insMember = db.prepare(`INSERT OR IGNORE INTO release_members(release_id,member_kind,member_id,member_revision,workspace_id,content_hash,member_state,added_at) VALUES(?,?,?,?,?,?,?,?)`)
      for (const m of closure.members ?? []) {
        if (!NODE_KINDS.includes(m.kind)) throw err('INVALID_NODE_KIND', `未注册 member_kind ${m.kind}`)
        const state = m.state === 'provisional' || (m.kind === 'entity' && provisional.has(m.id)) ? 'provisional' : 'published'
        insMember.run(releaseId, m.kind, m.id, m.revision ?? 0, workspaceId, m.contentHash ?? null, state, now)
      }
      const insCounter = db.prepare(`INSERT OR IGNORE INTO release_counter_bindings(release_id,binding_id,binding_revision,claim_id,evidence_id,relationship,snapshot_id,workspace_id,added_at) VALUES(?,?,?,?,?,?,?,?,?)`)
      for (const cb of counterBindings) {
        if (cb.relationship !== 'contradicts') throw err('INVALID_COUNTER_RELATIONSHIP', `release_counter_bindings 只接受 contradicts，收到 ${cb.relationship}`)
        insCounter.run(releaseId, cb.bindingId, cb.bindingRevision ?? 1, cb.claimId, cb.evidenceId, cb.relationship, cb.snapshotId ?? null, workspaceId, now)
      }
      const insAdv = db.prepare(`INSERT OR IGNORE INTO release_advisory_claims(release_id,claim_id,revision,workspace_id,added_at) VALUES(?,?,?,?,?)`)
      for (const a of advisoryClaims) insAdv.run(releaseId, a.claimId, a.revision ?? 1, workspaceId, now)
      db.exec('COMMIT')
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* 已回滚 */ }
      throw e
    }
    return { closureRefs: buildClosureRefs(closure.members ?? [], counterBindings) }
  }

  /**
   * rebuild_view(release_id)：只用 release 行 + release_members + release_counter_bindings 重建，
   * 不读当前状态（§7 / AT-04 / WF13）。
   */
  function rebuildView(releaseId) {
    const rel = db.prepare('SELECT release_id, seq FROM releases WHERE release_id=? AND workspace_id=?').get(releaseId, workspaceId)
    if (!rel) throw err('RELEASE_NOT_FOUND', `release ${releaseId} 不存在`)
    const members = db.prepare(`SELECT member_kind, member_id, member_revision, member_state, content_hash
                                  FROM release_members WHERE release_id=? ORDER BY member_kind, member_id, member_revision`).all(releaseId)
      .map(r => ({ kind: r.member_kind, id: r.member_id, revision: r.member_revision, state: r.member_state, contentHash: r.content_hash }))
    const counterBindings = db.prepare(`SELECT binding_id, binding_revision, claim_id, evidence_id, relationship, snapshot_id
                                          FROM release_counter_bindings WHERE release_id=? ORDER BY binding_id, binding_revision`).all(releaseId)
      .map(r => ({ bindingId: r.binding_id, bindingRevision: r.binding_revision, claimId: r.claim_id, evidenceId: r.evidence_id, relationship: r.relationship, snapshotId: r.snapshot_id }))
    const advisoryClaims = db.prepare('SELECT claim_id, revision FROM release_advisory_claims WHERE release_id=? ORDER BY claim_id').all(releaseId)
      .map(r => ({ claimId: r.claim_id, revision: r.revision }))
    return { releaseId, seq: rel.seq, members, counterBindings, advisoryClaims }
  }

  return { detectClaimCycles, computeValidityClosure, recordReleaseClosure, rebuildView }
}

/**
 * closure_refs（权威：release.schema.json#/$defs/closure_refs，additionalProperties:false，恰 7 键）。
 * claim 版本不在此处：由 release.claim_revision_refs 承担（release-model.md §1）。
 * predicate / taxonomy_concept 仍在 release_members（可重建），但不进 closure_refs。
 */
export function buildClosureRefs(members, counterBindings = []) {
  const out = {
    entity_revision_ids: [], scope_ids: [], evidence_binding_ids: [],
    evidence_ids: [], snapshot_ids: [], inference_ids: [], counter_binding_ids: [],
  }
  const push = (arr, v) => { if (!arr.includes(v)) arr.push(v) }
  for (const m of members) {
    const v = m.revision != null ? `${m.id}@${m.revision}` : m.id
    if (m.kind === 'entity') push(out.entity_revision_ids, v)
    else if (m.kind === 'scope') push(out.scope_ids, v)
    else if (m.kind === 'binding') push(out.evidence_binding_ids, v)
    else if (m.kind === 'evidence') push(out.evidence_ids, v)
    else if (m.kind === 'snapshot') push(out.snapshot_ids, v)
    else if (m.kind === 'inference') push(out.inference_ids, v)
  }
  for (const cb of counterBindings) push(out.counter_binding_ids, `${cb.bindingId}@${cb.bindingRevision ?? 1}`)
  for (const k of Object.keys(out)) out[k].sort()
  return out
}
