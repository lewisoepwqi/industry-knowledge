import { useState } from 'react'
import { useJson } from './data.js'
import { Btn, Chip, Empty, ErrorBox, Skeleton } from './ui.jsx'

const STATUS_TONE = {
  missing: 'error',
  partial: 'warn',
  answered: 'success',
  needs_source_check: 'warn',
}
const STATUS_LABEL = {
  missing: 'gaps.statusAnswer.missing',
  partial: 'gaps.statusAnswer.partial',
  answered: 'gaps.statusAnswer.answered',
  needs_source_check: 'gaps.statusAnswer.needs_source_check',
}

function GapGroup({ title, rows, t, onCopyPrompt, copied }) {
  if (rows.length === 0) return null
  return (
    <section className="ik-gapgroup">
      <div className="ik-gapgroup-head">
        <h3 className="ik-section-title">{title}</h3>
        <span className="ik-tab-count">{rows.length}</span>
      </div>
      {rows.map(row => (
        <div className="ik-gaprow" key={row.slotId}>
          <div className="ik-gap-main">
            <div className="ik-gap-meta">
              {row.domain && row.kind !== 'verify' ? <Chip>{row.domain}</Chip> : null}
              <Chip tone={STATUS_TONE[row.status]}>{t(STATUS_LABEL[row.status] ?? 'gaps.statusAnswer.missing')}</Chip>
              {row.evidenceCount > 0 ? <span className="ik-sub">{t('gaps.evidenceCount', { count: row.evidenceCount })}</span> : null}
              {row.claimCount > 0 ? <span className="ik-sub">{t('gaps.claimCount', { count: row.claimCount })}</span> : null}
            </div>
            <div className="ik-gap-q">{row.question}</div>
          </div>
          {row.kind === 'gap' ? (
            <Btn ghost onClick={() => onCopyPrompt(row.question)}>
              {copied === row.question ? t('gaps.copiedPrompt') : t('gaps.copyPrompt')}
            </Btn>
          ) : null}
        </div>
      ))}
    </section>
  )
}

export function GapsTab({ t, reloadToken, onOpenRuns }) {
  const [scope, setScope] = useState('all')
  const [state, reload] = useJson(`/api/ik/gaps?scope=${scope}`, { token: reloadToken })
  const [copied, setCopied] = useState('')

  if (state.loading) return <div className="ik-scroll"><Skeleton rows={4} /></div>
  if (state.error) return <div className="ik-scroll"><ErrorBox error={state.error} onRetry={reload} t={t} /></div>
  const gaps = state.data
  if (!gaps) return <div className="ik-scroll"><Empty title={t('gaps.empty')} detail={t('gaps.emptyHint')} /></div>

  const gapRows = (gaps.slots ?? []).filter(row => row.kind === 'gap')
  const verifyRows = (gaps.slots ?? []).filter(row => row.kind === 'verify')
  const researchRows = (gaps.slots ?? []).filter(row => row.kind === 'research')
  const copyPrompt = question => {
    const prompt = t('judgment.defaultPrompt', { gap: question })
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(prompt)
      setCopied(question)
      setTimeout(() => setCopied(''), 2000)
    }
  }

  return (
    <div className="ik-body">
      <div className="ik-toolbar">
        <div className="seg" role="group" aria-label={t('gaps.scopeLabel')}>
          <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>{t('gaps.scopeAll')}</button>
          <button type="button" aria-pressed={scope === 'latest'} onClick={() => setScope('latest')}>{t('gaps.scopeLatest')}</button>
        </div>
        <span className="ik-spacer" />
        <span className="ik-sub">{t('gaps.summaryLine', gaps.summary)}</span>
      </div>
      <div className="ik-scroll">
        <p className="ik-sub">{t('gaps.hint')}</p>

        <GapGroup title={t('gaps.groupGaps')} rows={gapRows} t={t} onCopyPrompt={copyPrompt} copied={copied} />
        <GapGroup title={t('gaps.groupVerify')} rows={verifyRows} t={t} onCopyPrompt={copyPrompt} copied={copied} />

        {researchRows.length > 0 ? (
          <section className="ik-gapgroup">
            <div className="ik-gapgroup-head">
              <h3 className="ik-section-title">{t('gaps.groupResearch')}</h3>
              <span className="ik-tab-count">{researchRows.length}</span>
              <span className="ik-spacer" />
              <Btn ghost onClick={onOpenRuns}>{t('gaps.openRuns')}</Btn>
            </div>
            {researchRows.map(row => <div className="ik-gaprow" key={row.slotId}><div className="ik-gap-q">{row.question}</div></div>)}
          </section>
        ) : null}

        {gaps.slots?.length === 0 ? <Empty title={t('gaps.empty')} detail={t('gaps.emptyHint')} /> : null}
      </div>
    </div>
  )
}
