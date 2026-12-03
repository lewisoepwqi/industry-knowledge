import { useEffect, useState } from 'react'
import { api } from './data.js'
import { coverageCards, parseToolArgs, parseToolOutput, truncate } from './format.js'
import { Btn, Chip } from './ui.jsx'
import { markArtifactAutoOpened, readAutoFollow, wasArtifactAutoOpened } from './surface.js'

export function artifactForResult(name, value) {
  if (name === 'render_comparison_matrix') return { kind: 'comparison_matrix', title: value?.title, value }
  if (name === 'render_deliverable_card') return { kind: 'deliverable_card', title: value?.title, value }
  if (name === 'knowledge_research' && value?.mode === 'execute') return { kind: 'research_result', title: null, value }
  if (name === 'knowledge_diff' && Number(value?.counts?.total ?? 0) > 0) return { kind: 'release_diff', title: null, value }
  if (name === 'render_judgment_card' && readAutoFollow()) return { kind: 'judgment_card', title: null, value }
  return null
}

const STATUS_TONE = {
  verified: 'success',
  pending_review: 'warn',
  disputed: 'error',
  inference_only: 'brand',
  gap: 'warn',
  stale: 'warn',
}

function ResultFrame({ t, title, children, actions }) {
  return (
    <div className="ik-tool" data-ik="tool-card">
      <div className="ik-toolhead">{title}</div>
      {children}
      {actions ? <div className="ik-tool-actions">{actions}</div> : null}
    </div>
  )
}

function OpenArtifactButton({ t, artifact, openArtifact }) {
  if (!openArtifact) return null
  return <Btn onClick={() => openArtifact(artifact)}>{t('tool.openArtifact')}</Btn>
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
      title={<><span>{t('tool.search')}</span><span className="ik-sub">{t('tool.hits', { count: items.length })}</span></>}
      actions={<PanelButton t={t} openPanel={openPanel} />}
    >
      {items.length === 0 ? <span className="ik-sub">{t('tool.noHits')}</span> : (
        <div className="ik-tool-rows">
          {items.slice(0, 8).map(item => (
            <div key={item.claimId} className="ik-tool-row">
              <div className="ik-tool-row-main">
                {item.statement ? <span className="ik-tool-stmt">{truncate(item.statement, 110)}</span> : null}
                <span className="ik-detail-meta">
                  {(item.matchedEntities ?? []).map(entity => (
                    <Chip key={entity.entityId} tone="brand">{entity.canonicalName}</Chip>
                  ))}
                  {item.lifecycleStatus === 'pending_review'
                    ? <Chip tone="warn">{t('status.pending_review')}</Chip>
                    : null}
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
      title={<><span>{t('tool.trace')}</span></>}
      actions={<PanelButton t={t} claimId={value?.claimId} openPanel={openPanel} />}
    >
      {statement ? <p className="ik-statement">{statement}</p> : <span className="ik-sub">{t('tool.noStatement')}</span>}
      <div className="ik-detail-meta">
        <Chip>{t('detail.evidence', { count: evidence.length })}</Chip>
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

export function JudgmentCardBody({ t, value, openClaim, openPanel, inputActions, openArtifact, callId }) {
  const [copiedGap, setCopiedGap] = useState('')
  const status = value?.status ?? 'pending_review'
  const claims = Array.isArray(value?.claims) ? value.claims : []
  const gaps = Array.isArray(value?.gaps) ? value.gaps : []
  const limitations = Array.isArray(value?.limitations) ? value.limitations : []
  const evidenceCount = value?.evidenceSummary?.totalBindings ?? 0
  const scopeSummary = value?.scope?.summary ?? ''
  const notApplicable = value?.scope?.notApplicableNote ?? ''

  const triggerResearch = prompt => {
    if (!prompt) return
    if (typeof inputActions?.setDraft === 'function') {
      inputActions.setDraft(prompt)
      if (typeof inputActions?.submit === 'function') inputActions.submit()
      return
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(prompt)
      setCopiedGap(prompt)
      setTimeout(() => setCopiedGap(''), 2000)
    }
  }

  return (
    <ResultFrame
      t={t}
      title={(
        <>
          <span>{t('judgment.title')}</span>
          <Chip tone={STATUS_TONE[status] ?? 'warn'}>{t(`status.${status}`)}</Chip>
          {value?.statusDowngradedFrom ? (
            <span className="ik-sub">{t('judgment.downgraded')}</span>
          ) : null}
        </>
      )}
      actions={(
        <>
          <OpenArtifactButton t={t} openArtifact={openArtifact} artifact={{ kind: 'judgment_card', title: t('judgment.title'), value, callId }} />
          <PanelButton t={t} claimId={claims[0]?.claimId} openPanel={openPanel} />
        </>
      )}
    >
      <p className="ik-statement">{value?.conclusion ?? t('tool.noStatement')}</p>

      <div className="ik-detail-meta">
        {scopeSummary ? <Chip tone="brand">{scopeSummary}</Chip> : null}
        <Chip>{t('detail.evidence', { count: evidenceCount })}</Chip>
      </div>
      {notApplicable ? <p className="ik-sub">{notApplicable}</p> : null}

      {claims.length > 0 ? (
        <div className="ik-tool-rows">
          {claims.map(claim => (
            <div key={claim.claimId} className="ik-tool-row">
              <div className="ik-tool-row-main">
                {claim.statement ? <span className="ik-tool-stmt">{truncate(claim.statement, 100)}</span> : null}
                <span className="ik-detail-meta">
                  {claim.lifecycleStatus === 'pending_review'
                    ? <Chip tone="warn">{t('status.pending_review')}</Chip>
                    : <Chip tone="success">{t('status.verified')}</Chip>}
                  <Chip>{t('detail.evidence', { count: claim.evidenceCount ?? 0 })}</Chip>
                </span>
              </div>
              <Btn ghost onClick={() => openClaim(claim.claimId, claim.releaseId)} title={claim.claimId}>
                {t('judgment.verifySource')}
              </Btn>
            </div>
          ))}
        </div>
      ) : null}

      {limitations.length > 0 ? (
        <ul className="ik-judgment-list">
          {limitations.map((item, idx) => <li key={idx} className="ik-sub">{item}</li>)}
        </ul>
      ) : null}

      {gaps.length > 0 ? (
        <div className="ik-judgment-gaps">
          {gaps.map((gap, idx) => {
            const prompt = gap.suggestedPrompt || t('judgment.defaultPrompt', { gap: gap.description })
            return (
              <div key={idx} className="ik-tool-row">
                <span className="ik-tool-stmt">{gap.description}</span>
                <Btn ghost onClick={() => triggerResearch(prompt)}>
                  {copiedGap === prompt ? t('judgment.copiedPrompt') : t('judgment.fillGap')}
                </Btn>
              </div>
            )
          })}
        </div>
      ) : null}
    </ResultFrame>
  )
}

function ResearchProgressBody({ t, phase, requestKey }) {
  const [progress, setProgress] = useState(null)

  useEffect(() => {
    if (phase !== 'start') return undefined
    let alive = true
    let timer = null
    const poll = () => {
      const controller = new AbortController()
      api(requestKey ? `/api/ik/runs/active?requestKey=${encodeURIComponent(requestKey)}` : '/api/ik/runs/active', controller.signal)
        .then(data => { if (alive) setProgress(data) })
        .catch(() => {})
    }
    poll()
    timer = setInterval(poll, 1500)
    return () => {
      alive = false
      if (timer) clearInterval(timer)
    }
  }, [phase, requestKey])

  const stages = ['planning', 'discovering', 'compiling', 'verifying', 'persisting']
  const stage = progress?.stage && progress.stage !== 'idle' ? progress.stage : 'planning'
  const current = stage === 'completed' ? stages.length : Math.max(0, stages.indexOf(stage))
  return (
    <ResultFrame
      t={t}
      title={<><span>{t('research.runningTitle')}</span><Chip tone="brand">{t(`research.stage.${stage}`)}</Chip></>}
    >
      {progress?.question ? <p className="ik-sub">{progress.question}</p> : null}
      <ol className="ik-research-steps" aria-label={t('research.runningTitle')}>
        {stages.map((key, index) => (
          <li key={key} data-state={index < current ? 'done' : index === current ? 'current' : 'pending'}>
            <span className="ik-research-dot" aria-hidden="true" />
            <span>{t(`research.stage.${key}`)}</span>
          </li>
        ))}
      </ol>
      <span className="ik-sub" role="status">{t('research.runningHint')}</span>
    </ResultFrame>
  )
}

function ResearchPreviewBody({ t, value, inputActions }) {
  const [copied, setCopied] = useState(false)
  const steps = Array.isArray(value?.steps) ? value.steps : []
  const confirmPrompt = value?.confirmPrompt || ''
  const confirmRun = () => {
    if (!confirmPrompt) return
    if (typeof inputActions?.setDraft === 'function') {
      inputActions.setDraft(confirmPrompt)
      if (typeof inputActions?.submit === 'function') inputActions.submit()
      return
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(confirmPrompt)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }
  }
  return (
    <ResultFrame
      t={t}
      title={(
        <>
          <span>{t('research.previewTitle')}</span>
          <Chip tone="warn">{t('research.noAutoPublish')}</Chip>
        </>
      )}
      actions={confirmPrompt ? (
        <Btn onClick={confirmRun}>
          {copied ? t('judgment.copiedPrompt') : t('research.confirmStart')}
        </Btn>
      ) : null}
    >
      <p className="ik-statement">{value?.question}</p>
      <div className="ik-detail-meta">
        {value?.scopeSummary ? <Chip tone="brand">{value.scopeSummary}</Chip> : null}
        {value?.estimatedDuration ? <Chip>{value.estimatedDuration}</Chip> : null}
        <Chip>{t('research.existingHits', { count: value?.existingHitsCount ?? 0 })}</Chip>
      </div>
      {steps.length > 0 ? (
        <ul className="ik-judgment-list">
          {steps.map((step, idx) => <li key={idx} className="ik-sub">{step}</li>)}
        </ul>
      ) : null}
    </ResultFrame>
  )
}

export function ResearchResultBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const claims = Array.isArray(value?.claims) ? value.claims : []
  return (
    <ResultFrame
      t={t}
      title={(
        <>
          <span>{t('research.doneTitle')}</span>
          <Chip tone="warn">{t('status.pending_review')}</Chip>
          <Chip>{t('research.persistedCount', { count: value?.persistedCount ?? claims.length })}</Chip>
        </>
      )}
      actions={(
        <>
          <OpenArtifactButton t={t} openArtifact={openArtifact} artifact={{ kind: 'research_result', title: t('research.doneTitle'), value, callId }} />
          <PanelButton t={t} claimId={claims[0]?.claimId} openPanel={openPanel} />
        </>
      )}
    >
      {claims.length === 0 ? <span className="ik-sub">{t('tool.noHits')}</span> : (
        <div className="ik-tool-rows">
          {claims.map(claim => (
            <div key={claim.claimId} className="ik-tool-row">
              <div className="ik-tool-row-main">
                {claim.statement ? <span className="ik-tool-stmt">{truncate(claim.statement, 100)}</span> : null}
              </div>
              <ClaimButton t={t} claimId={claim.claimId} releaseId={null} openClaim={openClaim} />
            </div>
          ))}
        </div>
      )}
    </ResultFrame>
  )
}

export function ComparisonMatrixBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const [copiedMd, setCopiedMd] = useState(false)
  const dimensions = Array.isArray(value?.dimensions) ? value.dimensions : []
  const rows = Array.isArray(value?.rows) ? value.rows : []
  const copyMarkdown = () => {
    if (!value?.markdown || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return
    void navigator.clipboard.writeText(value.markdown)
    setCopiedMd(true)
    setTimeout(() => setCopiedMd(false), 1800)
  }
  return (
    <ResultFrame
      t={t}
      title={(
        <>
          <span>{value?.title || t('matrix.title')}</span>
          <Chip>{t('matrix.rows', { count: rows.length })}</Chip>
        </>
      )}
      actions={(
        <>
          {value?.markdown ? (
            <Btn ghost onClick={copyMarkdown}>
              {copiedMd ? t('evidence.copied') : t('matrix.copyMarkdown')}
            </Btn>
          ) : null}
          <OpenArtifactButton t={t} openArtifact={openArtifact} artifact={{ kind: 'comparison_matrix', title: value?.title || t('matrix.title'), value, callId }} />
          <PanelButton t={t} openPanel={openPanel} />
        </>
      )}
    >
      {value?.summary ? <p className="ik-sub">{value.summary}</p> : null}
      <div className="ik-matrix-wrap">
        <table className="ik-matrix">
          <thead>
            <tr>
              <th>{t('matrix.entityCol')}</th>
              {dimensions.map(dim => <th key={dim}>{dim}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const byDim = new Map((row.cells ?? []).map(c => [c.dimension, c]))
              return (
                <tr key={row.entity}>
                  <td className="ik-matrix-entity">{row.entity}</td>
                  {dimensions.map(dim => {
                    const cell = byDim.get(dim)
                    if (!cell) return <td key={dim}>—</td>
                    return (
                      <td key={dim}>
                        <div className="ik-matrix-cell">
                          <Chip tone={STATUS_TONE[cell.status] ?? 'warn'}>{t(`status.${cell.status}`)}</Chip>
                          <span>{cell.value}</span>
                          {Array.isArray(cell.claims) && cell.claims.length > 0 ? (
                            <span className="ik-matrix-refs">
                              {cell.claims.map(c => (
                                <Btn key={c.claimId} ghost onClick={() => openClaim(c.claimId, c.releaseId)} title={c.claimId}>
                                  {t('judgment.verifySource')}
                                </Btn>
                              ))}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </ResultFrame>
  )
}

export function DiffCardBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const counts = value?.counts ?? {}
  const changes = Array.isArray(value?.changes) ? value.changes : []
  const changeTone = type => (type === 'disputed' || type === 'retracted' ? 'error' : type === 'revised' ? 'brand' : 'success')
  return (
    <ResultFrame
      t={t}
      title={(
        <>
          <span>{t('diff.title')}</span>
          <Chip>{t('diff.versionChange')}</Chip>
        </>
      )}
      actions={(
        <>
          <OpenArtifactButton t={t} openArtifact={openArtifact} artifact={{ kind: 'release_diff', title: t('diff.title'), value, callId }} />
          <PanelButton t={t} openPanel={openPanel} />
        </>
      )}
    >
      <p className="ik-statement">{value?.impactSummary ?? ''}</p>
      <div className="ik-detail-meta">
        <Chip tone="error">{t('diff.disputed', { count: counts.disputed ?? 0 })}</Chip>
        <Chip tone="warn">{t('diff.retracted', { count: counts.retracted ?? 0 })}</Chip>
        <Chip tone="brand">{t('diff.revised', { count: counts.revised ?? 0 })}</Chip>
        <Chip tone="success">{t('diff.added', { count: counts.added ?? 0 })}</Chip>
        {value?.pendingClaimsCount > 0 ? (
          <Chip tone="warn">{t('header.chipPending', { count: value.pendingClaimsCount })}</Chip>
        ) : null}
      </div>
      {changes.length > 0 ? (
        <div className="ik-tool-rows">
          {changes.slice(0, 10).map(item => (
            <div key={`${item.changeType}:${item.claimId}`} className="ik-tool-row">
              <div className="ik-tool-row-main">
                <span className="ik-detail-meta">
                  <Chip tone={changeTone(item.changeType)}>{t(`diff.type.${item.changeType}`)}</Chip>
                </span>
                {item.changeType === 'revised' && item.previousStatement ? (
                  <span className="ik-tool-stmt">{`${truncate(item.previousStatement, 60)} → ${truncate(item.currentStatement, 80)}`}</span>
                ) : item.statement ? (
                  <span className="ik-tool-stmt">{truncate(item.statement, 110)}</span>
                ) : null}
              </div>
              <ClaimButton t={t} claimId={item.claimId} releaseId={item.releaseId} openClaim={openClaim} />
            </div>
          ))}
        </div>
      ) : null}
    </ResultFrame>
  )
}

export function DeliverableCardBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const [copiedMd, setCopiedMd] = useState(false)
  const items = Array.isArray(value?.items) ? value.items : []
  const counts = value?.counts ?? {}
  const copyMarkdown = () => {
    if (!value?.markdown || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return
    void navigator.clipboard.writeText(value.markdown)
    setCopiedMd(true)
    setTimeout(() => setCopiedMd(false), 1800)
  }
  const tagTone = tag => (tag === '[知识]' ? 'success' : tag === '[推理]' ? 'brand' : 'warn')
  return (
    <ResultFrame
      t={t}
      title={(
        <>
          <span>{value?.title || t('deliverable.title')}</span>
          <Chip tone="success">{t('deliverable.kCount', { count: counts.knowledge ?? 0 })}</Chip>
          <Chip tone="brand">{t('deliverable.iCount', { count: counts.inference ?? 0 })}</Chip>
          <Chip tone="warn">{t('deliverable.gCount', { count: counts.gap ?? 0 })}</Chip>
        </>
      )}
      actions={(
        <>
          {value?.markdown ? (
            <Btn ghost onClick={copyMarkdown}>
              {copiedMd ? t('evidence.copied') : t('deliverable.copyMarkdown')}
            </Btn>
          ) : null}
          <OpenArtifactButton t={t} openArtifact={openArtifact} artifact={{ kind: 'deliverable_card', title: value?.title || t('deliverable.title'), value, callId }} />
          <PanelButton t={t} openPanel={openPanel} />
        </>
      )}
    >
      {value?.clientContext ? <p className="ik-sub">{value.clientContext}</p> : null}
      <div className="ik-tool-rows">
        {items.map((item, idx) => (
          <div key={idx} className="ik-tool-row">
            <div className="ik-tool-row-main">
              <span className="ik-detail-meta">
                <Chip tone={tagTone(item.tag)}>{item.tag}</Chip>
                {item.pendingReview ? <Chip tone="warn">{t('status.pending_review')}</Chip> : null}
              </span>
              <span className="ik-tool-stmt">{item.text}</span>
              {item.interviewQuestion ? (
                <span className="ik-sub">{t('deliverable.interviewQ', { q: item.interviewQuestion })}</span>
              ) : null}
            </div>
            {Array.isArray(item.claims) && item.claims.length > 0 ? (
              <ClaimButton t={t} claimId={item.claims[0].claimId} releaseId={item.claims[0].releaseId} openClaim={openClaim} />
            ) : null}
          </div>
        ))}
      </div>
    </ResultFrame>
  )
}

export function ToolView({ t, openClaim, openPanel, openArtifact, ...props }) {
  const phase = props.phase ?? 'unknown'
  const block = props.block ?? {}
  const callId = props.callId ?? block.callId ?? null
  const output = parseToolOutput(block)
  const name = props.toolName ?? block.name ?? ''
  const value = output.kind === 'object' ? output.value : null

  useEffect(() => {
    if (phase !== 'result' || block.isError || !openArtifact) return
    const artifact = artifactForResult(name, value)
    if (!artifact) return
    const key = callId || `${name}:${JSON.stringify(value).slice(0, 80)}`
    if (wasArtifactAutoOpened(key)) return
    const result = openArtifact({ ...artifact, payload: value, callId })
    if (result?.ok) markArtifactAutoOpened(key)
  }, [phase, block.isError, name, value, callId, openArtifact])

  if (phase !== 'result') {
    if ((props.toolName ?? block.name) === 'knowledge_research' && phase === 'start') {
      return <ResearchProgressBody t={t} phase={phase} requestKey={block.args?.requestKey ?? null} />
    }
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
  if (output.kind === 'empty') return <RawBody t={t} text={t('tool.emptyResult')} />
  if (output.kind === 'text') return <RawBody t={t} text={output.text} />

  const args = parseToolArgs(block)

  if (name === 'render_judgment_card') {
    return <JudgmentCardBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} openArtifact={openArtifact} callId={callId} inputActions={props.inputActions} />
  }
  if (name === 'render_comparison_matrix') {
    return <ComparisonMatrixBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} openArtifact={openArtifact} callId={callId} />
  }
  if (name === 'knowledge_diff') {
    return <DiffCardBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} openArtifact={openArtifact} callId={callId} />
  }
  if (name === 'render_deliverable_card') {
    return <DeliverableCardBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} openArtifact={openArtifact} callId={callId} />
  }
  if (name === 'knowledge_research') {
    if (value?.mode === 'preview') return <ResearchPreviewBody t={t} value={value} inputActions={props.inputActions} />
    return <ResearchResultBody t={t} value={value} openClaim={openClaim} openPanel={openPanel} openArtifact={openArtifact} callId={callId} />
  }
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
