import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClaimTab, ReviewControls } from './claimTab.jsx'
import { readArtifact, readAutoFollow, writeArtifactBinding, writeAutoFollow } from './surface.js'
import {
  ComparisonMatrixBody, DeliverableCardBody, DiffCardBody, JudgmentCardBody,
} from './toolViews.jsx'
import { Btn, Chip, Empty, Icon } from './ui.jsx'
import { api } from './data.js'
import { highlightSegments } from './format.js'
import {
  normalizeQueue, partitionQueue, planBatchApprove, queueProgress, nextFocusIndex, reviewCompletion, sourceLabel,
} from './reviewQueue.js'

export function ArtifactTabTitle({ t, useTabInfo }) {
  const info = typeof useTabInfo === 'function' ? useTabInfo() : null
  const artifact = readArtifact(info?.tab?.id)
  return <span>{artifact?.title || t('artifactTab.title')}</span>
}

/* ─── 核对台：逐条聚焦 + 原文对照 + 键盘流 + 批量签字 ─── */

function ReviewDesk({ t, value, onOpenClaim, openPanel, onReview }) {
  const items = useMemo(() => normalizeQueue(value?.claims), [value])
  const [decisions, setDecisions] = useState({})
  const [focusIdx, setFocusIdx] = useState(0)
  const [checkedIds, setCheckedIds] = useState(() => new Set(items.filter(i => i.quoteVerified).map(i => i.claimId)))
  const [evidencePages, setEvidencePages] = useState({})
  const [contextOpen, setContextOpen] = useState({})
  const [checking, setChecking] = useState(true)
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchError, setBatchError] = useState('')
  const [showNote, setShowNote] = useState(false)
  const [note, setNote] = useState('')
  const [singleBusy, setSingleBusy] = useState('')
  const [feedback, setFeedback] = useState('')
  const deskRef = useRef(null)

  // 启动时并发核验所有证据页，标记「原文已命中」并保留完整证据上下文
  useEffect(() => {
    const preVerified = new Set(items.filter(i => i.quoteVerified).map(i => i.claimId))
    if (items.length === 0) { setCheckedIds(preVerified); setEvidencePages({}); setChecking(false); return }
    let alive = true
    const controller = new AbortController()
    Promise.all(items.map(async item => {
      if (!item.evidenceId) return { claimId: item.claimId, verified: item.quoteVerified, page: null }
      try {
        const page = await api(`/api/ik/evidence/${encodeURIComponent(item.evidenceId)}/page`, controller.signal)
        return { claimId: item.claimId, verified: page?.verified === true, page }
      } catch {
        return { claimId: item.claimId, verified: item.quoteVerified, page: null }
      }
    })).then(results => {
      if (!alive) return
      const pages = {}
      const verifiedIds = []
      for (const r of results) {
        if (r.page) pages[r.claimId] = r.page
        if (r.verified) verifiedIds.push(r.claimId)
      }
      setEvidencePages(pages)
      setCheckedIds(new Set(verifiedIds))
      setChecking(false)
    })
    return () => { alive = false; controller.abort() }
  }, [items])

  // 反馈自动消失
  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(''), 2500)
    return () => clearTimeout(timer)
  }, [feedback])

  const progress = queueProgress(items, decisions)
  const { ready, attention } = partitionQueue(items, checkedIds)
  const pendingItems = items.filter(i => i.lifecycleStatus === 'pending_review' && !decisions[i.claimId])
  const focused = pendingItems[focusIdx] ?? pendingItems[0] ?? null
  const focusedPage = focused ? evidencePages[focused.claimId] ?? null : null
  const focusedQuote = focusedPage?.quote || focused?.quote || ''
  const focusedUri = focusedPage?.uri || focused?.sourceUrl || ''
  const focusedTitle = focusedPage?.sourceTitle || focused?.sourceTitle || ''
  const focusedSegments = highlightSegments(focusedPage?.pageText, focusedQuote)
  const isContextOpen = focused
    ? (contextOpen[focused.claimId] !== undefined ? contextOpen[focused.claimId] : Boolean(focusedSegments))
    : false

  // 焦点推进
  const advance = useCallback((direction = 1) => {
    const next = nextFocusIndex(items, decisions, focusIdx, direction)
    if (next !== null) setFocusIdx(next)
  }, [items, decisions, focusIdx])

  // 单条决策
  const decideSingle = async (decision) => {
    if (!focused || singleBusy || typeof onReview !== 'function') return
    setSingleBusy(decision)
    try {
      const result = await onReview({ claimIds: [focused.claimId], decision, note: note.trim(), requestKey: `web-review:${crypto.randomUUID()}` })
      setDecisions(prev => ({ ...prev, [focused.claimId]: decision }))
      setFeedback(t(decision === 'reject' ? 'review.rejected' : 'review.approved'))
      setNote('')
      setShowNote(false)
      advance(1)
    } catch (error) {
      setFeedback(String(error?.message ?? error))
    } finally {
      setSingleBusy('')
    }
  }

  // 跳过（不提交服务端，仅本地标记）
  const skip = () => {
    if (!focused) return
    setDecisions(prev => ({ ...prev, [focused.claimId]: 'skip' }))
    advance(1)
  }

  // 批量签字：只签「原文已命中」组
  const batchApprove = async () => {
    const ids = planBatchApprove(ready, decisions)
    if (ids.length === 0 || batchBusy || typeof onReview !== 'function') return
    setBatchBusy(true)
    setBatchError('')
    try {
      const result = await onReview({ claimIds: ids, decision: 'approve', note: '', requestKey: `web-review:${crypto.randomUUID()}` })
      setDecisions(prev => {
        const next = { ...prev }
        for (const id of ids) next[id] = 'approve'
        return next
      })
      setFeedback(t('review.batchApproved', { count: ids.length }))
    } catch (error) {
      setBatchError(String(error?.message ?? error))
    } finally {
      setBatchBusy(false)
    }
  }

  // 键盘快捷键
  useEffect(() => {
    const handler = (event) => {
      if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return
      if (event.key === 'a' || event.key === 'A') { event.preventDefault(); decideSingle('approve') }
      else if (event.key === 'r' || event.key === 'R') { event.preventDefault(); decideSingle('reject') }
      else if (event.key === 's' || event.key === 'S') { event.preventDefault(); skip() }
      else if (event.key === 'ArrowDown' || event.key === 'j') { event.preventDefault(); advance(1) }
      else if (event.key === 'ArrowUp' || event.key === 'k') { event.preventDefault(); advance(-1) }
      else if (event.key === 'n' || event.key === 'N') { event.preventDefault(); setShowNote(v => !v) }
    }
    const el = deskRef.current
    if (el) el.addEventListener('keydown', handler)
    return () => { if (el) el.removeEventListener('keydown', handler) }
  }, [focused, singleBusy, note, decisions, focusIdx])

  // 全部完成
  if (progress.remaining === 0 && progress.total > 0) {
    const completion = reviewCompletion(decisions)
    if (!completion.complete) {
      return (
        <div className="ik-desk-done" role="status">
          <Icon name="warning" size={24} />
          <strong>{t('review.deskIncomplete')}</strong>
          <span className="ik-sub">{t('review.deskSummary', completion)}</span>
        </div>
      )
    }
    return (
      <div className="ik-desk-done" role="status">
        <Icon name="check" size={24} />
        <strong>{t('review.deskDone')}</strong>
        <span className="ik-sub">{t('review.deskSummary', completion)}</span>
      </div>
    )
  }

  if (items.length === 0) {
    return <span className="ik-sub">{t('artifactTab.reviewEmpty')}</span>
  }

  return (
    <div className="ik-desk" ref={deskRef} tabIndex={-1} data-ik="review-desk">
      {/* 进度条 + 批量操作 */}
      <div className="ik-desk-header">
        <div className="ik-desk-progress">
          <span className="ik-desk-count">{progress.done}/{progress.total}</span>
          <div className="ik-bar"><div className="ik-bar-fill" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
        </div>
        {ready.length > 0 && !checking ? (
          <Btn disabled={typeof onReview !== 'function' || batchBusy} onClick={batchApprove}>
            {batchBusy ? t('review.submitting') : t('review.batchApprove', { count: planBatchApprove(ready, decisions).length })}
          </Btn>
        ) : null}
        {checking ? <span className="ik-sub">{t('review.checkingEvidence')}</span> : null}
      </div>
      {batchError ? <span className="ik-field-error" role="alert">{batchError}</span> : null}
      {feedback ? <span className="ik-review-feedback" role="status">{feedback}</span> : null}

      {/* 分组提示 */}
      {!checking && attention.length > 0 && ready.length > 0 ? (
        <p className="ik-sub ik-desk-hint">{t('review.partitionHint', { ready: ready.length, attention: attention.length })}</p>
      ) : null}

      {/* 聚焦卡片 */}
      {focused ? (
        <article className="ik-desk-card" data-claim-id={focused.claimId}>
          <div className="ik-detail-meta">
            <Chip tone={checkedIds.has(focused.claimId) ? 'success' : 'warn'}>
              {checkedIds.has(focused.claimId) ? t('evidence.verified') : t('evidence.unverified')}
            </Chip>
            {focused.sourceUrl ? (
              <a className="ik-link ik-desk-source" href={focused.sourceUrl} target="_blank" rel="noopener noreferrer">
                {sourceLabel(focused.sourceUrl)}
              </a>
            ) : null}
          </div>
          <p className="ik-statement ik-desk-statement">{focused.statement}</p>

          {/* 原文依据参考区：在签字前直接呈现引文、原网页链接与快照上下文 */}
          <div className="ik-desk-evidence">
            <div className="ik-detail-meta">
              <span className="ik-section-title">{t('review.sourceEvidence')}</span>
              {focusedTitle ? <Chip title={focusedUri}>{focusedTitle}</Chip> : null}
              <span className="ik-spacer" />
              {/^https?:\/\//i.test(focusedUri) ? (
                <a className="ik-link" href={focusedUri} target="_blank" rel="noopener noreferrer" title={focusedUri}>
                  {t('evidence.openSource')}
                </a>
              ) : null}
              {focusedPage?.pageText ? (
                <Btn ghost onClick={() => setContextOpen(prev => ({ ...prev, [focused.claimId]: !isContextOpen }))}>
                  {isContextOpen ? t('evidence.hidePage') : t('evidence.showPage')}
                </Btn>
              ) : null}
            </div>
            {focusedQuote ? <blockquote className="ik-quote">{focusedQuote}</blockquote> : null}
            {focusedPage?.pageText && isContextOpen ? (
              focusedSegments ? (
                <p className="ik-page">
                  {focusedSegments.map((segment, index) => segment.mark
                    ? <mark key={index}>{segment.text}</mark>
                    : <span key={index}>{segment.text}</span>)}
                </p>
              ) : (
                <>
                  <span className="ik-sub">{t('evidence.quoteNotFound')}</span>
                  <p className="ik-page">{focusedPage.pageText}</p>
                </>
              )
            ) : null}
            {!focusedPage?.pageText && !checking ? (
              <span className="ik-sub">{t('review.noSnapshotHint')}</span>
            ) : null}
          </div>

          {/* 操作区 */}
          <div className="ik-desk-actions">
            <Btn disabled={Boolean(singleBusy) || typeof onReview !== 'function'} onClick={() => decideSingle('approve')}>
              {singleBusy === 'approve' ? t('review.submitting') : t('review.approve')}
            </Btn>
            <Btn ghost disabled={Boolean(singleBusy) || typeof onReview !== 'function'} onClick={() => decideSingle('reject')}>
              {singleBusy === 'reject' ? t('review.submitting') : t('review.reject')}
            </Btn>
            <Btn ghost onClick={skip}>{t('review.skip')}</Btn>
            <span className="ik-spacer" />
            <Btn ghost onClick={() => onOpenClaim(focused)}>{t('judgment.verifySource')}</Btn>
            <Btn ghost iconOnly aria-label={t('review.note')} title={t('review.note')}
              onClick={() => setShowNote(v => !v)}>
              <Icon name="search" />
            </Btn>
          </div>
          {showNote ? (
            <input className="ik-input ik-review-note" value={note} maxLength={500}
              placeholder={t('artifactTab.reviewNote')} aria-label={t('review.note')}
              onChange={event => setNote(event.target.value)} autoFocus />
          ) : null}
          <div className="ik-desk-keys">
            <kbd>A</kbd> {t('review.approve')} · <kbd>R</kbd> {t('review.reject')} · <kbd>S</kbd> {t('review.skip')} · <kbd>↑↓</kbd> {t('review.navigate')} · <kbd>N</kbd> {t('review.note')}
          </div>
        </article>
      ) : null}

      {/* 已处理列表（折叠） */}
      {progress.done > 0 ? (
        <details className="ik-desk-history">
          <summary className="ik-sub">{t('review.historyToggle', { count: progress.done })}</summary>
          <div className="ik-tool-rows">
            {items.filter(i => decisions[i.claimId]).map(item => (
              <div key={item.claimId} className="ik-tool-row">
                <Chip tone={decisions[item.claimId] === 'approve' ? 'success' : decisions[item.claimId] === 'reject' ? 'error' : 'warn'}>
                  {t(decisions[item.claimId] === 'approve' ? 'review.approved' : decisions[item.claimId] === 'reject' ? 'review.rejected' : 'review.skipped')}
                </Chip>
                <span className="ik-tool-stmt">{item.statement.slice(0, 80)}</span>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  )
}

/* ─── ArtifactTab 主壳（保持原有产物路由不变） ─── */

export function ArtifactTab({ t, useTabInfo, openClaim, openPanel, onReview }) {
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
            <ReviewDesk t={t} value={value} onOpenClaim={openInlineClaim} openPanel={openPanel} onReview={onReview} />
          ) : null}
        </div>
      )}
    </section>
  )
}
