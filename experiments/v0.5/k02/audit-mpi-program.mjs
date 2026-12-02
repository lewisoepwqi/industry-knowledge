import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'
import { containsExcerpt, normalizedExcerpt as norm } from '../../../src/core/factory-statistics.mjs'

const [compiledPath, pdfPath, goldPath] = process.argv.slice(2)
if (!compiledPath || !pdfPath || !goldPath) throw new Error('Usage: node audit-mpi-program.mjs <compiled> <PDF> <gold>')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const compiledBytes = readFileSync(compiledPath)
const compiled = JSON.parse(compiledBytes)
const goldBytes = readFileSync(goldPath)
const gold = JSON.parse(goldBytes)
const pdf = parsePdfBuffer(readFileSync(pdfPath))
const result = compiled.results.find(row => row.file === 'mpi.pdf' && row.page === 37)
const page = pdf.pages.find(row => row.page === result?.page)
if (!page || result.error) throw new Error('MPI page unavailable')
const labels = gold.entries.filter(row => row.file === result.file && row.outcome === 'include' && row.canonicalRef.includes(':37:'))
const programLabels = new Map([
  ['supplier communication', 'A13'], ['assessment focus', 'A14'],
  ['assessment standards', 'A15'], ['assessment applicability', 'A16'],
  ['共享关键直接材料供应商数量', 'A17'], ['共享关键供应商直接材料采购占比', 'A18'],
  ['供应链策略目标覆盖率', 'A19'], ['已收到冲突矿产合规确认的供应商家数', 'A34'],
])
const matched = new Set()
let reopened = 0
for (const record of result.candidates) {
  const [anchor] = record.anchors ?? []
  const { slots, template_id: template } = record.expression ?? {}
  let label
  let quote
  if (record.claimType === 'normative') {
    if (!record.humanReviewRequired || !containsExcerpt(page.text, anchor.scopeDeclaration.quote)) throw new Error('规范缺少审核标记或范围依据')
    quote = anchor.clauseQuote
    label = labels.find(l => /^a:37:A(0[1-9]|1[0-2])$/.test(l.canonicalRef) && norm(l.canonical.object) === norm(record.expression?.slots?.requirement ?? record.object.name))
  } else if (template === 'supplier_assessment_item') {
    if (!containsExcerpt(page.text, anchor.headerQuote)) throw new Error('评估要点的原始列缺失')
    quote = anchor.blockQuote
    label = labels.find(l => norm(l.canonical.quote) === norm(slots.item) && l.canonical.location.includes(slots.focus) &&
      l.canonical.location.includes(slots.column))
  } else if (anchor?.table?.kind === 'supplier_audit') {
    if (!containsExcerpt(anchor.table.focusResultQuote, anchor.table.denominatorQuote)) throw new Error('审核分母缺少维度绑定')
    quote = anchor.table.focusResultQuote
    label = labels.find(l => l.canonical.fact.includes(record.subject.name) && l.canonical.location.includes(anchor.table.focus) &&
      l.canonical.object === record.object.literal.value + '/' + record.object.literal.denominator)
  } else {
    const labelId = programLabels.get(template === 'supplier_management_practice' ? slots.practice : record.metric)
    if (!labelId) continue
    quote = anchor.quote
    label = labels.find(l => l.canonicalRef === 'a:37:' + labelId)
    if (record.claimType === 'statistical' &&
      !new RegExp('(^|\\D)' + record.object.literal.value + '(\\D|$)').test(label?.canonical.object ?? '')) {
      throw new Error('披露统计和裁决数值不匹配')
    }
  }
  if (!containsExcerpt(page.text, quote)) throw new Error('MPI 原件引文不可复开')
  if (anchor.boundary && !containsExcerpt(pdf.pages.find(row => row.page === anchor.boundary.locator.page)?.text, anchor.boundary.quote)) {
    throw new Error('报告边界不可复开')
  }
  if (label) {
    if (matched.has(label.canonicalRef)) throw new Error('基准事实重复计数')
    matched.add(label.canonicalRef)
  }
  reopened++
}
console.log(JSON.stringify({
  compiledSha256: hash(compiledBytes), goldCandidateSha256: hash(goldBytes), sourcePage: 37,
  candidates: result.candidates.length, structuralCandidatesReopened: reopened,
  goldLabels: labels.length, matchedStructuredFacts: matched.size,
  unmatchedGold: labels.filter(row => !matched.has(row.canonicalRef)).map(row => row.canonicalRef),
  normative: result.candidates.filter(row => row.claimType === 'normative').length,
  modelStageError: result.modelStageError ?? null,
}, null, 2))
