// Compile the reviewed disclosure facts to candidate IR for frozen-patch verification.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { H } from '../src/core/hashes.mjs'
import { createReferenceWorkflow } from '../src/core/reference-workflow.mjs'
import { openQueryStore, openStore } from '../src/core/store.mjs'
import { createArtifactStore } from '../src/core/artifact-store.mjs'
import { compileReferenceCandidate } from '../src/core/reference-compiler.mjs'
import { permitsEvidence } from '../src/core/evidence-access.mjs'
import { parsePdfBuffer, verifyQuote } from '../src/providers/parser.mjs'

const [stagePath, outputDir, flag, replaces] = process.argv.slice(2)
if (!stagePath || !outputDir) throw new Error('Usage: node tools/v04-compile-reference.mjs <staged-reference.json> <new-output-dir> [--freeze]')
const stage = JSON.parse(readFileSync(stagePath, 'utf8'))
const { workspaceId, runId, workspaceDir } = stage
const { db, close } = openQueryStore(join(workspaceDir, 'reference.sqlite'))
const register = JSON.parse(readFileSync(new URL('../spec/v1/ontology/predicates.json', import.meta.url))).predicates
const entity = (entity_id, entity_type, name) => ({ entity_id, entity_type, name })
const juxin = entity('ent:juxin', 'Enterprise', '安徽钜芯半导体科技股份有限公司')
const qipai = entity('ent:qipai', 'Enterprise', '气派科技股份有限公司')
const definitions = stage.definitions ?? [
  { id: 'juxin-planning-section', slotId: 'S-1', evidenceId: 'ev:reference-v04.juxin', enterprise: juxin,
    subject: entity('unit:juxin.planning', 'OrganizationUnit', '钜芯科技计划科'), predicate: 'part_of',
    object: entity('unit:juxin.materials', 'OrganizationUnit', '钜芯科技资材部') },
  { id: 'qipai-planning-department', slotId: 'S-2', evidenceId: 'ev:reference-v04.qipai', enterprise: qipai,
    subject: qipai, predicate: 'has_organization_unit',
    object: entity('unit:qipai.planning', 'OrganizationUnit', '气派科技计划部') },
]
const sha = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex')
const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')
const schemaTool = fileURLToPath(new URL('./validate_instance.py', import.meta.url))
try {
  const store = createArtifactStore({ db, workspaceId, runId, workspaceDir })
  const artifactId = `art:research-draft:${workspaceId}:${runId}:result`
  const row = db.prepare('SELECT created_at FROM stage_artifacts WHERE artifact_id=? AND workspace_id=? AND run_id=?')
    .get(artifactId, workspaceId, runId)
  if (!row) throw new Error('缺少持久化的独立核验草案结果')
  const checkpoint = store.getArtifact(artifactId)
  const { value: draft } = JSON.parse(checkpoint.payload)
  const fetchEvidence = db.prepare(`
    SELECT e.snapshot_id, e.original_text, e.locator_json, e.quote_hash, sn.uri, sn.published_at,
           sn.content_hash, sn.rights_snapshot_json, s.rights_json, b.content_hash AS raw_hash, b.storage_ref
      FROM evidence e
      JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
      JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
      JOIN artifact_blobs b ON b.blob_id=sn.blob_id
     WHERE e.workspace_id=? AND e.research_run_id=? AND e.evidence_id=?
       AND s.origin='public' AND e.status IN ('candidate','admitted') AND e.requires_visual_review=0
       AND sn.mime='application/pdf'
  `)
  const blobs = realpathSync(join(workspaceDir, 'blobs'))
  const candidates = definitions.flatMap(definition => {
    if (!draft.findings.some(finding => finding.slotId === definition.slotId)) return []
    const source = fetchEvidence.get(workspaceId, runId, definition.evidenceId)
    if (!source || !permitsEvidence(JSON.parse(source.rights_json)) ||
        !permitsEvidence(JSON.parse(source.rights_snapshot_json))) throw new Error('来源权限不足')
    const path = realpathSync(join(workspaceDir, source.storage_ref))
    if (!path.startsWith(blobs + sep)) throw new Error('原件不在内容寻址目录中')
    const raw = readFileSync(path)
    const locator = JSON.parse(source.locator_json)
    const parsed = parsePdfBuffer(raw)
    const quote = verifyQuote(parsed, locator, source.original_text)
    if (sha(raw) !== source.raw_hash || !parsed.ok || parsed.requiresVisualReview ||
        sha(parsed.fullText) !== source.content_hash || !quote.matched ||
        quote.normalizedQuoteHash !== source.quote_hash) throw new Error('原件、解析或引文哈希不一致')
    let sourceProof
    if (definition.sourceProof) {
      const checks = definition.sourceProof.map(({ locator, quote }) => {
        const proof = verifyQuote(parsed, locator, quote)
        if (!proof.matched) throw new Error('原件身份锚点无法逐字核对')
        return { physicalPage: locator.page, quote, quoteHash: proof.normalizedQuoteHash }
      })
      sourceProof = { snapshotId: source.snapshot_id, originalFileHash: source.raw_hash, checks }
    }
    const evidence = {
      evidenceId: definition.evidenceId, snapshotId: source.snapshot_id, sourceUrl: source.uri,
      publishedAt: source.published_at, locator, quote: source.original_text,
      rawHash: source.raw_hash, parsedHash: source.content_hash, quoteHash: source.quote_hash,
      ...(sourceProof ? { sourceProof } : {}),
    }
    return [compileReferenceCandidate({ definition, evidence, findings: draft.findings, predicates: register, runId, recordedAt: row.created_at })]
  })
  if (candidates.length === 0) throw new Error('没有可编译候选')
  mkdirSync(outputDir)
  const validators = []
  for (const c of candidates) {
    for (const kind of ['claim', 'scope']) {
      const path = join(outputDir, `${c.claim.claim_id.slice(6)}.${kind}.json`)
      write(path, c[kind])
      validators.push(execFileSync('python3', [schemaTool, `${kind}.schema.json`, path], { encoding: 'utf8' }).trim())
    }
  }
  const report = {
    runId, workspaceId, basis: checkpoint.envelope.content_hash, verificationInputStatus: 'candidate',
    candidates,
    slotBindings: definitions.flatMap(definition => candidates.filter(c => c.evidence.evidenceId === definition.evidenceId)
      .map(c => ({ slotId: definition.slotId, claimId: c.claim.claim_id, scope: c.scope }))),
    missingSlotIds: definitions.filter(d => !candidates.some(c => c.evidence.evidenceId === d.evidenceId)).map(d => d.slotId),
    validations: validators,
  }
  write(join(outputDir, 'candidates.json'), report)
  if (flag === '--freeze') {
    const writer = openStore(join(workspaceDir, 'reference.sqlite'))
    try {
      createReferenceWorkflow({ db: writer.db, workspaceId, workspaceDir, runId }).freezeCandidate(
        H('reference_verification_input', candidates), replaces ?? null,
      )
    } finally { writer.close() }
  }
  console.log(JSON.stringify({ count: candidates.length, missingSlotIds: report.missingSlotIds, validations: validators }, null, 2))
} finally {
  close()
}
