// Create a fresh staging workspace from original PDF files.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { openStore, bootstrapGenesis } from '../src/core/store.mjs'
import { createArtifactStore } from '../src/core/artifact-store.mjs'
import { createImporter } from '../src/providers/importer.mjs'
import { verifyQuote } from '../src/providers/parser.mjs'

const [sourceDir, stagingDir] = process.argv.slice(2)
if (!sourceDir || !stagingDir) throw new Error('Usage: node tools/v04-stage-reference.mjs <pdf-dir> <new-staging-dir>')
const workspaceDir = resolve(stagingDir)
mkdirSync(workspaceDir)
const workspaceId = 'workspace:reference-v04'
const runId = 'run:reference-v04'
const now = new Date().toISOString()
const { db, close } = openStore(join(workspaceDir, 'reference.sqlite'))
const rights = { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' }
const documents = [
  {
    id: 'juxin',
    url: 'https://pdf.dfcfw.com/pdf/H2_AN202412111641258264_1.pdf',
    date: '2024-12-11',
    page: 67,
    section: '部门职责表，序号 4，资材部',
    quote: '资材部下设计划科、采购科和仓管科',
    fact: '钜芯科技在该公开转让说明书的资材部条目中披露资材部下设计划科。',
    gap: '该行列的是资材部职责，未逐项分派三科的职责，也未披露计划科独立汇报权限。',
  },
  {
    id: 'qipai',
    url: 'https://static.cninfo.com.cn/finalpage/2025-11-20/1224814606.PDF',
    date: '2025-11-20',
    page: 36,
    section: '采购模式',
    quote: '公司设置采购部、计划部等部门',
    fact: '气派科技在该募集说明书的采购模式章节中列有计划部。',
    gap: '该处列举部门，未披露计划部的独立性、编制或汇报层级。',
  },
]
try {
  bootstrapGenesis(db, { workspaceId, runId, taskId: 'task:reference-v04', now,
    spec: {
      original_request: '从已取得的公开披露中确认钜芯和气派的生产计划职能组织单元。',
      questions_json: JSON.stringify(['钜芯科技披露的计划科隶属哪个部门？', '气派科技是否在该披露列出计划部？']),
      budget_json: JSON.stringify({ max_agent_invocations: 4, max_model_calls: 4 }),
    } })
  const artifactStore = createArtifactStore({ db, workspaceDir, workspaceId, runId })
  const importer = createImporter({ db, workspaceId, workspaceDir: sourceDir, runId, artifactStore })
  const candidates = []
  for (const d of documents) {
    const snapshot = importer.importFile({
      relativePath: d.id + '.pdf', sourceId: 'src:' + d.id, sourceFamilyId: 'family:' + d.id,
      origin: 'public', canonicalUri: d.url, publishedAt: d.date, rights,
    })
    const locator = { kind: 'pdf', page: d.page, section: d.section }
    const result = verifyQuote(snapshot.parsed, locator, d.quote)
    if (!result.matched || snapshot.requiresVisualReview) throw new Error(`Unconfirmed source locator for ${d.id}`)
    const evidenceId = 'ev:reference-v04.' + d.id
    db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,
      original_text,extraction_method,research_run_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run(evidenceId, workspaceId, snapshot.snapshotId, 'pdf', JSON.stringify(locator), result.normalizedQuoteHash,
        d.quote, 'text_extraction', runId, 'candidate', now)
    const rawArtifact = db.prepare('SELECT storage_ref FROM artifact_blobs WHERE blob_id=?').get(snapshot.blobId)
    candidates.push({
      evidenceId, snapshotId: snapshot.snapshotId, sourceUrl: d.url, publishedAt: d.date, locator, quote: d.quote,
      rawHash: snapshot.rawHash, parsedHash: snapshot.parsedHash, quoteHash: result.normalizedQuoteHash,
      rawArtifact: rawArtifact.storage_ref, parser: snapshot.parsed.parserName, parserVersion: snapshot.parsed.parserVersion,
      candidateFact: d.fact, gap: d.gap, status: 'candidate', rights,
    })
  }
  console.log(JSON.stringify({ workspaceDir, workspaceId, runId, now, candidates }, null, 2))
} finally {
  close()
}
