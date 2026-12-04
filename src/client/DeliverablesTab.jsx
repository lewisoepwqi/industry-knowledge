import { useJson } from './data.js'
import { formatTime } from './format.js'
import { releaseVersion } from './panelModel.js'
import { Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

export function DeliverablesTab({ t, releases, reloadToken }) {
  const [state, reload] = useJson('/api/ik/deliverables', { token: reloadToken })
  if (state.loading) return <div className="ik-scroll"><Skeleton rows={4} /></div>
  if (state.error) return <div className="ik-scroll"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>
  const items = state.data?.deliverables ?? []
  if (items.length === 0) return <div className="ik-scroll"><Empty title={t('overview.noDeliverables')} detail={t('overview.noDeliverablesHint')} /></div>

  return (
    <div className="ik-scroll">
      {items.map(item => (
        <section className="ik-card" key={item.deliverableId}>
          <h3 className="ik-section-title">{item.title}</h3>
          <div className="ik-detail-meta">
            <Chip>{t('overview.deliverableVersion', { version: item.version })}</Chip>
            <Chip tone={item.status === 'final' ? 'success' : 'warn'}>{item.status === 'final' ? t('overview.final') : t('overview.draft')}</Chip>
            <Chip>{t('overview.deliverableClaims', { count: item.claimCount })}</Chip>
            <Chip>{item.releaseId ? t('overview.basedOn', { version: releaseVersion(releases.find(release => release.releaseId === item.releaseId)) }) : t('overview.unbound')}</Chip>
          </div>
          <dl className="ik-kv">
            <dt>{t('overview.updated')}</dt><dd>{formatTime(item.updatedAt)}</dd>
            <dt>{t('overview.sourceFile')}</dt><dd><span className="ik-mono">{item.sourcePath}</span></dd>
          </dl>
        </section>
      ))}
    </div>
  )
}
