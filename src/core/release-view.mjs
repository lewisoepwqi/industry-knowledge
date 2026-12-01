// src/core/release-view.mjs — release 视图重建（P2a.1 / CC-08）
//
// 权威：contracts/release-model.md §3/§4。
// 只读 chain(R) 涉及的不可变行（releases / release_members / release_lifecycle_changes /
// release_advisory_claims），不读 current_release，不读 claims 当前状态。
//
// stateAt(R) = {
//   claims: { id: { revision, since_release, lifecycle_status } },
//   entities/scopes/bindings/evidences/snapshots/inferences: [{ id, revision, state, since_release }],
//   versions: { release_id: { ontology_version, predicate_registry_version } },
//   chain: [R, parent, ...]（从新到旧）
// }
// 输出确定性：数组按 (id, revision) 排序；claims 键按 id 排序；两次调用 byte-equal。

const err = (code, message) => Object.assign(new Error(message), { code })
const json = (s, fallback = []) => { try { return JSON.parse(s ?? '') ?? fallback } catch { return fallback } }

const MEMBER_KINDS = ['entity', 'scope', 'binding', 'evidence', 'snapshot', 'inference']

export function createReleaseView({ db, workspaceId }) {
  function chainOf(releaseId) {
    const chain = []
    let cur = db.prepare(`SELECT release_id, parent_release_id, seq, ontology_version, predicate_registry_version
                            FROM releases WHERE release_id=? AND workspace_id=?`).get(releaseId, workspaceId)
    if (!cur) throw err('RELEASE_NOT_FOUND', `release ${releaseId} 不存在`)
    const seen = new Set()
    while (cur) {
      if (seen.has(cur.release_id)) throw err('CHAIN_BROKEN', `release 链存在环：${cur.release_id}`)
      seen.add(cur.release_id)
      chain.push(cur)
      if (cur.parent_release_id == null) break
      cur = db.prepare(`SELECT release_id, parent_release_id, seq, ontology_version, predicate_registry_version
                          FROM releases WHERE release_id=? AND workspace_id=?`).get(cur.parent_release_id, workspaceId)
      if (!cur) throw err('CHAIN_BROKEN', `release 链断裂：父 release 不存在`)
    }
    if (chain[chain.length - 1].seq !== 1) {
      throw err('CHAIN_BROKEN', `链尾 seq=${chain[chain.length - 1].seq}，未回溯到 genesis（seq=1）`)
    }
    return chain // 新 -> 旧
  }

  function stateAt(releaseId) {
    const chain = chainOf(releaseId)
    const versions = {}
    const claimEntries = new Map() // id -> {revision, since_release}
    const memberEntries = new Map() // kind:id -> {id, revision, state, since_release}
    const lifecycle = new Map() // claim_id -> {revision, status, release_id}
    const advisory = new Set()

    for (const r of [...chain].reverse()) { // genesis -> 最新
      versions[r.release_id] = {
        ontology_version: r.ontology_version,
        predicate_registry_version: r.predicate_registry_version,
      }

      for (const m of db.prepare(`SELECT member_kind, member_id, member_revision, member_state
                                    FROM release_members WHERE release_id=?`).all(r.release_id)) {
        if (m.member_kind === 'claim') {
          const prev = claimEntries.get(m.member_id)
          if (!prev || (m.member_revision ?? 0) > prev.revision) {
            claimEntries.set(m.member_id, { revision: m.member_revision ?? 0, since_release: r.release_id })
          }
        } else if (MEMBER_KINDS.includes(m.member_kind)) {
          const key = `${m.member_kind}:${m.member_id}`
          const prev = memberEntries.get(key)
          if (!prev || (m.member_revision ?? 0) > prev.revision) {
            memberEntries.set(key, {
              kind: m.member_kind, id: m.member_id, revision: m.member_revision ?? 0,
              state: m.member_state, since_release: r.release_id,
            })
          }
        }
      }

      for (const lc of db.prepare(`SELECT claim_id, revision, lifecycle_status
                                     FROM release_lifecycle_changes WHERE release_id=?`).all(r.release_id)) {
        lifecycle.set(lc.claim_id, { revision: lc.revision, status: lc.lifecycle_status, release_id: r.release_id })
      }
      for (const a of db.prepare('SELECT claim_id FROM release_advisory_claims WHERE release_id=?').all(r.release_id)) {
        advisory.add(a.claim_id)
      }
    }

    const claims = {}
    for (const id of [...claimEntries.keys()].sort()) {
      if (advisory.has(id)) continue
      const entry = claimEntries.get(id)
      const lc = lifecycle.get(id)
      claims[id] = {
        revision: entry.revision,
        since_release: entry.since_release,
        lifecycle_status: lc ? lc.status : 'published',
      }
    }

    const byKind = {}
    for (const kind of MEMBER_KINDS) byKind[kind] = []
    for (const m of memberEntries.values()) byKind[m.kind].push(m)
    for (const kind of MEMBER_KINDS) {
      byKind[kind].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.revision - b.revision))
    }

    return {
      releaseId,
      chain: chain.map(r => r.release_id),
      claims,
      entities: byKind.entity,
      scopes: byKind.scope,
      bindings: byKind.binding,
      evidences: byKind.evidence,
      snapshots: byKind.snapshot,
      inferences: byKind.inference,
      versions,
    }
  }

  return { stateAt }
}
