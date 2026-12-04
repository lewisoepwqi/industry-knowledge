import { formatTime } from './format.js'
import { releaseVersion } from './panelModel.js'
import { Btn, Chip, Empty } from './ui.jsx'

function Metric({ label, value, unit, note, onClick }) {
  return (
    <button type="button" className="ik-overview-metric" onClick={onClick}>
      <span className="ik-overview-metric-label">{label}</span>
      <span className="ik-overview-metric-value">{value}<span>{unit}</span></span>
      <span className="ik-overview-metric-note">{note}</span>
    </button>
  )
}

export function OverviewTab({ t, status, releases, runs, gaps, deliverables, latestRequest, onNavigate }) {
  const active = releases.find(release => release.releaseId === status?.activeReleaseId) ?? releases[0]
  const parent = releases.find(release => release.seq === (active?.seq ?? 0) - 1) ?? null
  const delta = active && parent ? active.claimCount - parent.claimCount : 0
  const gapCount = (gaps?.slots ?? []).filter(slot => {
    const question = String(slot.question ?? '').trim()
    return !question.startsWith('需人工核对原文') && question !== String(latestRequest ?? '').trim()
  }).length
  const recent = (runs ?? []).slice(0, 3)

  return (
    <div className="ik-scroll">
      <div className="ik-overview-metrics">
        <Metric label={t('overview.verified')} value={status?.claimsCount ?? 0} unit={t('overview.unitClaims')}
          note={t('overview.verifiedNote', { version: releaseVersion(active) })} onClick={() => onNavigate('knowledge')} />
        <Metric label={t('overview.pending')} value={status?.pendingClaimsCount ?? 0} unit={t('overview.unitClaims')}
          note={t('overview.pendingNote')} onClick={() => onNavigate('pending')} />
        <Metric label={t('overview.gaps')} value={gapCount} unit={t('overview.unitQuestions')}
          note={t('overview.gapsNote')} onClick={() => onNavigate('gaps')} />
      </div>

      <section className="ik-card">
        <h3 className="ik-section-title">{t('overview.next')}</h3>
        <p className="ik-overview-next-title">{t('overview.nextTitle', { count: status?.pendingClaimsCount ?? 0 })}</p>
        <p className="ik-sub">{t('overview.nextNote')}</p>
        <div className="ik-setup-actions">
          <Btn className="ik-btn-brand" onClick={() => onNavigate('pending')}>{t('overview.reviewAction')}</Btn>
        </div>
      </section>

      <section className="ik-card">
        <div className="ik-cardhead">
          <h3 className="ik-section-title">{t('overview.recent')}</h3>
          <span className="ik-spacer" />
          <Btn ghost onClick={() => onNavigate('more', 'runs')}>{t('overview.allRuns', { count: runs?.length ?? 0 })}</Btn>
        </div>
        {recent.length === 0 ? <Empty title={t('pipeline.empty')} detail={t('pipeline.emptyHint')} /> : recent.map(run => (
          <div className="ik-overview-run" key={run.runId}>
            <div className="ik-overview-run-question">{run.request || t('pipeline.noRequest')}</div>
            <div className="ik-overview-run-time">{formatTime(run.startedAt)}</div>
            <div className="ik-overview-run-summary">
              {t('overview.runSummary', {
                candidates: run.compileSummary?.candidatesCount ?? 0,
                supported: run.verifySummary?.supported ?? 0,
                insufficient: run.verifySummary?.insufficient ?? 0,
              })}
            </div>
          </div>
        ))}
      </section>

      <p className="ik-sub">
        {delta > 0
          ? t('overview.versionChange', { version: releaseVersion(active), base: releaseVersion(parent), count: delta })
          : t('overview.noVersionChange', { version: releaseVersion(active) })}
      </p>

      <section className="ik-card">
        <div className="ik-cardhead">
          <h3 className="ik-section-title">{t('overview.deliverables')}</h3>
          <span className="ik-tab-count">{deliverables?.length ?? 0}</span>
        </div>
        {deliverables?.length ? deliverables.map(item => (
          <div className="ik-overview-deliverable" key={item.deliverableId}>
            <div className="ik-overview-deliverable-title">{item.title}</div>
            <div className="ik-detail-meta">
              <Chip>{t('overview.deliverableVersion', { version: item.version })}</Chip>
              <Chip tone={item.status === 'final' ? 'success' : 'warn'}>{item.status === 'final' ? t('overview.final') : t('overview.draft')}</Chip>
              <Chip>{t('overview.deliverableClaims', { count: item.claimCount })}</Chip>
              <Chip>{item.releaseId ? t('overview.basedOn', { version: releaseVersion(releases.find(release => release.releaseId === item.releaseId)) }) : t('overview.unbound')}</Chip>
              <span className="ik-sub">{formatTime(item.updatedAt)}</span>
            </div>
          </div>
        )) : <Empty title={t('overview.noDeliverables')} detail={t('overview.noDeliverablesHint')} />}
      </section>
    </div>
  )
}
