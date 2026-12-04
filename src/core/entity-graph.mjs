// src/core/entity-graph.mjs — W10 轻量实体关系图谱（基于 SQLite 递归 CTE，无需外部图库）
import { randomUUID } from 'node:crypto'

const err = (code, message) => Object.assign(new Error(message), { code })

const VALID_STATUSES = Object.freeze(['pending_review', 'published', 'rejected', 'deprecated'])

export function addEntityRelation({
  db,
  workspaceId,
  relationId = null,
  subjectEntityId,
  predicate,
  objectEntityId,
  scopeId = null,
  evidenceId = null,
  claimId = null,
  lifecycleStatus = 'pending_review',
  releaseId = null,
  notes = null,
  now = new Date().toISOString(),
}) {
  if (!subjectEntityId || !objectEntityId || !String(predicate ?? '').trim()) {
    throw err('INVALID_ARGUMENT', 'subjectEntityId、predicate、objectEntityId 必填')
  }
  if (subjectEntityId === objectEntityId) {
    throw err('INVALID_ARGUMENT', 'subjectEntityId 与 objectEntityId 不能相同')
  }
  if (!VALID_STATUSES.includes(lifecycleStatus)) {
    throw err('INVALID_ARGUMENT', `未知 lifecycleStatus: ${lifecycleStatus}`)
  }
  const id = relationId ?? `rel:${randomUUID().replace(/-/g, '').slice(0, 12)}`
  db.prepare(`
    INSERT INTO entity_relations(
      relation_id, workspace_id, subject_entity_id, predicate, object_entity_id,
      scope_id, evidence_id, claim_id, lifecycle_status, release_id, notes, created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    id, workspaceId, subjectEntityId, String(predicate).trim(), objectEntityId,
    scopeId, evidenceId, claimId, lifecycleStatus, releaseId, notes, now, now,
  )
  return { relationId: id, subjectEntityId, predicate: String(predicate).trim(), objectEntityId, lifecycleStatus }
}

function safeMermaidId(id) {
  return 'n_' + String(id).replace(/[^a-zA-Z0-9_]/g, '_')
}

function safeMermaidLabel(text) {
  return String(text ?? '').replace(/"/g, "'").replace(/\r?\n/g, ' ')
}

function renderGraphMermaid({ nodes = [], edges = [] }) {
  const lines = ['flowchart LR']
  for (const n of nodes) {
    const label = n.entityType ? `${n.canonicalName} (${n.entityType})` : n.canonicalName
    lines.push(`  ${safeMermaidId(n.entityId)}["${safeMermaidLabel(label)}"]`)
  }
  for (const e of edges) {
    lines.push(`  ${safeMermaidId(e.subjectEntityId)} -->|"${safeMermaidLabel(e.predicate)}"| ${safeMermaidId(e.objectEntityId)}`)
  }
  return lines.join('\n')
}

export function queryEntityGraph({
  db,
  workspaceId,
  startEntityId = null,
  maxHops = 2,
  predicates = null,
  includePending = true,
} = {}) {
  const hops = Math.max(1, Math.min(3, Number(maxHops) || 2))
  const statuses = includePending ? ['published', 'pending_review'] : ['published']
  const statusPlaceholders = statuses.map(() => '?').join(',')
  const predFilter = Array.isArray(predicates) && predicates.length > 0 ? new Set(predicates) : null

  let edgeRows
  if (startEntityId) {
    edgeRows = db.prepare(`
      WITH RECURSIVE walk(relation_id, subject_entity_id, predicate, object_entity_id, evidence_id, claim_id, lifecycle_status, notes, hop, path) AS (
        SELECT r.relation_id, r.subject_entity_id, r.predicate, r.object_entity_id,
               r.evidence_id, r.claim_id, r.lifecycle_status, r.notes,
               1 AS hop,
               ',' || r.subject_entity_id || ',' || r.object_entity_id || ',' AS path
          FROM entity_relations r
         WHERE r.workspace_id = ?
           AND r.lifecycle_status IN (${statusPlaceholders})
           AND (r.subject_entity_id = ? OR r.object_entity_id = ?)
        UNION ALL
        SELECT r.relation_id, r.subject_entity_id, r.predicate, r.object_entity_id,
               r.evidence_id, r.claim_id, r.lifecycle_status, r.notes,
               w.hop + 1 AS hop,
               w.path || r.object_entity_id || ','
          FROM entity_relations r
          JOIN walk w ON (r.subject_entity_id = w.object_entity_id OR r.subject_entity_id = w.subject_entity_id)
         WHERE r.workspace_id = ?
           AND r.lifecycle_status IN (${statusPlaceholders})
           AND w.hop < ?
           AND instr(w.path, ',' || r.object_entity_id || ',') = 0
      )
      SELECT DISTINCT relation_id, subject_entity_id, predicate, object_entity_id, evidence_id, claim_id, lifecycle_status, notes
        FROM walk
    `).all(workspaceId, ...statuses, startEntityId, startEntityId, workspaceId, ...statuses, hops)
  } else {
    edgeRows = db.prepare(`
      SELECT relation_id, subject_entity_id, predicate, object_entity_id, evidence_id, claim_id, lifecycle_status, notes
        FROM entity_relations
       WHERE workspace_id = ? AND lifecycle_status IN (${statusPlaceholders})
       ORDER BY created_at DESC
    `).all(workspaceId, ...statuses)
  }

  const edges = edgeRows
    .filter(r => !predFilter || predFilter.has(r.predicate))
    .map(r => ({
      relationId: r.relation_id,
      subjectEntityId: r.subject_entity_id,
      predicate: r.predicate,
      objectEntityId: r.object_entity_id,
      evidenceId: r.evidence_id,
      claimId: r.claim_id,
      lifecycleStatus: r.lifecycle_status,
      notes: r.notes,
    }))

  const entityIds = new Set()
  if (startEntityId) entityIds.add(startEntityId)
  for (const e of edges) {
    entityIds.add(e.subjectEntityId)
    entityIds.add(e.objectEntityId)
  }

  const nodes = []
  if (entityIds.size > 0) {
    const idList = [...entityIds]
    const ph = idList.map(() => '?').join(',')
    const rows = db.prepare(`
      SELECT entity_id, entity_type, canonical_name, status
        FROM entities
       WHERE workspace_id = ? AND entity_id IN (${ph})
    `).all(workspaceId, ...idList)
    for (const r of rows) {
      nodes.push({
        entityId: r.entity_id,
        entityType: r.entity_type,
        canonicalName: r.canonical_name,
        status: r.status,
      })
    }
  }

  return {
    workspaceId,
    startEntityId,
    maxHops: hops,
    nodes,
    edges,
    mermaid: renderGraphMermaid({ nodes, edges }),
  }
}
