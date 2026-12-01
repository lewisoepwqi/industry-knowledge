import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore } from '../../../src/core/store.mjs'
import { createRetrieval } from '../../../src/core/retrieval.mjs'
import { createReleaseView } from '../../../src/core/release-view.mjs'
import { createConsultingAgent } from '../../../src/agents/consulting-agent.mjs'
import { parsePdfBuffer, verifyQuote } from '../../../src/providers/parser.mjs'

const [workspaceDir, releaseFile] = process.argv.slice(2)
const { db, close } = openQueryStore(join(workspaceDir, 'reference.sqlite'))
const workspaceId = 'workspace:reference-v04'
const historical = 'release:workspacereferencev04.r2'
const current = JSON.parse(readFileSync(releaseFile, 'utf8')).releaseId
const oldQipai = 'claim:reference-v04.qipai-planning-department'
const newQipai = 'claim:reference-v04.qipai-planning-department-2026'
const sha = value => 'sha256:' + createHash('sha256').update(value).digest('hex')
try {
  const view = createReleaseView({ db, workspaceId })
  const before = view.stateAt(historical)
  const after = view.stateAt(current)
  if (before.claims[oldQipai]?.revision !== 1 || before.claims[newQipai] || after.claims[oldQipai]?.revision !== 1 ||
      after.claims[newQipai]?.revision !== 1 || after.chain[1] !== historical) throw new Error('Release history mutated')
  const scope = date => ({ dimensions: { enterprise: { status: 'specified', values: ['ent:qipai'] } },
    valid_time: { status: 'specified', valid_from: date, valid_to: date } })
  const retrieval = createRetrieval({ db, workspaceId })
  const at = date => retrieval.search({ query: '气派科技计划部', scope: scope(date), releaseSelector: { kind: 'exact', value: current } })
    .items.map(item => ({ claimId: item.claimId, scopeMatch: item.scopeMatch }))
  const dateFilter = { earlier: at('2025-11-20'), later: at('2026-09-09') }
  if (!dateFilter.earlier.some(item => item.claimId === oldQipai) || dateFilter.earlier.some(item => item.claimId === newQipai) ||
      !dateFilter.later.some(item => item.claimId === newQipai) || dateFilter.later.some(item => item.claimId === oldQipai)) {
    throw new Error('Historical claims crossed dates')
  }
  const traces = [[historical, oldQipai], [current, newQipai]].map(([releaseId, claimId]) => {
    const trace = createConsultingAgent({ db, workspaceId, releaseId }).knowledge_get({ claimId })
    const evidence = trace.evidence[0]
    const row = db.prepare(`SELECT b.storage_ref, s.source_family_id FROM snapshots sn
      JOIN artifact_blobs b ON b.blob_id=sn.blob_id JOIN sources s ON s.source_id=sn.source_id
      WHERE sn.snapshot_id=? AND sn.workspace_id=?`).get(evidence.snapshot_id, workspaceId)
    const bytes = readFileSync(join(workspaceDir, row.storage_ref))
    const parsed = parsePdfBuffer(bytes)
    const quote = verifyQuote(parsed, evidence.locator, evidence.original_text)
    if (!quote.matched || quote.normalizedQuoteHash !== evidence.quote_hash || sha(bytes) !== evidence.raw_hash ||
        sha(parsed.fullText) !== evidence.parsed_hash) throw new Error('Source reopening failed')
    return { releaseId, claimId, revision: trace.revision, scope: trace.scope, page: evidence.locator.page,
      sourceFamilyId: row.source_family_id, rawHash: evidence.raw_hash, reopened: true }
  })
  if (traces[0].sourceFamilyId !== traces[1].sourceFamilyId || traces[0].rawHash === traces[1].rawHash) {
    throw new Error('Dated company disclosures must be distinct originals in the same source family')
  }
  const promotionRun = db.prepare(`SELECT r.run_id AS runId, r.state, r.outcome FROM releases l
    JOIN patches p ON p.patch_id=l.patch_id JOIN runs r ON r.run_id=p.run_id WHERE l.release_id=?`).get(current)
  const promotionTransitions = db.prepare(`SELECT json_extract(payload_json,'$.transition') AS transition FROM events
    WHERE run_id=? AND json_extract(payload_json,'$.transition') IS NOT NULL ORDER BY seq`).all(promotionRun.runId)
    .map(row => row.transition)
  const modelCalls = db.prepare(`SELECT count(*) AS calls FROM budget_ledger_v2 WHERE run_id=? AND subject='llm_call'`).get(promotionRun.runId).calls
  if (promotionRun.state !== 'completed' || !promotionTransitions.includes('R09') || modelCalls !== 4) {
    throw new Error('Incremental publication did not preserve the bounded repair path')
  }
  const integrity = db.prepare('PRAGMA foreign_key_check').all()
  if (integrity.length > 0) throw new Error('Foreign-key check failed')
  console.log(JSON.stringify({ workspaceDir, historical, current, priorClaimCount: Object.keys(before.claims).length,
    currentClaimCount: Object.keys(after.claims).length, dateFilter, traces, promotionRun, promotionTransitions, modelCalls, integrity }, null, 2))
} finally { close() }
