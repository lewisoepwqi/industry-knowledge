import { coverageCards, parseToolArgs, parseToolOutput } from './format.js'
import { Btn, Chip } from './ui.jsx'

function ResultFrame({ t, title, children, actions }) {
  return (
    <div className="ik-tool" data-ik="tool-card">
      <div className="ik-toolhead">{title}</div>
      {children}
      {actions ? <div className="ik-tool-actions">{actions}</div> : null}
    </div>
  )
}

function ClaimButton({ t, claimId, releaseId, openClaim }) {
  return (
    <Btn ghost onClick={() => openClaim(claimId, releaseId)} title={claimId}>
      {t('tool.openRight')}
    </Btn>
  )
}

function PanelButton({ t, claimId, openPanel }) {
  return <Btn icon="external" onClick={() => openPanel(claimId)}>{t('tool.openPanel')}</Btn>
}

function SearchBody({ t, value, openClaim, openPanel }) {
  const items = Array.isArray(value?.items) ? value.items : []
  return (
    <ResultFrame
      t={t}
      title={<><span>{t('tool.search')}</span><Chip>{value?.releaseId ?? '—'}</Chip><span className="ik-sub">{t('tool.hits', { count: items.length })}</span></>}
      actions={<PanelButton t={t} openPanel={openPanel} />}
    >
      {items.length === 0 ? <span className="ik-sub">{t('tool.noHits')}</span> : (
        <div className="ik-tool-rows">
          {items.slice(0, 8).map(item => (
            <div key={item.claimId} className="ik-tool-row">
              <div className="ik-tool-row-main">
                <span className="ik-mono">{item.claimId}</span>
                <span className="ik-detail-meta">
                  {(item.matchedEntities ?? []).map(entity => (
                    <Chip key={entity.entityId} tone="brand">{entity.canonicalName}</Chip>
                  ))}
                  <Chip tone={item.hasAdmittedSupport ? 'success' : 'warn'}>
                    {item.hasAdmittedSupport ? t('tool.supported') : t('tool.unsupported')}
                  </Chip>
                  {item.scopeMatch && item.scopeMatch !== 'unknown' ? <Chip>{item.scopeMatch}</Chip> : null}
                </span>
              </div>
              <ClaimButton t={t} claimId={item.claimId} releaseId={value?.releaseId} openClaim={openClaim} />
            </div>
          ))}
        </div>
      )}
    </ResultFrame>
  )
}

function TraceBody({ t, value, openClaim, openPanel }) {
  const statement = value?.expression?.statements?.[0] ?? value?.expression?.text ?? ''
  const evidence = Array.isArray(value?.evidence) ? value.evidence : []
  return (
    <ResultFrame
      t={t}
      title={<><span>{t('tool.trace')}</span><span className="ik-mono">{value?.claimId ?? '—'}</span></>}
      actions={<PanelButton t={t} claimId={value?.claimId} openPanel={openPanel} />}
    >
      {statement ? <p className="ik-statement">{statement}</p> : <span className="ik-sub">{t('tool.noStatement')}</span>}
      <div className="ik-detail-meta">
        <Chip>{t('detail.evidence', { count: evidence.length })}</Chip>
        {value?.releaseId ? <Chip>{value.releaseId}</Chip> : null}
        {value?.claimType ? <Chip>{value.claimType}</Chip> : null}
      </div>
      <ClaimButton t={t} claimId={value?.claimId} releaseId={value?.releaseId} openClaim={openClaim} />
    </ResultFrame>
  )
}

function GapsBody({ t, value, openPanel }) {
  const cards = coverageCards(value?.coverages ?? value)
  return (
    <ResultFrame
      t={t}
      title={<><span>{t('tool.gaps')}</span>{value?.releaseId ? <Chip>{value.releaseId}</Chip> : null}</>}
      actions={<PanelButton t={t} openPanel={openPanel} />}
    >
      <div className="ik-tool-rows">
        {cards.map(card => (
          <div key={card.key} className="ik-tool-row">
            <span>{t(`gaps.coverage.${card.key}`)}</span>
            <span className="ik-mono">{card.covered} / {card.total}</span>
          </div>
        ))}
      </div>
    </ResultFrame>
  )
}

function StatusBody({ t, value }) {
  return (
    <ResultFrame t={t} title={<span>{t('tool.status')}</span>}>
      <div className="ik-detail-meta">
        <Chip>{value?.mode ?? '—'}</Chip>
        <Chip>{t('tool.toolCount', { count: Array.isArray(value?.tools) ? value.tools.length : 0 })}</Chip>
        <Chip tone={value?.enumerated ? 'success' : 'warn'}>{value?.enumerated ? t('tool.enumerated') : t('tool.notEnumerated')}</Chip>
      </div>
    </ResultFrame>
  )
}

function RawBody({ t, text }) {
  return (
    <ResultFrame t={t} title={<span>{t('tool.result')}</span>}>
      <pre className="ik-tool-pre">{String(text ?? '').slice(0, 1200)}</pre>
    </ResultFrame>
  )
}

export function ToolView({ t, openClaim, openPanel, ...props }) {
  const phase = props.phase ?? 'unknown'
  const block = props.block ?? {}
  if (phase !== 'result') {
    return (
      <div className="ik-tool" data-ik="tool-card">
        <div className="ik-toolhead"><span>{props.toolName ?? 'tool'}</span><Chip>{phase}</Chip></div>
      </div>
    )
  }
  if (block.isError) {
    const text = (block.content ?? []).map(part => part?.text ?? '').join('')
    return <RawBody t={t} text={text || t('tool.failed')} />
  }
  const output = parseToolOutput(block)
  if (output.kind === 'empty') return <RawBody t={t} text={t('tool.emptyResult')} />
  if (output.kind === 'text') return <RawBody t={t} text={output.text} />

  const value = output.value
  const args = parseToolArgs(block)
  const name = props.toolName ?? block.name ?? ''

  if (name === 'knowledge_search') return <SearchBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} />
  if (name === 'knowledge_get') return <TraceBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} />
  if (name === 'ik_search') {
    if (Array.isArray(value.items)) return <SearchBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} />
    return <RawBody t={t} text={JSON.stringify(value, null, 2)} />
  }
  if (name === 'ik_iso_status') return <StatusBody t={t} value={value} />
  if (name === 'industry_knowledge') {
    if (args.action === 'search') return <SearchBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} />
    if (args.action === 'trace') return <TraceBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} />
    if (args.action === 'gaps') return <GapsBody t={t} value={value} openPanel={openPanel} />
    return <RawBody t={t} text={JSON.stringify(value, null, 2)} />
  }
  return <RawBody t={t} text={JSON.stringify(value, null, 2)} />
}
