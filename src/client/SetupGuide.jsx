import { useJson } from './data.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'

export function ActivationGuide({ t, onDismiss, onOpenDetails }) {
  const [state] = useJson('/api/ik/status')
  const configured = state.data?.configured === true
  if (state.loading || state.error) {
    return (
      <section className="ik-settings-card ik-activation" data-ik="activation-guide">
        <div className="ik-settings-cardhead">
          <h2 className="ik-config-group-title" aria-live="polite">{t('setup.activationTitle')}</h2>
          <Chip tone="success">{t('setup.stepInstalled')}</Chip>
          <span className="ik-spacer" />
          <Btn ghost onClick={onDismiss}>{t('setup.dismiss')}</Btn>
        </div>
        <p className="ik-setup-copy" role="status">{state.loading ? t('setup.checkingConfiguration') : t('setup.statusCheckFailed')}</p>
        <div className="ik-form-footer">
          <Btn ghost onClick={onDismiss}>{t('setup.later')}</Btn>
          <Btn onClick={onOpenDetails}>{t('setup.viewDetails')}</Btn>
        </div>
      </section>
    )
  }
  if (configured) {
    return (
      <section className="ik-settings-card ik-activation" data-ik="activation-guide">
        <div className="ik-settings-cardhead">
          <h2 className="ik-config-group-title" aria-live="polite">{t('setup.readyTitle')}</h2>
          <Chip tone="success">{t('settings.configured')}</Chip>
          <span className="ik-spacer" />
          <Btn ghost onClick={onDismiss}>{t('setup.dismiss')}</Btn>
        </div>
        <p className="ik-setup-copy">{t('setup.readyBody')}</p>
        <div className="ik-form-footer">
          <Btn ghost onClick={onDismiss}>{t('setup.later')}</Btn>
          <Btn onClick={onOpenDetails}>{t('setup.viewDetails')}</Btn>
        </div>
      </section>
    )
  }
  return (
    <section className="ik-settings-card ik-activation" data-ik="activation-guide" aria-labelledby="ik-activation-title">
      <div className="ik-settings-cardhead">
        <h2 id="ik-activation-title" className="ik-config-group-title">{configured ? t('setup.readyTitle') : t('setup.activationTitle')}</h2>
        <Chip tone="success">{configured ? t('settings.configured') : t('setup.stepInstalled')}</Chip>
        <span className="ik-spacer" />
        <Btn ghost onClick={onDismiss}>{t('setup.dismiss')}</Btn>
      </div>
      <p className="ik-setup-copy">{configured ? t('setup.readyBody') : t('setup.activationBody')}</p>
      <ol className="ik-setup-steps">
        <li><span>{t('setup.stepInstalled')}</span><p>{t('setup.stepInstalledHint')}</p></li>
        <li><span>{t('setup.stepConnect')}</span><p>{configured ? t('setup.connectedDetail', { workspace: state.data?.workspaceId }) : t('setup.stepConnectHint')}</p></li>
        <li><span>{t('setup.stepVerify')}</span><p>{t('setup.stepVerifyHint')}</p></li>
      </ol>
      <div className="ik-form-footer">
        <Btn ghost onClick={onDismiss}>{t('setup.later')}</Btn>
        <Btn onClick={onOpenDetails}>{t('setup.openConfiguration')}</Btn>
      </div>
    </section>
  )
}

export function SetupGuide({ t, onOpenConfiguration, onOpenPanel, compact = false }) {
  const [state, reload] = useJson('/api/ik/status')
  const status = state.data
  const configured = status?.configured === true
  const needsRepair = !configured && Boolean(status?.dbPath)
  if (state.loading) return <div className="ik-settings-card"><Skeleton rows={2} /></div>
  if (state.error) return <div className="ik-settings-card"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>
  if (configured && compact) return null

  return (
    <section className={`ik-settings-card ik-setup-guide${configured ? ' ik-setup-complete' : ''}`} data-ik="setup-guide">
      <div className="ik-settings-cardhead">
        <h2 className="ik-config-group-title">{configured ? t('setup.readyTitle') : needsRepair ? t('setup.pathUnavailable') : t('setup.title')}</h2>
        <Chip tone={configured ? 'success' : 'warn'}>{configured ? t('settings.configured') : t('settings.unconfigured')}</Chip>
      </div>
      {configured ? <p className="ik-setup-copy">{t('setup.readyBody')}</p> : null}
      {needsRepair ? <p className="ik-setup-copy">{t('setup.pathUnavailableHint')}</p> : null}
      <ol className="ik-setup-steps">
        <li className="ik-setup-done">
          <span>{t('setup.stepInstalled')}</span>
          <p>{t('setup.stepInstalledHint')}</p>
        </li>
        <li className={configured ? 'ik-setup-done' : 'ik-setup-current'}>
          <span>{t('setup.stepConnect')}</span>
          <p>{configured ? t('setup.connectedDetail', { workspace: status?.workspaceId }) : needsRepair ? t('setup.pathUnavailableHint') : t('setup.stepConnectHint')}</p>
        </li>
        <li className={configured ? 'ik-setup-done' : ''}>
          <span>{t('setup.stepVerify')}</span>
          <p>{t('setup.stepVerifyHint')}</p>
        </li>
      </ol>
      <div className="ik-form-footer">
        {configured && onOpenPanel ? <Btn onClick={onOpenPanel}>{t('settings.openPanel')}</Btn> : <span className="ik-spacer" />}
        {configured ? (
          <Btn onClick={reload}>{t('setup.recheck')}</Btn>
        ) : !compact ? (
          <Btn onClick={onOpenConfiguration}>{t('setup.openConfiguration')}</Btn>
        ) : null}
      </div>
    </section>
  )
}
