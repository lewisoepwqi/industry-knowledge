import { useEffect, useState } from 'react'
import { ClaimTab, ReviewControls } from './claimTab.jsx'
import { readArtifact, readAutoFollow, writeArtifactBinding, writeAutoFollow } from './surface.js'
import {
  ComparisonMatrixBody, DeliverableCardBody, DiffCardBody, JudgmentCardBody,
} from './toolViews.jsx'
import { Btn, Chip, Empty } from './ui.jsx'

export function ArtifactTabTitle({ t, useTabInfo }) {
  const info = typeof useTabInfo === 'function' ? useTabInfo() : null
  const artifact = readArtifact(info?.tab?.id)
  return <span>{artifact?.title || t('artifactTab.title')}</span>
}

function ResearchArtifact({ t, value, onOpenClaim, openPanel }) {
  const [decisions, setDecisions] = useState({})
  const claims = Array.isArray(value?.claims) ? value.claims : []
  const pending = claims.filter(claim => !decisions[claim.claimId]
    && claim.lifecycleStatus !== 'published' && claim.lifecycleStatus !== 'verified')
  return (
    <div className="ik-artifact-research">
      <p className="ik-sub">{t('artifactTab.reviewHint')}</p>
      {pending.length === 0 ? <span className="ik-sub">{t('artifactTab.reviewEmpty')}</span> : pending.map(claim => (
        <article key={claim.claimId} className="ik-artifact-review-row">
          <div className="ik-detail-meta">
            <Chip tone="warn">{t('status.pending_review')}</Chip>
          </div>
          <p className="ik-statement">{claim.statement}</p>
          <div className="ik-tool-actions">
            <Btn ghost onClick={() => onOpenClaim(claim)} title={claim.claimId}>{t('judgment.verifySource')}</Btn>
            <Btn ghost onClick={() => openPanel?.(claim.claimId)}>{t('tool.openPanel')}</Btn>
          </div>
          <ReviewControls t={t} claim={claim} onDecided={(_result, decision) => {
            setDecisions(previous => ({ ...previous, [claim.claimId]: decision }))
          }} />
        </article>
      ))}
      {claims.filter(claim => decisions[claim.claimId]).map(claim => (
        <div key={claim.claimId} className="ik-artifact-reviewed" role="status">
          <Chip tone={decisions[claim.claimId] === 'approve' ? 'success' : 'warn'}>
            {t(decisions[claim.claimId] === 'approve' ? 'review.approved' : 'review.rejected')}
          </Chip>
          <span className="ik-sub">{claim.statement}</span>
        </div>
      ))}
    </div>
  )
}

export function ArtifactTab({ t, useTabInfo, openClaim, openPanel }) {
  const info = typeof useTabInfo === 'function' ? useTabInfo() : null
  const tab = info?.tab ?? null
  const params = tab?.navigation?.params ?? {}
  const [stored] = useState(() => readArtifact(tab?.id))
  const artifact = params.kind && params.payload ? params : stored
  const [follow, setFollow] = useState(readAutoFollow)
  const [drill, setDrill] = useState(null)

  useEffect(() => {
    if (artifact?.kind) writeArtifactBinding(tab?.id, artifact)
  }, [tab?.id, artifact])

  useEffect(() => {
    setDrill(null)
  }, [artifact?.callId, artifact?.kind])

  if (!artifact?.kind) {
    return (
      <section className="ik-claimtab ik-artifact-tab" data-ik="artifact-tab">
        <Empty title={t('artifactTab.empty')} detail={t('artifactTab.emptyHint')} />
      </section>
    )
  }

  const value = artifact.payload
  const openInlineClaim = (claimOrId, releaseId = null) => {
    if (typeof claimOrId === 'string') {
      setDrill({ claimId: claimOrId, releaseId })
      return
    }
    if (claimOrId && typeof claimOrId.claimId === 'string') {
      setDrill({ claimId: claimOrId.claimId, releaseId: claimOrId.releaseId ?? null })
    }
  }
  const shared = { t, value, openClaim: openInlineClaim, openPanel }

  return (
    <section className="ik-claimtab ik-artifact-tab" data-ik="artifact-tab" data-artifact-kind={artifact.kind}>
      <div className="ik-artifact-toolbar">
        {drill ? (
          <Btn ghost icon="back" onClick={() => setDrill(null)}>{t('artifactTab.back')}</Btn>
        ) : <strong className="ik-artifact-heading">{artifact.title || t(`artifactTab.${artifact.kind}`)}</strong>}
        <span className="ik-spacer" />
        <label className="ik-check">
          <input type="checkbox" checked={follow} onChange={event => {
            setFollow(event.target.checked)
            writeAutoFollow(event.target.checked)
          }} />
          {t('artifactTab.autoFollow')}
        </label>
      </div>
      {drill ? (
        <ClaimTab t={t} openPanel={openPanel} claimId={drill.claimId} releaseId={drill.releaseId} />
      ) : (
        <div className="ik-artifact-body">
          {artifact.kind === 'comparison_matrix' ? <ComparisonMatrixBody {...shared} /> : null}
          {artifact.kind === 'deliverable_card' ? <DeliverableCardBody {...shared} /> : null}
          {artifact.kind === 'release_diff' ? (
            <section className="ik-artifact-diff">
              <h3 className="ik-section-title">{t('artifactTab.summary')}</h3>
              <DiffCardBody {...shared} />
            </section>
          ) : null}
          {artifact.kind === 'judgment_card' ? <JudgmentCardBody {...shared} /> : null}
          {artifact.kind === 'research_result' ? (
            <ResearchArtifact t={t} value={value} onOpenClaim={openInlineClaim} openPanel={openPanel} />
          ) : null}
        </div>
      )}
    </section>
  )
}
