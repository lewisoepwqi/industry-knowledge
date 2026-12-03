import { useState } from 'react'
import { safeRemoteNamespace, useConfigAccess } from './configAccess.js'
import { ConfigSurface } from './config.jsx'
import { useJson } from './data.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'
import { SetupGuide } from './SetupGuide.jsx'

export function SettingsPage({ t, openPanel, openConfiguration, configAccessStore }) {
  const configAccess = useConfigAccess(configAccessStore)
  const [statusState, reloadStatus] = useJson('/api/ik/status')
  const configured = statusState.data?.configured === true
  const [releasesState, reloadReleases] = useJson('/api/ik/releases', { enabled: configured })
  const [profileNotice, setProfileNotice] = useState('')
  const status = statusState.data
  const latestRelease = releasesState.data?.releases?.[0] ?? null
  const settingsRemote = safeRemoteNamespace(configAccess?.remote, 'settings') ?? configAccess?.settingsRemote ?? null
  const openSettingsDocument = settingsRemote?.openSettingsDocument

  const refresh = () => {
    reloadStatus()
    reloadReleases()
  }
  const openProfile = async () => {
    if (typeof openSettingsDocument !== 'function') return
    try {
      const result = await openSettingsDocument()
      if (result?.ok === false) throw new Error(result.error?.message ?? 'open failed')
      setProfileNotice('opened')
    } catch {
      setProfileNotice('failed')
    }
  }

  const counts = [
    ['settings.count.claims', status?.claimsCount],
    ['settings.count.entities', status?.entitiesCount],
    ['settings.count.runs', status?.runsCount],
    ['settings.count.snapshots', status?.snapshotsCount],
    ['settings.count.releases', status?.releasesCount],
  ]

  return (
    <section className="ik-settings" data-ik="settings">
      <header>
        <h2 className="ik-settings-title">{t('settings.heading')}</h2>
        <p className="ik-field-hint">{t('settings.description')}</p>
      </header>

      <SetupGuide t={t} onOpenConfiguration={openConfiguration} onOpenPanel={openPanel} />

      <div className="ik-settings-card">
        <div className="ik-settings-cardhead">
          <span>{t('settings.status')}</span>
          {!statusState.loading && !statusState.error ? (
            <Chip tone={configured ? 'success' : 'warn'}>{configured ? t('settings.configured') : t('settings.unconfigured')}</Chip>
          ) : null}
          <span className="ik-spacer" />
          <Btn icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')} onClick={refresh} />
        </div>
        {statusState.loading ? <Skeleton rows={5} /> : null}
        {statusState.error ? <ErrorBox error={statusState.error} onRetry={refresh} t={t} /> : null}
        {!statusState.loading && !statusState.error ? (
          <>
            <dl className="ik-kv">
              <dt>{t('settings.mode')}</dt><dd><span className="ik-mono">{status?.mode ?? '—'}</span></dd>
              <dt>{t('setup.workspace')}</dt><dd><span className="ik-mono">{status?.workspaceId ?? '—'}</span></dd>
              <dt>{t('settings.dbPath')}</dt><dd><span className="ik-mono">{status?.dbPath ?? '—'}</span></dd>
              <dt>{t('filter.release')}</dt><dd><span className="ik-mono">{status?.activeReleaseId ?? '—'}</span></dd>
              <dt>{t('settings.latest')}</dt><dd><span className="ik-mono">{latestRelease?.releaseId ?? '—'}</span></dd>
            </dl>
            {configured ? (
              <div className="ik-settings-counts">
                {counts.map(([key, value]) => (
                  <div key={key} className="ik-settings-count">
                    <span className="ik-sub">{t(key)}</span>
                    <span className="ik-settings-countnum">{value ?? '—'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="ik-field-hint">{t('settings.unconfiguredHint')}</p>
            )}
          </>
        ) : null}
        <div className="ik-settings-actions">
          <Btn onClick={openPanel}>{t('settings.openPanel')}</Btn>
          <a className="ik-link" href="/ik" target="_blank" rel="noopener noreferrer">{t('settings.openLegacy')}</a>
          <Btn
            disabled={typeof openSettingsDocument !== 'function'}
            onClick={openProfile}
          >
            {t('settings.openProfile')}
          </Btn>
          {typeof openSettingsDocument !== 'function' ? (
            <span className="ik-field-hint">{t('config.profileUnavailable')}</span>
          ) : null}
        </div>
        <span className="ik-field-hint" aria-live="polite">
          {profileNotice === 'opened' ? t('settings.profileOpened') : profileNotice === 'failed' ? t('settings.profileOpenFailed') : ''}
        </span>
      </div>

      <ConfigSurface
        configAccess={configAccess}
        releases={releasesState.data?.releases}
        releasesError={releasesState.error}
        onSaved={refresh}
        t={t}
      />
    </section>
  )
}
