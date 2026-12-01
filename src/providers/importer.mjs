// src/providers/importer.mjs — P3a-05 本地文档导入
//
// 纪律：
//   * 路径必须在 workspaceDir 内，拒绝空路径、绝对路径、..、以及逃逸符号链接（realpathSync）；
//   * rights 必填且含 usage_scope；
//   * 同 source_id + content_hash 幂等返回已有 snapshot_id。

import { readFileSync, realpathSync } from 'node:fs'
import { resolve, sep, extname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { parsePdfBuffer, parseHtml } from './parser.mjs'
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
  } = {}) {
    if (!sourceId || !sourceFamilyId) throw err('INVALID_ARGUMENT', 'sourceId 与 sourceFamilyId 必填')
    if (!rights || typeof rights !== 'object' || !rights.usage_scope) {
      throw err('INVALID_ARGUMENT', 'rights 必填且必须包含 usage_scope')
    }

    const abs = safeResolve(relativePath)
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

    const textHash = sha256(Buffer.from(parsed.fullText ?? '', 'utf8'))
    const now = clock()

    db.prepare(`INSERT OR IGNORE INTO sources(source_id,workspace_id,source_family_id,origin,role,canonical_uri,rights_json,created_at)
                VALUES(?,?,?,?,?,?,?,?)`)
      .run(sourceId, workspaceId, sourceFamilyId, origin, role, relativePath, JSON.stringify(rights), now)

    const existing = db.prepare(`SELECT snapshot_id, blob_id, content_hash FROM snapshots
                                  WHERE workspace_id=? AND source_id=? AND content_hash=? LIMIT 1`)
      .get(workspaceId, sourceId, textHash)
    if (existing) {
      return {
        sourceId,
        snapshotId: existing.snapshot_id,
        blobId: existing.blob_id,
        contentHash: existing.content_hash,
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
    db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,uri,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,blob_id,rights_snapshot_json,text_available)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        snapshotId, workspaceId, sourceId, relativePath, now, textHash, mime,
        parsed.parserName ?? 'local-text', parsed.parserVersion ?? '1.0.0',
        stored.payloadRef, stored.blobId, JSON.stringify(rights),
        parsed.textAvailable ? 1 : 0,
      )

    return {
      sourceId,
      snapshotId,
      blobId: stored.blobId,
      contentHash: textHash,
      replayed: false,
      textAvailable: Boolean(parsed.textAvailable),
      requiresVisualReview: Boolean(parsed.requiresVisualReview),
    }
  }

  return { importFile }
}
