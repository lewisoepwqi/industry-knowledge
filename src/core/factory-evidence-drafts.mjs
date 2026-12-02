import { H } from './hashes.mjs'
import { normalizedExcerpt } from './factory-statistics.mjs'
import { verifyQuote } from '../providers/parser.mjs'

export const evidenceDraftFields = [
  'evidenceId', 'statement', 'subject', 'conditions', 'modality', 'sourceQuote', 'contextId', 'contextQuote', 'reason',
]

const modalities = ['reported', 'conditional', 'forecast', 'normative', 'uncertain']
export function validEvidenceDraft(row) {
  return evidenceDraftFields.every(key => typeof row?.[key] === 'string' && row[key].length <= 1800) &&
    ['evidenceId', 'statement', 'subject', 'conditions', 'sourceQuote', 'reason'].every(key => row[key].trim()) &&
    modalities.includes(row.modality) && Boolean(row.contextId.trim()) === Boolean(row.contextQuote.trim())
}

// Use nonempty, contiguous source excerpts. A locator is supplied by the
// original evidence records and can never be chosen by a model draft.
function reopens(quote, evidence) {
  if (normalizedExcerpt(quote).length < 12) return null
  const proof = verifyQuote({ fullText: evidence }, null, quote)
  return proof.matched ? proof.normalizedQuoteHash : null
}

function sourceAnchor(source, quote) {
  if (!source?.locator) return null
  const quoteHash = reopens(quote, source.quote)
  if (quoteHash) return { locator: source.locator, quote, quoteHash }
  if (source.locator.kind !== 'pdf') return null
  for (const block of source.groundedTextBlocks ?? []) {
    if (block.locator?.kind !== 'pdf' || block.locator.page !== source.locator.page ||
        !/^sha256:[a-f0-9]{64}$/.test(block.textHash ?? '') ||
        block.boxCentipoints?.length !== 4 || !block.boxCentipoints.every(Number.isSafeInteger)) continue
    const blockQuoteHash = reopens(quote, block.text)
    if (blockQuoteHash) return { locator: block.locator, quote, quoteHash: blockQuoteHash,
      boxCentipoints: block.boxCentipoints, textHash: block.textHash }
  }
  return null
}

export function collectEvidenceDrafts(proposals, evidence) {
  const sources = new Map(evidence.map(source => [source.evidenceId, source]))
  const drafts = new Map()
  const deferred = []
  for (const proposal of proposals ?? []) {
    if (!validEvidenceDraft(proposal)) continue
    const source = sources.get(proposal.evidenceId)
    const context = proposal.contextId ? source?.context?.find(item => item.id === proposal.contextId) : null
    const anchor = sourceAnchor(source, proposal.sourceQuote)
    const contextHash = context && reopens(proposal.contextQuote, context.quote)
    if (!anchor || !/^sha256:[a-f0-9]{64}$/.test(source.rawHash ?? '') ||
        (proposal.contextId && (!context?.locator || !contextHash))) {
      deferred.push({ evidenceId: proposal.evidenceId, reason: '待核草稿引文无法复开' })
      continue
    }
    const anchors = [anchor]
    if (context) anchors.push({ locator: context.locator, quote: proposal.contextQuote, quoteHash: contextHash })
    const { statement, subject, conditions, modality, reason } = proposal
    const id = 'draft:factory.' + H('factory_evidence_draft', [
      source.rawHash, anchors, normalizedExcerpt(subject), normalizedExcerpt(statement), normalizedExcerpt(conditions), modality,
    ]).slice(7)
    if (!drafts.has(id)) drafts.set(id, { id, evidenceId: source.evidenceId, rawHash: source.rawHash,
      statement, subject, conditions, modality, reason, anchors, reviewStatus: 'pending', publishable: false })
  }
  return { drafts: [...drafts.values()], deferred }
}
