// node experiments/v0.5/k01/audit.mjs /tmp/ik-v05-plan.<run>
import { createHash } from 'node:crypto'
import { parsePdfBuffer, parseHtml, verifyQuote } from '../../../src/providers/parser.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openQueryStore } from '../../../src/core/store.mjs'
const root = process.argv[2]
const result = JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'))
const store = openQueryStore(join(root, 'study.sqlite'))
try {
  const db = store.db
  const plan = result.plan?.value
  const discovery = result.discover?.value
  const errors = Object.fromEntries(Object.entries(result)
    .filter(([, v]) => v?.isError || typeof v === 'string').map(([k, v]) => [k, v.error?.message ?? v]))
  const hash = data => 'sha256:' + createHash('sha256').update(data).digest('hex')
  const evidence = db.prepare(`SELECT e.evidence_id,e.status,s.uri,s.content_hash,e.locator_json,e.quote_hash,
    s.mime,s.storage_ref,b.content_hash AS raw_hash,e.original_text
    FROM evidence e JOIN snapshots s ON e.snapshot_id=s.snapshot_id JOIN artifact_blobs b ON b.blob_id=s.blob_id
    WHERE e.research_run_id=?`).all('run:k01').map(({ mime, storage_ref, original_text, ...row }) => {
    const bytes = readFileSync(join(root, storage_ref))
    const parsed = mime === 'application/pdf' ? parsePdfBuffer(bytes) : parseHtml(bytes.toString('utf8'))
    const quote = verifyQuote(parsed, JSON.parse(row.locator_json), original_text)
    return { ...row, rawVerified: hash(bytes) === row.raw_hash, parsedVerified: hash(parsed.fullText) === row.content_hash,
      quoteVerified: quote.matched && quote.normalizedQuoteHash === row.quote_hash }
  })
  console.log(JSON.stringify({
    errors, plan: plan ?? null, discovery: discovery ?? null,
    planReplayed: result.planReplay?.value ? JSON.stringify(result.planReplay.value) === JSON.stringify(plan) : null,
    discoveryReplayed: result.discoverReplay?.value ? JSON.stringify(result.discoverReplay.value) === JSON.stringify(discovery) : null,
    calls: db.prepare('SELECT subject,status,usage_known AS known,count(*) AS count FROM budget_ledger_v2 GROUP BY subject,status,usage_known').all(),
    modelReceipts: db.prepare("SELECT payload_json FROM events WHERE event_type='model_dispatch_receipt'").all().map(row => JSON.parse(row.payload_json)),
    evidence,
    releases: db.prepare('SELECT release_id FROM releases ORDER BY seq').all(),
  }, null, 2))
} finally { store.close() }
