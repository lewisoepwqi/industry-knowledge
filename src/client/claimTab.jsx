import { useEffect, useState } from 'react'
import { readBinding, writeBinding } from './claimBindings.js'
import { buildClaimsPath, useJson } from './data.js'
import { EvidenceCard } from './EvidenceCard.jsx'
import { modalityKey, reportedTimeOf, scopeEntries } from './format.js'
import { Btn, Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

function shortClaimId(claimId) {
  const value = String(claimId ?? '')
  return value.length > 24 ? value.slice(0, 23) + '…' : value
}

export function ClaimTabTitle({ t, useTabInfo }) {
  const info = typeof useTabInfo === 'function' ? useTabInfo() : null
  void info
  return <span>{t('claimTab.title')}</span>
}

export function ReviewControls({ t, claim, onDecided, onReview }) {
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [showNote, setShowNote] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [feedback, setFeedback] = useState('')

  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(''), 2500)
    return () => clearTimeout(timer)
  }, [feedback])

  const decide = async decision => {
    if (!claim || busy || typeof onReview !== 'function') return
    setBusy(decision)
    setReviewError('')
    try {
      const result = await onReview({ claimIds: [claim.claimId], decision, note: note.trim(), requestKey: `web-review:${crypto.randomUUID()}` })
      setFeedback(t(decision === 'reject' ? 'review.rejected' : 'review.approved'))
      setNote('')
      setShowNote(false)
      onDecided?.(result, decision)
    } catch (error) {
      setReviewError(String(error?.message ?? error))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="ik-review-controls">
      <div className="ik-review-actions">
        <Btn disabled={typeof onReview !== 'function' || Boolean(busy)} onClick={() => decide('approve')}>
          {busy === 'approve' ? t('review.submitting') : t('review.approve')}
        </Btn>
        <Btn ghost disabled={typeof onReview !== 'function' || Boolean(busy)} onClick={() => decide('reject')}>
          {busy === 'reject' ? t('review.submitting') : t('review.reject')}
        </Btn>
        <Btn ghost onClick={() => setShowNote(v => !v)} aria-expanded={showNote}>
          {t('review.addNote')}
        </Btn>
      </div>
      {showNote ? (
        <input className="ik-input ik-review-note" value={note} maxLength={500}
          placeholder={t('artifactTab.reviewNote')} aria-label={t('review.note')}
          onChange={event => setNote(event.target.value)} autoFocus />
      ) : null}
      <span className="ik-field-hint">{typeof onReview === 'function' ? t('review.webSignHint') : t('review.localOnly')}</span>
      {feedback ? <span className="ik-review-feedback" role="status">{feedback}</span> : null}
      {reviewError ? <span className="ik-field-error" role="alert">{reviewError}</span> : null}
    </div>
  )
}

export function ClaimTab({ t, useTabInfo, openPanel, onReview, claimId: overrideClaimId, releaseId: overrideReleaseId }) {
  const info = typeof useTabInfo === 'function' ? useTabInfo() : null
  const tab = info?.tab ?? null
  const params = tab?.navigation?.params ?? {}
  const [binding] = useState(() => readBinding(tab?.id))
  const claimId = overrideClaimId ?? params.claimId ?? binding?.claimId ?? null
  const releaseId = overrideReleaseId ?? params.releaseId ?? binding?.releaseId ?? null
  const [publishedReleaseId, setPublishedReleaseId] = useState(null)
  const [rejectedDone, setRejectedDone] = useState(false)
  const [reviewFeedback, setReviewFeedback] = useState('')

  useEffect(() => {
    setPublishedReleaseId(null)
    setRejectedDone(false)
    setReviewFeedback('')
  }, [claimId])

  useEffect(() => {
    if (!reviewFeedback) return undefined
    const timer = setTimeout(() => setReviewFeedback(''), 2500)
    return () => clearTimeout(timer)
  }, [reviewFeedback])

  const reviewFeedbackView = reviewFeedback
    ? <span className="ik-review-feedback" role="status">{reviewFeedback}</span>
    : null

  const effectiveReleaseId = publishedReleaseId ?? releaseId

  useEffect(() => {
    if (tab?.id && claimId) writeBinding(tab.id, { claimId, releaseId: effectiveReleaseId })
  }, [tab?.id, claimId, effectiveReleaseId])

  const path = claimId ? buildClaimsPath({ releaseId: effectiveReleaseId, claimId }) : ''
  const [state, reload] = useJson(path, { enabled: Boolean(claimId) && !rejectedDone })
  const claim = state.data?.claims?.[0] ?? null
  const entityNames = new Map((state.data?.entities ?? []).map(entity => [entity.entityId, entity.canonicalName]))

  if (!claimId) {
    return (
      <section className="ik-claimtab" data-ik="claim-tab">
        <Empty title={t('claimTab.empty')} detail={t('claimTab.emptyHint')} />
      </section>
    )
  }

  if (rejectedDone) {
    return (
      <section className="ik-claimtab" data-ik="claim-tab">
        <Empty title={t('review.rejectedTitle')} detail={t('review.rejectedHint')} />
      </section>
    )
  }

  if (state.loading) {
    return <section className="ik-claimtab" data-ik="claim-tab">{reviewFeedbackView}<Skeleton rows={4} /></section>
  }

  if (state.error) {
    return (
      <section className="ik-claimtab" data-ik="claim-tab">
        <ErrorBox error={state.error} onRetry={reload} t={t} />
      </section>
    )
  }

  if (!claim) {
    return (
      <section className="ik-claimtab" data-ik="claim-tab">
        <Empty title={t('claimTab.notFound')} detail={t('claimTab.notFoundHint')} />
        <Btn icon="refresh" onClick={reload}>{t('common.retry')}</Btn>
      </section>
    )
  }

  const scope = scopeEntries(claim.scope)
  return (
    <section className="ik-claimtab" data-ik="claim-tab" data-claim-id={claim.claimId}>
      <div className="ik-detail-meta">
        <Chip tone="brand">{claim.enterpriseName || t('claim.noEntity')}</Chip>
        {reportedTimeOf(claim) ? <Chip>{reportedTimeOf(claim)}</Chip> : <Chip tone="warn">{t('claim.noTime')}</Chip>}
        <Chip>{t(`modality.${modalityKey(claim.modality)}`)}</Chip>
        {claim.lifecycleStatus === 'pending_review'
          ? <Chip tone="warn">{t('status.pending_review')}</Chip>
          : <Chip tone="success">{t('status.verified')}</Chip>}
      </div>
      <div className="ik-detail-meta">
        <span className="ik-spacer" />
        <Btn ghost icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')} onClick={reload} />
      </div>

      <p className="ik-statement">{claim.statement}</p>

      {claim.lifecycleStatus === 'pending_review' ? (
        <ReviewControls t={t} claim={claim} onReview={onReview} onDecided={(result, decision) => {
          setReviewFeedback(t(decision === 'reject' ? 'review.rejected' : 'review.approved'))
          if (decision === 'reject') {
            setRejectedDone(true)
            return
          }
          if (result?.releaseId) {
            setPublishedReleaseId(result.releaseId)
            if (tab?.id) writeBinding(tab.id, { claimId: claim.claimId, releaseId: result.releaseId })
          }
          reload()
        }} />
      ) : null}
      {reviewFeedbackView}

      {scope.length ? (
        <section className="ik-section">
          <h3 className="ik-section-title">{t('detail.scope')}</h3>
          <dl className="ik-kv">
            {scope.map(entry => (
              <div key={entry.key} style={{ display: 'contents' }}>
                <dt>{t(entry.labelKey)}</dt>
                <dd>{entry.valueKey ? t(entry.valueKey) : String(entry.value).split(' / ').map(part => entityNames.get(part) ?? part).join(' / ')}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section className="ik-section">
        <h3 className="ik-section-title">{t('detail.evidence', { count: claim.evidences?.length ?? 0 })}</h3>
        {claim.evidences?.length
          ? claim.evidences.map(evidence => <EvidenceCard key={evidence.evidenceId} evidence={evidence} t={t} />)
          : <span className="ik-sub">{t('detail.evidenceEmpty')}</span>}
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

      <div className="ik-claimtab-actions">
        <Btn icon="external" onClick={() => openPanel(claim.claimId)}>{t('claimTab.openPanel')}</Btn>
        <span className="ik-sub">{t('claimTab.hint')}</span>
      </div>
    </section>
  )
}

export { shortClaimId }