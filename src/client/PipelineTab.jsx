import { useEffect, useState } from 'react'
import { useJson } from './data.js'
import { formatCount, formatTime, formatTokens } from './format.js'
import { Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

function FunnelStep({ label, value, sub }) {
  return (
    <div className="ik-funnel-step">
      <span className="ik-funnel-label">{label}</span>
      <span className="ik-funnel-num">{value}</span>
      <span className="ik-funnel-sub">{sub}</span>
    </div>
  )
}

export function PipelineTab({ t, reloadToken }) {
  const [state, reload] = useJson('/api/ik/runs', { token: reloadToken })
  const runs = state.data?.runs ?? []
  const [runId, setRunId] = useState('')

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

  return (
    <div className="ik-body">
      <div className="ik-toolbar">
        <label className="ik-field">
          {t('pipeline.run')}
          <select className="ik-select" value={run.runId} onChange={event => setRunId(event.target.value)}>
            {runs.map(item => (
              <option key={item.runId} value={item.runId}>
                {item.runId} ({item.baseReleaseId} → {item.producedReleaseId || item.state})
              </option>
            ))}
          </select>
        </label>
        <span className="ik-spacer" />
        <span className="ik-sub">{formatTime(run.startedAt)}</span>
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
              sub={t('pipeline.compileSub', { count: run.compileSummary.deferredCount })} />
            <FunnelStep label={t('pipeline.verify')} value={verify.supported}
              sub={t('pipeline.verifySub', { contradicted: verify.contradicted, insufficient: verify.insufficient })} />
            <FunnelStep label={t('pipeline.ledger')} value={t('pipeline.calls', { count: run.usage.modelCalls })}
              sub={t('pipeline.tokens', { tokens: formatTokens(run.usage.totalTokens) })} />
          </div>
        </div>

        <div className="ik-card">
          <h3 className="ik-section-title">{t('pipeline.rounds', { count: run.discoveryRounds.length })}</h3>
          <div className="ik-table-wrap">
            <table className="ik-table">
              <thead>
                <tr>
                  <th>{t('pipeline.colSlot')}</th>
                  <th>{t('pipeline.colQuery')}</th>
                  <th>{t('pipeline.colIssuer')}</th>
                  <th>{t('pipeline.colDisposition')}</th>
                  <th>{t('pipeline.colEvidence')}</th>
                </tr>
              </thead>
              <tbody>
                {run.discoveryRounds.length === 0 ? (
                  <tr><td colSpan={5}>{t('pipeline.noRounds')}</td></tr>
                ) : run.discoveryRounds.map((round, index) => (
                  <tr key={`${round.slotId}-${index}`}>
                    <td><code>{round.slotId || '—'}</code></td>
                    <td>
                      <div>{round.query || round.selected?.url || '—'}</div>
                      {round.selected?.url ? <div className="ik-sub">{round.selected.url}</div> : null}
                    </td>
                    <td>{round.issuer || '—'}</td>
                    <td><Chip tone={round.evidenceId ? 'success' : 'warn'}>{round.disposition || round.rejection || '—'}</Chip></td>
                    <td><code>{round.evidenceId || '—'}</code></td>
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
                  <th>{t('pipeline.colClaim')}</th>
                  <th>{t('pipeline.colOutcome')}</th>
                  <th>{t('pipeline.colScopeReview')}</th>
                  <th>{t('pipeline.colReason')}</th>
                </tr>
              </thead>
              <tbody>
                {run.decisions.length === 0 ? (
                  <tr><td colSpan={4}>{t('pipeline.noDecisions')}</td></tr>
                ) : run.decisions.map(decision => (
                  <tr key={decision.id}>
                    <td><code>{decision.id}</code></td>
                    <td>
                      <Chip tone={decision.outcome === 'supported' ? 'success' : decision.outcome === 'contradicted' ? 'error' : 'warn'}>
                        {decision.outcome}
                      </Chip>
                    </td>
                    <td>{decision.scopeReviewRequired ? <Chip tone="warn">{t('pipeline.review')}</Chip> : t('pipeline.clear')}</td>
                    <td>{decision.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <span className="ik-sub">{t('pipeline.updated', { time: formatTime(run.completedAt || run.startedAt), count: formatCount(runs.length) })}</span>
      </div>
    </div>
  )
}