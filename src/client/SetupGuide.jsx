import { useEffect, useRef, useState } from 'react'
import { useConfigAccess } from './configAccess.js'
import { useJson } from './data.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'

function autoSetupErrorKey(code) {
  if (code === 'ikConfig/run-active') return 'setup.autoError.runActive'
  if (code === 'ikConfig/conflict') return 'setup.autoError.conflict'
  if (code === 'ikConfig/save-in-progress') return 'setup.autoError.busy'
  if (code === 'ikConfig/permission-denied') return 'setup.autoError.permission'
  if (code === 'ikConfig/database-incompatible') return 'setup.autoError.incompatible'
  if (code === 'ikConfig/workspace-missing') return 'setup.autoError.workspace'
  return 'setup.autoError.failed'
}

function AutoSetupAction({ remote, onDone, t, status }) {
  const [running, setRunning] = useState(false)
  const [failed, setFailed] = useState(false)
  const hostRunning = status?.status === 'running'
  const busy = running || hostRunning
  const run = async () => {
    if (busy || typeof remote?.autoSetup !== 'function') return
    setRunning(true)
    setFailed(false)
    try {
      const result = await remote.autoSetup()
      if (result?.ok !== true || result.value?.ok === false) throw new Error('auto setup failed')
      onDone?.(result.value)
    } catch {
      setFailed(true)
      onDone?.()
    } finally {
      setRunning(false)
    }
  }
  return (
    <div className="ik-auto-setup-action">
      <Btn type="button" disabled={busy || typeof remote?.autoSetup !== 'function'} onClick={run}>
        {busy ? t('setup.autoRunning') : t('setup.autoButton')}
      </Btn>
      {failed && status?.status !== 'error' ? <span className="ik-field-error" role="alert">{t('setup.autoFailed')}</span> : null}
      {typeof remote?.autoSetup !== 'function' ? <span className="ik-field-hint">{t('setup.autoUnavailable')}</span> : null}
    </div>
  )
}

export function ActivationGuide({ t, onDismiss, onOpenDetails, configAccessStore }) {
  const configAccess = useConfigAccess(configAccessStore)
  const [state, reload] = useJson('/api/ik/status')
  const configured = state.data?.configured === true
  const autoSetup = state.data?.autoSetup
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  const [attempts, setAttempts] = useState(0)
  useEffect(() => {
    if (state.loading || state.error || configured || autoSetup?.status === 'error' || attempts >= 20) return undefined
    const timer = setTimeout(() => {
      setAttempts(value => value + 1)
      reloadRef.current()
    }, 1000)
    return () => clearTimeout(timer)
  }, [state.loading, state.error, configured, autoSetup?.status, attempts])
  if (state.loading || state.error || configured) {
    return (
      <section className="ik-settings-card ik-activation" data-ik="activation-guide">
        <div className="ik-settings-cardhead">
          <h2 className="ik-config-group-title" aria-live="polite">{configured ? t('setup.readyTitle') : t('setup.activationTitle')}</h2>
          <Chip tone="success">{configured ? t('settings.configured') : t('setup.stepInstalled')}</Chip>
          <span className="ik-spacer" />
          <Btn ghost onClick={onDismiss}>{t('setup.dismiss')}</Btn>
        </div>
        <p className="ik-setup-copy" role="status">
          {state.loading ? t('setup.checkingConfiguration') : state.error ? t('setup.statusCheckFailed') : t('setup.connectedDetail', { workspace: state.data?.workspaceId })}
        </p>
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
        <h2 id="ik-activation-title" className="ik-config-group-title">{t('setup.activationTitle')}</h2>
        <Chip tone="success">{t('setup.stepInstalled')}</Chip>
        <span className="ik-spacer" />
        <Btn ghost onClick={onDismiss}>{t('setup.dismiss')}</Btn>
      </div>
      <p className="ik-setup-copy">{t('setup.autoBody')}</p>
      {autoSetup?.status === 'error' ? (
        <div className="ik-form-alert ik-form-alert-error" role="alert">
          <strong>{t(autoSetupErrorKey(autoSetup.code))}</strong>
          <span>{t('setup.autoError.hint')}</span>
        </div>
      ) : null}
      <AutoSetupAction remote={configAccess?.industryConfig} onDone={reload} status={autoSetup} t={t} />
      <div className="ik-form-footer">
        <Btn ghost onClick={onDismiss}>{t('setup.later')}</Btn>
        <Btn onClick={onOpenDetails}>{t('setup.viewDetails')}</Btn>
      </div>
    </section>
  )
}

export function AutoSetupPanel({ configAccess, onSaved, onOpenPanel, t }) {
  const [state, reload] = useJson('/api/ik/status')
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  const configured = state.data?.configured === true
  const autoSetup = state.data?.autoSetup
  const [attempts, setAttempts] = useState(0)

  useEffect(() => {
    if (state.loading || state.error || configured || autoSetup?.status === 'error' || attempts >= 20) return undefined
    const timer = setTimeout(() => {
      setAttempts(value => value + 1)
      reloadRef.current()
    }, 1000)
    return () => clearTimeout(timer)
  }, [state.loading, state.error, configured, autoSetup?.status, attempts])

  if (state.loading) return <div className="ik-settings-card"><Skeleton rows={2} /></div>
  if (state.error) return <div className="ik-settings-card"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>

  if (configured) {
    return (
      <section className="ik-settings-card ik-auto-setup-ready" data-ik="auto-setup-ready" role="status" aria-live="polite">
        <div className="ik-settings-cardhead">
          <h2 className="ik-config-group-title">{t('setup.readyTitle')}</h2>
          <Chip tone="success">{t('settings.configured')}</Chip>
        </div>
        <p className="ik-setup-copy">{t('setup.connectedDetail', { workspace: state.data?.workspaceId })}</p>
        <div className="ik-form-footer">
          <Btn ghost onClick={reload}>{t('setup.recheck')}</Btn>
          {onOpenPanel ? <Btn onClick={onOpenPanel}>{t('settings.openPanel')}</Btn> : null}
        </div>
      </section>
    )
  }

  return (
    <section className="ik-settings-card ik-auto-setup" data-ik="auto-setup">
      <div className="ik-settings-cardhead">
        <h2 className="ik-config-group-title">{t('setup.autoTitle')}</h2>
        <Chip tone="warn">{t('settings.unconfigured')}</Chip>
      </div>
      <p className="ik-setup-copy">{t('setup.autoBody')}</p>
      {autoSetup?.status === 'error' ? (
        <div className="ik-form-alert ik-form-alert-error" role="alert">
          <strong>{t(autoSetupErrorKey(autoSetup.code))}</strong>
          <span>{t('setup.autoError.hint')}</span>
        </div>
      ) : null}
      <p className="ik-field-hint" role="status">
        {autoSetup?.status === 'running'
          ? t('setup.autoRunning')
          : autoSetup?.status === 'error'
            ? t('setup.autoError.hint')
            : attempts < 20 ? t('setup.autoWaiting') : t('setup.autoTimeout')}
      </p>
      <AutoSetupAction remote={configAccess?.industryConfig} onDone={() => { reload(); onSaved?.() }} status={autoSetup} t={t} />
    </section>
  )
}
