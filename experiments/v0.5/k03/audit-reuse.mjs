import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createReleaseView } from '../../../src/core/release-view.mjs'
import { openQueryStore } from '../../../src/core/store.mjs'

const key = ref => JSON.stringify([ref.slotId, ref.claimId, ref.revision])

function validRef(ref) {
  return typeof ref?.slotId === 'string' && ref.slotId.trim() &&
    typeof ref.claimId === 'string' && ref.claimId.trim() &&
    Number.isSafeInteger(ref.revision) && ref.revision > 0
}

export function auditK03ClaimReuse({ db, workspaceId, annotation }) {
  const { runId, basisReleaseId, expectedReuse } = annotation
  if (!runId || !basisReleaseId || !Array.isArray(expectedReuse) || !expectedReuse.every(validRef) ||
      new Set(expectedReuse.map(key)).size !== expectedReuse.length) throw new Error('复用标注为空、重复或格式不合法')
  const run = db.prepare('SELECT base_release_id AS basis, produced_release_id AS produced, state FROM runs WHERE workspace_id=? AND run_id=?')
    .get(workspaceId, runId)
  if (!run || run.basis !== basisReleaseId) throw new Error('复用标注不属于该运行的冻结基线')
  const view = createReleaseView({ db, workspaceId })
  const basis = view.stateAt(basisReleaseId)
  const reusable = ref => {
    const row = Object.hasOwn(basis.claims, ref.claimId) && basis.claims[ref.claimId]
    return row?.lifecycle_status === 'published' && row.revision === ref.revision
  }
  if (!expectedReuse.every(reusable)) throw new Error('独立标注引用未在基线发布的主张版本')
  const report = db.prepare(`SELECT coverage_report_id AS id, basis_release_id AS basis,
    produced_release_id AS produced, denominator_hash AS denominatorHash
    FROM coverage_reports WHERE workspace_id=? AND run_id=? ORDER BY produced_at DESC,rowid DESC LIMIT 1`)
    .get(workspaceId, runId)
  if (run.state !== 'completed' || !report) return { workspaceId, runId, basisReleaseId, measured: false,
    reason: run.state !== 'completed' ? 'run_not_completed' : 'coverage_report_missing',
    expected: expectedReuse.length, correctReuse: null, falseReuse: null }
  if (report.basis !== basisReleaseId || report.produced !== run.produced) throw new Error('覆盖回执与运行版本不一致')
  const slots = db.prepare('SELECT slot_id AS slotId, status, claim_refs_json AS refs FROM coverage_slots WHERE coverage_report_id=?')
    .all(report.id)
  const ids = new Set(slots.map(row => row.slotId))
  if (!expectedReuse.every(row => ids.has(row.slotId))) throw new Error('独立复用标注含未在覆盖回执登记的问题')
  const observed = new Map()
  const additional = new Map()
  for (const slot of slots.filter(row => row.status === 'covered')) {
    for (const item of JSON.parse(slot.refs)) {
      const ref = { slotId: slot.slotId, claimId: item.claimId ?? item.claim_id, revision: item.revision }
      if (!validRef(ref)) throw new Error('覆盖回执的主张版本无效')
      const records = reusable(ref) ? observed : additional
      records.set(key(ref), ref)
    }
  }
  const approved = new Set(expectedReuse.map(key))
  const correct = [...observed].filter(([id]) => approved.has(id)).map(([, value]) => value)
  const incorrect = [...observed].filter(([id]) => !approved.has(id)).map(([, value]) => value)
  const missed = expectedReuse.filter(ref => !observed.has(key(ref)))
  const produced = run.produced ? view.stateAt(run.produced) : null
  const addedReferences = [...additional.values()].filter(ref =>
    Object.hasOwn(produced?.claims ?? {}, ref.claimId) &&
    produced.claims[ref.claimId].revision === ref.revision &&
    produced.claims[ref.claimId].lifecycle_status === 'published')
  const validNew = new Set(addedReferences.map(key))
  return { workspaceId, runId, basisReleaseId, reportId: report.id, denominatorHash: report.denominatorHash, measured: true,
    correctReuse: { correct: correct.length, total: expectedReuse.length },
    falseReuse: { incorrect: incorrect.length, total: observed.size },
    correct, incorrect, missed, nonBaselineReferences: [...additional.values()],
    addedReferences, unresolvedReferences: [...additional].filter(([id]) => !validNew.has(id)).map(([, ref]) => ref) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [database, workspaceId, annotationPath] = process.argv.slice(2)
  if (!annotationPath) throw new Error('Usage: node audit-reuse.mjs <database> <workspace> <frozen-annotation.json>')
  const store = openQueryStore(database)
  try {
    console.log(JSON.stringify(auditK03ClaimReuse({ db: store.db, workspaceId,
      annotation: JSON.parse(readFileSync(annotationPath, 'utf8')) }), null, 2))
  } finally {
    store.close()
  }
}
