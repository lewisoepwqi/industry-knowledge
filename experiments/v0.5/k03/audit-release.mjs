// Read-only accumulation audit. Both endpoints must be on one release chain.
import { pathToFileURL } from 'node:url'
import { createReleaseView } from '../../../src/core/release-view.mjs'
import { openQueryStore } from '../../../src/core/store.mjs'

function members(left, right, key = row => row.id) {
  const before = new Map(left.map(row => [key(row), row]))
  const after = new Map(right.map(row => [key(row), row]))
  return {
    added: right.filter(row => !before.has(key(row))),
    revised: right.filter(row => {
      const prior = before.get(key(row))
      return prior && prior.revision !== row.revision
    }).map(row => ({ id: key(row), from: before.get(key(row)).revision, to: row.revision })),
    removed: left.filter(row => !after.has(key(row))),
  }
}

export function auditAccumulation({ db, workspaceId, fromReleaseId, toReleaseId }) {
  const view = createReleaseView({ db, workspaceId })
  const before = view.stateAt(fromReleaseId)
  const after = view.stateAt(toReleaseId)
  if (!after.chain.includes(fromReleaseId)) throw new Error('K03 基线须是目标发布的同工作区祖先')
  const claims = state => Object.entries(state.claims).map(([id, entry]) => ({ id, ...entry }))
  const delta = members(claims(before), claims(after))
  const lifecycle = claims(after).filter(row => {
    const prev = before.claims[row.id]
    return prev && row.lifecycle_status !== prev.lifecycle_status
  }).map(row => ({ id: row.id, from: before.claims[row.id].lifecycle_status, to: row.lifecycle_status }))
  const changes = {
    claims: { ...delta, lifecycle },
    entities: members(before.entities, after.entities),
    evidence: members(before.evidences, after.evidences),
    snapshots: members(before.snapshots, after.snapshots),
    bindings: members(before.bindings, after.bindings),
    scopes: members(before.scopes, after.scopes),
    inferences: members(before.inferences, after.inferences),
  }
  const oldEntities = new Map(before.entities.filter(row => row.state === 'published').map(row => [row.id, row.revision]))
  const newEntities = new Map(after.entities.filter(row => row.state === 'published').map(row => [row.id, row.revision]))
  const claimExpression = db.prepare('SELECT expression_json AS value FROM claim_revisions WHERE workspace_id=? AND claim_id=? AND revision=?')
  const reusedEntityReferences = [
    ...changes.claims.added.map(row => [row.id, row.revision]),
    ...changes.claims.revised.map(row => [row.id, row.to]),
  ].flatMap(([claimId, claimRevision]) => {
    const claim = claimExpression.get(workspaceId, claimId, claimRevision)
    if (!claim) throw new Error('发布成员缺少不可变的主张修订')
    const expression = JSON.parse(claim.value)
    if (expression.kind !== 'triple') return []
    return ['subject', 'object'].flatMap(role => {
      const entityId = expression[role]?.entity_id
      return oldEntities.has(entityId) && newEntities.has(entityId) ? [{
        claimId, claimRevision, role, entityId, basisRevision: oldEntities.get(entityId), revision: newEntities.get(entityId),
      }] : []
    })
  })
  const describeBinding = db.prepare(`SELECT b.claim_id AS claimId, b.claim_revision AS claimRevision,
    b.evidence_id AS evidenceId, b.relationship, b.scope_match AS scopeMatch,
    b.independent_support AS independentSupport, s.source_family_id AS sourceFamily
    FROM evidence_bindings b
    JOIN evidence e ON e.workspace_id=b.workspace_id AND e.evidence_id=b.evidence_id
    JOIN snapshots n ON n.workspace_id=e.workspace_id AND n.snapshot_id=e.snapshot_id
    JOIN sources s ON s.workspace_id=n.workspace_id AND s.source_id=n.source_id
    WHERE b.workspace_id=? AND b.binding_id=? AND b.revision=?`)
  const bindingDetails = (id, revision) => {
    const binding = describeBinding.get(workspaceId, id, revision)
    if (!binding) throw new Error('发布成员找不到不可变依据绑定 ' + id)
    return { id, revision, ...binding }
  }
  const priorSupports = before.bindings.map(row => bindingDetails(row.id, row.revision))
    .filter(row => row.relationship === 'supports')
  const affectedBindings = [
    ...changes.bindings.added.map(row => bindingDetails(row.id, row.revision)),
    ...changes.bindings.revised.map(row => bindingDetails(row.id, row.to)),
  ]
  const preservedIds = new Set(Object.keys(before.claims))
  const supportKey = row => JSON.stringify([row.claimId, row.evidenceId])
  const familyKey = row => JSON.stringify([row.claimId, row.sourceFamily])
  const knownEvidence = new Set(priorSupports.map(supportKey))
  const knownFamilies = new Set(priorSupports.map(familyKey))
  const supplementation = affectedBindings.filter(row => {
    if (!preservedIds.has(row.claimId) || row.relationship !== 'supports' || knownEvidence.has(supportKey(row))) return false
    knownEvidence.add(supportKey(row))
    return true
  }).map(row => {
    const newIndependentFamily = Boolean(row.independentSupport && !knownFamilies.has(familyKey(row)))
    knownFamilies.add(familyKey(row))
    return { ...row, newIndependentFamily }
  })
  const disputes = affectedBindings.filter(row => ['contradicts', 'qualifies'].includes(row.relationship))
  return {
    workspaceId, fromReleaseId, toReleaseId,
    steppedReleases: after.chain.slice(0, after.chain.indexOf(fromReleaseId)).reverse(),
    totals: { claimCountBefore: Object.keys(before.claims).length, claimCountAfter: Object.keys(after.claims).length },
    changes, reusedEntityReferences, supplementation, disputes, unchanged:
      Object.values(changes).every(component => Object.values(component).every(entries => entries.length === 0)),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [database, workspaceId, fromReleaseId, toReleaseId] = process.argv.slice(2)
  if (!toReleaseId) throw new Error('Usage: node audit-release.mjs <database> <workspace> <baseline release> <target release>')
  const store = openQueryStore(database)
  try {
    console.log(JSON.stringify(auditAccumulation({ db: store.db, workspaceId, fromReleaseId, toReleaseId }), null, 2))
  } finally {
    store.close()
  }
}
