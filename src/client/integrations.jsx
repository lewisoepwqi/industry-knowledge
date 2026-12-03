import { useJson } from './data.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'

const PACKAGE_NAME = 'dsh-industry-knowledge'

function shortRelease(releaseId) {
  if (!releaseId) return '—'
  return String(releaseId).replace(/^release:/, '')
}

export function HeaderStatus({ t, openPanel }) {
  const [state] = useJson('/api/ik/status')
  const status = state.data
  if (!status?.configured) return null
  const release = shortRelease(status.activeReleaseId)
  const verifiedCount = status.claimsCount ?? 0
  const pendingCount = status.pendingClaimsCount ?? 0
  return (
    <button
      type="button"
      className="ik-header-chip"
      data-ik="header-chip"
      onClick={openPanel}
      title={t('header.chipHint')}
      aria-label={t('header.chipLabel', { release, count: verifiedCount + pendingCount })}
    >
      <span className="ik-header-chip-dot" aria-hidden="true" />
      <span>{t('header.chipTitle')}</span>
      <span className="ik-header-chip-sep" aria-hidden="true">·</span>
      <span>{t('header.chipVerified', { count: verifiedCount })}</span>
      {pendingCount > 0 ? (
        <>
          <span className="ik-header-chip-sep" aria-hidden="true">·</span>
          <span>{t('header.chipPending', { count: pendingCount })}</span>
        </>
      ) : null}
    </button>
  )
}

export function PluginDetailSection({ t, openPanel, subject }) {
  const [state, reload] = useJson('/api/ik/status')
  const pkg = subject && (subject.kind === 'bundle' || subject.kind === 'row') ? subject.pkg : null
  if (!pkg || pkg.name !== PACKAGE_NAME) return null
  if (state.loading) return <section className="ik-detail-section"><div className="ik-settings-card"><Skeleton rows={2} /></div></section>
  if (state.error) return <section className="ik-detail-section"><div className="ik-settings-card"><ErrorBox error={state.error} onRetry={reload} t={t} /></div></section>
  const status = state.data
  const configured = status?.configured === true
  return (
    <section className="ik-detail-section" data-ik="plugin-detail">
      <div className="ik-settings-cardhead">
        <span>{t('settings.heading')}</span>
        <Chip tone={configured ? 'success' : 'warn'}>{configured ? t('settings.configured') : t('settings.unconfigured')}</Chip>
      </div>
      <div className="ik-settings-card">
        {configured ? (
          <>
            <dl className="ik-kv">
              <dt>{t('setup.workspace')}</dt><dd><span className="ik-mono">{status.workspaceId}</span></dd>
              <dt>{t('filter.release')}</dt><dd><span className="ik-mono">{status.activeReleaseId ?? '—'}</span></dd>
              <dt>{t('settings.dbPath')}</dt><dd><span className="ik-mono">{status.dbPath ?? '—'}</span></dd>
            </dl>
            <div className="ik-detail-meta">
              <Chip>{t('settings.count.claims')} {status.claimsCount}</Chip>
              <Chip>{t('settings.count.entities')} {status.entitiesCount}</Chip>
              <Chip>{t('settings.count.runs')} {status.runsCount}</Chip>
              <Chip>{t('settings.count.releases')} {status.releasesCount}</Chip>
            </div>
          </>
        ) : (
          <p className="ik-sub">{t('settings.unconfiguredHint')}</p>
        )}
        <div className="ik-settings-actions">
          <Btn onClick={openPanel}>{t('settings.openPanel')}</Btn>
          <a className="ik-link" href="/ik" target="_blank" rel="noopener noreferrer">{t('settings.openLegacy')}</a>
        </div>
      </div>
    </section>
  )
}
