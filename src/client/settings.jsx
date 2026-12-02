import { useState } from 'react'
import { useJson } from './data.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 无剪贴板权限（或非安全上下文）时退回 textarea + execCommand。
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

function configSnippet(status) {
  return `- id: dsh-ik-host
  name: dsh-industry-knowledge
  config:
    mode: host
    dbPath: ${status?.dbPath ?? '/absolute/path/to/knowledge.sqlite'}
    workspaceId: ${status?.workspaceId ?? 'workspace:default'}`
}

export function SettingsPage({ t, openPanel }) {
  const [state, reload] = useJson('/api/ik/status')
  const status = state.data
  const configured = status?.configured === true
  const [releasesState, reloadReleases] = useJson('/api/ik/releases', { enabled: configured })
  const latestRelease = releasesState.data?.releases?.[0] ?? null
  const [copied, setCopied] = useState('')

  const refresh = () => {
    reload()
    reloadReleases()
  }
  const copy = async (text, key) => {
    const ok = await copyToClipboard(text)
    setCopied(ok ? key : 'error')
    setTimeout(() => setCopied(''), ok ? 1600 : 2400)
  }

  if (state.loading) {
    return <section className="ik-settings" data-ik="settings"><Skeleton rows={5} /></section>
  }
  if (state.error) {
    return (
      <section className="ik-settings" data-ik="settings">
        <ErrorBox error={state.error} onRetry={refresh} t={t} />
      </section>
    )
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
        <p className="ik-sub">{t('settings.description')}</p>
      </header>

      <div className="ik-settings-card">
        <div className="ik-settings-cardhead">
          <span>{t('settings.status')}</span>
          <Chip tone={configured ? 'success' : 'warn'}>{configured ? t('settings.configured') : t('settings.unconfigured')}</Chip>
          <span className="ik-spacer" />
          <Btn icon="refresh" iconOnly aria-label={t('common.refresh')} title={t('common.refresh')} onClick={refresh} />
        </div>
        <dl className="ik-kv">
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
          <p className="ik-sub">{t('settings.unconfiguredHint')}</p>
        )}
        <div className="ik-settings-actions">
          <Btn onClick={openPanel}>{t('settings.openPanel')}</Btn>
          <a className="ik-link" href="/ik" target="_blank" rel="noopener noreferrer">{t('settings.openLegacy')}</a>
        </div>
      </div>

      <div className="ik-settings-card">
        <div className="ik-settings-cardhead"><span>{t('settings.config')}</span></div>
        <pre className="ik-code">{configSnippet(status)}</pre>
        <div className="ik-settings-actions">
          <Btn onClick={() => copy(configSnippet(status), 'config')}>
            {copied === 'config' ? t('settings.copied') : copied === 'error' ? t('settings.copyFailed') : t('settings.copy')}
          </Btn>
          <span className="ik-sub">{t('settings.configHint')}</span>
        </div>
      </div>
    </section>
  )
}
