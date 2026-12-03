import { useState } from 'react'
import { useJson } from './data.js'
import { GapsTab } from './GapsTab.jsx'
import { KnowledgeTab } from './KnowledgeTab.jsx'
import { PipelineTab } from './PipelineTab.jsx'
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

export function Panel({ t, backToChat, onOpenConfiguration }) {
  const [statusState, reloadStatus] = useJson('/api/ik/status')
  const status = statusState.data
  const configured = status?.configured === true
  const [releasesState, reloadReleases] = useJson('/api/ik/releases', { enabled: configured })
  const releases = releasesState.data?.releases ?? []
  const [tab, setTab] = useState('knowledge')
  const [token, setToken] = useState(0)

  const refresh = () => {
    reloadStatus()
    reloadReleases()
    setToken(value => value + 1)
  }

  const tabs = [
    { id: 'knowledge', label: t('tab.knowledge'), count: configured ? status?.claimsCount : undefined },
    { id: 'pipeline', label: t('tab.pipeline'), count: configured ? status?.runsCount : undefined },
    { id: 'gaps', label: t('tab.gaps') },
  ]

  return (
    <section className="ik-panel" data-ik-panel="main">
      <header className="ik-header">
        <div className="ik-header-text">
          <h1 className="ik-title">{t('panel.title')}</h1>
          <p className="ik-sub" title={status?.activeReleaseId ?? undefined}>
            {configured
              ? t('panel.summary', { claims: status.claimsCount ?? 0, entities: status.entitiesCount ?? 0 })
              : t('panel.subtitle')}
          </p>
        </div>
        <div className="ik-header-actions">
          <Btn ghost icon="back" onClick={backToChat}>{t('common.backToChat')}</Btn>
          <Btn icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')}
            onClick={refresh} disabled={statusState.loading} />
        </div>
      </header>

      {configured ? <Tabs tabs={tabs} value={tab} onChange={setTab} /> : null}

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
      ) : tab === 'knowledge' ? (
        <KnowledgeTab t={t} status={status} releases={releases} reloadToken={token} onRefreshAll={refresh} />
      ) : tab === 'pipeline' ? (
        <PipelineTab t={t} reloadToken={token} />
      ) : (
        <GapsTab t={t} reloadToken={token} />
      )}
    </section>
  )
}