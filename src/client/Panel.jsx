import { useEffect, useState } from 'react'
import { buildClaimsPath, useJson } from './data.js'
import { DeliverablesTab } from './DeliverablesTab.jsx'
import { DeliverableTab } from './DeliverableTab.jsx'
import { GapsTab } from './GapsTab.jsx'
import { KnowledgeTab } from './KnowledgeTab.jsx'
import { OverviewTab } from './OverviewTab.jsx'
import { PendingTab } from './PendingTab.jsx'
import { PipelineTab } from './PipelineTab.jsx'
import { releaseVersion } from './panelModel.js'
import { usePendingClaim } from './surface.js'
import { Btn, ErrorBox, Skeleton, Tabs } from './ui.jsx'

function SetupState({ t, status, onOpenConfiguration }) {
  return (
    <div className="ik-scroll">
      <div className="ik-card ik-setup">
        <h2 className="ik-section-title">{t('setup.title')}</h2>
        <p className="ik-sub">{t('setup.autoBody')}</p>
        <p className="ik-sub">{t('setup.hint')}</p>
        <dl className="ik-kv">
          <dt>{t('setup.workspace')}</dt>
          <dd><span className="ik-mono">{status?.workspaceId ?? 'workspace:default'}</span></dd>
        </dl>
        <div className="ik-form-footer">
          <Btn onClick={onOpenConfiguration}>{t('setup.openConfiguration')}</Btn>
        </div>
      </div>
    </div>
  )
}

export function Panel({ t, backToChat, onOpenConfiguration, onReview }) {
  const [statusState, reloadStatus] = useJson('/api/ik/status')
  const status = statusState.data
  const configured = status?.configured === true
  const [releasesState, reloadReleases] = useJson('/api/ik/releases', { enabled: configured })
  const releases = releasesState.data?.releases ?? []
  const [runsState, reloadRuns] = useJson('/api/ik/runs', { enabled: configured })
  const [gapsState, reloadGaps] = useJson('/api/ik/gaps', { enabled: configured })
  const [deliverablesState, reloadDeliverables] = useJson('/api/ik/deliverables', { enabled: configured })
  const [tab, setTab] = useState('overview')
  const [moreOpen, setMoreOpen] = useState(false)
  const [moreView, setMoreView] = useState('runs')
  const [deliverablePreview, setDeliverablePreview] = useState(null)
  const [token, setToken] = useState(0)
  const focusClaimId = usePendingClaim()
  const [focusState] = useJson(buildClaimsPath({ claimId: focusClaimId, includePending: true }), { enabled: Boolean(focusClaimId) && configured })

  useEffect(() => {
    const claim = focusState.data?.claims?.[0]
    if (!claim) return
    setTab(claim.lifecycleStatus === 'pending_review' ? 'pending' : 'knowledge')
  }, [focusState.data])

  const refresh = () => {
    reloadStatus()
    reloadReleases()
    reloadRuns()
    reloadGaps()
    reloadDeliverables()
    setToken(value => value + 1)
  }
  const activeRelease = releases.find(release => release.releaseId === status?.activeReleaseId) ?? releases[0]
  const subtitle = configured
    ? t('panel.connected', { version: releaseVersion(activeRelease), date: (activeRelease?.publishedAt ?? '').slice(0, 10) })
    : t('panel.subtitle')
  const tabs = [
    { id: 'overview', label: t('tab.overview') },
    { id: 'pending', label: t('tab.pending'), count: configured ? status?.pendingClaimsCount : undefined },
    { id: 'knowledge', label: t('tab.knowledge'), count: configured ? status?.claimsCount : undefined },
    { id: 'gaps', label: t('tab.gaps') },
  ]
  const navigate = (next, view) => {
    setDeliverablePreview(null)
    setTab(next)
    if (view) setMoreView(view)
    setMoreOpen(false)
  }
  const openDeliverable = item => {
    if (!item?.deliverableId) return
    setDeliverablePreview(item)
    setTab('more')
    setMoreView('deliverables')
    setMoreOpen(false)
  }

  return (
    <section className="ik-panel" data-ik-panel="main">
      <header className="ik-header">
        <div className="ik-header-text">
          <h1 className="ik-title">{t('panel.title')}</h1>
          <p className="ik-sub">{subtitle}</p>
        </div>
        <div className="ik-header-actions">
          <Btn onClick={onOpenConfiguration}>{t('common.settings')}</Btn>
          <Btn icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')} onClick={refresh} disabled={statusState.loading} />
          <Btn ghost icon="back" onClick={backToChat}>{t('common.backToChat')}</Btn>
        </div>
      </header>

      {configured ? (
        <Tabs tabs={tabs} value={tab} onChange={navigate} trailing={
          <div className="ik-more">
            <button type="button" role="tab" aria-selected={tab === 'more'} aria-expanded={moreOpen} className="ik-tab"
              onClick={() => setMoreOpen(value => !value)}>{t('tab.more')}</button>
            {moreOpen ? (
              <div className="ik-more-menu">
                <button type="button" className="ik-more-item" onClick={() => navigate('more', 'runs')}>{t('more.runs')}</button>
                <button type="button" className="ik-more-item" onClick={() => navigate('more', 'deliverables')}>{t('more.deliverables')}</button>
              </div>
            ) : null}
          </div>
        } />
      ) : null}

      {statusState.loading ? (
        <div className="ik-scroll"><Skeleton rows={4} /></div>
      ) : statusState.error ? (
        <div className="ik-scroll"><ErrorBox error={statusState.error} onRetry={refresh} t={t} /></div>
      ) : !configured ? (
        <SetupState t={t} status={status} onOpenConfiguration={onOpenConfiguration} />
      ) : releasesState.loading ? (
        <div className="ik-scroll"><Skeleton rows={4} /></div>
      ) : releasesState.error ? (
        <div className="ik-scroll"><ErrorBox error={releasesState.error} onRetry={refresh} t={t} /></div>
      ) : tab === 'overview' ? (
        <OverviewTab t={t} status={status} releases={releases} runs={runsState.data?.runs ?? []}
          gaps={gapsState.data} deliverables={deliverablesState.data?.deliverables ?? []} onNavigate={navigate} onOpenDeliverable={openDeliverable} />
      ) : tab === 'pending' ? (
        <PendingTab t={t} reloadToken={token} focusClaimId={focusClaimId} onReview={onReview} onReviewed={refresh} />
      ) : tab === 'knowledge' ? (
        <KnowledgeTab t={t} status={status} releases={releases} reloadToken={token} onRefreshAll={refresh}
          pendingCount={status?.pendingClaimsCount ?? 0} onOpenPending={() => navigate('pending')} focusClaimId={focusClaimId} />
      ) : tab === 'gaps' ? (
        <GapsTab t={t} reloadToken={token} onOpenRuns={() => navigate('more', 'runs')} />
      ) : moreView === 'deliverables' ? (
        deliverablePreview
          ? <DeliverableTab t={t} params={deliverablePreview} onBack={() => setDeliverablePreview(null)} />
          : <DeliverablesTab t={t} releases={releases} reloadToken={token} onOpen={openDeliverable} />
      ) : (
        <PipelineTab t={t} reloadToken={token} />
      )}
    </section>
  )
}
