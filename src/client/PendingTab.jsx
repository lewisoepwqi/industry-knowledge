import { useEffect, useMemo, useRef, useState } from 'react'
import { buildClaimsPath, useJson } from './data.js'
import { groupPending } from './panelModel.js'
import { Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

const GROUP_LABEL = {
  open: 'pending.group.open',
  parse: 'pending.group.parse',
  quote: 'pending.group.quote',
  supported: 'pending.group.supported',
  other: 'pending.group.other',
}
const GROUP_NEXT = {
  open: 'pending.next.open',
  parse: 'pending.next.parse',
  quote: 'pending.next.quote',
  supported: 'pending.next.supported',
  other: 'pending.next.other',
}

function PendingRow({ claim, open, onToggle, onDecide, busy, t }) {
  const evidence = claim.evidences?.[0] ?? {}
  return (
    <div className="ik-pending-row" data-claim-id={claim.claimId}>
      <button type="button" className="ik-pending-main" aria-expanded={open} onClick={onToggle}>
        <span className="ik-pending-meta">
          <Chip tone="brand">{claim.enterpriseName || t('claim.noEntity')}</Chip>
          {claim.claimType === 'prescriptive' ? <Chip tone="warn">{t('pending.needsJudgment')}</Chip> : null}
          <Chip>{evidence.locator?.title || evidence.title || t('pending.sourceUnknown')}</Chip>
          <span className="ik-spacer" />
          <span className="ik-pending-toggle">{open ? t('common.collapse') : t('common.expand')}</span>
        </span>
        <span className="ik-pending-text">{claim.statement}</span>
      </button>
      <div className="ik-pending-actions">
        <button type="button" className="ik-btn ik-btn-brand" disabled={Boolean(busy)} onClick={() => onDecide(claim, 'approve')}>
          {busy === 'approve' ? t('review.submitting') : t('review.approve')}
        </button>
        <button type="button" className="ik-btn" disabled={Boolean(busy)} onClick={() => onDecide(claim, 'reject')}>
          {busy === 'reject' ? t('review.submitting') : t('review.reject')}
        </button>
      </div>
      {open ? (
        <div className="ik-pending-detail">
          <section className="ik-section">
            <h3 className="ik-section-title">{t('pending.source')}</h3>
            <div className="ik-detail-meta">
              <Chip>{evidence.locator?.title || evidence.title || t('pending.sourceUnknown')}</Chip>
              {evidence.uri ? <a className="ik-link" href={evidence.uri} target="_blank" rel="noopener noreferrer">{t('evidence.openSource')}</a> : null}
            </div>
          </section>
          <section className="ik-section">
            <h3 className="ik-section-title">{t('pending.quote')}</h3>
            {evidence.quote ? <blockquote className="ik-quote">{evidence.quote}</blockquote> : <span className="ik-sub">{t('pending.quoteEmpty')}</span>}
          </section>
          <section className="ik-section">
            <h3 className="ik-section-title">{t('pending.reason')}</h3>
            <p className="ik-sub">{claim.decision?.reason || t('pending.reasonUnknown')}</p>
          </section>
          <details className="ik-config-disclosure">
            <summary>{t('detail.provenance')}</summary>
            <div className="ik-config-disclosure-body">
              <dl className="ik-kv">
                <dt>{t('detail.claimId')}</dt><dd><span className="ik-mono">{claim.claimId}</span></dd>
                <dt>{t('detail.release')}</dt><dd><span className="ik-mono">{claim.sinceRelease || '—'}</span></dd>
                <dt>{t('pending.run')}</dt><dd><span className="ik-mono">{claim.decision?.runId || '—'}</span></dd>
              </dl>
            </div>
          </details>
        </div>
      ) : null}
    </div>
  )
}

export function PendingTab({ t, reloadToken, focusClaimId, onReview, onReviewed }) {
  const [claimsState, reloadClaims] = useJson(buildClaimsPath({ includePending: true }), { token: reloadToken })
  const [runsState] = useJson('/api/ik/runs', { token: reloadToken })
  const [runId, setRunId] = useState('')
  const [entity, setEntity] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(new Set())
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState('')
  const requestKeys = useRef(new Map())

  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(''), 2500)
    return () => clearTimeout(timer)
  }, [feedback])

  const decide = async (claim, decision) => {
    if (busy || typeof onReview !== 'function') return
    const key = `${claim.claimId}:${decision}`
    if (!requestKeys.current.has(key)) requestKeys.current.set(key, `web-review:${crypto.randomUUID()}`)
    setBusy(decision)
    setFeedback('')
    try {
      await onReview({ claimIds: [claim.claimId], decision, note: '', requestKey: requestKeys.current.get(key) })
      requestKeys.current.delete(key)
      setFeedback(t(decision === 'reject' ? 'review.rejected' : 'review.approved'))
      onReviewed?.()
    } catch (error) {
      setFeedback(String(error?.message ?? error))
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    if (!focusClaimId) return
    setOpen(current => new Set(current).add(focusClaimId))
  }, [focusClaimId])

  const decisions = useMemo(() => {
    const map = new Map()
    for (const run of runsState.data?.runs ?? []) {
      for (const decision of run.decisions ?? []) map.set(decision.id, { ...decision, runId: run.runId, request: run.request })
    }
    return map
  }, [runsState.data])

  const pending = useMemo(() => (claimsState.data?.claims ?? [])
    .filter(claim => claim.lifecycleStatus === 'pending_review')
    .map(claim => ({ ...claim, decision: decisions.get(claim.claimId) ?? null })), [claimsState.data, decisions])
  const runs = useMemo(() => {
    const byId = new Map()
    for (const run of runsState.data?.runs ?? []) byId.set(run.runId, run.request)
    const ids = [...new Set(pending.map(claim => claim.decision?.runId).filter(Boolean))]
    return ids.map(id => ({ runId: id, request: byId.get(id) || id }))
  }, [pending, runsState.data])
  const entities = useMemo(() => [...new Set(pending.map(claim => claim.enterpriseName).filter(Boolean))], [pending])
  const filtered = useMemo(() => pending.filter(claim => {
    if (runId && claim.decision?.runId !== runId) return false
    if (entity && claim.enterpriseName !== entity) return false
    if (query && !`${claim.statement} ${claim.enterpriseName} ${claim.evidences?.[0]?.quote ?? ''}`.includes(query)) return false
    return true
  }), [pending, runId, entity, query])
  const groups = groupPending(filtered)

  if (claimsState.loading) return <div className="ik-scroll"><Skeleton rows={5} /></div>
  if (claimsState.error) return <div className="ik-scroll"><ErrorBox error={claimsState.error} onRetry={reloadClaims} t={t} /></div>

  return (
    <div className="ik-body">
      <div className="ik-scroll">
        <div className="ik-card">
          <p className="ik-sub">{t('pending.intro')}</p>
          {feedback ? <span className="ik-review-feedback" role="status">{feedback}</span> : null}
        </div>
        <div className="ik-toolbar ik-toolbar-inset">
          <label className="ik-field">
            {t('pending.run')}
            <select className="ik-select" value={runId} onChange={event => setRunId(event.target.value)}>
              <option value="">{t('pending.allRuns')}</option>
              {runs.map(run => <option key={run.runId} value={run.runId}>{run.request}</option>)}
            </select>
          </label>
          <label className="ik-field">
            {t('filter.entity')}
            <select className="ik-select" value={entity} onChange={event => setEntity(event.target.value)}>
              <option value="">{t('filter.allEntities')}</option>
              {entities.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="ik-field ik-search-field">
            <input className="ik-input" type="search" value={query} placeholder={t('filter.searchPlaceholder')} onChange={event => setQuery(event.target.value)} />
          </label>
          <span className="ik-spacer" />
          <span className="ik-sub">{t('filter.count', { count: filtered.length })}</span>
        </div>
        {groups.length === 0 ? <Empty title={t('pending.empty')} detail={t('pending.emptyHint')} /> : groups.map(group => (
          <section className="ik-pending-group" key={group.key}>
            <div className="ik-pending-group-head">
              <h3 className="ik-section-title">{t(GROUP_LABEL[group.key])}</h3>
              <span className="ik-tab-count">{group.claims.length}</span>
              <span className="ik-spacer" />
              <span className="ik-sub">{t(GROUP_NEXT[group.key])}</span>
            </div>
            {group.claims.map(claim => (
              <PendingRow key={claim.claimId} claim={claim} t={t} open={open.has(claim.claimId)} busy={busy}
                onDecide={decide}
                onToggle={() => setOpen(current => {
                  const next = new Set(current)
                  if (next.has(claim.claimId)) next.delete(claim.claimId); else next.add(claim.claimId)
                  return next
                })} />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
