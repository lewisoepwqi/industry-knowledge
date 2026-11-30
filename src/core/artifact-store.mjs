// src/core/artifact-store.mjs — P2a-02 ArtifactStore（seam：createArtifactStore）
//
// 权威：contracts/versioning-and-artifacts.md §2（envelope）/§3（blob 存储与 GC）。
// 写入顺序：临时文件 → fsync → 原子 rename → DB 插入 artifact_blobs（内容寻址去重）。
// 路径安全：payload_ref 必须 workspace 内相对路径，解析后仍在 blobs/ 内；拒绝 ../、绝对路径（记安全事件）。
// GC：只 dry-run 报告 refcount=0 且超 grace 的 blob，不删除。
//   注：artifact_blobs 当前无 legal_hold/retention_class 列（DDL 缺口）；保留豁免须补列后实施，
//   实际回收（P2a-08/P2b）前不得删除任何 blob。本阶段不臆造豁免逻辑。
// 纪律：无第三方依赖；artifact 一经提交不可变（修订须新 artifact_id + attempt+1）。

import { readFileSync, writeFileSync, mkdirSync, renameSync, openSync, fsyncSync, closeSync } from 'node:fs'
import { join, dirname, resolve, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { contentHash } from './hashes.mjs'
import { appendEvent } from './store.mjs'

const sha256Hex = (b) => createHash('sha256').update(b).digest('hex')
const err = (code, message) => Object.assign(new Error(message), { code })

export function createArtifactStore({ db, workspaceDir, workspaceId, runId, clock = () => new Date().toISOString() }) {
  const blobsRoot = join(workspaceDir, 'blobs')

  /** 解析 payload_ref 到 blobs/ 内的绝对路径；越界拒绝并记安全事件（VG-05）。 */
  function resolvePayloadRef(ref) {
    const reject = (reason) => {
      appendEvent(db, { workspaceId, eventType: 'security_path_rejected', actor: 'system', actorType: 'system', runId, payload: { ref, reason }, now: clock() })
      throw err('PATH_UNSAFE', `payload_ref 越界（${reason}）：${ref}`)
    }
    if (typeof ref !== 'string' || ref.length === 0) reject('空路径')
    if (ref.startsWith('/') || /^[A-Za-z]:[\\/]/.test(ref)) reject('绝对路径')
    if (ref.split(/[\\/]/).includes('..')) reject('../')
    const resolved = resolve(blobsRoot, ref)
    if (resolved !== blobsRoot && !resolved.startsWith(blobsRoot + sep)) reject('越出 blobs/')
    return resolved
  }

  /** 提交一个 artifact：内容寻址 blob + envelope + stage_artifacts。不可变、去重。 */
  function putArtifact(opts) {
    const {
      artifactId, artifactType, stage, attempt = 1, unitId = null, parentArtifactIds = [],
      payload, payloadMime = 'application/json', producer = {}, schemaName = artifactType,
    } = opts
    if (!artifactId || !artifactType || !stage) throw err('ENVELOPE_INVALID', 'artifactId/artifactType/stage 必填')
    const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload)
    const envContentHash = contentHash(bytes, payloadMime, bytes.length)

    const existing = db.prepare('SELECT content_hash FROM stage_artifacts WHERE artifact_id=?').get(artifactId)
    if (existing) throw err('ARTIFACT_IMMUTABLE', `artifact ${artifactId} 已存在且不可变（修订须新 artifact_id + attempt+1）`)

    const blobHex = sha256Hex(bytes)
    const blobContentHash = 'sha256:' + blobHex
    const storageRef = `blobs/${blobHex.slice(0, 2)}/${blobHex.slice(2, 4)}/${blobHex}`
    const blobId = 'blob:' + blobHex
    const now = clock()

    // 内容寻址去重（VG-06）：同字节复用同一 blob 行与文件
    const blobExists = db.prepare('SELECT blob_id FROM artifact_blobs WHERE content_hash=?').get(blobContentHash)
    if (!blobExists) {
      const abs = join(workspaceDir, storageRef)
      mkdirSync(dirname(abs), { recursive: true })
      const tmp = `${abs}.tmp-${randomUUID()}`
      const fd = openSync(tmp, 'w')
      try { writeFileSync(fd, bytes); fsyncSync(fd) } finally { closeSync(fd) }
      renameSync(tmp, abs) // 原子 rename
      db.prepare(`INSERT INTO artifact_blobs(blob_id,content_hash,media_type,byte_size,storage_ref,created_at) VALUES(?,?,?,?,?,?)`)
        .run(blobId, blobContentHash, payloadMime, bytes.length, storageRef, now)
    }

    const envelope = {
      artifact_id: artifactId, artifact_type: artifactType, schema_version: '1.0.0',
      run_id: runId, unit_id: unitId, stage, attempt,
      parent_artifact_ids: parentArtifactIds,
      content_hash: envContentHash, content_hash_algorithm: 'dsh-ik:v1:artifact/sha256',
      payload_mime: payloadMime, size_bytes: bytes.length, payload_ref: storageRef,
      producer, created_at: now,
    }
    db.prepare(`INSERT INTO stage_artifacts(artifact_id,workspace_id,run_id,unit_id,stage,artifact_kind,schema_name,artifact_json,content_hash,blob_id,attempt,parent_artifact_ids_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(artifactId, workspaceId, runId, unitId, stage, artifactType, schemaName, JSON.stringify(envelope), envContentHash, blobId, attempt, JSON.stringify(parentArtifactIds), now)
    return { envelope, blobId, contentHash: envContentHash, payloadRef: storageRef }
  }

  /** 读回 artifact：envelope + 原始字节（按 blob storage_ref）。 */
  function getArtifact(artifactId) {
    const row = db.prepare('SELECT artifact_json, blob_id FROM stage_artifacts WHERE artifact_id=?').get(artifactId)
    if (!row) throw err('ARTIFACT_NOT_FOUND', `artifact ${artifactId} 不存在`)
    const envelope = JSON.parse(row.artifact_json)
    const blob = db.prepare('SELECT storage_ref FROM artifact_blobs WHERE blob_id=?').get(row.blob_id)
    const payload = readFileSync(join(workspaceDir, blob.storage_ref))
    return { envelope, payload }
  }

  /** GC dry-run（VG-04）：仅报告 refcount=0 且超 grace 的 blob；不删除。 */
  function gcDryRun({ now, graceDays = 7 }) {
    const graceMs = graceDays * 86400000
    const nowMs = Date.parse(now)
    const blobs = db.prepare('SELECT blob_id, content_hash, storage_ref, byte_size, created_at FROM artifact_blobs').all()
    const candidates = []
    for (const b of blobs) {
      const refStage = db.prepare('SELECT count(*) n FROM stage_artifacts WHERE blob_id=?').get(b.blob_id).n
      const refSnap = db.prepare('SELECT count(*) n FROM snapshots WHERE storage_ref=?').get(b.storage_ref).n
      const refcount = refStage + refSnap
      if (refcount === 0 && nowMs - Date.parse(b.created_at) > graceMs) {
        candidates.push({ blobId: b.blob_id, contentHash: b.content_hash, storageRef: b.storage_ref, byteSize: b.byte_size, createdAt: b.created_at, refcount })
      }
    }
    return { candidates, note: 'dry-run 仅报告不删除；legal_hold/retention_class 豁免需 artifact_blobs 补列后实施（当前 DDL 无此列）' }
  }

  return { putArtifact, getArtifact, resolvePayloadRef, gcDryRun }
}
