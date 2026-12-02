import { factoryScopeAnchor } from './factory-context.mjs'
import { containsExcerpt, normalizedExcerpt } from './factory-statistics.mjs'

export const technicalFields = ['evidenceId', 'enterprise', 'subject', 'action', 'object', 'time', 'modality', 'statement']
const actions = {
  introduced: /\b(released|launched|launch|introduced)\b|推出|发布/i,
  delivered: /\b(shipped|delivered)\b|出货|交付/i,
  supports_application: /\b(provides|enables|supports|applications?|in development)\b|适用|支持/i,
  uses_platform: /\b(leverages|uses|based on|utilizes)\b|采用|基于/i,
  projected_production: /\b(anticipate|expected?|will enter|plan)\b|预计|计划/i,
}
const outlook = /\b(anticipate|expects?|expected|will|plan(?:s|ned)?)\b|预计|计划|有望/i

export function checkTechnicalEvent(source, fact, targetScope) {
  const quote = fact.relevanceQuote
  const action = Object.hasOwn(actions, fact.action) && actions[fact.action]
  if (!source?.issuer?.name || normalizedExcerpt(source.issuer.name) !== normalizedExcerpt(fact.enterprise) ||
      !action || !action.test(quote) || !containsExcerpt(quote, fact.object) ||
      (fact.time.toLowerCase() !== 'unknown' && !containsExcerpt(quote, fact.time)) ||
      (normalizedExcerpt(fact.subject) !== normalizedExcerpt(fact.enterprise) && !containsExcerpt(quote, fact.subject)) ||
      !['actual', 'possible'].includes(fact.modality) ||
      (fact.action === 'projected_production') !== (fact.modality === 'possible') ||
      (fact.modality === 'actual' && outlook.test(quote))) return null
  if (targetScope) {
    const scopeName = fact.scopeEntity?.trim()
    const explicitlyLinked = scopeName && (containsExcerpt(quote, 'Within ' + scopeName) ||
      containsExcerpt(quote, 'leverages our industry-proven ' + scopeName + ' platform'))
    return factoryScopeAnchor(source, explicitlyLinked ? { ...fact, sampleFrame: scopeName } : fact, targetScope)
  }
  return [source.quote, ...(source.textViews ?? []).map(view => view.quote)].some(text => containsExcerpt(text, quote))
    ? { evidenceId: source.evidenceId, locator: source.locator ?? null, quote } : null
}

export function extractReportedTechnicalEvents(source) {
  if (!source.issuer?.name || !source.textViews?.length) return []
  const out = []
  const base = { evidenceId: source.evidenceId, enterprise: source.issuer.name,
    subject: source.issuer.name, modality: 'actual', time: 'unknown' }
  for (const view of source.textViews) {
    const text = view.quote.replace(/([\w-]-)\n(?=\w)/g, '$1').replace(/\s+/g, ' ')
    for (const match of text.matchAll(/\bWithin ([\w -]{4,55}),\s+we released the (.{3,90}?) which\b/gi)) {
      out.push({ ...base, action: 'introduced', object: match[2], relevanceQuote: match[0],
        scopeEntity: match[1], statement: '发行人披露发布 ‘' + match[2] + '’。' })
    }
    for (const match of text.matchAll(/\blaunch the (.{3,95}?), which leverages our industry-proven ([\w -]{5,60}) platform\b/gi)) {
      out.push({ ...base, action: 'introduced', object: match[1], relevanceQuote: match[0], scopeEntity: match[2],
        statement: '发行人披露推出 ‘' + match[1] + '’。' })
      out.push({ ...base, subject: match[1], action: 'uses_platform', object: match[2] + ' platform',
        relevanceQuote: match[0], scopeEntity: match[2], statement: match[1] + ' 使用 ' + match[2] + ' 平台。' })
    }
    for (const match of text.matchAll(/\badvanced packaging transitions\.\s+Additionally, we recently shipped our (first [\w -]{3,55}?) in the ([A-Z][a-z]+ quarter)\b/gi)) {
      out.push({ ...base, action: 'delivered', object: match[1], time: match[2], relevanceQuote: match[0],
        scopeEntity: '', statement: '发行人披露已在所述季度交付 ‘' + match[1] + '’。' })
    }
    for (const match of text.matchAll(/\badvanced packaging transitions\.[^.]{0,160}?\banticipate ([\w -]{3,55}?) will enter high-volume production in (.{0,24}?calendar year 20\d{2})\b/gi)) {
      out.push({ ...base, action: 'projected_production', object: match[1], time: match[2], modality: 'possible',
        relevanceQuote: match[0], scopeEntity: '', statement: '发行人预计 ‘' + match[1] + '’ 进入量产。' })
    }
  }
  return out.flatMap(fact => {
    if (!fact.scopeEntity) return [{ ...fact, scopeContextId: '' }]
    const scoped = (source.context ?? []).find(row => row.kind === 'scope' && containsExcerpt(row.quote, fact.scopeEntity))
    return scoped ? [{ ...fact, scopeContextId: scoped.id }] : []
  })
}
