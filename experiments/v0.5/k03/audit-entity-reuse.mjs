import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { openQueryStore } from '../../../src/core/store.mjs'
import { createReleaseView } from '../../../src/core/release-view.mjs'
import { auditAccumulation } from './audit-release.mjs'

const key = ref => JSON.stringify([ref.claimId, ref.claimRevision, ref.role, ref.entityId, ref.basisRevision])
const roleKey = ref => JSON.stringify([ref.claimId, ref.claimRevision, ref.role])

function validRef(ref) {
  return typeof ref?.claimId === 'string' && ref.claimId.trim() &&
    Number.isSafeInteger(ref.claimRevision) && ref.claimRevision > 0 &&
    ['subject', 'object'].includes(ref.role) &&
    typeof ref.entityId === 'string' && ref.entityId.trim() &&
    Number.isSafeInteger(ref.basisRevision) && ref.basisRevision > 0
}

export function auditK03EntityReuse({ db, workspaceId, annotation }) {
  const { fromReleaseId, toReleaseId, expectedReuse } = annotation
  if (!fromReleaseId || !toReleaseId || !Array.isArray(expectedReuse) ||
      !expectedReuse.every(validRef) || new Set(expectedReuse.map(roleKey)).size !== expectedReuse.length) {
    throw new Error('实体复用标注格式不合法或重复标同一主体位置')
  }
  const delta = auditAccumulation({ db, workspaceId, fromReleaseId, toReleaseId })
  const immutable = createReleaseView({ db, workspaceId }).stateAt(fromReleaseId)
  const basisEntities = new Map(immutable.entities.filter(row => row.state === 'published').map(row => [row.id, row.revision]))
  const changedClaims = new Set([
    ...delta.changes.claims.added.map(row => JSON.stringify([row.id, row.revision])),
    ...delta.changes.claims.revised.map(row => JSON.stringify([row.id, row.to])),
  ])
  if (expectedReuse.some(ref => basisEntities.get(ref.entityId) !== ref.basisRevision ||
      !changedClaims.has(JSON.stringify([ref.claimId, ref.claimRevision])))) {
    throw new Error('实体复用标注不属于冻结基线与目标发布中的新增或修订主张')
  }
  const observed = new Map(delta.reusedEntityReferences.map(ref => [key(ref), ref]))
  const expected = new Set(expectedReuse.map(key))
  const correct = [...observed].filter(([id]) => expected.has(id)).map(([, value]) => value)
  const incorrect = [...observed].filter(([id]) => !expected.has(id)).map(([, value]) => value)
  const missed = expectedReuse.filter(ref => !observed.has(key(ref)))
  // Newly materialized identities are deliberately not counted as reuse.
  return { workspaceId, fromReleaseId, toReleaseId,
    correctReuse: { correct: correct.length, total: expectedReuse.length },
    falseReuse: { incorrect: incorrect.length, total: observed.size },
    correct, incorrect, missed }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [database, workspaceId, annotationPath] = process.argv.slice(2)
  if (!annotationPath) throw new Error('Usage: node audit-entity-reuse.mjs <database> <workspace> <frozen-annotation.json>')
  const store = openQueryStore(database)
  try {
    console.log(JSON.stringify(auditK03EntityReuse({ db: store.db, workspaceId,
      annotation: JSON.parse(readFileSync(annotationPath, 'utf8')) }), null, 2))
  } finally {
    store.close()
  }
}
