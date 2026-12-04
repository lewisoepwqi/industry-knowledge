// src/providers/importer.mjs — P3a-05 本地文档导入
//
// 纪律：
//   * 路径必须在 workspaceDir 内，拒绝空路径、绝对路径、..、以及逃逸符号链接（realpathSync）；
//   * rights 必须允许本地保存原件；
//   * 同来源、原件、解析版本及授权的导入幂等返回已有 snapshot_id。

import { readFileSync, realpathSync } from 'node:fs'
import { resolve, sep, extname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { parsePdfBuffer, parseHtml, verifyQuote } from './parser.mjs'
import { permitsLocalCopy, permitsEvidence } from '../core/evidence-access.mjs'
import { appendEvent } from '../core/store.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })
const sha256 = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex')

function inferMime(filePath) {
  const ext = extname(filePath).toLowerCase()
  if (ext === '.pdf') return 'application/pdf'
  if (ext === '.html' || ext === '.htm') return 'text/html'
  if (ext === '.md') return 'text/markdown'
  if (ext === '.json') return 'application/json'
  return 'text/plain'
}

export function createImporter({
  db,
  workspaceId,
  workspaceDir,
  runId,
  artifactStore,
  parser = { parsePdfBuffer, parseHtml },
  clock = () => new Date().toISOString(),
}) {
  const rootReal = realpathSync(workspaceDir)

  function safeResolve(relPath) {
    const reject = (reason) => {
      appendEvent(db, {
        workspaceId, runId, eventType: 'security_path_rejected', actor: 'core', actorType: 'system',
        payload: { path: relPath, reason }, now: clock(),
      })
      throw err('PATH_UNSAFE', `导入路径越界（${reason}）：${relPath}`)
    }
    if (typeof relPath !== 'string' || relPath.trim().length === 0) reject('空路径')
    if (relPath.startsWith('/') || /^[A-Za-z]:[\\/]/.test(relPath)) reject('绝对路径')
    if (relPath.split(/[\\/]/).includes('..')) reject('..')
    const candidate = resolve(rootReal, relPath)
    if (candidate !== rootReal && !candidate.startsWith(rootReal + sep)) reject('越出 workspace')
    let realTarget
    try {
      realTarget = realpathSync(candidate)
    } catch {
      throw err('NOT_FOUND', `文件不存在: ${relPath}`)
    }
    if (realTarget !== rootReal && !realTarget.startsWith(rootReal + sep)) reject('符号链接逃逸')
    return realTarget
  }

  function importFile({
    relativePath,
    sourceId,
    sourceFamilyId,
    origin = 'project_internal',
    role = 'primary',
    rights,
    canonicalUri = relativePath,
    publishedAt = null,
    evidenceTier = null,
    effectiveStatus = 'unknown',
    sourceLineageId = null,
    sourceCode = null,
  } = {}) {
    if (!sourceId || !sourceFamilyId) throw err('INVALID_ARGUMENT', 'sourceId 与 sourceFamilyId 必填')
    const abs = safeResolve(relativePath)
    if (!permitsLocalCopy(rights)) {
      throw err('INVALID_ARGUMENT', '导入需要允许保存原件的 rights')
    }
    const source = db.prepare('SELECT rights_json FROM sources WHERE source_id=? AND workspace_id=?')
      .get(sourceId, workspaceId)
    if (source && !permitsLocalCopy(JSON.parse(source.rights_json))) {
      throw err('UNAUTHORIZED', '既有来源权限不允许保存原件')
    }

    const rawBuf = readFileSync(abs)
    const mime = inferMime(abs)

    let parsed
    if (mime === 'application/pdf') {
      parsed = parser.parsePdfBuffer(rawBuf)
    } else if (mime === 'text/html') {
      parsed = parser.parseHtml(rawBuf.toString('utf8'))
    } else {
      const txt = rawBuf.toString('utf8')
      parsed = { ok: true, mime, parserName: 'local-text', parserVersion: '1.0.0', textAvailable: txt.trim().length > 0, requiresVisualReview: false, fullText: txt }
    }
    if (!parsed.ok) throw err(parsed.errorCode ?? 'PARSE_FAILED', `导入解析失败: ${parsed.errorCode}`)

    const rawHash = sha256(rawBuf)
    const textHash = sha256(Buffer.from(parsed.fullText ?? '', 'utf8'))
    const now = clock()

    const tier = evidenceTier ?? (origin === 'project_internal' ? 'client_fact' : 'public_disclosure')
    const note = sourceCode ? `immutable_source_code:${String(sourceCode).trim()}` : null
    db.prepare(`INSERT OR IGNORE INTO sources(source_id,workspace_id,source_family_id,origin,role,canonical_uri,rights_json,independence_note,evidence_tier,effective_status,source_lineage_id,created_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(sourceId, workspaceId, sourceFamilyId, origin, role, canonicalUri, JSON.stringify(rights), note, tier, effectiveStatus, sourceLineageId, now)

    const existing = db.prepare(`SELECT sn.snapshot_id, sn.blob_id, sn.content_hash FROM snapshots sn
                                  JOIN artifact_blobs b ON b.blob_id=sn.blob_id
                                 WHERE sn.workspace_id=? AND sn.source_id=? AND sn.content_hash=?
                                   AND b.content_hash=? AND sn.parser_name=? AND sn.parser_version=?
                                   AND sn.rights_snapshot_json=? AND sn.uri=? AND sn.published_at IS ? LIMIT 1`)
      .get(workspaceId, sourceId, textHash, rawHash, parsed.parserName ?? 'unknown',
        parsed.parserVersion ?? '1.0.0', JSON.stringify(rights), canonicalUri, publishedAt)
    if (existing) {
      return {
        sourceId,
        snapshotId: existing.snapshot_id,
        blobId: existing.blob_id,
        contentHash: existing.content_hash,
        rawHash,
        parsedHash: textHash,
        parsed,
        replayed: true,
        textAvailable: Boolean(parsed.textAvailable),
        requiresVisualReview: Boolean(parsed.requiresVisualReview),
      }
    }

    const stored = artifactStore.putArtifact({
      artifactId: `art:import:${randomUUID()}`,
      artifactType: 'imported_document',
      stage: 'researching',
      payload: rawBuf,
      payloadMime: mime,
      producer: { role: 'importer', relativePath },
    })

    const snapshotId = `snap:${randomUUID()}`
    db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,uri,published_at,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,blob_id,rights_snapshot_json,text_available)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        snapshotId, workspaceId, sourceId, canonicalUri, publishedAt, now, textHash, mime,
        parsed.parserName ?? 'local-text', parsed.parserVersion ?? '1.0.0',
        stored.payloadRef, stored.blobId, JSON.stringify(rights),
        parsed.textAvailable ? 1 : 0,
      )

    return {
      sourceId,
      snapshotId,
      blobId: stored.blobId,
      contentHash: textHash,
      rawHash,
      parsedHash: textHash,
      parsed,
      replayed: false,
      textAvailable: Boolean(parsed.textAvailable),
      requiresVisualReview: Boolean(parsed.requiresVisualReview),
    }
  }

  function importEvidence({ locator, quote, ...source }) {
    if (source.origin !== 'public' || !permitsEvidence(source.rights)) {
      throw err('UNAUTHORIZED', '试点证据导入需要允许引用的公开来源')
    }
    const snapshot = importFile(source)
    return recordLocatedEvidence({ db, workspaceId, runId, snapshot, locator, quote, clock })
  }

  return { importFile, importEvidence }
}

export function recordLocatedEvidence({ db, workspaceId, runId, snapshot, locator, quote, clock = () => new Date().toISOString() }) {
  const expectedKind = snapshot.parsed.mime === 'application/pdf' ? 'pdf'
    : snapshot.parsed.mime === 'text/html' ? 'html' : 'text'
  const verified = verifyQuote(snapshot.parsed, locator, quote)
  if (locator?.kind !== expectedKind || !verified.matched || snapshot.requiresVisualReview) {
    throw err('QUOTE_UNVERIFIED', '引文与原件定位未验证')
  }
  const { snapshotId, rawHash, parsedHash } = snapshot
  const locatorJson = JSON.stringify(locator)
  const quoteHash = verified.normalizedQuoteHash
  const existing = db.prepare(`SELECT evidence_id,status FROM evidence WHERE workspace_id=? AND research_run_id=?
    AND snapshot_id=? AND locator_json=? AND quote_hash=? ORDER BY evidence_id LIMIT 1`)
    .get(workspaceId, runId, snapshotId, locatorJson, quoteHash)
  const evidenceId = existing?.evidence_id ?? 'ev:draft:' +
    sha256(JSON.stringify([workspaceId, runId, snapshotId, locatorJson, quoteHash])).slice(7)
  if (!existing) {
    db.prepare(`INSERT OR IGNORE INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,
      original_text,extraction_method,research_run_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run(evidenceId, workspaceId, snapshotId, expectedKind, locatorJson, quoteHash,
        quote, 'text_extraction', runId, 'candidate', clock())
  }
  return { snapshotId, evidenceId, locator, rawHash, parsedHash, quoteHash, status: existing?.status ?? 'candidate' }
}
