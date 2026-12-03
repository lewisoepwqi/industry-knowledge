import { useEffect, useMemo, useState } from 'react'
import { usePendingClaim } from './surface.js'
import { buildClaimsPath, useJson } from './data.js'
import { ReviewControls } from './claimTab.jsx'
import { diffLabel, modalityKey, reportedTimeOf, scopeEntries, truncate } from './format.js'
import { Btn, Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'
import { EvidenceCard } from './EvidenceCard.jsx'

function diffBadgeTone(status) {
  if (status === 'disputed' || status === 'retracted') return 'error'
  if (status === 'revised') return 'brand'
  return 'success'
}

function ClaimRow({ claim, active, onSelect, t }) {
  const time = reportedTimeOf(claim)
  return (
    <button type="button" className="ik-claim" aria-current={active} role="option"
      data-claim-id={claim.claimId} title={claim.claimId} onClick={() => onSelect(claim.claimId)}>
      <span className="ik-claim-meta">
        <Chip tone="brand">{claim.enterpriseName || t('claim.noEntity')}</Chip>
        {time ? <Chip>{time}</Chip> : <Chip tone="warn">{t('claim.noTime')}</Chip>}
        <Chip>{t(`modality.${modalityKey(claim.modality)}`)}</Chip>
        {claim.lifecycleStatus === 'pending_review'
          ? <Chip tone="warn">{t('status.pending_review')}</Chip>
          : <Chip tone="success">{t('status.verified')}</Chip>}
        {diffLabel(claim.diffStatus) ? <Chip tone={diffBadgeTone(claim.diffStatus)}>{diffLabel(claim.diffStatus)}</Chip> : null}
      </span>
      <span className="ik-claim-text">{truncate(claim.statement, 180)}</span>
    </button>
  )
}

function ClaimDetail({ claim, onBack, onReviewed, reviewFeedback, t }) {
  if (!claim) {
    return (
      <aside className="ik-detail">
        <Empty title={t('detail.empty')} detail={t('detail.emptyHint')} />
      </aside>
    )
  }
  const scope = scopeEntries(claim.scope)
  return (
    <aside className="ik-detail" data-claim-id={claim.claimId}>
      <div className="ik-detail-head">
        <div className="ik-detail-meta">
          <Btn ghost className="ik-detail-back" onClick={onBack}>{t('detail.back')}</Btn>
          <Chip tone="brand">{claim.enterpriseName || t('claim.noEntity')}</Chip>
          {reportedTimeOf(claim) ? <Chip>{reportedTimeOf(claim)}</Chip> : <Chip tone="warn">{t('claim.noTime')}</Chip>}
          <Chip>{t(`modality.${modalityKey(claim.modality)}`)}</Chip>
          {claim.lifecycleStatus === 'pending_review'
            ? <Chip tone="warn">{t('status.pending_review')}</Chip>
            : <Chip tone="success">{t('status.verified')}</Chip>}
          {diffLabel(claim.diffStatus) ? <Chip tone={diffBadgeTone(claim.diffStatus)}>{diffLabel(claim.diffStatus)}</Chip> : null}
        </div>
        <h2 className="ik-detail-title">{claim.claimType || t('claim.type')}</h2>
      </div>

      <section className="ik-section">
        <h3 className="ik-section-title">{t('detail.statement')}</h3>
        <p className="ik-statement">{claim.statement}</p>
        {claim.lifecycleStatus === 'pending_review' ? (
          <ReviewControls t={t} claim={claim} onDecided={result => onReviewed?.(result)} />
        ) : null}
        {reviewFeedback ? <span className="ik-review-feedback" role="status">{reviewFeedback}</span> : null}
      </section>

      <section className="ik-section">
        <h3 className="ik-section-title">{t('detail.scope')}</h3>
        {scope.length === 0 ? <span className="ik-sub">{t('detail.scopeEmpty')}</span> : (
          <dl className="ik-kv">
            {scope.map(entry => (
              <div key={entry.key} style={{ display: 'contents' }}>
                <dt>{t(entry.labelKey)}</dt>
                <dd>{entry.valueKey ? t(entry.valueKey) : entry.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="ik-section">
        <h3 className="ik-section-title">{t('detail.evidence', { count: claim.evidences?.length ?? 0 })}</h3>
        {claim.evidences?.length ? claim.evidences.map(evidence => (
          <EvidenceCard key={evidence.evidenceId} evidence={evidence} t={t} />
        )) : <span className="ik-sub">{t('detail.evidenceEmpty')}</span>}
      </section>

      <section className="ik-section">
        <h3 className="ik-section-title">{t('detail.provenance')}</h3>
        <dl className="ik-kv">
          <dt>{t('detail.claimId')}</dt><dd><span className="ik-mono">{claim.claimId}</span></dd>
          <dt>{t('detail.release')}</dt><dd><span className="ik-mono">{claim.sinceRelease || '—'}</span></dd>
          <dt>{t('detail.revision')}</dt><dd>{claim.revision ?? '—'}</dd>
          <dt>{t('detail.polarity')}</dt><dd>{claim.polarity || '—'}</dd>
        </dl>
      </section>
    </aside>
  )
}

export function KnowledgeTab({ t, status, releases, reloadToken, onRefreshAll }) {
  const [releaseId, setReleaseId] = useState(status?.activeReleaseId ?? '')
  const [compareId, setCompareId] = useState('')
  const [entityId, setEntityId] = useState('')
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [onlyAdded, setOnlyAdded] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedClaimId, setSelectedClaimId] = useState('')
  const [reviewFeedback, setReviewFeedback] = useState('')
  const [drill, setDrill] = useState('list')
  const [limit, setLimit] = useState(100)
  const pendingClaimId = usePendingClaim()

  useEffect(() => {
    setReviewFeedback('')
  }, [selectedClaimId])

  useEffect(() => {
    if (!reviewFeedback) return undefined
    const timer = setTimeout(() => setReviewFeedback(''), 2500)
    return () => clearTimeout(timer)
  }, [reviewFeedback])

  useEffect(() => {
    if (releaseId || !releases.length) return
    setReleaseId(status?.activeReleaseId || releases[0].releaseId)
  }, [releaseId, releases, status?.activeReleaseId])

  useEffect(() => {
    if (!releaseId || compareId || releases.length < 2) return
    const index = releases.findIndex(release => release.releaseId === releaseId)
    const parent = releases[index + 1]
    if (parent && parent.releaseId !== 'release:genesis') setCompareId(parent.releaseId)
  }, [releaseId, compareId, releases])

  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput.trim()), 250)
    return () => clearTimeout(timer)
  }, [queryInput])

  const claimsPath = buildClaimsPath({ releaseId, compareReleaseId: compareId, entityId, query, includePending: true })
  const [claimsState, reloadClaims] = useJson(claimsPath, { enabled: Boolean(releaseId), token: reloadToken })
  const claims = claimsState.data?.claims ?? []
  const entities = claimsState.data?.entities ?? []
  const visible = useMemo(
    () => claims.filter(claim => {
      if (onlyAdded && compareId && claim.diffStatus !== 'added') return false
      if (statusFilter === 'published' && claim.lifecycleStatus !== 'published') return false
      if (statusFilter === 'pending_review' && claim.lifecycleStatus !== 'pending_review') return false
      return true
    }),
    [claims, onlyAdded, compareId, statusFilter],
  )

  useEffect(() => {
    if (visible.length === 0) {
      if (selectedClaimId) setSelectedClaimId('')
      return
    }
    if (!visible.some(claim => claim.claimId === selectedClaimId)) {
      setSelectedClaimId(visible[0].claimId)
    }
  }, [visible, selectedClaimId])

  useEffect(() => {
    if (!pendingClaimId || claims.length === 0) return
    const target = claims.find(claim => claim.claimId === pendingClaimId)
    if (!target) return
    setSelectedClaimId(target.claimId)
    setDrill('detail')
  }, [pendingClaimId, claims])

  useEffect(() => {
    setLimit(100)
  }, [claimsPath])

  const onListKeyDown = event => {
    if (visible.length === 0) return
    const index = visible.findIndex(claim => claim.claimId === selectedClaimId)
    let next = index
    if (event.key === 'ArrowDown') next = Math.min(visible.length - 1, index + 1)
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = visible.length - 1
    else return
    event.preventDefault()
    setSelectedClaimId(visible[next].claimId)
    const rows = event.currentTarget.querySelectorAll('.ik-claim')
    rows[next]?.focus()
  }

  const shown = visible.slice(0, limit)
  const selected = visible.find(claim => claim.claimId === selectedClaimId) ?? null

  const releaseLabel = release => t('filter.releaseOption', {
    seq: release.seq,
    date: (release.publishedAt ?? '').slice(0, 10),
    claims: release.claimCount,
  })

  return (
    <div className="ik-body">
      <div className="ik-toolbar">
        <label className="ik-field">
          {t('filter.release')}
          <select className="ik-select" value={releaseId} onChange={event => {
            setReleaseId(event.target.value)
            if (event.target.value === compareId) setCompareId('')
            if (event.target.value === '') setCompareId('')
            setSelectedClaimId('')
          }}>
            {releases.map(release => (
              <option key={release.releaseId} value={release.releaseId}>
                {releaseLabel(release)}
              </option>
            ))}
          </select>
        </label>
        <label className="ik-field">
          {t('filter.compare')}
          <select className="ik-select" value={compareId} onChange={event => setCompareId(event.target.value)}>
            <option value="">{t('filter.compareNone')}</option>
            {releases.filter(release => release.releaseId !== releaseId).map(release => (
              <option key={release.releaseId} value={release.releaseId}>
                {releaseLabel(release)}
              </option>
            ))}
          </select>
        </label>
        <label className="ik-field">
          {t('filter.entity')}
          <select className="ik-select" value={entityId} onChange={event => setEntityId(event.target.value)}>
            <option value="">{t('filter.allEntities')}</option>
            {entities.map(entity => (
              <option key={entity.entityId} value={entity.entityId}>{entity.canonicalName}</option>
            ))}
          </select>
        </label>
        <label className="ik-field">
          {t('filter.status')}
          <select className="ik-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value="all">{t('filter.statusAll')}</option>
            <option value="published">{t('status.verified')}</option>
            <option value="pending_review">{t('status.pending_review')}</option>
          </select>
        </label>
        <label className="ik-field">
          <input className="ik-input" type="search" value={queryInput} placeholder={t('filter.searchPlaceholder')}
            aria-label={t('filter.search')} onChange={event => setQueryInput(event.target.value)} />
        </label>
        {compareId ? (
          <label className="ik-check">
            <input type="checkbox" checked={onlyAdded} onChange={event => setOnlyAdded(event.target.checked)} />
            {t('filter.onlyAdded')}
          </label>
        ) : null}
        <span className="ik-spacer" />
        <span className="ik-sub" role="status" aria-live="polite">
          {claimsState.loading ? t('common.loading') : t('filter.count', { count: visible.length })}
        </span>
        <Btn icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')}
          onClick={() => { reloadClaims() }} disabled={claimsState.loading} />
      </div>

      {claimsState.error ? (
        <div className="ik-scroll"><ErrorBox error={claimsState.error} onRetry={reloadClaims} t={t} /></div>
      ) : claimsState.loading ? (
        <div className="ik-knowledge">
          <div className="ik-list"><Skeleton rows={5} /></div>
          <div className="ik-detail">
            {reviewFeedback ? <span className="ik-review-feedback" role="status">{reviewFeedback}</span> : null}
            <Skeleton rows={4} />
          </div>
        </div>
      ) : (
        <div className="ik-knowledge" data-drill={drill}>
          <div className="ik-list" role="listbox" aria-label={t('filter.claims')} onKeyDown={onListKeyDown}>
            {visible.length === 0 ? (
              <div className="ik-list-empty">
                <Empty title={t('filter.empty')} detail={t('filter.emptyHint')} />
              </div>
            ) : shown.map(claim => (
              <ClaimRow key={claim.claimId} claim={claim} active={claim.claimId === selectedClaimId}
                t={t} onSelect={id => { setSelectedClaimId(id); setDrill('detail') }} />
            ))}
            {visible.length > shown.length ? (
              <div className="ik-list-foot">
                <Btn ghost onClick={() => setLimit(value => value + 100)}>
                  {t('filter.showMore', { count: visible.length - shown.length })}
                </Btn>
              </div>
            ) : null}
          </div>
          <ClaimDetail
            claim={selected}
            reviewFeedback={reviewFeedback}
            t={t}
            onBack={() => setDrill('list')}
            onReviewed={(result, decision) => {
              setReviewFeedback(t(decision === 'reject' ? 'review.rejected' : 'review.approved'))
              if (result?.releaseId) setReleaseId(result.releaseId)
              onRefreshAll?.()
              reloadClaims()
            }}
          />
        </div>
      )}
    </div>
  )
}