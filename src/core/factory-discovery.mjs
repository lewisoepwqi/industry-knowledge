import { createArtifactStore } from './artifact-store.mjs'
import { findFactorySnapshot } from './factory-snapshot.mjs'
import { H } from './hashes.mjs'
import { scoreText, tokenize } from './search-match.mjs'
import { createSearchProvider } from '../providers/search.mjs'
import { verifyQuote } from '../providers/parser.mjs'
import { createFetchProvider } from '../providers/fetch.mjs'
import { recordLocatedEvidence } from '../providers/importer.mjs'
import { permitsEvidence, permitsLocalCopy } from './evidence-access.mjs'

function locate(parsed, question) {
  const tokens = tokenize(question)
  const passages = parsed.pages?.flatMap(page => page.lines.map((text, index) => ({
    text, excerpt: [page.lines[index - 1]?.slice(-160), text.slice(0, 500), text.length > 500 ? '' : page.lines[index + 1]?.slice(0, 160)]
      .filter(Boolean).join('\n'), locator: { kind: 'pdf', page: page.page },
  }))) ?? parsed.sections ?? []
  const ranked = passages.filter(row => row.text.trim().length >= 12)
    .map(row => ({ ...row, ...scoreText(tokens, row.text) }))
    .filter(row => row.matched.length >= 2)
    .sort((a, b) => b.score - a.score)
  const chosen = new Map()
  for (const row of ranked) {
    const location = row.locator.page ?? row.locator.paragraph_index
    if (!chosen.has(location)) chosen.set(location,
      { locator: row.locator, quote: row.excerpt ?? row.text.trim().slice(0, 500) })
    if (chosen.size === 5) break
  }
  return [...chosen.values()]
}

// An evidence match yields a candidate for the independent research/verifier
// path. Search relevance alone must never close a knowledge gap.
export async function discoverFactoryEvidence({ workspace, plan, policy, budget, searchTransport, fetchTransport, screen, signal, searchProviderName = 'controlled' }) {
  if (typeof screen !== 'function') throw new Error('取证需要段落语义筛选')
  if (!policy?.domains?.length || !permitsEvidence(policy.rights) || !permitsLocalCopy(policy.rights)) {
    throw new Error('取证需要已许可域及公开原件保存与引用权限')
  }
  const { db, runId, workspaceId } = workspace
  const artifactStore = createArtifactStore(workspace)
  const providers = { ...workspace, budget, allowlist: policy.domains }
  const searcher = createSearchProvider({ ...providers, transport: searchTransport, providerName: searchProviderName })
  const fetcher = createFetchProvider({ ...providers, artifactStore, transport: fetchTransport })
  const limits = plan.budget
  if (![limits.max_search_calls, limits.max_fetch_attempts].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('必须设置搜索与获取硬上限')
  }
  const open = plan.slots.filter(slot => !plan.gaps.slots.find(gap => gap.slotId === slot.slotId)?.sufficient)
  const rounds = []
  const seen = new Set()
  let attempts = 0
  let empty = 0

  const breadth = policy.coverage === 'all_domains'
  const firstByDomain = [...new Map(open.slice().reverse().map(slot => [slot.domain, slot])).values()].reverse()
  const slots = breadth ? firstByDomain : open
  const schedule = breadth ? [...slots, ...slots] : slots.flatMap(slot => [slot, slot])
  const lastBySlot = new Map()
  for (let index = 0; index < Math.min(breadth ? schedule.length : 4, limits.max_search_calls, schedule.length); index++) {
    signal?.throwIfAborted()
    if (attempts >= limits.max_fetch_attempts || (!breadth && empty >= 2)) break
    const slot = schedule[index]
    let query = slot.query
    if (lastBySlot.has(slot.slotId)) {
      const terms = policy.strategy === 'fixed' ? null : lastBySlot.get(slot.slotId)?.assessment?.followUpTerms
      query = terms?.length ? terms.slice(0, 2).join(' ') : slot.query + ' 年报 招股说明书'
    }
    query = 'site:' + policy.domains[index % policy.domains.length] + ' ' + query
    const checkpoint = 'art:discovery:' + H('factory_round', [workspaceId, runId, plan.inputHash, policy, index, 'semantic-screen-v2']).slice(7)
    let round
    if (db.prepare('SELECT 1 FROM stage_artifacts WHERE workspace_id=? AND run_id=? AND artifact_id=?')
      .get(workspaceId, runId, checkpoint)) {
      round = JSON.parse(artifactStore.getArtifact(checkpoint).payload)
      if (round.snapshotId) {
        const source = db.prepare(`SELECT s.rights_json,sn.rights_snapshot_json FROM snapshots sn
          JOIN sources s ON s.workspace_id=sn.workspace_id AND s.source_id=sn.source_id
          WHERE sn.workspace_id=? AND sn.snapshot_id=?`).get(workspaceId, round.snapshotId)
        if (!source || ![source.rights_json, source.rights_snapshot_json].every(
          value => permitsEvidence(JSON.parse(value)) && permitsLocalCopy(JSON.parse(value)))) {
          throw new Error('来源授权已变化，不能重放取证记录')
        }
      }
    } else {
      const { candidates, searchId } = await searcher.search({ query, round: index + 1 })
      const eligible = candidates.map(hit => {
        const url = new URL(hit.url)
        url.hash = ''
        return { ...hit, url: url.href }
      }).filter(hit => !seen.has(hit.url))
      const terms = tokenize(slot.question + ' ' + query)
      const ranked = eligible.map(hit => ({
        hit, score: scoreText(terms, hit.title).score + (/\.pdf$/i.test(new URL(hit.url).pathname) ? 4 : 0),
      }))
        .sort((a, b) => b.score - a.score)
      const selected = ranked[0]?.hit
      round = { query, searchId, slotId: slot.slotId, hits: candidates.length, selected: null, evidenceId: null }
      if (selected) {
        const url = new URL(selected.url)
        round.selected = { url: url.href, title: String(selected.title ?? '').slice(0, 120) }
        const sourceId = 'src:factory.' + H('factory_url', [workspaceId, url.href]).slice(7)
        const reusable = findFactorySnapshot({ db, workspaceId, artifactStore, url: url.href })
        round.reusedSnapshot = Boolean(reusable)
        round.sourceFamilyId = reusable?.sourceFamilyId ?? 'fam:host.' + url.hostname
        let snapshot
        try {
          snapshot = reusable ?? await fetcher.fetch({ sourceId, url: url.href, rightsSnapshot: policy.rights,
            sourceMeta: { sourceFamilyId: round.sourceFamilyId, independenceNote: '待核对发行主体与转载谱系' } })
        } catch (error) {
          if (!['PARSE_FAILED', 'DYNAMIC_PAGE_UNSUPPORTED', 'UNSUPPORTED_MIME', 'RESPONSE_TOO_LARGE'].includes(error.code) &&
              !Number.isInteger(error.httpStatus)) throw error
          round.rejection = error.code
        }
        round.snapshotId = snapshot?.snapshotId ?? null
        const passages = snapshot?.textAvailable && !snapshot.requiresVisualReview
          ? locate(snapshot.parsed, slot.question + ' ' + slot.query) : []
        if (passages.length) {
          const cover = snapshot.parsed.pages?.[0]
          const documentContext = cover?.text.slice(0, 1800) ?? snapshot.parsed.title ?? ''
          round.assessment = await screen({ slot, passages, documentContext, callKey: checkpoint + ':screen' })
          const issuer = round.assessment.issuerExcerpt?.trim()
          const locator = cover ? { kind: 'pdf', page: cover.page } : null
          const anchor = issuer && locator && verifyQuote(snapshot.parsed, locator, issuer)
          round.issuer = anchor?.matched ? { name: issuer, locator, quoteHash: anchor.normalizedQuoteHash } : null
          round.sourceIndependence = 'unreviewed'
          round.rawHash = snapshot.rawHash
        } else if (!round.rejection) {
          round.rejection = snapshot?.requiresVisualReview ? 'visual_review' : 'no_matching_passages'
        }
        const passage = passages[round.assessment?.passage]
        if (passage && round.assessment.disposition !== 'unrelated') {
          const evidence = recordLocatedEvidence({ db, workspaceId, runId, snapshot,
            locator: passage.locator, quote: passage.quote })
          round.evidenceId = evidence.evidenceId
        }
      }
      artifactStore.putArtifact({ artifactId: checkpoint, artifactType: 'factory_discovery_round', stage: 'researching',
        payload: JSON.stringify(round), producer: { role: 'researcher' } })
    }
    if (round.selected) {
      seen.add(round.selected.url)
      if (!round.reusedSnapshot) attempts++
    }
    empty = round.evidenceId ? 0 : empty + 1
    rounds.push(round)
    lastBySlot.set(slot.slotId, round)
  }
  return { authoritative: false, rounds, stop: !breadth && empty >= 2 ? 'two_rounds_without_evidence'
    : attempts >= limits.max_fetch_attempts ? 'fetch_limit' : open.length ? 'round_limit' : 'no_open_slots' }
}
