// 交付物资产化：正文、版本、引用主张与核验状态入库，含 W8 纠错反向传播与对外放行预检。
import { createHash, randomUUID } from 'node:crypto'
import { evaluateEvidenceDiscipline } from './gates.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })
const sha256 = value => 'sha256:' + createHash('sha256').update(String(value)).digest('hex')

const DELIVERABLE_AUDIENCES = Object.freeze(['internal_draft', 'client_ready'])

const INTERNAL_LEAK_RE = /\b(workspace:default|release:workspacedefault|pending_review|knowledge\.sqlite|dbPath|requestKey)\b/i
const ABSOLUTE_PROMISE_RE = /(确定不用备案|免于备案|保证上市|确保上市|已完成\s*(?:GMP|GCP|Part\s*11|CSV)\s*合规|完全符合\s*Part\s*11|保证收益|承诺降本\s*\d+%)/i
const PROFESSIONAL_BOUNDARY_RE = /(需.{0,12}(?:律师|审计师|税务师|QA|专业人士|保荐人).{0,8}(?:复核|确认|判断|审核)|不构成(?:法律|审计|税务|医学|投资)意见|仅供参考|待专业确认)/

function safeJson(raw, fallback = null) {
  if (!raw) return fallback
  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

/**
 * 纠错反向传播：检查交付物引用的主张是否已在最新库中被修订、驳回或绑定了已废止规则。
 */
export function inspectDeliverableStaleRefs({ db, workspaceId, refs = [] }) {
  if (!Array.isArray(refs) || refs.length === 0) {
    return { staleRefs: [], needsUpdate: false }
  }
  const selectClaim = db.prepare(
    'SELECT claim_id, revision, lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?',
  )
  const selectSupersededRules = db.prepare(`
    SELECT DISTINCT s.source_id, s.superseded_by_source_id
      FROM evidence_bindings eb
      JOIN evidence e ON e.evidence_id=eb.evidence_id AND e.workspace_id=eb.workspace_id
      JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
      JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
     WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
       AND s.evidence_tier='official_rule' AND s.effective_status='superseded'
  `)

  const staleRefs = []
  for (const ref of refs) {
    const claimId = ref.claim_id ?? ref.claimId
    const citedRevision = Number(ref.claim_revision ?? ref.claimRevision ?? 0)
    const citedStatus = ref.verification_status ?? ref.verificationStatus ?? null
    const claim = selectClaim.get(workspaceId, claimId)

    if (!claim || claim.lifecycle_status === 'rejected' || claim.lifecycle_status === 'deprecated') {
      staleRefs.push({
        claimId,
        reason: 'claim_revoked',
        citedRevision,
        currentRevision: claim?.revision ?? null,
        currentStatus: claim?.lifecycle_status ?? 'missing',
      })
      continue
    }
    if (Number(claim.revision) > citedRevision) {
      staleRefs.push({
        claimId,
        reason: 'claim_revised',
        citedRevision,
        currentRevision: claim.revision,
        currentStatus: claim.lifecycle_status,
      })
      continue
    }
    if (citedStatus === 'published' && claim.lifecycle_status !== 'published') {
      staleRefs.push({
        claimId,
        reason: 'status_changed',
        citedRevision,
        currentRevision: claim.revision,
        currentStatus: claim.lifecycle_status,
      })
      continue
    }

    const superseded = selectSupersededRules.all(workspaceId, claimId, claim.revision)
    if (superseded.length > 0) {
      staleRefs.push({
        claimId,
        reason: 'rule_superseded',
        citedRevision,
        currentRevision: claim.revision,
        currentStatus: claim.lifecycle_status,
        supersededSources: superseded.map(r => r.source_id),
      })
    }
  }

  return { staleRefs, needsUpdate: staleRefs.length > 0 }
}

/**
 * 对外转化禁区预检：检查未审核主张、已废止规则、内部字段泄漏与无专业边界的高风险承诺。
 */
export function runDeliverablePreflight({
  db,
  workspaceId,
  markdown = '',
  claimIds = [],
  audience = 'internal_draft',
  now = new Date().toISOString(),
}) {
  if (!DELIVERABLE_AUDIENCES.includes(audience)) {
    throw err('INVALID_ARGUMENT', `未知 audience: ${audience}`)
  }
  const body = String(markdown ?? '')
  const uniqueClaims = [...new Set((claimIds ?? []).filter(Boolean))]
  const selectClaim = db.prepare(
    'SELECT claim_id, revision, lifecycle_status FROM claims WHERE workspace_id=? AND claim_id=?',
  )
  const selectClaimEvidence = db.prepare(`
    SELECT e.evidence_id, e.reading_depth,
           s.source_id, s.source_family_id, s.evidence_tier, s.effective_status,
           s.superseded_by_source_id, s.source_lineage_id
      FROM evidence_bindings eb
      JOIN evidence e ON e.evidence_id=eb.evidence_id AND e.workspace_id=eb.workspace_id
      JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
      JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
     WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
  `)

  const issues = []
  for (const claimId of uniqueClaims) {
    const claim = selectClaim.get(workspaceId, claimId)
    if (!claim || claim.lifecycle_status !== 'published') {
      issues.push({
        code: 'unverified_claims',
        claimId,
        lifecycleStatus: claim?.lifecycle_status ?? 'missing',
        message: `引用主张 ${claimId} 状态为 ${claim?.lifecycle_status ?? 'missing'}，未完成发布审核`,
      })
      continue
    }
    const evRows = selectClaimEvidence.all(workspaceId, claimId, claim.revision)
    if (evRows.length > 0) {
      const disc = evaluateEvidenceDiscipline(evRows)
      if (!disc.ok) {
        issues.push({
          code: 'stale_or_superseded_rules',
          claimId,
          reasonCodes: disc.reasonCodes,
          message: `引用主张 ${claimId} 绑定的证据未通过纪律检查（${disc.reasonCodes.join(', ')}）`,
        })
      }
    }
  }

  const leakMatch = body.match(INTERNAL_LEAK_RE)
  if (leakMatch) {
    issues.push({
      code: 'internal_leak',
      match: leakMatch[0],
      message: `正文包含内部系统标识「${leakMatch[0]}」，禁止直接对外发送`,
    })
  }

  const promiseMatch = body.match(ABSOLUTE_PROMISE_RE)
  if (promiseMatch && !PROFESSIONAL_BOUNDARY_RE.test(body)) {
    issues.push({
      code: 'unqualified_external_promise',
      match: promiseMatch[0],
      message: `正文包含高风险绝对表述「${promiseMatch[0]}」且缺少专业复核/适用边界声明`,
    })
  }

  if (audience === 'client_ready') {
    return {
      ok: issues.length === 0,
      audience,
      blockingIssues: issues,
      warnings: [],
      checkedAt: now,
    }
  }
  return {
    ok: true,
    audience,
    blockingIssues: [],
    warnings: issues,
    checkedAt: now,
  }
}

export function saveDeliverable({
  db, workspaceId, deliverableId = null, title, markdown, status = 'final',
  audience = 'internal_draft',
  claimIds = [], releaseId = null, sourcePath = null, createdBy = 'owner',
  now = new Date().toISOString(),
}) {
  if (!title || !String(title).trim()) throw err('INVALID_ARGUMENT', 'title 必填')
  if (!markdown || !String(markdown).trim()) throw err('INVALID_ARGUMENT', 'markdown 正文必填')
  if (!['draft', 'final', 'superseded'].includes(status)) throw err('INVALID_ARGUMENT', `未知 status: ${status}`)
  if (!DELIVERABLE_AUDIENCES.includes(audience)) throw err('INVALID_ARGUMENT', `未知 audience: ${audience}`)

  const body = String(markdown)
  const contentHash = sha256(body)
  const refs = [...new Set(claimIds.filter(Boolean))].map(claimId => {
    const claim = db.prepare('SELECT claim_id, revision, lifecycle_status, published_in_release_id FROM claims WHERE workspace_id=? AND claim_id=?')
      .get(workspaceId, claimId)
    if (!claim) throw err('INVALID_ARGUMENT', `引用的主张不存在: ${claimId}`)
    return { ...claim, releaseId: releaseId ?? claim.published_in_release_id ?? null }
  })

  const preflight = runDeliverablePreflight({
    db,
    workspaceId,
    markdown: body,
    claimIds: refs.map(r => r.claim_id),
    audience,
    now,
  })
  if (audience === 'client_ready' && !preflight.ok) {
    throw err(
      'DELIVERABLE_PREFLIGHT_BLOCKED',
      `对外版放行预检未通过（${preflight.blockingIssues.map(i => i.code).join(', ')}）`,
      { preflight },
    )
  }

  db.exec('BEGIN IMMEDIATE')
  try {
    let id = deliverableId
    let version = 1
    if (id) {
      const existing = db.prepare('SELECT current_version FROM deliverables WHERE workspace_id=? AND deliverable_id=?').get(workspaceId, id)
      if (!existing) throw err('NOT_FOUND', `交付物不存在: ${id}`)
      const latest = db.prepare('SELECT version, content_hash, audience FROM deliverable_versions WHERE workspace_id=? AND deliverable_id=? ORDER BY version DESC LIMIT 1')
        .get(workspaceId, id)
      if (latest?.content_hash === contentHash && (latest?.audience ?? 'internal_draft') === audience) {
        db.exec('COMMIT')
        return {
          deliverableId: id,
          version: latest.version,
          contentHash,
          audience,
          preflight,
          replayed: true,
          claimCount: refs.length,
        }
      }
      version = Number(existing.current_version) + 1
      db.prepare('UPDATE deliverables SET title=?, current_version=?, updated_at=? WHERE workspace_id=? AND deliverable_id=?')
        .run(String(title).trim(), version, now, workspaceId, id)
    } else {
      id = `deliv:${randomUUID().replace(/-/g, '').slice(0, 12)}`
      db.prepare('INSERT INTO deliverables(deliverable_id, workspace_id, title, current_version, created_at, updated_at) VALUES(?,?,?,?,?,?)')
        .run(id, workspaceId, String(title).trim(), version, now, now)
    }
    db.prepare(`INSERT INTO deliverable_versions(workspace_id, deliverable_id, version, body_markdown, content_hash, status, audience, preflight_report_json, release_id, source_path, created_by, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(workspaceId, id, version, body, contentHash, status, audience, JSON.stringify(preflight), releaseId, sourcePath, createdBy, now)
    const insertRef = db.prepare(`INSERT INTO deliverable_claim_refs(workspace_id, deliverable_id, version, claim_id, claim_revision, release_id, verification_status)
      VALUES(?,?,?,?,?,?,?)`)
    for (const ref of refs) insertRef.run(workspaceId, id, version, ref.claim_id, ref.revision, ref.releaseId, ref.lifecycle_status)
    db.exec('COMMIT')
    return {
      deliverableId: id,
      version,
      contentHash,
      audience,
      preflight,
      replayed: false,
      claimCount: refs.length,
    }
  } catch (cause) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    throw cause
  }
}

export function listDeliverables({ db, workspaceId }) {
  const rows = db.prepare(`SELECT d.deliverable_id, d.title, d.current_version, d.updated_at,
      v.content_hash, v.status, v.audience, v.preflight_report_json, v.release_id, v.source_path,
      (SELECT count(*) FROM deliverable_claim_refs r WHERE r.workspace_id=d.workspace_id AND r.deliverable_id=d.deliverable_id AND r.version=d.current_version) AS claim_count
    FROM deliverables d JOIN deliverable_versions v
      ON v.workspace_id=d.workspace_id AND v.deliverable_id=d.deliverable_id AND v.version=d.current_version
    WHERE d.workspace_id=? ORDER BY d.updated_at DESC`).all(workspaceId)

  const selectRefs = db.prepare(
    'SELECT claim_id, claim_revision, release_id, verification_status FROM deliverable_claim_refs WHERE workspace_id=? AND deliverable_id=? AND version=?',
  )

  return rows.map(row => {
    const refs = selectRefs.all(workspaceId, row.deliverable_id, row.current_version)
    const { staleRefs, needsUpdate } = inspectDeliverableStaleRefs({ db, workspaceId, refs })
    return {
      deliverableId: row.deliverable_id,
      title: row.title,
      version: row.current_version,
      contentHash: row.content_hash,
      status: row.status,
      audience: row.audience ?? 'internal_draft',
      preflight: safeJson(row.preflight_report_json, null),
      releaseId: row.release_id,
      sourcePath: row.source_path,
      claimCount: row.claim_count,
      staleRefCount: staleRefs.length,
      needsUpdate,
      updatedAt: row.updated_at,
    }
  })
}

export function getDeliverable({ db, workspaceId, deliverableId, version = null }) {
  const head = db.prepare('SELECT * FROM deliverables WHERE workspace_id=? AND deliverable_id=?').get(workspaceId, deliverableId)
  if (!head) throw err('NOT_FOUND', `交付物不存在: ${deliverableId}`)
  const v = version ?? head.current_version
  const body = db.prepare('SELECT * FROM deliverable_versions WHERE workspace_id=? AND deliverable_id=? AND version=?').get(workspaceId, deliverableId, v)
  if (!body) throw err('NOT_FOUND', `交付物版本不存在: ${deliverableId}@${v}`)
  const refs = db.prepare('SELECT claim_id, claim_revision, release_id, verification_status FROM deliverable_claim_refs WHERE workspace_id=? AND deliverable_id=? AND version=?')
    .all(workspaceId, deliverableId, v)
  const { staleRefs, needsUpdate } = inspectDeliverableStaleRefs({ db, workspaceId, refs })
  return {
    deliverableId,
    title: head.title,
    version: v,
    markdown: body.body_markdown,
    contentHash: body.content_hash,
    status: body.status,
    audience: body.audience ?? 'internal_draft',
    preflight: safeJson(body.preflight_report_json, null),
    releaseId: body.release_id,
    sourcePath: body.source_path,
    createdAt: body.created_at,
    refs,
    staleRefs,
    needsUpdate,
  }
}
