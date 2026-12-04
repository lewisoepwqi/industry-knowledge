// 主面板的纯数据推导。文案由调用方通过 t() 注入，模块本身不依赖 React 或宿主。

const OPEN_FAILED = new Set(['unreachable', 'forbidden'])
const PARSE_FAILED = new Set(['parse_failed', 'pdf_parser_unavailable'])

export function claimTypeLabelKey(type) {
  if (type === 'descriptive') return 'claimType.descriptive'
  if (type === 'prescriptive') return 'claimType.prescriptive'
  if (type === 'definition') return 'claimType.definition'
  return 'claim.type'
}

export function entityTypeLabelKey(type) {
  const map = {
    Enterprise: 'entityType.Enterprise',
    OrganizationUnit: 'entityType.OrganizationUnit',
    Position: 'entityType.Position',
    Metric: 'entityType.Metric',
    Control: 'entityType.Control',
    ManagementPattern: 'entityType.ManagementPattern',
    PracticeCase: 'entityType.PracticeCase',
  }
  return map[type] ?? 'entityType.other'
}

export function dispositionLabelKey(value) {
  if (value === 'admitted') return 'disposition.admitted'
  if (value === 'unverified_quote') return 'disposition.unverified_quote'
  if (value === 'rejected') return 'disposition.rejected'
  return 'disposition.other'
}

export function outcomeLabelKey(value) {
  if (value === 'supported') return 'outcome.supported'
  if (value === 'contradicted') return 'outcome.contradicted'
  if (value === 'insufficient') return 'outcome.insufficient'
  return 'outcome.other'
}

export function runStateLabelKey(state) {
  if (state === 'awaiting_review') return 'runState.awaiting_review'
  if (state === 'completed') return 'runState.completed'
  if (state === 'failed') return 'runState.failed'
  if (state === 'created') return 'runState.created'
  return 'runState.other'
}

export function pendingBlocker(claim) {
  const evidence = claim.evidences?.[0] ?? {}
  const fetchStatus = evidence.fetchStatus ?? evidence.locator?.fetchStatus
  const quoteVerified = evidence.quoteVerified ?? evidence.locator?.quoteVerified
  if (claim.decision?.outcome === 'supported') return 'supported'
  if (OPEN_FAILED.has(fetchStatus)) return 'open'
  if (PARSE_FAILED.has(fetchStatus)) return 'parse'
  if (quoteVerified === false) return 'quote'
  return 'other'
}

export const PENDING_GROUP_ORDER = ['open', 'parse', 'quote', 'supported', 'other']

export function groupPending(claims) {
  const groups = new Map(PENDING_GROUP_ORDER.map(key => [key, []]))
  for (const claim of claims) groups.get(pendingBlocker(claim)).push(claim)
  return PENDING_GROUP_ORDER.map(key => ({ key, claims: groups.get(key) })).filter(group => group.claims.length > 0)
}

export function questionKind(question, request) {
  const text = String(question ?? '').trim()
  if (text.startsWith('需人工核对原文')) return 'verify'
  if (text && text === String(request ?? '').trim()) return 'research'
  return 'gap'
}

function normalizeQuestion(text) {
  return String(text ?? '').replace(/^需人工核对原文[:：]\s*/, '').replace(/\s+/g, ' ').trim()
}

export function aggregateQuestions(runs) {
  const byQuestion = new Map()
  for (const run of runs) {
    for (const slot of run.slots ?? []) {
      const key = normalizeQuestion(slot.question)
      if (!key) continue
      let item = byQuestion.get(key)
      if (!item) {
        item = {
          key,
          question: slot.question,
          domain: slot.domain ?? '',
          kinds: new Set(),
          runIds: new Set(),
          latest: false,
        }
        byQuestion.set(key, item)
      }
      item.kinds.add(questionKind(slot.question, run.request))
      item.runIds.add(run.runId)
    }
  }
  const latestRun = runs.find(run => (run.slots ?? []).length > 0)
  for (const item of byQuestion.values()) {
    item.kind = item.kinds.has('verify') ? 'verify' : item.kinds.has('research') ? 'research' : 'gap'
    item.latest = latestRun ? item.runIds.has(latestRun.runId) : false
    item.runCount = item.runIds.size
  }
  return [...byQuestion.values()]
}

export function releaseVersion(release) {
  return release?.seq == null ? '—' : `v${release.seq}`
}
