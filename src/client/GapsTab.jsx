import { useJson } from './data.js'
import { coverageCards } from './format.js'
import { Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

function domainLabel(slot, t) {
  if (slot.domain === 'evidence') return t('gaps.domain.verify')
  if ((slot.domain ?? '').length > 40) return t('gaps.domain.research')
  return slot.domain || t('gaps.domain.other')
}

export function GapsTab({ t, reloadToken }) {
  const [state, reload] = useJson('/api/ik/gaps', { token: reloadToken })

  if (state.loading) return <div className="ik-scroll"><Skeleton rows={4} /></div>
  if (state.error) return <div className="ik-scroll"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>

  const gaps = state.data
  if (!gaps) return <div className="ik-scroll"><Empty title={t('gaps.empty')} detail={t('gaps.emptyHint')} /></div>
  const cards = coverageCards(gaps.coverages)

  return (
    <div className="ik-body">
      <div className="ik-scroll">
        <div className="ik-card">
          <h3 className="ik-section-title">{t('gaps.coverageTitle')}</h3>
          <div className="ik-coverage">
            {cards.map(card => (
              <div key={card.key} className="ik-coverage-card">
                <span className="ik-coverage-label">{t(`gaps.coverage.${card.key}`)}</span>
                <span className="ik-coverage-num">{card.covered} / {card.total} ({card.pct}%)</span>
                <div className="ik-bar"><div className="ik-bar-fill" style={{ width: `${card.pct}%` }} /></div>
              </div>
            ))}
          </div>
          <span className="ik-sub">{t('gaps.summary', { published: gaps.publishedCount, evidence: gaps.admittedEvidenceCount })}</span>
        </div>

        <div className="ik-card">
          <h3 className="ik-section-title">{t('gaps.slotsTitle', { count: gaps.slots.length })}</h3>
          <p className="ik-sub">{t('gaps.latestOnly')}</p>
          <div className="ik-table-wrap">
            <table className="ik-table">
              <thead>
                <tr>
                  <th>{t('gaps.colDomain')}</th>
                  <th>{t('gaps.colQuestion')}</th>
                  <th>{t('gaps.colEvidence')}</th>
                  <th>{t('gaps.colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {gaps.slots.length === 0 ? (
                  <tr><td colSpan={4}>{t('gaps.noSlots')}</td></tr>
                ) : gaps.slots.map((slot, index) => (
                  <tr key={`${slot.slotId}-${index}`}>
                    <td><Chip>{domainLabel(slot, t)}</Chip></td>
                    <td>
                      <div>{slot.question}</div>
                      {slot.counterQuestion ? <div className="ik-sub">{t('gaps.counter', { text: slot.counterQuestion })}</div> : null}
                    </td>
                    <td>{t('gaps.evidenceCount', { count: slot.evidenceCount })}</td>
                    <td>
                      <Chip tone={slot.status === 'missing' ? 'error' : slot.status === 'partial' ? 'success' : 'warn'}>
                        {t(`gaps.status.${slot.status}`, { fallback: slot.status })}
                      </Chip>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
