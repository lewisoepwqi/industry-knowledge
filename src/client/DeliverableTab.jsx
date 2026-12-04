import { useJson } from './data.js'
import { formatTime } from './format.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'

export function DeliverableTab({ t, params, onBack }) {
  const deliverableId = typeof params?.deliverableId === 'string' ? params.deliverableId : ''
  const version = Number(params?.version)
  const query = version > 0 ? `?version=${encodeURIComponent(version)}` : ''
  const [state, reload] = useJson(`/api/ik/deliverables/${encodeURIComponent(deliverableId)}${query}`, { enabled: Boolean(deliverableId) })
  if (!deliverableId) return <div className="ik-scroll"><ErrorBox error={t('deliverable.previewMissing')} onRetry={reload} t={t} /></div>
  if (state.loading) return <div className="ik-scroll"><Skeleton rows={8} /></div>
  if (state.error) return <div className="ik-scroll"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>
  const item = state.data
  if (!item) return null

  const staleReasonLabel = (ref) => {
    if (ref.reason === 'claim_revoked') return t('deliverable.staleReasonRevoked')
    if (ref.reason === 'claim_revised') return t('deliverable.staleReasonRevised', { cited: ref.citedRevision, current: ref.currentRevision })
    if (ref.reason === 'rule_superseded') return t('deliverable.staleReasonRuleSuperseded')
    return t('deliverable.staleReasonChanged')
  }

  return (
    <div className="ik-scroll ik-deliverable-preview" data-ik="deliverable-preview">
      <Btn ghost onClick={onBack}>{t('deliverable.backToList')}</Btn>
      <h2 className="ik-section-title">{item.title}</h2>
      <div className="ik-detail-meta">
        <Chip>{t('overview.deliverableVersion', { version: item.version })}</Chip>
        <Chip tone={item.status === 'final' ? 'success' : 'warn'}>{item.status === 'final' ? t('overview.final') : t('overview.draft')}</Chip>
        <Chip tone={item.audience === 'client_ready' ? 'success' : undefined}>
          {item.audience === 'client_ready' ? t('deliverable.clientReady') : t('deliverable.internalDraft')}
        </Chip>
        <Chip>{t('overview.deliverableClaims', { count: item.refs?.length ?? 0 })}</Chip>
        {item.preflight ? (
          <Chip tone={item.preflight.ok ? 'success' : 'danger'}>
            {item.preflight.ok ? t('deliverable.preflightPassed') : t('deliverable.preflightBlocked', { count: item.preflight.blockingIssues?.length ?? 0 })}
          </Chip>
        ) : null}
      </div>
      {item.needsUpdate && Array.isArray(item.staleRefs) && item.staleRefs.length > 0 ? (
        <section className="ik-card" data-ik="deliverable-stale-alert">
          <h3>{t('deliverable.staleBannerTitle')}</h3>
          <ul className="ik-list">
            {item.staleRefs.map(ref => (
              <li key={ref.claimId}>
                <span className="ik-mono">{ref.claimId}</span> — {staleReasonLabel(ref)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <dl className="ik-kv">
        <dt>{t('overview.updated')}</dt><dd>{formatTime(item.createdAt)}</dd>
        {item.sourcePath ? <><dt>{t('overview.sourceFile')}</dt><dd><span className="ik-mono">{item.sourcePath}</span></dd></> : null}
      </dl>
      <pre className="ik-deliverable-content" tabIndex={0}>{item.markdown}</pre>
    </div>
  )
}
