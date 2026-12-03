import { useState } from 'react'
import { evidencePagePath, evidencePdfPath, useJson } from './data.js'
import { highlightSegments } from './format.js'
import { Btn, Chip } from './ui.jsx'

export function EvidenceCard({ evidence, t }) {
  const [pageState, reloadPage] = useJson(evidence ? evidencePagePath(evidence.evidenceId) : '', { enabled: Boolean(evidence) })
  const [openPage, setOpenPage] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!evidence) return null
  const page = pageState.data
  const segments = highlightSegments(page?.pageText, evidence.quote)
  const verified = page?.verified === true
  const sourceUri = page?.uri || evidence.uri || ''
  const hasWebUri = /^https?:\/\//i.test(sourceUri)
  const sourceTitle = page?.sourceTitle || evidence.locator?.title || ''
  const copyQuote = () => {
    if (!evidence.quote || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return
    void navigator.clipboard.writeText(evidence.quote)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  return (
    <div className="ik-card">
      <div className="ik-detail-meta">
        <Chip tone={verified ? 'success' : 'warn'}>
          {verified ? t('evidence.verified') : pageState.loading ? t('evidence.checking') : t('evidence.unverified')}
        </Chip>
        <Chip>{evidence.relationship || t('evidence.binding')}</Chip>
        {sourceTitle ? <Chip title={sourceUri}>{sourceTitle}</Chip> : <span title={evidence.evidenceId}>{t('evidence.binding')}</span>}
      </div>
      <blockquote className="ik-quote">{evidence.quote}</blockquote>
      <div className="ik-detail-meta">
        {page?.locator?.page ? <Chip>{t('evidence.pageNo', { page: page.locator.page })}</Chip> : null}
        {verified ? null : pageState.loading ? null : <span className="ik-sub">{t('evidence.unverifiedHint')}</span>}
        <span className="ik-spacer" />
        {evidence.quote ? (
          <Btn ghost onClick={copyQuote}>
            {copied ? t('evidence.copied') : t('evidence.copyQuote')}
          </Btn>
        ) : null}
        {hasWebUri ? (
          <a className="ik-link" href={sourceUri} target="_blank" rel="noopener noreferrer" title={sourceUri}>
            {t('evidence.openSource')}
          </a>
        ) : null}
        {page?.pageText ? (
          <Btn ghost onClick={() => setOpenPage(value => !value)}>
            {openPage ? t('evidence.hidePage') : t('evidence.showPage')}
          </Btn>
        ) : null}
        {page?.hasPdfBlob ? (
          <a className="ik-link" href={evidencePdfPath(evidence.evidenceId)} target="_blank" rel="noopener noreferrer">
            {t('evidence.openPdf')}
          </a>
        ) : null}
      </div>
      {pageState.error ? <span className="ik-sub">{t('evidence.pageUnavailable')}</span> : null}
      {!pageState.error && openPage && segments ? (
        <p className="ik-page">
          {segments.map((segment, index) => segment.mark
            ? <mark key={index}>{segment.text}</mark>
            : <span key={index}>{segment.text}</span>)}
        </p>
      ) : null}
      {!pageState.error && openPage && page?.pageText && !segments ? <span className="ik-sub">{t('evidence.quoteNotFound')}</span> : null}
      {!pageState.error && openPage && !page?.pageText ? <span className="ik-sub">{t('evidence.pageMissing')}</span> : null}
      {pageState.error ? <Btn ghost onClick={reloadPage}>{t('common.retry')}</Btn> : null}
    </div>
  )
}