// 研究沉淀的去重与冲突判定。
// 只对具备 subject/predicate/value/period 的结构化条目做值比较；
// 旧自由文本主张按「无法判定」处理，避免把口径差异误报为矛盾。

const norm = value => String(value ?? '').trim().toLowerCase().replace(/[\s\u3000]+/g, '')
const normText = value => String(value ?? '').trim().toLowerCase().replace(/[\s\u3000]+/g, '').replace(/[，。；：、,.;:]/g, '')

function parseExpression(raw) {
  if (raw && typeof raw === 'object') return raw
  try { return JSON.parse(raw || '{}') } catch { return {} }
}

export function extractStructure(expression, { entityNames = new Map() } = {}) {
  const slots = parseExpression(expression)?.slots ?? {}
  const rawSubject = slots.subject ?? slots.issuer ?? null
  const subject = rawSubject == null ? null : (entityNames.get(rawSubject) ?? rawSubject)
  return {
    subject: subject == null || subject === '' ? null : norm(subject),
    predicate: slots.predicate ? norm(slots.predicate) : null,
    value: slots.value === undefined || slots.value === null || slots.value === '' ? null : norm(slots.value),
    unit: slots.unit ? norm(slots.unit) : '',
    period: slots.period ? norm(slots.period) : null,
    statement: normText(parseExpression(expression)?.text),
  }
}

function findingStructure(finding, entityNames) {
  const subject = finding.subject ?? finding.entityName ?? null
  return {
    subject: subject == null ? null : norm(entityNames.get(subject) ?? subject),
    predicate: finding.predicate ? norm(finding.predicate) : null,
    value: finding.value === undefined || finding.value === null || finding.value === '' ? null : norm(finding.value),
    unit: finding.unit ? norm(finding.unit) : '',
    period: finding.period ? norm(finding.period) : (finding.reportedTime ? norm(finding.reportedTime) : null),
    statement: normText(finding.statement),
  }
}

function sameKey(a, b) {
  return a.subject === b.subject && a.predicate === b.predicate
}

function judge(item, candidates) {
  if (!item.subject || !item.predicate || item.value === null || !item.period) {
    return { kind: 'unstructured', matches: [] }
  }
  const same = candidates.filter(candidate => sameKey(item, candidate))
  if (same.length === 0) return { kind: 'new', matches: [] }
  const exactStatement = same.find(candidate => candidate.statement && candidate.statement === item.statement)
  if (exactStatement) return { kind: 'duplicate', matches: [exactStatement] }
  const samePeriodUnit = same.filter(candidate => candidate.period === item.period && candidate.unit === item.unit)
  if (samePeriodUnit.length > 0) {
    const sameValue = samePeriodUnit.filter(candidate => candidate.value === item.value)
    if (sameValue.length > 0) return { kind: 'duplicate', matches: sameValue }
    return { kind: 'contradiction', matches: samePeriodUnit }
  }
  return { kind: 'different_scope', matches: same }
}

export function classifyFindings({ db, workspaceId, findings }) {
  const entityNames = new Map()
  for (const row of db.prepare('SELECT entity_id, canonical_name FROM entities WHERE workspace_id=?').all(workspaceId)) {
    entityNames.set(row.entity_id, row.canonical_name)
  }
  const existing = db.prepare(`SELECT c.claim_id, c.lifecycle_status, cr.expression_json
    FROM claims c JOIN claim_revisions cr ON cr.claim_id=c.claim_id AND cr.revision=c.revision
    WHERE c.workspace_id=? AND c.lifecycle_status IN ('published','pending_review')`).all(workspaceId)
    .map(row => ({ claimId: row.claim_id, lifecycleStatus: row.lifecycle_status, ...extractStructure(row.expression_json, { entityNames }) }))

  const known = [...existing]
  const items = []
  for (const finding of findings) {
    const structure = findingStructure(finding, entityNames)
    const verdict = judge(structure, known)
    items.push({ finding, structure, ...verdict })
    known.push(structure)
  }
  const count = kind => items.filter(item => item.kind === kind).length
  return {
    items,
    summary: {
      total: items.length,
      new: count('new'),
      duplicate: count('duplicate'),
      contradiction: count('contradiction'),
      differentScope: count('different_scope'),
      unstructured: count('unstructured'),
    },
  }
}

export function describeDecision(item) {
  if (item.kind === 'contradiction') {
    return {
      kind: 'contradiction',
      statement: item.finding.statement,
      matches: item.matches.map(match => ({ claimId: match.claimId ?? null, value: match.value, unit: match.unit, period: match.period })),
    }
  }
  if (item.kind === 'duplicate') {
    return {
      kind: 'duplicate',
      statement: item.finding.statement,
      matches: item.matches.map(match => ({ claimId: match.claimId ?? null, lifecycleStatus: match.lifecycleStatus ?? null })),
    }
  }
  if (item.kind === 'different_scope') {
    return { kind: 'different_scope', statement: item.finding.statement, periods: item.matches.map(match => match.period) }
  }
  return { kind: item.kind, statement: item.finding.statement }
}
