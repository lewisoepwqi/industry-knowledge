import { useEffect, useState } from 'react'
import { useJson } from './data.js'
import { coverageCards, formatCount, formatTime, formatTokens } from './format.js'
import { dispositionLabelKey, outcomeLabelKey, runStateLabelKey } from './panelModel.js'
import { Btn, Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

function FunnelStep({ label, value, sub }) {
  return (
    <div className="ik-funnel-step">
      <span className="ik-funnel-label">{label}</span>
      <span className="ik-funnel-num">{value}</span>
      <span className="ik-funnel-sub">{sub}</span>
    </div>
  )
}

function sourceTitle(round) {
  return round.selected?.title || '—'
}

export function PipelineTab({ t, reloadToken }) {
  const [state, reload] = useJson('/api/ik/runs', { token: reloadToken })
  const runs = state.data?.runs ?? []
  const [runId, setRunId] = useState('')
  const [coverageState, reloadCoverage] = useJson(
    `/api/ik/gaps?scope=run&runId=${encodeURIComponent(runId)}`,
    { token: reloadToken, enabled: Boolean(runId) },
  )

  useEffect(() => {
    if (!runId && runs.length) setRunId(runs[0].runId)
  }, [runId, runs])

  if (state.loading) return <div className="ik-scroll"><Skeleton rows={5} /></div>
  if (state.error) return <div className="ik-scroll"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>
  if (runs.length === 0) {
    return <div className="ik-scroll"><Empty title={t('pipeline.empty')} detail={t('pipeline.emptyHint')} /></div>
  }

  const run = runs.find(item => item.runId === runId) ?? runs[0]
  const verify = run.verifySummary ?? { supported: 0, contradicted: 0, insufficient: 0 }
  const usageKnown = run.usage?.modelCalls > 0 || run.usage?.totalTokens > 0
  const runOption = item => `${item.request || t('pipeline.noRequest')} · ${formatTime(item.startedAt)}`
  const coverage = coverageState.data?.coverages
  const coverageRows = coverageCards(coverage)

  return (
    <div className="ik-body">
      <div className="ik-toolbar">
        <label className="ik-field">
          {t('pipeline.run')}
          <select className="ik-select" value={run.runId} onChange={event => setRunId(event.target.value)}>
            {runs.map(item => <option key={item.runId} value={item.runId}>{runOption(item)}</option>)}
          </select>
        </label>
        <span className="ik-spacer" />
        <Chip tone={run.state === 'failed' ? 'error' : run.state === 'awaiting_review' ? 'warn' : 'success'}>
          {t(runStateLabelKey(run.state))}
        </Chip>
        <span className="ik-sub">{formatTime(run.completedAt || run.startedAt)}</span>
      </div>

      <div className="ik-scroll">
        <div className="ik-card">
          <h3 className="ik-section-title">{t('pipeline.funnel')}</h3>
          <p className="ik-sub">{run.request || '—'}</p>
          <div className="ik-funnel">
            <FunnelStep label={t('pipeline.plan')} value={run.slotsCount} sub={(run.domains || []).slice(0, 3).join(' / ') || t('pipeline.spec')} />
            <FunnelStep label={t('pipeline.discover')} value={run.discoveryRounds.length}
              sub={t('pipeline.discoverSub', { count: run.discoveryRounds.filter(round => round.evidenceId).length })} />
            <FunnelStep label={t('pipeline.compile')} value={run.compileSummary.candidatesCount}
              sub={run.compileSummary.candidatesCount > 0 ? t('pipeline.compileSub', { count: run.compileSummary.deferredCount }) : t('pipeline.deferredUnknown')} />
            <FunnelStep label={t('pipeline.verify')} value={verify.supported}
              sub={t('pipeline.verifySub', { contradicted: verify.contradicted, insufficient: verify.insufficient })} />
            <FunnelStep label={t('pipeline.ledger')} value={usageKnown ? t('pipeline.calls', { count: run.usage.modelCalls }) : t('pipeline.usageUnknown')}
              sub={usageKnown ? t('pipeline.tokens', { tokens: formatTokens(run.usage.totalTokens) }) : t('pipeline.usageUnknownHint')} />
          </div>
        </div>

        <div className="ik-card">
          <h3 className="ik-section-title">{t('pipeline.coverageTitle')}</h3>
          {coverageState.loading ? <Skeleton rows={2} /> : coverageState.error ? (
            <ErrorBox error={coverageState.error} onRetry={reloadCoverage} t={t} />
          ) : (
            <>
              <div className="ik-coverage">
                {coverageRows.map(card => (
                  <div key={card.key} className="ik-coverage-card">
                    <span className="ik-coverage-label">{t(`gaps.coverage.${card.key}`)}</span>
                    <span className="ik-coverage-num">{card.covered} / {card.total} ({card.pct}%)</span>
                    <div className="ik-bar"><div className="ik-bar-fill" style={{ width: `${card.pct}%` }} /></div>
                  </div>
                ))}
              </div>
              <span className="ik-sub">{t('pipeline.coverageHint')}</span>
            </>
          )}
        </div>

        <div className="ik-card">
          <h3 className="ik-section-title">{t('pipeline.rounds', { count: run.discoveryRounds.length })}</h3>
          <div className="ik-table-wrap">
            <table className="ik-table">
              <thead>
                <tr>
                  <th>{t('pipeline.colSource')}</th>
                  <th>{t('pipeline.colDisposition')}</th>
                  <th>{t('pipeline.colAction')}</th>
                </tr>
              </thead>
              <tbody>
                {run.discoveryRounds.length === 0 ? (
                  <tr><td colSpan={3}>{t('pipeline.noRounds')}</td></tr>
                ) : run.discoveryRounds.map((round, index) => (
                  <tr key={`${round.artifactId}-${index}`}>
                    <td>{sourceTitle(round)}</td>
                    <td><Chip tone={round.evidenceId ? 'success' : 'warn'}>{t(dispositionLabelKey(round.disposition || round.rejection))}</Chip></td>
                    <td>{round.selected?.url ? <a className="ik-link" href={round.selected.url} target="_blank" rel="noopener noreferrer">{t('evidence.openSource')}</a> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ik-card">
          <h3 className="ik-section-title">{t('pipeline.decisions', { count: run.decisions.length })}</h3>
          <div className="ik-table-wrap">
            <table className="ik-table">
              <thead>
                <tr>
                  <th>{t('pipeline.colOutcome')}</th>
                  <th>{t('pipeline.colReason')}</th>
                </tr>
              </thead>
              <tbody>
                {run.decisions.length === 0 ? (
                  <tr><td colSpan={2}>{t('pipeline.noDecisions')}</td></tr>
                ) : run.decisions.map((decision, index) => (
                  <tr key={`${decision.id}-${index}`}>
                    <td><Chip tone={decision.outcome === 'supported' ? 'success' : decision.outcome === 'contradicted' ? 'error' : 'warn'}>{t(outcomeLabelKey(decision.outcome))}</Chip></td>
                    <td>{decision.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <details className="ik-config-disclosure">
          <summary>{t('pipeline.provenance')}</summary>
          <div className="ik-config-disclosure-body">
            <dl className="ik-kv">
              <dt>{t('pipeline.runId')}</dt><dd><span className="ik-mono">{run.runId}</span></dd>
              <dt>{t('pipeline.baseRelease')}</dt><dd><span className="ik-mono">{run.baseReleaseId}</span></dd>
              <dt>{t('pipeline.producedRelease')}</dt><dd><span className="ik-mono">{run.producedReleaseId || '—'}</span></dd>
            </dl>
          </div>
        </details>

        <span className="ik-sub">{t('pipeline.updated', { time: formatTime(run.completedAt || run.startedAt), count: formatCount(runs.length) })}</span>
      </div>
    </div>
  )
}
