// P2a-02 ArtifactStore seam — contracts/versioning-and-artifacts.md §2/§3（VG-04/05/06）
// 被测公共接口：src/core/artifact-store.mjs 的 createArtifactStore（putArtifact/getArtifact/resolvePayloadRef/gcDryRun）。
// 纪律：内容寻址去重；blob 写入 temp→fsync→rename→DB；路径越界拒绝并记安全事件；GC 只 dry-run 报告。
// 注：artifact_blobs 无 legal_hold/retention_class 列（DDL 缺口，登记待 P2a-08/P2b）；本阶段 GC 仅按 refcount 报候选，不删除。
// 注：stage_artifacts.stage 的 CHECK 用 run-state 值（planning/researching/…，DDL 权威）；契约 envelope 示例的 S01..S08
//     是协议标签，与 run-state 一一对应。本实现按 DDL 存 run-state（fixture 用 planning/researching）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { contentHash } from '../../../src/core/hashes.mjs'
import { createArtifactStore } from '../../../src/core/artifact-store.mjs'

const T0 = '2026-11-30T00:00:00Z'
const WS = 'workspace:test', TASK = 'task:test', RUN = 'run:test'
const sha = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex')

function setup() {
  const workspaceDir = mkdtempSync(join(tmpdir(), 'ik-p2a02-'))
  const { db, close } = openStore(':memory:')
  bootstrapGenesis(db, { workspaceId: WS, taskId: TASK, runId: RUN, now: T0 })
  const store = createArtifactStore({ db, workspaceDir, workspaceId: WS, runId: RUN, clock: () => T0 })
  return { db, close, workspaceDir, store }
}
const payloadX = Buffer.from('{"hello":"world","n":1}', 'utf8')

test('VG-06 内容寻址去重：同字节两份 artifact → blob 行=1，stage_artifacts=2，content_hash 相同', () => {
  const { db, close, store } = setup()
  const a1 = store.putArtifact({ artifactId: 'artifact:a1', artifactType: 'candidate_bundle', stage: 'researching', payload: payloadX })
  const a2 = store.putArtifact({ artifactId: 'artifact:a2', artifactType: 'candidate_bundle', stage: 'researching', payload: payloadX })
  assert.equal(a1.envelope.content_hash, a2.envelope.content_hash)
  assert.equal(db.prepare('SELECT count(*) n FROM artifact_blobs').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM stage_artifacts').get().n, 2)
  close()
})

test('envelope 必备字段齐备；content_hash 与 payload 字节一致', () => {
  const { close, store } = setup()
  const { envelope } = store.putArtifact({ artifactId: 'artifact:e1', artifactType: 'plan', stage: 'planning', payload: payloadX, producer: { role: 'researcher' } })
  for (const k of ['artifact_id', 'artifact_type', 'schema_version', 'run_id', 'stage', 'attempt', 'parent_artifact_ids', 'content_hash', 'content_hash_algorithm', 'payload_mime', 'size_bytes', 'payload_ref', 'producer', 'created_at']) {
    assert.ok(k in envelope, `缺字段 ${k}`)
  }
  assert.equal(envelope.content_hash, contentHash(payloadX, 'application/json', payloadX.length))
  assert.equal(envelope.content_hash_algorithm, 'dsh-ik:v1:artifact/sha256')
  assert.equal(envelope.size_bytes, payloadX.length)
  close()
})

test('artifact 不可变：同 artifact_id 不同内容 → 拒绝', () => {
  const { close, store } = setup()
  store.putArtifact({ artifactId: 'artifact:i1', artifactType: 'plan', stage: 'planning', payload: payloadX })
  assert.throws(() => store.putArtifact({ artifactId: 'artifact:i1', artifactType: 'plan', stage: 'planning', payload: Buffer.from('different') }), /IMMUTABLE|EXISTS|不可变/)
  close()
})

test('getArtifact 返回原始字节；blob 文件落在 storage_ref 且字节一致', () => {
  const { close, workspaceDir, store } = setup()
  const { envelope } = store.putArtifact({ artifactId: 'artifact:g1', artifactType: 'evidence_bundle', stage: 'researching', payload: payloadX })
  const got = store.getArtifact('artifact:g1')
  assert.deepEqual(got.payload, payloadX)
  const blobPath = join(workspaceDir, envelope.payload_ref)
  assert.ok(existsSync(blobPath), 'blob 文件不存在')
  assert.deepEqual(readFileSync(blobPath), payloadX)
  close()
})

test('VG-05 路径越界（../ 与绝对路径）→ 拒绝并记安全事件', () => {
  const { db, close, store } = setup()
  assert.throws(() => store.resolvePayloadRef('../secret'), /PATH_UNSAFE|越界|\.\./)
  assert.throws(() => store.resolvePayloadRef('/etc/passwd'), /PATH_UNSAFE|越界|绝对/)
  const ev = db.prepare("SELECT count(*) n FROM events WHERE event_type='security_path_rejected'").get().n
  assert.ok(ev >= 2, `安全事件数 ${ev} < 2`)
  close()
})

test('VG-05b 合法 payload_ref 解析在 blobs/ 内', () => {
  const { close, workspaceDir, store } = setup()
  const { envelope } = store.putArtifact({ artifactId: 'artifact:p1', artifactType: 'plan', stage: 'planning', payload: payloadX })
  const resolved = store.resolvePayloadRef(envelope.payload_ref)
  assert.ok(resolved.startsWith(join(workspaceDir, 'blobs')), resolved)
  close()
})

test('VG-04 GC dry-run：无引用且超期的 blob 进候选；有引用的不进', () => {
  const { db, close, store } = setup()
  // 有引用的 blob（putArtifact 建立 stage_artifacts.blob_id 引用）
  const { envelope } = store.putArtifact({ artifactId: 'artifact:ref1', artifactType: 'plan', stage: 'planning', payload: payloadX })
  // 孤儿 blob：直接写 artifact_blobs，无 stage_artifacts 引用，created_at 远早于 grace
  const orphanBytes = Buffer.from('orphan', 'utf8')
  const orphanHash = sha(orphanBytes)
  const hex = orphanHash.slice(7)
  db.prepare(`INSERT INTO artifact_blobs(blob_id,content_hash,media_type,byte_size,storage_ref,created_at) VALUES(?,?,?,?,?,?)`)
    .run('blob:orphan', orphanHash, 'text/plain', orphanBytes.length, `blobs/${hex.slice(0, 2)}/${hex.slice(2, 4)}/${hex}`, '2026-01-01T00:00:00Z')
  const report = store.gcDryRun({ now: T0, graceDays: 7 })
  const ids = report.candidates.map(c => c.blobId)
  assert.ok(ids.includes('blob:orphan'), '孤儿 blob 应在候选')
  const refBlobId = db.prepare('SELECT blob_id FROM stage_artifacts WHERE artifact_id=?').get('artifact:ref1').blob_id
  assert.ok(!ids.includes(refBlobId), '有引用 blob 不应在候选')
  close()
})
