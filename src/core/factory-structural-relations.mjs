import { issuerProfileShortName } from './factory-operating-profile.mjs'
import { verifyQuote } from '../providers/parser.mjs'
import { normalizedExcerpt } from './factory-statistics.mjs'

const cues = {
  has_organization_unit: /\b(?:subsidiar(?:y|ies)|organizational structure|organisational structure|wholly-owned|established (?:a |the |its )?(?:department|division|committee|business unit))\b|子公司|组织架构|組織架構|设立部门|設立部門/i,
  part_of: /\b(?:part of|subsidiary of|wholly-owned by|organizational structure|organisational structure|reports to|falls under)\b|隶属于|隸屬於|归属于|歸屬於|子公司/i,
  has_position: /\b(?:position of|created (?:a |the )?(?:position|role)|position reports to|job description)\b|设置岗位|設置崗位|岗位说明|職務說明/i,
  requires_competency: /\b(?:role requires|position requires|minimum qualifications|required qualifications|must possess|must have|job requirements)\b|任职要求|任職要求|岗位要求|崗位要求/i,
}

const opens = (source, quote) => verifyQuote({ fullText: source }, null, quote).matched

export function checkStructuralRelation(source, fact) {
  const cue = Object.hasOwn(cues, fact.predicate) ? cues[fact.predicate] : null
  if (!cue) return { required: false }
  if (fact.subjectType === 'OrganizationUnit' && normalizedExcerpt(fact.subject) === normalizedExcerpt(source.issuer?.name)) {
    return { required: true, reason: '发行人不能作为同名组织单元' }
  }
  const quote = fact.relationQuote?.trim() || fact.relevanceQuote?.trim()
  const short = fact.predicate === 'has_organization_unit' &&
    normalizedExcerpt(fact.subject) === normalizedExcerpt(source.issuer?.name) ? issuerProfileShortName(source) : null
  const direct = quote && opens(quote, fact.subject)
  const subsidiaryAlias = !direct && quote && short && opens(quote, short.name + ' subsidiaries')
  if (!quote || quote.length > 1000 || !cue.test(quote) ||
      (!direct && !subsidiaryAlias) || !opens(quote, fact.object)) {
    return { required: true, reason: '缺少明确组织关系或岗位要求原文' }
  }
  const block = (source.groundedTextBlocks ?? []).find(item => item.locator?.page === source.locator?.page && opens(item.text, quote))
  if (!block && !opens(source.quote, quote)) return { required: true, reason: '关系原文无法从目标披露复开' }
  return { required: true, anchor: { evidenceId: source.evidenceId, locator: source.locator, quote,
    ...(subsidiaryAlias ? { issuerNameAnchor: short.profile } : {}),
    ...(block ? { boxCentipoints: block.boxCentipoints, textHash: block.textHash } : {}) } }
}
