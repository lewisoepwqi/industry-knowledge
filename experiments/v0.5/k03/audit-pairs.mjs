import { readFileSync, realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { openQueryStore } from '../../../src/core/store.mjs'
import { createReleaseView } from '../../../src/core/release-view.mjs'
import { auditAccumulationRun, auditContinuousSequence } from './audit-run.mjs'

const comparable = ['originalRequest', 'targetScope', 'domains', 'questions', 'sourcePolicy', 'reviewPolicy', 'budget',
  'modelConfig', 'ontologyVersion', 'predicateRegistryVersion', 'policyVersion']
const identity = arm => JSON.stringify([realpathSync(arm.database), arm.workspaceId])
const knownCost = run => run.budgetMode === 'delegated_estimate' || run.unknownTokenDispatches ||
  !run.usage.llm_usage_known || run.modelDispatches.length !== run.usage.llm_calls_or_unknown
  ? null : run.knownTokenTotal

export function auditK03Pairs({ continuous, rounds }) {
  if (!Array.isArray(rounds) || !rounds.length || new Set(rounds.map(row => row.id)).size !== rounds.length ||
      rounds.some(row => typeof row.id !== 'string' || !row.id.trim())) throw new Error('重复或缺失试验轮次')
  const used = new Set([identity(continuous)])
  const mainStore = openQueryStore(continuous.database)
  try {
    const sequence = auditContinuousSequence({
      db: mainStore.db, workspaceId: continuous.workspaceId,
      baseline: continuous.baseline, runIds: rounds.map(row => row.continuousRunId),
    })
    const pairs = rounds.map((row, index) => {
      const current = sequence.rounds[index]
      const isolated = row.isolated
      const key = identity(isolated)
      if (used.has(key)) throw new Error('空库对照必须各用独立工作区 ' + row.id)
      used.add(key)
      const store = openQueryStore(isolated.database)
      try {
        const control = auditAccumulationRun({ db: store.db, workspaceId: isolated.workspaceId, runId: isolated.runId })
        const base = createReleaseView({ db: store.db, workspaceId: isolated.workspaceId }).stateAt(control.basis)
        const earlierRun = store.db.prepare('SELECT 1 FROM runs WHERE workspace_id=? AND run_id<>? AND started_at<=? LIMIT 1')
          .get(isolated.workspaceId, isolated.runId, control.startedAt)
        const priorSnapshot = store.db.prepare('SELECT 1 FROM snapshots WHERE workspace_id=? AND retrieved_at<? LIMIT 1')
          .get(isolated.workspaceId, control.startedAt)
        if (control.state !== 'completed' || base.chain.length !== 1 || Object.keys(base.claims).length ||
            base.evidences.length || base.snapshots.length || base.entities.length || earlierRun || priorSnapshot) {
          throw new Error('空库对照不是从无知识的初始版本完成运行 ' + row.id)
        }
        const mismatches = comparable.filter(field => !isDeepStrictEqual(current[field], control[field]))
        if (mismatches.length) throw new Error('对照条件不同 ' + row.id + ' ' + mismatches.join(', '))
        const a = knownCost(current), b = knownCost(control)
        return {
          id: row.id, continuous: current, isolated: control,
          tokenDifference: a === null || b === null ? null : a - b,
        }
      } finally {
        store.close()
      }
    })
    return { baseline: sequence.baseline, finalRelease: sequence.finalRelease, pairs }
  } finally {
    mainStore.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Usage: node audit-pairs.mjs <study-run-manifest.json>')
  console.log(JSON.stringify(auditK03Pairs(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 2))
}
