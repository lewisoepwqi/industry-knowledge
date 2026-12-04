import { useJson } from './data.js'
import { formatTime } from './format.js'
import { Btn, Chip, ErrorBox, Skeleton } from './ui.jsx'

export function DeliverableTab({ t, params, onBack }) {
  const deliverableId = typeof params?.deliverableId === 'string' ? params.deliverableId : ''
  const version = Number(params?.version)
  const query = version > 0 ? `?version=${encodeURIComponent(version)}` : ''
  const [state, reload] = useJson(`/api/ik/deliverables/${encodeURIComponent(deliverableId)}${query}`, { enabled: Boolean(deliverableId) })
  if (!deliverableId) return <div className="ik-scroll"><ErrorBox error={t('deliverable.previewMissing')} onRetry={reload} t={t} /></div>
  if (state.loading) return <div className="ik-scroll"><Skeleton rows={8} /></div>
  if (state.error) return <div className="ik-scroll"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>
  const item = state.data
  if (!item) return null

  return (
    <div className="ik-scroll ik-deliverable-preview" data-ik="deliverable-preview">
      <Btn ghost onClick={onBack}>{t('deliverable.backToList')}</Btn>
      <h2 className="ik-section-title">{item.title}</h2>
      <div className="ik-detail-meta">
        <Chip>{t('overview.deliverableVersion', { version: item.version })}</Chip>
        <Chip tone={item.status === 'final' ? 'success' : 'warn'}>{item.status === 'final' ? t('overview.final') : t('overview.draft')}</Chip>
        <Chip>{t('overview.deliverableClaims', { count: item.refs?.length ?? 0 })}</Chip>
      </div>
      <dl className="ik-kv">
        <dt>{t('overview.updated')}</dt><dd>{formatTime(item.createdAt)}</dd>
        {item.sourcePath ? <><dt>{t('overview.sourceFile')}</dt><dd><span className="ik-mono">{item.sourcePath}</span></dd></> : null}
      </dl>
      <pre className="ik-deliverable-content" tabIndex={0}>{item.markdown}</pre>
    </div>
  )
}
