import { containsExcerpt, matchesFactoryScope } from './factory-statistics.mjs'

const BOUNDARY_HEADING = /reporting boundary|reporting scope|about this report|principal activities|corporate profile|公司简介|公司簡介|报告范围|報告範圍|报告边界|報告邊界/i
const TOC_HEADING = /table of contents|what['’]s\s+inside|contents\b/i
const MAX_OVERVIEW_PAGES = 12
const MAX_BOUNDARY_PAGES = 3
const MAX_CHARS_PER_PAGE = 900
const MAX_TOC_CHARS_PER_PAGE = 300
const MAX_PROFILE_CHARS = 11500
const MAX_ALIAS_SNIPPETS = 4
const MAX_ALIAS_BUDGET = 1200
const MAX_SCOPE_SCAN_PAGES = 25
const MAX_SCOPE_SNIPPETS = 3
const MAX_SCOPE_BUDGET = 1100

const BUSINESS_CUE_RE = /\b(?:group|company|subsidiar(?:y|ies)|provider|manufacturer|business|principal|core activit(?:y|ies)|operat(?:ing|ions))\b|主营|主營|业务|業務|子公司|集团|集團|本公司/i
const PAREN_GROUP_RE = /\(([^()\n]{2,80})\)|（([^（）\n]{2,80})）/gu
const QUOTED_TERM_RE = /[“"‘']([^”"’'()\n]{2,30})[”"’']/gu

const GENERIC_ISSUER_STOPWORDS = new Set([
  'ltd', 'limited', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company',
  'bhd', 'berhad', 'sdn', 'pte', 'plc', 'llc', 'group', 'holdings', 'holding',
  'international', 'global', 'technology', 'technologies', 'electronics', 'electronic',
  'electric', 'semiconductor', 'semiconductors', 'microelectronics', 'manufacturing',
  'industrial', 'industries', 'public', '股份', '有限', '公司', '集团', '控股', '科技', '电子', '半导体',
])

const ALIAS_DEF_RE = /\(\s*(?:hereinafter\s+referred\s+to\s+as\s+|collectively\s+known\s+as\s+|the\s+)?[“"‘'][^”"’'()\n]{2,36}[”"’'][^)\n]{0,40}\)|（[^）\n]{0,12}(?:以下简称|以下簡稱|简称|簡稱|[“"‘'][^”"’'（）\n]{2,24}[”"’'])[^）\n]{0,24}）|(?:hereinafter\s+referred\s+to\s+as|collectively\s+known\s+as|referred\s+to\s+as|简称|簡稱)[^.\n。]{1,80}/giu

const nonblank = value => typeof value === 'string' && value.trim().length > 0

const compactLayoutText = text => String(text ?? '')
  .replace(/[ \t]{2,}/g, ' ')
  .replace(/\n{3,}/g, '\n\n')
  .trim()

function extractIssuerTokens(issuerName) {
  const raw = String(issuerName ?? '').match(/[A-Za-z0-9]{3,}|[\p{Script=Han}]{2,}/gu) ?? []
  const filtered = raw.filter(token => !GENERIC_ISSUER_STOPWORDS.has(token.toLowerCase()))
  return (filtered.length ? filtered : raw).map(token => token.toLowerCase())
}

function collectAliasDefinitionSnippets(pages, issuerName) {
  const tokens = extractIssuerTokens(issuerName)
  if (!tokens.length) return []
  const snippets = []
  const seenPages = new Set()
  for (const page of pages) {
    if (!page || seenPages.has(page.page) || !nonblank(page.text)) continue
    const compacted = compactLayoutText(page.text)
    for (const match of compacted.matchAll(ALIAS_DEF_RE)) {
      const before = compacted.slice(Math.max(0, match.index - 80), match.index + match[0].length).toLowerCase()
      if (!tokens.some(token => before.includes(token))) continue
      const start = Math.max(0, match.index - 100)
      const end = Math.min(compacted.length, match.index + match[0].length + 120)
      seenPages.add(page.page)
      snippets.push({ page: page.page, text: compacted.slice(start, end) })
      break
    }
    if (snippets.length >= MAX_ALIAS_SNIPPETS) break
  }
  return snippets
}

function expandParentheticalAliases(quote, issuerName) {
  const tokens = extractIssuerTokens(issuerName)
  if (!tokens.length || !nonblank(quote)) return []
  const extra = []
  for (const match of quote.matchAll(PAREN_GROUP_RE)) {
    const before = quote.slice(Math.max(0, match.index - 80), match.index).toLowerCase()
    if (!tokens.some(token => before.includes(token))) continue
    const inner = match[1] ?? match[2] ?? ''
    for (const quoted of inner.matchAll(QUOTED_TERM_RE)) {
      const term = quoted[1].trim()
      if (term.length >= 2 && term.length <= 40) extra.push(term)
    }
  }
  return extra
}

function collectScopeBusinessSnippets(pages, { issuerName, targetScope } = {}) {
  const terms = (targetScope?.terms ?? []).filter(nonblank)
  if (!terms.length) return []
  const tokens = extractIssuerTokens(issuerName)
  const snippets = []
  const seenPages = new Set()
  for (const page of pages.slice(0, MAX_SCOPE_SCAN_PAGES)) {
    if (!page || seenPages.has(page.page) || !nonblank(page.text)) continue
    const compacted = compactLayoutText(page.text)
    const lower = compacted.toLowerCase()
    for (const term of terms) {
      const idx = lower.indexOf(term.toLowerCase())
      if (idx < 0) continue
      const start = Math.max(0, idx - 140)
      const end = Math.min(compacted.length, idx + term.length + 180)
      const win = compacted.slice(start, end)
      if (!BUSINESS_CUE_RE.test(win) && !tokens.some(token => win.toLowerCase().includes(token))) continue
      seenPages.add(page.page)
      snippets.push({ page: page.page, text: win })
      break
    }
    if (snippets.length >= MAX_SCOPE_SNIPPETS) break
  }
  return snippets
}

const profileSchema = {
  type: 'object',
  required: ['aliases', 'businessActivities', 'reportingBoundaries'],
  additionalProperties: false,
  properties: {
    aliases: {
      type: 'array',
      items: {
        type: 'object',
        required: ['alias', 'page', 'quote'],
        additionalProperties: false,
        properties: {
          alias: { type: 'string' },
          page: { type: 'integer' },
          quote: { type: 'string' },
        },
      },
    },
    businessActivities: {
      type: 'array',
      items: {
        type: 'object',
        required: ['summary', 'page', 'quote'],
        additionalProperties: false,
        properties: {
          summary: { type: 'string' },
          page: { type: 'integer' },
          quote: { type: 'string' },
        },
      },
    },
    reportingBoundaries: {
      type: 'array',
      items: {
        type: 'object',
        required: ['scope', 'sites', 'page', 'quote'],
        additionalProperties: false,
        properties: {
          scope: { type: 'string' },
          sites: { type: 'array', items: { type: 'string' } },
          page: { type: 'integer' },
          quote: { type: 'string' },
        },
      },
    },
  },
}

/**
 * Select deterministic overview, reporting-boundary, and cross-page alias definition
 * pages from a parsed PDF within a fixed character budget for single-call document profiling.
 */
export function selectProfilePages(pages, { issuerName, targetScope } = {}) {
  const selected = []
  const seen = new Set()
  let totalChars = 0

  const addPage = page => {
    if (!page || seen.has(page.page) || !nonblank(page.text)) return false
    const compacted = compactLayoutText(page.text)
    if (!compacted) return false
    const isToc = TOC_HEADING.test(compacted.slice(0, 400))
    const text = compacted.slice(0, isToc ? MAX_TOC_CHARS_PER_PAGE : MAX_CHARS_PER_PAGE)
    if (totalChars + text.length > MAX_PROFILE_CHARS && selected.length > 0) return false
    seen.add(page.page)
    selected.push({ page: page.page, text })
    totalChars += text.length
    return true
  }

  for (const page of pages.slice(0, MAX_OVERVIEW_PAGES)) addPage(page)
  let boundaryCount = 0
  for (const page of pages.slice(MAX_OVERVIEW_PAGES)) {
    if (boundaryCount >= MAX_BOUNDARY_PAGES) break
    const compacted = compactLayoutText(page?.text)
    if (compacted && BOUNDARY_HEADING.test(compacted) && addPage(page)) boundaryCount++
  }

  const appendSnippets = (snippets, maxBudget) => {
    let used = 0
    for (const snippet of snippets) {
      if (selected.some(entry => entry.page === snippet.page && containsExcerpt(entry.text, snippet.text))) continue
      if (used + snippet.text.length > maxBudget) break
      selected.push({ page: snippet.page, text: snippet.text })
      used += snippet.text.length
    }
  }

  if (nonblank(issuerName)) {
    appendSnippets(collectAliasDefinitionSnippets(pages, issuerName), MAX_ALIAS_BUDGET)
  }
  if (targetScope?.terms?.length) {
    appendSnippets(collectScopeBusinessSnippets(pages, { issuerName, targetScope }), MAX_SCOPE_BUDGET)
  }

  return selected
}

/**
 * Extract and physically verify document-level issuer aliases, principal business
 * activities, and reporting boundaries in a single model call per PDF.
 */
export async function extractDocumentProfile({ pages, issuerName, targetScope, executor, parent, signal, callKey, timeoutMs = 100000 }) {
  const selected = selectProfilePages(pages, { issuerName, targetScope })
  if (!selected.length || !nonblank(issuerName)) {
    return { aliases: [], businessActivities: [], reportingBoundaries: [] }
  }
  const pageByNumber = new Map(pages.map(p => [p.page, p.text ?? '']))
  const { structured } = await executor.invoke({
    role: 'compiler',
    presetId: 'ik-researcher',
    parent,
    signal,
    callKey: callKey + ':document-profile',
    timeoutMs,
    outputSchema: profileSchema,
    schemaValidate: value =>
      Array.isArray(value?.aliases) && value.aliases.length <= 16 &&
      Array.isArray(value?.businessActivities) && value.businessActivities.length <= 12 &&
      Array.isArray(value?.reportingBoundaries) && value.reportingBoundaries.length <= 12 &&
      value.aliases.every(item => nonblank(item?.alias) && Number.isInteger(item?.page) && nonblank(item?.quote)) &&
      value.businessActivities.every(item => nonblank(item?.summary) && Number.isInteger(item?.page) && nonblank(item?.quote)) &&
      value.reportingBoundaries.every(item => nonblank(item?.scope) && Array.isArray(item?.sites) && Number.isInteger(item?.page) && nonblank(item?.quote)),
    prompt: '从给出的企业报告概览与报告边界页中，抽取发行人档案：(1) aliases：报告中明示的发行人简称、缩写或别名（如括号定义或明确简称；若括号内同时定义多个简称如 ("A" or "B")，请拆成多条分别输出，尤其不要遗漏英文缩写 A）；(2) businessActivities：说明发行人主营业务与所属行业的原文句（优先选取包含发行人名称或公司主语、且体现核心业务与行业范围的完整原文句）；(3) reportingBoundaries：说明报告范围所涵盖的子公司、厂区或地区边界的原文句及具体站点名称列表 sites。每条必须附带精确物理页码 page 和该页原文逐字连续引文 quote，严禁编造或跨页拼接。' +
      JSON.stringify({ issuerName, targetScope, pages: selected }),
  })

  const opensOnPage = (page, quote) => {
    const pageText = pageByNumber.get(page)
    return typeof pageText === 'string' && typeof quote === 'string' && quote.trim().length >= 15 && containsExcerpt(pageText, quote)
  }

  const aliases = []
  const seenAliases = new Set()
  const addAlias = (rawAlias, page, rawQuote) => {
    const alias = rawAlias.trim()
    const quote = rawQuote.trim()
    if (alias.length < 2 || alias.length > 40) return
    if (!opensOnPage(page, quote) || !containsExcerpt(quote, alias)) return
    const key = alias.toLowerCase() + '@' + page
    if (seenAliases.has(key)) return
    seenAliases.add(key)
    aliases.push({ alias, page, quote })
  }
  for (const item of structured.aliases) {
    addAlias(item.alias, item.page, item.quote)
    if (opensOnPage(item.page, item.quote)) {
      for (const extra of expandParentheticalAliases(item.quote, issuerName)) {
        addAlias(extra, item.page, item.quote)
      }
    }
  }

  const businessActivities = structured.businessActivities
    .filter(item => opensOnPage(item.page, item.quote))
    .map(item => ({ summary: item.summary.trim(), page: item.page, quote: item.quote.trim() }))

  const reportingBoundaries = structured.reportingBoundaries
    .filter(item => opensOnPage(item.page, item.quote))
    .map(item => ({
      scope: item.scope.trim(),
      sites: item.sites.map(s => String(s).trim()).filter(s => s.length >= 2 && containsExcerpt(item.quote, s)),
      page: item.page,
      quote: item.quote.trim(),
    }))

  return { aliases, businessActivities, reportingBoundaries }
}

/**
 * Convert a verified DocumentProfile into standard source.context entries.
 */
export function documentProfileContext(profile, targetScope) {
  const entries = []
  for (const item of profile?.aliases ?? []) {
    entries.push({
      id: `doc-profile-alias-p${item.page}-${item.alias}`,
      kind: 'document-profile-alias',
      alias: item.alias,
      locator: { kind: 'pdf', page: item.page },
      quote: item.quote,
    })
  }
  for (const [index, item] of (profile?.businessActivities ?? []).entries()) {
    if (targetScope && !matchesFactoryScope(item.quote, item.quote, targetScope)) continue
    entries.push({
      id: `doc-profile-business-p${item.page}-${index}`,
      kind: 'document-profile-business',
      summary: item.summary,
      locator: { kind: 'pdf', page: item.page },
      quote: item.quote,
    })
  }
  for (const [index, item] of (profile?.reportingBoundaries ?? []).entries()) {
    entries.push({
      id: `doc-profile-boundary-p${item.page}-${index}`,
      kind: 'document-profile-boundary',
      scope: item.scope,
      sites: item.sites,
      locator: { kind: 'pdf', page: item.page },
      quote: item.quote,
    })
  }
  return entries
}
