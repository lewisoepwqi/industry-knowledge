import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useConfigAccess } from './configAccess.js'
import {
  ADVANCED_FIELDS, CONFIG_NAMESPACE, ConfigFormModel, AdvancedConfigModel,
  getPath, pathKey,
} from './configForm.js'
import { useJson } from './data.js'
import { Btn, Chip, Skeleton } from './ui.jsx'
import { AutoSetupPanel } from './SetupGuide.jsx'

function useModel(model) {
  const [state, setState] = useState(() => model.getState())
  useEffect(() => {
    setState(model.getState())
    const unsubscribe = model.subscribe(() => setState(model.getState()))
    model.start()
    return () => {
      unsubscribe()
      model.dispose()
    }
  }, [model])
  return state
}

function useConfigData() {
  const [status, reloadStatus] = useJson('/api/ik/status')
  const configured = status.data?.configured === true
  const [releases, reloadReleases] = useJson('/api/ik/releases', { enabled: configured })
  const refresh = () => {
    reloadStatus()
    reloadReleases()
  }
  return { status, releases, refresh }
}

function fieldErrors(state, key) {
  return Object.entries(state.errors)
    .filter(([path]) => path === key || path.startsWith(`${key}.`))
    .map(([, message]) => message)
}

function displayFieldErrors(errors, t, field) {
  const keys = {
    invalidJson: 'config.invalid.json',
    expectedArray: 'config.invalid.jsonArray',
    expectedObject: 'config.invalid.jsonObject',
    numberRequired: 'config.invalid.numberRequired',
  }
  return errors.map(error => {
    if (error === 'numberRange') return t('config.invalid.numberRange', { min: field.min, max: field.max })
    return keys[error] ? t(keys[error]) : error
  }).join('; ')
}

function describedBy(...ids) {
  return ids.filter(Boolean).join(' ') || undefined
}

function releaseOptions(state, releases) {
  const values = []
  for (const release of Array.isArray(releases) ? releases : []) {
    const value = typeof release === 'string' ? release : release?.releaseId
    if (typeof value === 'string' && value && !values.includes(value)) values.push(value)
  }
  for (const value of [state.fields.releaseId.savedText, state.fields.releaseId.text]) {
    if (value && !values.includes(value)) values.push(value)
  }
  return values
}

export function ConfigFormPanel({ model, releases, releasesError, onSaved, t }) {
  const state = useModel(model)
  const uid = useId().replace(/:/g, '')
  const alertRef = useRef(null)
  const releaseId = `${uid}-release`
  const limitId = `${uid}-limit`
  const limitErrorId = `${uid}-limit-error`
  const releaseHintId = `${uid}-release-hint`
  const limitHintId = `${uid}-limit-hint`
  const disabled = state.status !== 'ready' || !state.writable || state.saving
  const canSave = state.dirty && !state.invalid && !state.saving && !state.conflict && state.status === 'ready' && state.writable

  useEffect(() => {
    if (state.conflict || state.saveError) alertRef.current?.focus()
  }, [state.conflict, state.saveError])

  const save = async event => {
    event.preventDefault()
    if (await model.save()) onSaved?.()
  }
  const notice = state.notice === 'saving'
    ? t('config.saving')
    : state.notice === 'saved'
      ? t('config.saved')
      : state.notice === 'conflict'
        ? t('config.conflict')
        : state.notice === 'failed'
          ? t('config.saveFailed')
          : ''

  if (state.status === 'loading') {
    return <div className="ik-settings-card"><Skeleton rows={3} /></div>
  }

  return (
    <form className="ik-settings-card ik-config-form" onSubmit={save} aria-busy={state.saving}>
      <div className="ik-settings-cardhead">
        <span>{t('config.volatile.heading')}</span>
        <span className="ik-spacer" />
        {state.dirty ? <Chip tone="brand">{t('config.dirty')}</Chip> : null}
        {!state.writable && state.status === 'ready' ? <Chip tone="warn">{t('config.readOnly')}</Chip> : null}
      </div>
      <p className="ik-field-hint">{t('config.volatile.description')}</p>

      {state.status === 'unavailable' ? (
        <div className="ik-form-alert" role="status">
          <strong>{t('config.unavailable')}</strong>
          <span>{t('config.unavailableHint')}</span>
        </div>
      ) : null}
      {state.status === 'ready' && !state.writable ? (
        <div className="ik-form-alert" role="status">
          <strong>{t('config.readOnly')}</strong>
          <span>{t('config.readOnlyHint')}</span>
        </div>
      ) : null}

      <div className="ik-config-grid">
        <div className="ik-config-field">
          <div className="ik-config-labelrow">
            <label htmlFor={releaseId}>{t('config.release.label')}</label>
            {state.fields.releaseId.overridden ? <Chip tone="brand">{t('config.overridden')}</Chip> : <Chip>{t('config.inherited')}</Chip>}
            <span className="ik-spacer" />
            <Btn
              type="button"
              ghost
              className="ik-config-reset"
              disabled={disabled || !state.fields.releaseId.overridden}
              onClick={() => model.resetField(['releaseId'])}
            >
              {t('config.reset')}
            </Btn>
          </div>
          <select
            id={releaseId}
            className="ik-select ik-config-control"
            value={state.fields.releaseId.text}
            disabled={disabled}
            aria-invalid="false"
            aria-describedby={releaseHintId}
            onChange={event => model.setField(['releaseId'], event.target.value)}
          >
            <option value="">{t('config.release.follow')}</option>
            {releaseOptions(state, releases).map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          <span id={releaseHintId} className="ik-field-hint">{t('config.release.hint')}</span>
          {releasesError ? <span className="ik-field-hint">{t('config.releasesFailed')}</span> : null}
        </div>

        <div className="ik-config-field">
          <div className="ik-config-labelrow">
            <label htmlFor={limitId}>{t('config.limit.label')}</label>
            {state.fields.defaultLimit.overridden ? <Chip tone="brand">{t('config.overridden')}</Chip> : <Chip>{t('config.inherited')}</Chip>}
            <span className="ik-spacer" />
            <Btn
              type="button"
              ghost
              className="ik-config-reset"
              disabled={disabled || !state.fields.defaultLimit.overridden}
              onClick={() => model.resetField(['search', 'defaultLimit'])}
            >
              {t('config.reset')}
            </Btn>
          </div>
          <div className="ik-config-number">
            <input
              id={limitId}
              className="ik-input ik-config-control"
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              step={1}
              value={state.fields.defaultLimit.text}
              disabled={disabled}
              aria-invalid={Boolean(state.fields.defaultLimit.error)}
              aria-describedby={describedBy(limitHintId, state.fields.defaultLimit.error ? limitErrorId : null)}
              onChange={event => model.setField(['search', 'defaultLimit'], event.target.value)}
            />
            <span className="ik-field-hint">{t('config.limit.unit')}</span>
          </div>
          <span id={limitHintId} className="ik-field-hint">{t('config.limit.hint')}</span>
          {state.fields.defaultLimit.error ? (
            <span id={limitErrorId} className="ik-field-error">
              {state.fields.defaultLimit.error === 'required' ? t('config.invalid.limitRequired') : t('config.invalid.limitRange')}
            </span>
          ) : null}
        </div>
      </div>

      <div className="ik-sr-only" aria-live="polite">{notice}</div>
      {state.notice === 'saved' ? (
        <div className="ik-form-alert ik-form-alert-success" role="status">{notice}</div>
      ) : null}
      {state.conflict || state.saveError ? (
        <div
          ref={alertRef}
          className="ik-form-alert ik-form-alert-error"
          role="alert"
          tabIndex={-1}
        >
          <strong>{state.conflict ? t('config.conflict') : t('config.saveFailed')}</strong>
          <span>{state.conflict ? t('config.conflictHint') : t('config.saveFailedDetail')}</span>
          {state.conflict ? (
            <div className="ik-form-actions">
              <Btn type="button" onClick={() => model.discard()}>{t('config.viewLatest')}</Btn>
              <Btn type="button" onClick={() => model.retryLatest()}>{t('config.retryLatest')}</Btn>
              <Btn type="button" ghost onClick={() => model.discard()}>{t('config.discardDraft')}</Btn>
            </div>
          ) : null}
          {!state.conflict && state.saveError && state.saveError !== 'rejected' ? (
            <span className="ik-mono">{state.saveError}</span>
          ) : null}
        </div>
      ) : null}

      <div className="ik-form-footer">
        <Btn type="button" ghost disabled={!state.dirty || state.saving} onClick={() => model.discard()}>{t('config.discard')}</Btn>
        <Btn type="submit" disabled={!canSave}>{state.saving ? t('config.saving') : t('config.save')}</Btn>
      </div>
    </form>
  )
}

const ADVANCED_GROUPS = [
  { key: 'instance', fields: ['mode', 'autoSetup', 'dbPath', 'workspaceId'] },
  { key: 'research', fields: ['workflow', 'runId', 'sessionId', 'workspaceDir', 'sources'] },
  { key: 'workflow', fields: ['visualModel', 'doclingDir', 'compileScope', 'discovery'] },
  {
    key: 'search',
    fields: [
      'autoSelectProvider',
      'metasoEnabled', 'metasoApiKey', 'metasoBaseUrl', 'metasoCount', 'metasoTimeoutMs',
      'tavilyEnabled', 'tavilyApiKey', 'tavilyBaseUrl', 'tavilyCount', 'tavilySearchDepth', 'tavilyTopic', 'tavilyTimeoutMs',
    ],
  },
  { key: 'pipeline', fields: ['groundedNarratives', 'segmentedExtraction', 'skipLegacyFreeExtraction', 'useDocumentProfile', 'diagramRelations', 'maxSchemaRepairRetries', 'agentMs', 'planMs', 'compileMs', 'verifyMs', 'screenMs'] },
]

function AdvancedField({ field, state, model, uid, t }) {
  const id = `${uid}-${field.key}`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const value = getPath(state.draft, field.path)
  const errors = fieldErrors(state, pathKey(field.path))
  const error = displayFieldErrors(errors, t, field)
  const disabled = state.status !== 'ready' || !state.writable || state.saving || state.loading
  const hint = field.kind === 'json'
    ? t('config.advanced.jsonHint', { empty: field.shape === 'array' ? '[]' : 'null' })
    : t(`config.hint.${field.key}`)

  return (
    <div className={`ik-config-field${field.kind === 'json' ? ' ik-config-field-wide' : ''}`}>
      <div className="ik-config-labelrow">
        <label htmlFor={field.kind === 'boolean' ? undefined : id}>{t(`config.field.${field.key}`)}</label>
        {field.kind === 'boolean' ? <span className="ik-field-hint">{value === true ? t('common.enabled') : t('common.disabled')}</span> : null}
      </div>
      {field.kind === 'text' ? (
        <input
          id={id}
          className="ik-input ik-config-control"
          type="text"
          value={value ?? ''}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(hintId, error ? errorId : null)}
          onChange={event => model.setField(field.path, field.nullable && event.target.value === '' ? null : event.target.value)}
        />
      ) : null}
      {field.kind === 'password' ? (
        <input
          id={id}
          className="ik-input ik-config-control"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          value={value ?? ''}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(hintId, error ? errorId : null)}
          onChange={event => model.setField(field.path, event.target.value)}
        />
      ) : null}
      {field.kind === 'readonly' ? (
        <input
          id={id}
          className="ik-input ik-config-control ik-config-readonly"
          type="text"
          value={value ?? ''}
          readOnly
          aria-readonly="true"
          aria-describedby={hintId}
        />
      ) : null}
      {field.kind === 'number' ? (
        <input
          id={id}
          className="ik-input ik-config-control"
          type="number"
          inputMode="numeric"
          min={field.min}
          max={field.max}
          step={1}
          value={value ?? ''}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(hintId, error ? errorId : null)}
          onChange={event => model.setField(field.path, event.target.value)}
        />
      ) : null}
      {field.kind === 'select' ? (
        <select
          id={id}
          className="ik-select ik-config-control"
          value={value ?? ''}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(hintId, error ? errorId : null)}
          onChange={event => model.setField(field.path, (field.nullable || field.omitWhenEmpty) && event.target.value === '' ? null : event.target.value)}
        >
          {field.nullable || field.omitWhenEmpty ? <option value="">{t('config.field.notSet')}</option> : null}
          {field.options.map(option => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : null}
      {field.kind === 'json' ? (
        <textarea
          id={id}
          className="ik-textarea ik-config-control"
          value={state.jsonText[pathKey(field.path)] ?? ''}
          disabled={disabled}
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(hintId, error ? errorId : null)}
          onChange={event => model.setJsonField(field.path, event.target.value)}
        />
      ) : null}
      {field.kind === 'boolean' ? (
        <button
          id={id}
          type="button"
          role="switch"
          className="ik-switch"
          aria-checked={value === true}
          aria-invalid={Boolean(error)}
          aria-label={t(`config.field.${field.key}`)}
          aria-describedby={describedBy(hintId, error ? errorId : null)}
          disabled={disabled}
          onClick={() => model.setField(field.path, value !== true)}
        />
      ) : null}
      <span id={hintId} className="ik-field-hint">{hint}</span>
      {error ? <span id={errorId} className="ik-field-error">{error}</span> : null}
    </div>
  )
}

function SearchProbe({ model, state, t, disabled }) {
  const probeId = `${useId().replace(/:/g, '')}-probe`
  const [query, setQuery] = useState('')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)
  const [failed, setFailed] = useState(false)
  const canProbe = !disabled && typeof model.remote?.testSearchEngine === 'function'

  const run = async () => {
    if (running || disabled) return
    setRunning(true)
    setFailed(false)
    setResult(null)
    try {
      const response = await model.remote.testSearchEngine({
        search: state.draft?.search ?? {},
        query: query.trim() || undefined,
      })
      if (!response || typeof response.ok !== 'boolean') throw new Error('bad probe response')
      setResult(response)
    } catch {
      setFailed(true)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="ik-config-field ik-config-field-wide">
      <div className="ik-config-labelrow">
        <label htmlFor={probeId}>{t('config.search.probeTitle')}</label>
      </div>
      <div className="ik-form-actions">
        <input
          id={probeId}
          className="ik-input"
          type="text"
          value={query}
          placeholder={t('config.search.probePlaceholder')}
          disabled={disabled || running}
          onChange={event => setQuery(event.target.value)}
        />
        <Btn type="button" ghost disabled={!canProbe || running} onClick={run}>
          {running ? t('config.search.probeRunning') : t('config.search.probeRun')}
        </Btn>
      </div>
      <span className="ik-field-hint">{t('config.search.probeHint')}</span>
      {failed ? <span className="ik-field-error">{t('config.search.probeFailed')}</span> : null}
      {result ? (
        <div className="ik-field-hint" role="status">
          <div>{t('config.search.probeQuery', { query: result.query })}</div>
          {result.error && !result.engines?.length ? <div>{result.error.message}</div> : null}
          {(result.engines ?? []).map(row => (
            <div key={row.engine} className="ik-mono">
              {row.engine} · {row.ok
                ? t('config.search.probeOk', { count: row.count, ms: row.ms })
                : t('config.search.probeError', { code: row.error?.code ?? 'ENGINE_UNAVAILABLE' })}
              {row.ok && row.samples?.length ? ` · ${row.samples.map(sample => sample.title ?? sample.url).filter(Boolean).slice(0, 2).join(' / ')}` : ''}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function AdvancedConfigPanel({ model, onSaved, t }) {
  const state = useModel(model)
  const uid = useId().replace(/:/g, '')
  const alertRef = useRef(null)
  const [initPath, setInitPath] = useState('')
  const [initWorkspaceId, setInitWorkspaceId] = useState('workspace:default')
  const [initializing, setInitializing] = useState(false)
  const [initError, setInitError] = useState(false)
  const [initNotice, setInitNotice] = useState(false)
  const initPathId = `${uid}-new-db-path`
  const initWorkspaceIdId = `${uid}-new-workspace-id`
  const controlsDisabled = state.status !== 'ready' || !state.writable || state.saving || state.loading
  const canSave = state.dirty && !state.invalid && !state.saving && !state.conflict
    && state.status === 'ready' && state.writable && state.activeRuns === 0
  const generalErrors = fieldErrors(state, '$')

  const createWorkspace = async () => {
    if (initializing || controlsDisabled || !initPath.trim() || !initWorkspaceId.trim()) return
    setInitializing(true)
    setInitError(false)
    setInitNotice(false)
    try {
      const result = await model.remote.initializeWorkspace({ dbPath: initPath.trim(), workspaceId: initWorkspaceId.trim() })
      if (result?.ok !== true) throw new Error('initialize failed')
      model.setField(['dbPath'], result.dbPath)
      model.setField(['workspaceId'], result.workspaceId)
      setInitNotice(true)
    } catch {
      setInitError(true)
    } finally {
      setInitializing(false)
    }
  }

  useEffect(() => {
    if (state.saveError || state.conflict || generalErrors.length) alertRef.current?.focus()
  }, [state.saveError, state.conflict, generalErrors.length])

  const save = async () => {
    if (await model.save()) onSaved?.()
  }
  const notice = state.notice === 'saving'
    ? t('config.advanced.validating')
    : state.notice === 'saved'
      ? (state.requiresRemount ? t('config.advanced.remount') : t('config.advanced.saved'))
      : state.notice === 'conflict'
        ? t('config.advanced.conflict')
        : state.notice === 'failed'
          ? t('config.advanced.failed')
          : ''

  if (state.status === 'unavailable') {
    return (
      <section className="ik-settings-card">
        <div className="ik-settings-cardhead"><span>{t('config.advanced.heading')}</span></div>
        <div className="ik-form-alert" role="status">
          <strong>{t('config.advanced.unavailable')}</strong>
          <span>{t('config.advanced.description')}</span>
        </div>
      </section>
    )
  }

  if ((state.status === 'loading' || state.status === 'error') && !state.config) {
    return (
      <section className="ik-settings-card">
        <div className="ik-settings-cardhead"><span>{t('config.advanced.heading')}</span></div>
        {state.status === 'loading' ? <Skeleton rows={4} /> : (
          <div className="ik-form-alert ik-form-alert-error" role="alert">
            <strong>{t('config.advanced.loadFailed')}</strong>
            <span>{state.loadError}</span>
            <Btn type="button" onClick={() => model.load()}>{t('config.advanced.retryLoad')}</Btn>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="ik-settings-card ik-config-form" aria-busy={state.saving || state.loading}>
      <div className="ik-settings-cardhead">
        <span>{t('config.advanced.heading')}</span>
        <span className="ik-spacer" />
        <Chip tone={state.dirty ? 'brand' : undefined}>{state.dirty ? t('config.advanced.dirty') : t('config.advanced.clean')}</Chip>
        <Chip tone={state.activeRuns > 0 ? 'warn' : undefined}>{t('config.advanced.activeRunsLabel')}: {state.activeRuns}</Chip>
      </div>
      <p className="ik-field-hint">{t('config.advanced.description')}</p>
      <div className="ik-form-alert ik-form-alert-warn" role="note">{t('config.advanced.warning')}</div>
      {state.activeRuns > 0 ? (
        <div className="ik-form-alert ik-form-alert-warn" role="status">
          {t('config.advanced.activeRuns', { count: state.activeRuns })}
        </div>
      ) : null}
      {!state.writable ? (
        <div className="ik-form-alert" role="status">
          <strong>{t('config.readOnly')}</strong>
          <span>{t('config.advanced.readOnly')}</span>
        </div>
      ) : null}
      {state.loadError && state.loadError !== 'mergeBlocked' ? (
        <div className="ik-form-alert ik-form-alert-error" role="alert">
          <span>{state.loadError}</span>
          <Btn type="button" onClick={() => model.load()}>{t('config.advanced.retryLoad')}</Btn>
        </div>
      ) : null}

      {!state.draft?.dbPath ? (
        <section className="ik-settings-card ik-workspace-create" aria-labelledby={`${uid}-create-title`}>
          <div className="ik-settings-cardhead">
            <h3 id={`${uid}-create-title`} className="ik-config-group-title">{t('setup.createWorkspace')}</h3>
          </div>
          <p className="ik-field-hint">{t('setup.createHint')}</p>
          <div className="ik-config-grid">
            <div className="ik-config-field ik-config-field-wide">
              <label htmlFor={initPathId}>{t('setup.createPath')}</label>
              <input
                id={initPathId}
                className="ik-input ik-config-control"
                type="text"
                value={initPath}
                disabled={controlsDisabled || initializing}
                aria-describedby={`${uid}-create-hint`}
                onChange={event => setInitPath(event.target.value)}
              />
            </div>
            <div className="ik-config-field">
              <label htmlFor={initWorkspaceIdId}>{t('setup.createWorkspaceId')}</label>
              <input
                id={initWorkspaceIdId}
                className="ik-input ik-config-control"
                type="text"
                value={initWorkspaceId}
                disabled={controlsDisabled || initializing}
                onChange={event => setInitWorkspaceId(event.target.value)}
              />
            </div>
            <div className="ik-config-field ik-config-create-action">
              <Btn
                type="button"
                disabled={controlsDisabled || initializing || !initPath.trim() || !initWorkspaceId.trim()}
                onClick={createWorkspace}
              >
                {initializing ? t('setup.creating') : t('setup.createWorkspace')}
              </Btn>
            </div>
          </div>
          <span id={`${uid}-create-hint`} className="ik-field-hint">{t('setup.createHint')}</span>
          {initError ? <div className="ik-form-alert ik-form-alert-error" role="alert">{t('setup.createFailed')}</div> : null}
        </section>
      ) : null}
      {initNotice ? <div className="ik-form-alert ik-form-alert-success" role="status">{t('setup.created')}</div> : null}

      {ADVANCED_GROUPS.map(group => (
        <div key={group.key} className="ik-config-group" role="group" aria-labelledby={`${uid}-group-${group.key}`}>
          <div className="ik-config-grouphead">
            <h3 id={`${uid}-group-${group.key}`} className="ik-config-group-title">{t(`config.group.${group.key}`)}</h3>
            {group.key === 'research' ? (
              <Btn
                type="button"
                ghost
                disabled={controlsDisabled}
                onClick={() => model.setResearchEnabled(!state.draft?.research)}
              >
                {state.draft?.research ? t('config.research.disable') : t('config.research.enable')}
              </Btn>
            ) : null}
          </div>
          <div className="ik-config-grid">
            {ADVANCED_FIELDS.filter(field => group.fields.includes(field.key)).map(field => (
              <AdvancedField key={field.key} field={field} state={state} model={model} uid={uid} t={t} />
            ))}
          </div>
          {group.key === 'search' ? (
            <>
              <div className="ik-form-alert ik-form-alert-warn" role="note">{t('config.search.providerHint')}</div>
              <SearchProbe model={model} state={state} t={t} disabled={controlsDisabled} />
            </>
          ) : null}
        </div>
      ))}

      <div className="ik-sr-only" aria-live="polite">{notice}</div>
      {state.conflict || state.saveError || generalErrors.length ? (
        <div
          ref={alertRef}
          className="ik-form-alert ik-form-alert-error"
          role="alert"
          tabIndex={-1}
        >
          <strong>{state.conflict ? t('config.advanced.conflict') : t('config.advanced.failed')}</strong>
          {state.mergeBlockedPaths.length ? <span>{t('config.advanced.mergeBlocked')}</span> : null}
          {generalErrors.length ? <span>{generalErrors.join('; ')}</span> : null}
          {state.saveError ? <span>{state.saveError}</span> : null}
          {state.conflict ? (
            <div className="ik-form-actions">
              <Btn type="button" onClick={() => model.reloadLatest()}>{t('config.advanced.reload')}</Btn>
              {state.mergeBlockedPaths.length ? (
                <Btn type="button" disabled={state.saving || state.loading} onClick={() => model.restoreBlockedSections()}>
                  {t('config.advanced.restoreSections')}
                </Btn>
              ) : null}
              <Btn type="button" disabled={Boolean(state.mergeBlockedPaths.length)} onClick={() => model.retryLatest()}>{t('config.advanced.retry')}</Btn>
              <Btn type="button" ghost onClick={() => model.discard()}>{t('config.advanced.discard')}</Btn>
            </div>
          ) : null}
        </div>
      ) : null}
      {state.notice === 'saved' ? (
        <div className="ik-form-alert ik-form-alert-success" role="status">{notice}</div>
      ) : null}

      <div className="ik-form-footer">
        <Btn type="button" ghost disabled={!state.dirty || state.saving} onClick={() => model.discard()}>{t('config.discard')}</Btn>
        <Btn type="button" disabled={state.saving || state.loading} onClick={() => model.reloadLatest()}>{t('config.advanced.reload')}</Btn>
        <Btn type="button" disabled={!canSave} onClick={save}>{state.saving ? t('config.advanced.validating') : t('config.advanced.validateSave')}</Btn>
      </div>
    </section>
  )
}

export function SearchEnginePanel({ model, onSaved, t }) {
  const state = useModel(model)
  const uid = useId().replace(/:/g, '')
  const controlsDisabled = state.status !== 'ready' || !state.writable || state.saving || state.loading
  const canSave = state.dirty && !state.invalid && !state.saving && !state.conflict
    && state.status === 'ready' && state.writable && state.activeRuns === 0
  const save = async () => {
    if (await model.save()) onSaved?.()
  }

  if (state.status === 'unavailable') {
    return (
      <section className="ik-settings-card">
        <div className="ik-settings-cardhead"><span>{t('config.group.search')}</span></div>
        <div className="ik-form-alert" role="status"><strong>{t('config.advanced.unavailable')}</strong></div>
      </section>
    )
  }
  if ((state.status === 'loading' || state.status === 'error') && !state.config) {
    return (
      <section className="ik-settings-card">
        <div className="ik-settings-cardhead"><span>{t('config.group.search')}</span></div>
        {state.status === 'loading' ? <Skeleton rows={3} /> : (
          <div className="ik-form-alert ik-form-alert-error" role="alert">
            <strong>{t('config.advanced.loadFailed')}</strong>
            <Btn type="button" onClick={() => model.load()}>{t('config.advanced.retryLoad')}</Btn>
          </div>
        )}
      </section>
    )
  }

  const fields = ADVANCED_FIELDS.filter(field => ADVANCED_GROUPS.find(group => group.key === 'search').fields.includes(field.key))
  return (
    <section className="ik-settings-card" aria-busy={state.saving || state.loading}>
      <div className="ik-settings-cardhead"><span>{t('config.group.search')}</span></div>
      <div className="ik-config-grid">
        {fields.map(field => <AdvancedField key={field.key} field={field} state={state} model={model} uid={uid} t={t} />)}
      </div>
      <div className="ik-form-alert ik-form-alert-warn" role="note">{t('config.search.providerHint')}</div>
      <SearchProbe model={model} state={state} t={t} disabled={controlsDisabled} />
      {state.conflict || state.saveError ? (
        <div className="ik-form-alert ik-form-alert-error" role="alert">
          <strong>{state.conflict ? t('config.advanced.conflict') : t('config.advanced.failed')}</strong>
          {state.conflict ? (
            <div className="ik-form-actions">
              <Btn type="button" onClick={() => model.reloadLatest()}>{t('config.advanced.reload')}</Btn>
              <Btn type="button" disabled={state.saving || state.loading} onClick={() => model.retryLatest()}>{t('config.advanced.retry')}</Btn>
              <Btn type="button" ghost onClick={() => model.discard()}>{t('config.advanced.discard')}</Btn>
            </div>
          ) : null}
        </div>
      ) : null}
      {state.notice === 'saved' ? <div className="ik-form-alert ik-form-alert-success" role="status">{t('config.advanced.saved')}</div> : null}
      <div className="ik-form-footer">
        <Btn type="button" ghost disabled={!state.dirty || state.saving} onClick={() => model.discard()}>{t('config.discard')}</Btn>
        <Btn type="button" disabled={!canSave} onClick={save}>{state.saving ? t('config.advanced.validating') : t('config.advanced.validateSave')}</Btn>
      </div>
    </section>
  )
}

export function CommonConfigPanel({ configAccess, releases, releasesError, onSaved, t }) {
  const configForms = configAccess?.configForms
  const scope = useMemo(() => {
    try {
      return typeof configForms?.get === 'function' ? configForms.get(CONFIG_NAMESPACE) : null
    } catch {
      return null
    }
  }, [configForms])
  const remote = configAccess?.industryConfig ?? null
  const volatileModel = useMemo(() => new ConfigFormModel(scope), [scope])
  const advancedModel = useMemo(() => new AdvancedConfigModel(remote), [remote])
  return (
    <div className="ik-config-surface">
      <ConfigFormPanel model={volatileModel} releases={releases} releasesError={releasesError} onSaved={onSaved} t={t} />
      <SearchEnginePanel model={advancedModel} onSaved={onSaved} t={t} />
    </div>
  )
}

export function ConfigSurface({ configAccess, releases, releasesError, onSaved, onOpenPanel, t }) {
  const configForms = configAccess?.configForms
  const scope = useMemo(() => {
    try {
      return typeof configForms?.get === 'function' ? configForms.get(CONFIG_NAMESPACE) : null
    } catch {
      return null
    }
  }, [configForms])
  const remote = configAccess?.industryConfig ?? null
  const volatileModel = useMemo(() => new ConfigFormModel(scope), [scope])
  const advancedModel = useMemo(() => new AdvancedConfigModel(remote), [remote])
  const [advancedOpen, setAdvancedOpen] = useState(false)

  return (
    <div className="ik-config-surface">
      <header className="ik-config-heading">
        <h3 className="ik-settings-title">{t('config.heading')}</h3>
        <p className="ik-field-hint">{t('config.description')}</p>
      </header>
      <AutoSetupPanel configAccess={configAccess} onSaved={onSaved} onOpenPanel={onOpenPanel} t={t} />
      <details className="ik-config-disclosure" onToggle={event => setAdvancedOpen(event.currentTarget.open)}>
        <summary>{t('config.advanced.disclosure')}</summary>
        {advancedOpen ? (
          <div className="ik-config-disclosure-body">
            <AdvancedConfigPanel model={advancedModel} onSaved={onSaved} t={t} />
            <ConfigFormPanel
              model={volatileModel}
              releases={releases}
              releasesError={releasesError}
              onSaved={onSaved}
              t={t}
            />
          </div>
        ) : null}
      </details>
    </div>
  )
}

export function PluginBundleConfigPage({ configAccessStore, t }) {
  const configAccess = useConfigAccess(configAccessStore)
  const { status, releases, refresh } = useConfigData()
  return (
    <section className="ik-settings ik-config-row" data-ik="plugin-bundle-config">
      <ConfigSurface
        configAccess={configAccess}
        releases={releases.data?.releases}
        releasesError={releases.error}
        onSaved={refresh}
        t={t}
      />
      {status.error ? <span className="ik-field-hint">{t('settings.statusRefreshFailed')}</span> : null}
    </section>
  )
}

export function PluginRowConfigPage({ view, openConfiguration, t }) {
  if (view === 'summary') return t('config.rowSummary')
  return (
    <section className="ik-settings ik-config-row" data-ik="plugin-row-config">
      <p className="ik-field-hint">{t('config.rowSummary')}</p>
      <Btn onClick={openConfiguration}>{t('settings.openConfiguration')}</Btn>
    </section>
  )
}
