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
  const claimId = info?.tab?.navigation?.params?.claimId
  return <span>{claimId ? `${t('claimTab.title')} · ${shortClaimId(claimId)}` : t('claimTab.title')}</span>
}

export function ClaimTab({ t, useTabInfo, openPanel }) {
  const info = typeof useTabInfo === 'function' ? useTabInfo() : null
  const tab = info?.tab ?? null
  const params = tab?.navigation?.params ?? {}
  const [binding] = useState(() => readBinding(tab?.id))
  const claimId = params.claimId ?? binding?.claimId ?? null
  const releaseId = params.releaseId ?? binding?.releaseId ?? null

  useEffect(() => {
    if (tab?.id && claimId) writeBinding(tab.id, { claimId, releaseId })
  }, [tab?.id, claimId, releaseId])

  const path = claimId ? buildClaimsPath({ releaseId, claimId }) : ''
  const [state, reload] = useJson(path, { enabled: Boolean(claimId) })
  const claim = state.data?.claims?.[0] ?? null

  if (!claimId) {
    return (
      <section className="ik-claimtab" data-ik="claim-tab">
        <Empty title={t('claimTab.empty')} detail={t('claimTab.emptyHint')} />
      </section>
    )
  }

  if (state.loading) {
    return <section className="ik-claimtab" data-ik="claim-tab"><Skeleton rows={4} /></section>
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
        <span className="ik-mono">{claim.claimId}</span>
        <span className="ik-spacer" />
        <Btn ghost icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')} onClick={reload} />
      </div>

      <p className="ik-statement">{claim.statement}</p>

      {scope.length ? (
        <section className="ik-section">
          <h3 className="ik-section-title">{t('detail.scope')}</h3>
          <dl className="ik-kv">
            {scope.map(entry => (
              <div key={entry.key} style={{ display: 'contents' }}>
                <dt>{t(entry.labelKey)}</dt>
                <dd>{entry.valueKey ? t(entry.valueKey) : entry.value}</dd>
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